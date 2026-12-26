import type { NextFunction, Request, Response } from 'express';
import { User } from '../db/models/User.js';
import { verifyToken, type AuthUserPayload } from '../services/auth.service.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing token' });
    return;
  }

  try {
    const payload = verifyToken(token);
    // Server-side DB check so role/user validity is always enforced on the server
    const dbUser = await User.findById(payload.id).select('email name role').lean();
    if (!dbUser) {
      res.status(401).json({ error: 'User no longer exists' });
      return;
    }

    req.user = {
      id: String(dbUser._id),
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}