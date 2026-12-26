import { Router } from 'express';
import { Ball } from '../db/models/Ball.js';
import { Match } from '../db/models/Match.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { computeMatchFacts } from '../services/ai.service.js';
import type { SimulatedBallOverride } from '../services/cricket.service.js';
import { emitNextBall } from '../services/simulator.service.js';
import type { ExtraType } from '../utils/cricket.js';

export const matchesRouter = Router();

const VALID_EXTRA_TYPES: ReadonlySet<string> = new Set([
  'none',
  'wide',
  'no_ball',
  'bye',
  'leg_bye',
]);

matchesRouter.get('/', async (_req, res) => {
  const matches = await Match.find().sort({ _id: 1 }).lean();
  res.json({ matches });
});

matchesRouter.get('/:id', async (req, res) => {
  const matchId = String(req.params.id);
  const match = await Match.findById(matchId).lean();
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  res.json({ match });
});

matchesRouter.get('/:id/scorecard', async (req, res) => {
  const matchId = String(req.params.id);
  const scorecard = await computeMatchFacts(matchId);
  if (!scorecard) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  res.json({ scorecard });
});

matchesRouter.get('/:id/balls', async (req, res) => {
  const matchId = String(req.params.id);
  const rawSince = req.query.since;
  const since = rawSince === undefined ? 0 : Number(rawSince);

  if (!Number.isInteger(since) || since < 0) {
    res.status(400).json({ error: 'Query parameter "since" must be a non-negative integer' });
    return;
  }

  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const balls = await Ball.find({ matchId, seq: { $gt: since } })
    .sort({ seq: 1 })
    .lean();

  res.json({ balls });
});

matchesRouter.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  const matchId = String(req.params.id);
  const match = await Match.findById(matchId);
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const action = typeof req.body?.action === 'string' ? req.body.action : 'step';
  if (action === 'pause') {
    match.paused = true;
    await match.save();
    res.json({ status: 'paused', match });
    return;
  }
  if (action === 'resume') {
    match.paused = false;
    await match.save();
    res.json({ status: 'resumed', match });
    return;
  }

  const override: SimulatedBallOverride = {};
  if (typeof req.body?.batterRuns === 'number') {
    override.batterRuns = req.body.batterRuns;
  }
  if (typeof req.body?.extras === 'number') {
    override.extras = req.body.extras;
  }
  if (typeof req.body?.extraType === 'string') {
    if (!VALID_EXTRA_TYPES.has(req.body.extraType)) {
      res.status(400).json({ error: 'Invalid extraType' });
      return;
    }
    override.extraType = req.body.extraType as ExtraType;
  }
  if (typeof req.body?.isWicket === 'boolean') {
    override.isWicket = req.body.isWicket;
  }
  if (typeof req.body?.wicketType === 'string') {
    override.wicketType = req.body.wicketType;
  }

  const result = await emitNextBall(matchId, override);
  res.status(201).json({ ball: result.ball, match: result.match });
});
