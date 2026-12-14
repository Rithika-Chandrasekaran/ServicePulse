/**
 * Minimal in-memory fixed-window rate limiter (no external dependency).
 *
 * Suitable for this single-instance assessment deployment. For horizontal
 * scaling, replace with a shared store (e.g. Redis) — the interface is the
 * same: `rateLimit({ windowMs, max, message })` returns Express middleware.
 */

export const createRateLimiter = ({ windowMs = 60_000, max = 60, message = 'Too many requests. Please slow down and try again later.' } = {}) => {
  const hits = new Map(); // key -> { count, windowStart }

  const sweep = () => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (now - entry.windowStart >= windowMs) hits.delete(key);
    }
  };

  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();

    let entry = hits.get(key);
    if (!entry || now - entry.windowStart >= windowMs) {
      entry = { count: 0, windowStart: now };
      hits.set(key, entry);
      if (hits.size > 10000) sweep(); // opportunistic cleanup, bounded memory
    }

    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      return res.status(429).json({ success: false, message });
    }
    next();
  };
};

export default createRateLimiter;
