import { Router } from 'express';
import { User } from '../db/models/User.js';
import { requireAuth } from '../middleware/auth.js';
import {
  comparePassword,
  hashPassword,
  signToken,
  toPublicUser,
} from '../services/auth.service.js';

export const authRouter = Router();

authRouter.post('/signup', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Valid email is required' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters' });
    return;
  }
  if (!name) {
    res.status(400).json({ error: 'Name is required' });
    return;
  }

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    res.status(409).json({ error: 'Email already registered' });
    return;
  }

  const passwordHash = await hashPassword(password);
  const created = await User.create({
    name,
    email,
    passwordHash,
    role: 'fan', // Always enforce fan on public signup
  });

  const user = toPublicUser(created);
  const token = signToken(user);
  res.status(201).json({ token, user });
});

authRouter.post('/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const userDoc = await User.findOne({ email });
  if (!userDoc) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const ok = await comparePassword(password, userDoc.passwordHash);
  if (!ok) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const user = toPublicUser(userDoc);
  const token = signToken(user);
  res.json({ token, user });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});