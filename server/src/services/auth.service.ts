import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, type IUser, type UserRole } from '../db/models/User.js';

export interface AuthUserPayload {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export function toPublicUser(user: IUser): AuthUserPayload {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export function signToken(user: AuthUserPayload): string {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function verifyToken(token: string): AuthUserPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
  if (!decoded.sub || !decoded.email || !decoded.role) {
    throw new Error('Invalid token payload');
  }
  return {
    id: String(decoded.sub),
    email: String(decoded.email),
    name: String(decoded.name ?? ''),
    role: decoded.role === 'admin' ? 'admin' : 'fan',
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function seedAdminUser(): Promise<void> {
  const existing = await User.findOne({ email: env.ADMIN_EMAIL });
  if (existing) {
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      await existing.save();
    }
    return;
  }

  const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
  await User.create({
    name: 'Match Admin',
    email: env.ADMIN_EMAIL,
    passwordHash,
    role: 'admin',
  });
  console.log(`Seeded admin user: ${env.ADMIN_EMAIL}`);
}