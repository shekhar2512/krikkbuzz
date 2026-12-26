import { Ball } from '../db/models/Ball.js';
import { Match } from '../db/models/Match.js';
import { Prediction, type IPrediction } from '../db/models/Prediction.js';
import { getRunsBucket, type RunsBucket } from '../utils/cricket.js';

const BUCKET_ORDER: readonly RunsBucket[] = ['0-5', '6-10', '11+'];

export function calculatePredictionPoints(
  predicted: RunsBucket,
  actual: RunsBucket
): number {
  const idxPred = BUCKET_ORDER.indexOf(predicted);
  const idxActual = BUCKET_ORDER.indexOf(actual);
  if (idxPred === -1 || idxActual === -1) return 0;

  const diff = Math.abs(idxPred - idxActual);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export class PredictionError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
  }
}

export async function createPrediction(params: {
  matchId: string;
  userId: string;
  userName: string;
  innings: number;
  over: number;
  bucket: RunsBucket;
}): Promise<IPrediction> {
  const { matchId, userId, userName, innings, over, bucket } = params;

  const match = await Match.findById(matchId).lean();
  if (!match) {
    throw new PredictionError(404, 'Match not found');
  }

  if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
    throw new PredictionError(400, 'innings must be 1 or 2');
  }

  if (!Number.isInteger(over) || over < 1 || over > match.oversLimit) {
    throw new PredictionError(400, `over must be an integer between 1 and ${match.oversLimit}`);
  }

  if (!BUCKET_ORDER.includes(bucket)) {
    throw new PredictionError(400, 'bucket must be "0-5", "6-10", or "11+"');
  }

  if (match.status === 'completed') {
    throw new PredictionError(409, 'Match cycle has completed; wait for next cycle');
  }

  if (innings < match.currentInnings) {
    throw new PredictionError(409, 'Prediction locked: innings already finished');
  }

  const overAlreadyStarted = await Ball.exists({
    matchId,
    cycle: match.cycle,
    innings,
    over,
  });

  if (overAlreadyStarted) {
    throw new PredictionError(409, `Prediction locked: over ${over} has already started`);
  }

  if (innings === match.currentInnings && match.currentScore.legalBalls > (over - 1) * 6) {
    throw new PredictionError(409, `Prediction locked: over ${over} has already started`);
  }

  try {
    return await Prediction.create({
      matchId,
      cycle: match.cycle,
      userId,
      userName,
      innings,
      over,
      bucket,
    });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      throw new PredictionError(409, 'You already submitted a prediction for this over');
    }
    throw err;
  }
}

export async function scoreOverPredictions(params: {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
}): Promise<{
  scoredCount: number;
  actualRuns: number;
  actualBucket: RunsBucket;
}> {
  const { matchId, cycle, innings, over } = params;

  const ballsInOver = await Ball.find({ matchId, cycle, innings, over })
    .select('runs')
    .lean();

  const actualRuns = ballsInOver.reduce((sum, b) => sum + (b.runs ?? 0), 0);
  const actualBucket = getRunsBucket(actualRuns);

  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    scored: false,
  });

  if (pending.length === 0) {
    return { scoredCount: 0, actualRuns, actualBucket };
  }

  for (const pred of pending) {
    pred.points = calculatePredictionPoints(pred.bucket, actualBucket);
    pred.actualRuns = actualRuns;
    pred.actualBucket = actualBucket;
    pred.scored = true;
    await pred.save();
  }

  return { scoredCount: pending.length, actualRuns, actualBucket };
}

export async function getMatchLeaderboard(matchId: string) {
  const rows = await Prediction.aggregate<{
    _id: string;
    userName: string;
    points: number;
    totalPredictions: number;
    scoredPredictions: number;
    exactHits: number;
  }>([
    { $match: { matchId } },
    {
      $group: {
        _id: '$userId',
        userName: { $last: '$userName' },
        points: { $sum: '$points' },
        totalPredictions: { $sum: 1 },
        scoredPredictions: { $sum: { $cond: ['$scored', 1, 0] } },
        exactHits: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
      },
    },
    { $sort: { points: -1, exactHits: -1, userName: 1 } },
    { $limit: 50 },
  ]);

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row._id,
    name: row.userName,
    points: row.points,
    totalPredictions: row.totalPredictions,
    scoredPredictions: row.scoredPredictions,
    exactHits: row.exactHits,
  }));
}
