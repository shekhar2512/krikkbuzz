import http from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';

let mongoServer: MongoMemoryServer;
let httpServer: http.Server;
let baseUrl: string;
let wsBaseUrl: string;
let app: ReturnType<(typeof import('../src/app.js'))['createApp']>;

let fanToken = '';
let adminToken = '';

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.JWT_SECRET = 'test-secret-key-for-vitest-suite-only';
  process.env.GEMINI_API_KEY = '';
  process.env.ADMIN_EMAIL = 'admin@test.local';
  process.env.ADMIN_PASSWORD = 'AdminPassword123!';

  const { createApp } = await import('../src/app.js');
  const { seedAdminUser } = await import('../src/services/auth.service.js');
  const { generateInningsSummary } = await import('../src/services/ai.service.js');
  const { ensureDemoMatch } = await import('../src/services/cricket.service.js');
  const { scoreOverPredictions } = await import('../src/services/prediction.service.js');
  const { onBallRecorded } = await import('../src/services/simulator.service.js');
  const { attachWebSocketHub, broadcastBall, broadcastMatchEvent } = await import(
    '../src/services/wsHub.js'
  );

  await mongoose.connect(process.env.MONGODB_URI);
  await seedAdminUser();
  await ensureDemoMatch();

  app = createApp();
  httpServer = http.createServer(app);
  attachWebSocketHub(httpServer);

  onBallRecorded(async ({ ball, overCompleted, inningsEnded, completedOverNumber, completedInnings, completedCycle }) => {
    broadcastBall(ball);
    if (overCompleted) {
      const scored = await scoreOverPredictions({
        matchId: ball.matchId,
        cycle: completedCycle,
        innings: completedInnings,
        over: completedOverNumber,
      });
      broadcastMatchEvent(ball.matchId, {
        type: 'prediction_scored',
        matchId: ball.matchId,
        cycle: completedCycle,
        innings: completedInnings,
        over: completedOverNumber,
        actualRuns: scored.actualRuns,
        actualBucket: scored.actualBucket,
      });
    }
    if (inningsEnded) {
      const summary = await generateInningsSummary(
        ball.matchId,
        completedCycle,
        completedInnings
      );
      if (summary) {
        broadcastMatchEvent(ball.matchId, {
          type: 'innings_summary',
          matchId: ball.matchId,
          cycle: completedCycle,
          summary,
        });
      }
    }
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = httpServer.address();
  if (!addr || typeof addr === 'string') throw new Error('Invalid server address');
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('Krikbuzz Live Contract & Feature Suite', () => {
  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('M1: enforces signup as fan, login, and admin-only simulate access', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Test Fan',
      email: 'fan@test.local',
      password: 'password123',
      role: 'admin', // Attempted privilege escalation must be ignored
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.role).toBe('fan');
    expect(signupRes.body.token).toBeTypeOf('string');
    fanToken = signupRes.body.token;

    const dupRes = await request(app).post('/api/auth/signup').send({
      name: 'Dup Fan',
      email: 'fan@test.local',
      password: 'password123',
    });
    expect(dupRes.status).toBe(409);

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@test.local',
      password: 'AdminPassword123!',
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');
    adminToken = adminLogin.body.token;

    const unauthSim = await request(app).post('/api/matches/demo/simulate').send({});
    expect(unauthSim.status).toBe(401);

    const fanSim = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({});
    expect(fanSim.status).toBe(403);
  });

  it('M2: records sequenced balls with accurate legal overs and replay endpoint', async () => {
    // Ball 1: 4 runs (legal) -> 0.1
    const b1 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ batterRuns: 4, extraType: 'none', isWicket: false });
    expect(b1.status).toBe(201);
    expect(b1.body.ball.seq).toBe(1);
    expect(b1.body.ball.scorecard.overs).toBe('0.1');
    expect(b1.body.ball.scorecard.runs).toBe(4);

    // Ball 2: wide (illegal) -> overs must stay 0.1, runs = 5
    const b2 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ batterRuns: 0, extras: 1, extraType: 'wide', isWicket: false });
    expect(b2.status).toBe(201);
    expect(b2.body.ball.seq).toBe(2);
    expect(b2.body.ball.scorecard.overs).toBe('0.1');
    expect(b2.body.ball.scorecard.runs).toBe(5);

    // Ball 3: wicket (legal) -> 0.2, 1 wicket
    const b3 = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ batterRuns: 0, extraType: 'none', isWicket: true, wicketType: 'bowled' });
    expect(b3.status).toBe(201);
    expect(b3.body.ball.seq).toBe(3);
    expect(b3.body.ball.scorecard.overs).toBe('0.2');
    expect(b3.body.ball.scorecard.wickets).toBe(1);

    const replay = await request(app).get('/api/matches/demo/balls?since=1');
    expect(replay.status).toBe(200);
    expect(replay.body.balls.map((b: { seq: number }) => b.seq)).toEqual([2, 3]);
  });

  it('M3: fans out a ball to 50 concurrent WS clients within 1s and replays missed balls on reconnect', async () => {
    const clientCount = 50;
    const sockets: WebSocket[] = [];
    const receivedSeq4 = new Array<number>();

    // Connect 50 clients starting since=3 (already at latest seq)
    await Promise.all(
      Array.from({ length: clientCount }, () => {
        return new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(`${wsBaseUrl}?matchId=demo&since=3`);
          sockets.push(ws);
          ws.on('open', () => resolve());
          ws.on('error', reject);
        });
      })
    );

    const waitAllReceived = Promise.all(
      sockets.map(
        (ws) =>
          new Promise<number>((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('WS timeout > 1s')), 1000);
            ws.on('message', (raw) => {
              const msg = JSON.parse(raw.toString());
              if (msg.type === 'ball' && msg.seq === 4) {
                clearTimeout(timeout);
                receivedSeq4.push(msg.seq);
                resolve(Date.now());
              }
            });
          })
      )
    );

    const startMs = Date.now();
    await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ batterRuns: 6, extraType: 'none', isWicket: false });

    const timestamps = await waitAllReceived;
    const maxLatencyMs = Math.max(...timestamps) - startMs;

    expect(receivedSeq4.length).toBe(clientCount);
    expect(maxLatencyMs).toBeLessThan(1000);

    for (const ws of sockets) ws.close();

    // Reconnect replay test: connect with since=1 -> expect 2, 3, 4 in order, then live 5
    const reconnected = new WebSocket(`${wsBaseUrl}?matchId=demo&since=1`);
    const replaySeqs: number[] = [];

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Reconnect replay timeout')), 3000);
      reconnected.on('message', async (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball') {
          replaySeqs.push(msg.seq);
          if (replaySeqs.length === 3) {
            // Trigger live ball #5 right after replay finishes
            await request(app)
              .post('/api/matches/demo/simulate')
              .set('Authorization', `Bearer ${adminToken}`)
              .send({ batterRuns: 1, extraType: 'none', isWicket: false });
          } else if (replaySeqs.length === 4) {
            clearTimeout(timeout);
            resolve();
          }
        }
      });
    });

    reconnected.close();
    expect(replaySeqs).toEqual([2, 3, 4, 5]);
  });

  it('M4: enforces prediction locking, prevents duplicates, and scores over completion', async () => {
    // Over 1 already started -> must reject with 409
    const lockedRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(lockedRes.status).toBe(409);

    // Over 2 has not started -> predict 6-10
    const okPred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(okPred.status).toBe(201);

    // Duplicate prediction for Over 2 -> 409
    const dupPred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '11+' });
    expect(dupPred.status).toBe(409);

    // Finish Over 1 (currently at 0.4 legal balls -> 2 more legal balls)
    for (let i = 0; i < 2; i++) {
      await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ batterRuns: 1, extraType: 'none', isWicket: false });
    }

    // Play Over 2 with 8 total runs (4 + 4 + 0 + 0 + 0 + 0 -> bucket "6-10" = exact 10 pts)
    const over2Runs = [4, 4, 0, 0, 0, 0];
    for (const r of over2Runs) {
      await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ batterRuns: r, extraType: 'none', isWicket: false });
    }

    // Wait briefly for async over listener scoring
    await new Promise((r) => setTimeout(r, 100));

    const lb = await request(app).get('/api/matches/demo/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard[0].points).toBe(10);
    expect(lb.body.leaderboard[0].exactHits).toBe(1);
  });

  it('M5: blocks abusive chat with 422 and enforces 5/10s rate limit (429)', async () => {
    // Use adminToken for moderation check so fanToken's 5/10s window stays clean
    const abusive = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ text: 'you are an idiot fuck off' });
    expect(abusive.status).toBe(422);

    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Great match! Cheer #${i}` });
      expect(ok.status).toBe(201);
    }

    const limited = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Message #6 within 10s' });
    expect(limited.status).toBe(429);

    const history = await request(app).get('/api/matches/demo/chat');
    expect(history.status).toBe(200);
    expect(history.body.messages.some((m: { text: string }) => m.text.includes('fuck'))).toBe(false);
  });

  it('M6: answers match stats strictly from stored balls and refuses missing data', async () => {
    const topRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });
    expect(topRes.status).toBe(200);
    expect(topRes.body.answer).toMatch(/R\. Sharma|I\. Kishan|S\. Yadav/);

    const refuseRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who won the toss?' });
    expect(refuseRes.status).toBe(200);
    expect(refuseRes.body.answer.toLowerCase()).toContain('cannot answer');
  });

  it('G2: generates 3 grounded highlights when an innings ends', async () => {
    // End innings 1 by taking the remaining 9 wickets (1 already fell in M2)
    for (let i = 0; i < 9; i++) {
      const res = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ batterRuns: 0, extraType: 'none', isWicket: true, wicketType: 'caught' });
      expect(res.status).toBe(201);
    }

    await new Promise((r) => setTimeout(r, 150));

    const matchesRes = await request(app).get('/api/matches');
    expect(matchesRes.status).toBe(200);
    const demo = matchesRes.body.matches.find((m: { _id: string }) => m._id === 'demo');
    expect(demo.status).toBe('innings_break');
    expect(demo.inningsSummaries).toHaveLength(1);
    expect(demo.inningsSummaries[0].innings).toBe(1);
    expect(demo.inningsSummaries[0].highlights).toHaveLength(3);
  });

  it('Scorecard: returns 2nd innings RRR, active striker/non-striker/bowler, batters, bowlers, and squads', async () => {
    // Bowl 1st ball of 2nd innings
    const ballRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ batterRuns: 4, extraType: 'none', isWicket: false });
    expect(ballRes.status).toBe(201);
    expect(ballRes.body.ball.innings).toBe(2);

    const scRes = await request(app).get('/api/matches/demo/scorecard');
    expect(scRes.status).toBe(200);
    const sc = scRes.body.scorecard;
    expect(sc.currentInnings).toBe(2);
    expect(sc.requiredRunRate).toBeTypeOf('number');
    expect(sc.activePlayers.striker.name).toBe('V. Kohli');
    expect(sc.activePlayers.nonStriker.name).toBe('F. du Plessis');
    expect(sc.activePlayers.bowler.name).toBe('J. Bumrah');
    expect(sc.squads).toHaveLength(2);
    expect(sc.squads[0].players).toHaveLength(11);
    expect(sc.inningsCards).toHaveLength(2);
  });
});
