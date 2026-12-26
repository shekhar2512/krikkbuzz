import { Router } from 'express';
import { Match } from '../db/models/Match.js';
import { Prediction } from '../db/models/Prediction.js';
import { requireAuth } from '../middleware/auth.js';
import {
  createPrediction,
  getMatchLeaderboard,
  PredictionError,
} from '../services/prediction.service.js';
import type { RunsBucket } from '../utils/cricket.js';

export const predictionsRouter = Router({ mergeParams: true });

predictionsRouter.post('/:id/predictions', requireAuth, async (req, res) => {
  const matchId = String(req.params.id);
  const innings = Number(req.body?.innings);
  const over = Number(req.body?.over);
  const bucket = String(req.body?.bucket ?? '') as RunsBucket;

  try {
    const prediction = await createPrediction({
      matchId,
      userId: req.user!.id,
      userName: req.user!.name,
      innings,
      over,
      bucket,
    });
    res.status(201).json({ prediction });
  } catch (err) {
    if (err instanceof PredictionError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    throw err;
  }
});

predictionsRouter.get('/:id/predictions/me', requireAuth, async (req, res) => {
  const matchId = String(req.params.id);
  const match = await Match.findById(matchId).select('cycle').lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const predictions = await Prediction.find({
    matchId,
    cycle: match.cycle,
    userId: req.user!.id,
  })
    .sort({ innings: 1, over: 1 })
    .lean();

  res.json({ predictions });
});

predictionsRouter.get('/:id/leaderboard', async (req, res) => {
  const matchId = String(req.params.id);
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const leaderboard = await getMatchLeaderboard(matchId);
  res.json({ leaderboard });
});
