import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { Ball, type IBall } from '../db/models/Ball.js';
import { Match } from '../db/models/Match.js';
import type { PubSubBus } from './pubsub.service.js';

export interface BallWsPayload {
  type: 'ball';
  seq: number;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  runs: number;
  batterRuns: number;
  extras: number;
  extraType: string;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  nonStriker: string;
  bowler: string;
  commentary: string;
  scorecard: IBall['scorecard'];
  createdAt: Date;
}

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  pendingLive: BallWsPayload[];
  lastSentSeq: number;
  isAlive: boolean;
}

export function formatBallMessage(
  ball: IBall | (Record<string, unknown> & { seq: number })
): BallWsPayload {
  const b = ball as IBall;
  return {
    type: 'ball',
    seq: b.seq,
    matchId: b.matchId,
    cycle: b.cycle,
    innings: b.innings,
    over: b.over,
    ballInOver: b.ballInOver,
    isLegal: b.isLegal,
    runs: b.runs,
    batterRuns: b.batterRuns,
    extras: b.extras,
    extraType: b.extraType,
    isWicket: b.isWicket,
    wicketType: b.wicketType,
    batter: b.batter,
    nonStriker: b.nonStriker,
    bowler: b.bowler,
    commentary: b.commentary,
    scorecard: b.scorecard,
    createdAt: b.createdAt,
  };
}

export function createWebSocketHub(initialBus?: PubSubBus) {
  const rooms = new Map<string, Set<ClientState>>();
  let bus: PubSubBus | undefined;

  function addClientToRoom(matchId: string, client: ClientState): void {
    let set = rooms.get(matchId);
    if (!set) {
      set = new Set<ClientState>();
      rooms.set(matchId, set);
    }
    set.add(client);
  }

  function removeClientFromRoom(client: ClientState): void {
    const set = rooms.get(client.matchId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) {
      rooms.delete(client.matchId);
    }
  }

  function deliverLocalBall(payload: BallWsPayload): void {
    const set = rooms.get(payload.matchId);
    if (!set || set.size === 0) return;

    const serialized = JSON.stringify(payload);
    for (const client of set) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        client.pendingLive.push(payload);
        continue;
      }

      if (payload.seq > client.lastSentSeq) {
        client.ws.send(serialized);
        client.lastSentSeq = payload.seq;
      }
    }
  }

  function deliverLocalEvent(matchId: string, event: Record<string, unknown>): void {
    const set = rooms.get(matchId);
    if (!set || set.size === 0) return;

    const serialized = JSON.stringify(event);
    for (const client of set) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(serialized);
      }
    }
  }

  function setBus(nextBus: PubSubBus): void {
    bus = nextBus;
    nextBus.subscribe((wire) => {
      // Skip messages originated on this same instance (already delivered locally)
      if (wire.originId === nextBus.instanceId) return;
      if (wire.kind === 'ball') {
        deliverLocalBall(wire.payload as BallWsPayload);
      } else if (wire.kind === 'event') {
        deliverLocalEvent(wire.matchId, wire.payload as Record<string, unknown>);
      }
    });
  }

  if (initialBus) {
    setBus(initialBus);
  }

  function broadcastBall(ball: IBall): void {
    const payload = formatBallMessage(ball);
    deliverLocalBall(payload);
    if (bus) {
      void bus.publish({ kind: 'ball', matchId: ball.matchId, payload }).catch((err) => {
        console.warn('PubSub ball publish failed:', err);
      });
    }
  }

  function broadcastMatchEvent(matchId: string, event: Record<string, unknown>): void {
    deliverLocalEvent(matchId, event);
    if (bus) {
      void bus.publish({ kind: 'event', matchId, payload: event }).catch((err) => {
        console.warn('PubSub event publish failed:', err);
      });
    }
  }

  function getConnectedClientCount(matchId?: string): number {
    if (matchId) return rooms.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of rooms.values()) total += set.size;
    return total;
  }

  function attachToServer(server: http.Server): WebSocketServer {
    const wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req, socket, head) => {
      const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      if (reqUrl.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, reqUrl);
      });
    });

    wss.on('connection', async (ws: WebSocket, reqUrl: URL) => {
      const matchId = reqUrl.searchParams.get('matchId')?.trim() || 'demo';
      const rawSince = reqUrl.searchParams.get('since');
      const since = rawSince === null || rawSince === '' ? 0 : Number(rawSince);

      if (!Number.isInteger(since) || since < 0) {
        ws.close(1008, 'Invalid since sequence number');
        return;
      }

      const matchExists = await Match.exists({ _id: matchId });
      if (!matchExists) {
        ws.close(1008, 'Match not found');
        return;
      }

      const client: ClientState = {
        ws,
        matchId,
        replaying: true,
        pendingLive: [],
        lastSentSeq: since,
        isAlive: true,
      };

      // Register BEFORE DB query so live balls arriving mid-replay are buffered
      addClientToRoom(matchId, client);

      ws.on('pong', () => {
        client.isAlive = true;
      });

      ws.on('close', () => {
        removeClientFromRoom(client);
      });

      ws.on('error', () => {
        removeClientFromRoom(client);
      });

      try {
        const missedBalls = await Ball.find({ matchId, seq: { $gt: since } })
          .sort({ seq: 1 })
          .lean();

        if (ws.readyState !== WebSocket.OPEN) {
          removeClientFromRoom(client);
          return;
        }

        for (const b of missedBalls) {
          const msg = formatBallMessage(b as unknown as IBall);
          ws.send(JSON.stringify(msg));
          client.lastSentSeq = msg.seq;
        }

        // Drain live balls that arrived during replay, deduplicating by seq
        client.pendingLive.sort((a, b) => a.seq - b.seq);
        for (const liveMsg of client.pendingLive) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (liveMsg.seq > client.lastSentSeq) {
            ws.send(JSON.stringify(liveMsg));
            client.lastSentSeq = liveMsg.seq;
          }
        }

        client.pendingLive = [];
        client.replaying = false;
      } catch (err) {
        console.error('WS replay error:', err);
        removeClientFromRoom(client);
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(1011, 'Failed to replay balls');
        }
      }
    });

    const heartbeat = setInterval(() => {
      for (const set of rooms.values()) {
        for (const client of set) {
          if (!client.isAlive) {
            client.ws.terminate();
            removeClientFromRoom(client);
            continue;
          }
          client.isAlive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 30000);

    wss.on('close', () => {
      clearInterval(heartbeat);
    });

    return wss;
  }

  return {
    setBus,
    attachToServer,
    broadcastBall,
    broadcastMatchEvent,
    getConnectedClientCount,
  };
}

const defaultHub = createWebSocketHub();

export function configureWebSocketBus(bus: PubSubBus): void {
  defaultHub.setBus(bus);
}

export function attachWebSocketHub(server: http.Server): WebSocketServer {
  return defaultHub.attachToServer(server);
}

export function broadcastBall(ball: IBall): void {
  defaultHub.broadcastBall(ball);
}

export function broadcastMatchEvent(matchId: string, event: Record<string, unknown>): void {
  defaultHub.broadcastMatchEvent(matchId, event);
}

export function getConnectedClientCount(matchId?: string): number {
  return defaultHub.getConnectedClientCount(matchId);
}
