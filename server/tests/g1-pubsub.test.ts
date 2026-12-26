import http from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';

let mongoServer: MongoMemoryServer;
let serverA: http.Server;
let serverB: http.Server;
let wsUrlA = '';
let wsUrlB = '';

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.JWT_SECRET = 'g1-pubsub-test-secret';
});

afterAll(async () => {
  await Promise.all([
    new Promise<void>((resolve) => (serverA ? serverA.close(() => resolve()) : resolve())),
    new Promise<void>((resolve) => (serverB ? serverB.close(() => resolve()) : resolve())),
  ]);
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('G1: Multi-Instance WebSocket Scaling via Pub/Sub', () => {
  it('fans out balls and match events across 2 WS hub instances with zero duplicates and enforces simulator leader lock', async () => {
    const { ensureDemoMatch, recordNextBall } = await import('../src/services/cricket.service.js');
    const { InMemoryPubSubBroker } = await import('../src/services/pubsub.service.js');
    const { createWebSocketHub } = await import('../src/services/wsHub.js');

    await mongoose.connect(process.env.MONGODB_URI!);
    await ensureDemoMatch();

    const broker = new InMemoryPubSubBroker();
    const busA = broker.createClient('instance-a');
    const busB = broker.createClient('instance-b');

    const hubA = createWebSocketHub(busA);
    const hubB = createWebSocketHub(busB);

    serverA = http.createServer();
    serverB = http.createServer();
    hubA.attachToServer(serverA);
    hubB.attachToServer(serverB);

    await Promise.all([
      new Promise<void>((resolve) => serverA.listen(0, '127.0.0.1', () => resolve())),
      new Promise<void>((resolve) => serverB.listen(0, '127.0.0.1', () => resolve())),
    ]);

    const addrA = serverA.address();
    const addrB = serverB.address();
    if (!addrA || typeof addrA === 'string' || !addrB || typeof addrB === 'string') {
      throw new Error('Failed to resolve test server ports');
    }
    wsUrlA = `ws://127.0.0.1:${addrA.port}/ws?matchId=demo&since=0`;
    wsUrlB = `ws://127.0.0.1:${addrB.port}/ws?matchId=demo&since=0`;

    // Verify distributed leader lock elects only 1 instance at a time
    expect(await busA.acquireLeaderLock!('krikbuzz:sim:demo:lock', 5000)).toBe(true);
    expect(await busB.acquireLeaderLock!('krikbuzz:sim:demo:lock', 5000)).toBe(false);
    expect(await busA.acquireLeaderLock!('krikbuzz:sim:demo:lock', 5000)).toBe(true);

    const clientA = new WebSocket(wsUrlA);
    const clientB = new WebSocket(wsUrlB);

    const msgsA: Array<{ type: string; seq?: number; text?: string }> = [];
    const msgsB: Array<{ type: string; seq?: number; text?: string }> = [];

    clientA.on('message', (d) => msgsA.push(JSON.parse(d.toString())));
    clientB.on('message', (d) => msgsB.push(JSON.parse(d.toString())));

    await Promise.all([
      new Promise<void>((resolve) => clientA.on('open', () => resolve())),
      new Promise<void>((resolve) => clientB.on('open', () => resolve())),
    ]);

    // Emit ball ONLY on Instance A -> Client B on Instance B must receive it via Pub/Sub
    const { ball } = await recordNextBall('demo', {
      batterRuns: 6,
      extraType: 'none',
      isWicket: false,
    });
    hubA.broadcastBall(ball);

    // Emit chat event ONLY on Instance B -> Client A on Instance A must receive it via Pub/Sub
    hubB.broadcastMatchEvent('demo', { type: 'chat', text: 'Cross-instance cheer!' });

    await new Promise((r) => setTimeout(r, 150));

    clientA.close();
    clientB.close();

    expect(msgsA.filter((m) => m.type === 'ball').map((m) => m.seq)).toEqual([1]);
    expect(msgsB.filter((m) => m.type === 'ball').map((m) => m.seq)).toEqual([1]);
    expect(msgsA.some((m) => m.type === 'chat' && m.text === 'Cross-instance cheer!')).toBe(true);
    expect(msgsB.some((m) => m.type === 'chat' && m.text === 'Cross-instance cheer!')).toBe(true);
  });
});
