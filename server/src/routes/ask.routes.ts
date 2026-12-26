import { Router } from 'express';
import { Match } from '../db/models/Match.js';
import { answerMatchQuestion } from '../services/ai.service.js';

export const askRouter = Router({ mergeParams: true });

askRouter.post('/:id/ask', async (req, res) => {
  const matchId = String(req.params.id);
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';

  if (!question) {
    res.status(400).json({ error: 'Question is required' });
    return;
  }
  if (question.length > 500) {
    res.status(400).json({ error: 'Question must be 500 characters or fewer' });
    return;
  }

  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const answer = await answerMatchQuestion(matchId, question);
  res.json({ answer });
});
