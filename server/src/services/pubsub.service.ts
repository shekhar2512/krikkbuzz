import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import type { BallWsPayload } from './wsHub.js';

export interface HubWireMessage {
  originId: string;
  kind: 'ball' | 'event';
  matchId: string;
  payload: BallWsPayload | Record<string, unknown>;
}

export interface PubSubBus {
  instanceId: string;
  publish(msg: Omit<HubWireMessage, 'originId'>): Promise<void>;
  subscribe(handler: (msg: HubWireMessage) => void): void;
  acquireLeaderLock?(lockKey: string, ttlMs: number): Promise<boolean>;
  close(): Promise<void>;
}

const FANOUT_CHANNEL = 'krikbuzz:ws:fanout';

const LEADER_LOCK_LUA = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    redis.call("pexpire", KEYS[1], ARGV[2])
    return 1
  elseif redis.call("set", KEYS[1], ARGV[1], "NX", "PX", ARGV[2]) then
    return 1
  else
    return 0
  end
`;

export async function createRedisPubSubBus(redisUrl: string): Promise<PubSubBus> {
  const instanceId = crypto.randomUUID();
  const useTls = redisUrl.startsWith('rediss://');
  const commonOpts = {
    maxRetriesPerRequest: null,
    ...(useTls ? { tls: { rejectUnauthorized: false } } : {}),
  };

  const pub = new Redis(redisUrl, commonOpts);
  const sub = new Redis(redisUrl, commonOpts);
  const handlers: Array<(msg: HubWireMessage) => void> = [];

  sub.on('message', (channel, raw) => {
    if (channel !== FANOUT_CHANNEL) return;
    try {
      const parsed = JSON.parse(raw) as HubWireMessage;
      for (const h of handlers) h(parsed);
    } catch {
      // Ignore malformed pubsub messages
    }
  });

  await sub.subscribe(FANOUT_CHANNEL);

  return {
    instanceId,
    async publish(msg) {
      const wire: HubWireMessage = { ...msg, originId: instanceId };
      await pub.publish(FANOUT_CHANNEL, JSON.stringify(wire));
    },
    subscribe(handler) {
      handlers.push(handler);
    },
    async acquireLeaderLock(lockKey, ttlMs) {
      const res = await pub.eval(LEADER_LOCK_LUA, 1, lockKey, instanceId, String(ttlMs));
      return Number(res) === 1;
    },
    async close() {
      await Promise.all([sub.quit(), pub.quit()]);
    },
  };
}

/** Shared in-process broker for testing multi-instance WS fan-out without external Redis. */
export class InMemoryPubSubBroker {
  private readonly emitter = new EventEmitter();
  private readonly locks = new Map<string, { owner: string; expiresAt: number }>();

  createClient(instanceId = crypto.randomUUID()): PubSubBus {
    return {
      instanceId,
      publish: async (msg) => {
        const wire: HubWireMessage = { ...msg, originId: instanceId };
        this.emitter.emit('msg', JSON.stringify(wire));
      },
      subscribe: (handler) => {
        this.emitter.on('msg', (raw: string) => {
          handler(JSON.parse(raw) as HubWireMessage);
        });
      },
      acquireLeaderLock: async (lockKey, ttlMs) => {
        const now = Date.now();
        const existing = this.locks.get(lockKey);
        if (!existing || existing.expiresAt <= now || existing.owner === instanceId) {
          this.locks.set(lockKey, { owner: instanceId, expiresAt: now + ttlMs });
          return true;
        }
        return false;
      },
      close: async () => undefined,
    };
  }
}
