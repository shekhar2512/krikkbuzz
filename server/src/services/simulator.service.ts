import { env } from '../config/env.js';
import { Match } from '../db/models/Match.js';
import {
  ensureDemoMatch,
  recordNextBall,
  type RecordedBallResult,
  type SimulatedBallOverride,
} from './cricket.service.js';
import type { PubSubBus } from './pubsub.service.js';

type BallListener = (result: RecordedBallResult) => void | Promise<void>;

let timer: NodeJS.Timeout | null = null;
let isTicking = false;
const listeners: BallListener[] = [];

export function onBallRecorded(fn: BallListener): void {
  listeners.push(fn);
}

export async function emitNextBall(
  matchId: string,
  override?: SimulatedBallOverride
): Promise<RecordedBallResult> {
  const result = await recordNextBall(matchId, override);
  for (const fn of listeners) {
    Promise.resolve(fn(result)).catch((err) => {
      console.error('Ball listener error:', err);
    });
  }
  return result;
}

export async function startDemoSimulator(
  intervalMs = 2500,
  bus?: PubSubBus
): Promise<void> {
  await ensureDemoMatch();
  if (!env.ENABLE_SIMULATOR) {
    console.log('Demo simulator disabled via ENABLE_SIMULATOR=false');
    return;
  }
  if (timer) return;

  timer = setInterval(async () => {
    if (isTicking) return;
    isTicking = true;
    try {
      // In multi-instance mode with Redis, only the elected leader generates balls
      if (bus?.acquireLeaderLock) {
        const isLeader = await bus.acquireLeaderLock('krikbuzz:sim:demo:lock', intervalMs * 3);
        if (!isLeader) return;
      }

      const match = await Match.findById('demo').select('paused').lean();
      if (match && !match.paused) {
        await emitNextBall('demo');
      }
    } catch (err) {
      console.error('Demo simulator tick error:', err);
    } finally {
      isTicking = false;
    }
  }, intervalMs);

  console.log(`Demo match simulator running every ${intervalMs}ms`);
}

export function stopDemoSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
