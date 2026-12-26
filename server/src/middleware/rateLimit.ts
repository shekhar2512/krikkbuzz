import type { NextFunction, Request, Response } from 'express';

export function createRateLimiter(options: { windowMs: number; max: number }) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.user?.id ?? req.ip ?? 'anonymous';
    const now = Date.now();
    const windowStart = now - options.windowMs;

    const recent = (hits.get(key) ?? []).filter((ts) => ts > windowStart);

    if (recent.length >= options.max) {
      const oldest = recent[0] ?? now;
      const retryAfterMs = Math.max(1, oldest + options.windowMs - now);
      res.setHeader('Retry-After', String(Math.ceil(retryAfterMs / 1000)));
      res.status(429).json({
        error: `Rate limit exceeded: max ${options.max} messages per ${Math.round(options.windowMs / 1000)} seconds`,
        retryAfterMs,
      });
      hits.set(key, recent);
      return;
    }

    recent.push(now);
    hits.set(key, recent);
    next();
  };
}
