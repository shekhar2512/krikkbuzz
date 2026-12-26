import { Match } from '../db/models/Match.js';
import {
  ensureDemoMatch,
  recordNextBall,
  type RecordedBallResult,
  type SimulatedBallOverride,
} from './cricket.service.js';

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

export async function startDemoSimulator(intervalMs = 2500): Promise<void> {
  await ensureDemoMatch();
  if (timer) return;

  timer = setInterval(async () => {
    if (isTicking) return;
    isTicking = true;
    try {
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
