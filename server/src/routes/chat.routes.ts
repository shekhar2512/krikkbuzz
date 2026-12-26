import { Router } from 'express';
import { ChatMessage } from '../db/models/ChatMessage.js';
import { Match } from '../db/models/Match.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { moderateChatMessage } from '../services/ai.service.js';
import { broadcastMatchEvent } from '../services/wsHub.js';

export const chatRouter = Router({ mergeParams: true });

// M5: 5 messages per 10 seconds per user
const chatRateLimiter = createRateLimiter({ windowMs: 10_000, max: 5 });

chatRouter.get('/:id/chat', async (req, res) => {
  const matchId = String(req.params.id);
  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const recent = await ChatMessage.find({ matchId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json({ messages: recent.reverse() });
});

chatRouter.post('/:id/chat', requireAuth, chatRateLimiter, async (req, res) => {
  const matchId = String(req.params.id);
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';

  if (!text) {
    res.status(400).json({ error: 'Message text is required' });
    return;
  }
  if (text.length > 500) {
    res.status(400).json({ error: 'Message must be 500 characters or fewer' });
    return;
  }

  const matchExists = await Match.exists({ _id: matchId });
  if (!matchExists) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const moderation = await moderateChatMessage(text);
  if (!moderation.allowed) {
    res.status(422).json({
      error: 'Message blocked by AI moderation',
      reason: moderation.reason,
    });
    return;
  }

  const message = await ChatMessage.create({
    matchId,
    userId: req.user!.id,
    userName: req.user!.name,
    text,
  });

  broadcastMatchEvent(matchId, {
    type: 'chat',
    message: {
      _id: message._id,
      matchId: message.matchId,
      userId: message.userId,
      userName: message.userName,
      text: message.text,
      createdAt: message.createdAt,
    },
  });

  res.status(201).json({ message });
});
