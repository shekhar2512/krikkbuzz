import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { Ball } from './db/models/Ball.js';
import { connectDB } from './db/connect.js';
import { generateBallCommentary, generateInningsSummary } from './services/ai.service.js';
import { seedAdminUser } from './services/auth.service.js';
import { scoreOverPredictions } from './services/prediction.service.js';
import { createRedisPubSubBus, type PubSubBus } from './services/pubsub.service.js';
import { onBallRecorded, startDemoSimulator } from './services/simulator.service.js';
import {
  attachWebSocketHub,
  broadcastBall,
  broadcastMatchEvent,
  configureWebSocketBus,
  getConnectedClientCount,
} from './services/wsHub.js';

async function main() {
  await connectDB();
  await seedAdminUser();

  let bus: PubSubBus | undefined;
  if (env.REDIS_URL) {
    try {
      bus = await createRedisPubSubBus(env.REDIS_URL);
      configureWebSocketBus(bus);
      console.log(`Redis Pub/Sub connected (instance ${bus.instanceId})`);
    } catch (err) {
      console.warn('Redis Pub/Sub unavailable, running single-instance hub:', err);
    }
  }

  const app = createApp();
  const server = http.createServer(app);

  attachWebSocketHub(server);
  onBallRecorded(async ({ ball, overCompleted, inningsEnded, completedOverNumber, completedInnings, completedCycle }) => {
    broadcastBall(ball);

    // Non-blocking AI commentary enrichment (M6a) — only call Gemini when fans are connected to conserve free-tier quota
    if (getConnectedClientCount(ball.matchId) > 0) {
      void (async () => {
        try {
          const aiCommentary = await generateBallCommentary(ball);
          if (aiCommentary && aiCommentary !== ball.commentary) {
            await Ball.updateOne({ _id: ball._id }, { commentary: aiCommentary });
            broadcastMatchEvent(ball.matchId, {
              type: 'commentary_update',
              matchId: ball.matchId,
              seq: ball.seq,
              commentary: aiCommentary,
            });
          }
        } catch (err) {
          console.warn('Async commentary update failed:', err);
        }
      })();
    }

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
      void (async () => {
        try {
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
        } catch (err) {
          console.warn('Async innings summary failed:', err);
        }
      })();
    }
  });

  server.listen(env.PORT, () => {
    console.log(`Krikbuzz server running on http://localhost:${env.PORT}`);
  });

  await startDemoSimulator(2500, bus);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});