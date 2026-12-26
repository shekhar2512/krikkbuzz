import dotenv from 'dotenv';

dotenv.config();

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  PORT: Number(process.env.PORT) || 4000,
  MONGODB_URI: requireEnv('MONGODB_URI'),
  JWT_SECRET: requireEnv('JWT_SECRET'),
  GEMINI_API_KEY: process.env.GEMINI_API_KEY?.trim() || '',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'admin@krikbuzz.live',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD?.trim() || 'Admin@12345',
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN?.trim() || 'http://localhost:3000',
  REDIS_URL: process.env.REDIS_URL?.trim() || '',
  ENABLE_SIMULATOR: process.env.ENABLE_SIMULATOR?.trim() !== 'false',
};