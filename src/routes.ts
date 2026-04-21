import { Router, Request, Response } from 'express';
import { RateLimiter } from './rate-limiter';
import { RequestStore } from './request-store';

export function createRouter(
  rateLimiter: RateLimiter,
  requestStore: RequestStore,
): Router {
  const router = Router();

  /**
   * POST /request
   * Body: { user_id: string, payload: any }
   */
  router.post('/request', (req: Request, res: Response) => {
    const { user_id, payload } = req.body ?? {};

    // --- Input validation ---------------------------------------------------
    if (!user_id || typeof user_id !== 'string') {
      res.status(400).json({
        error: 'Bad Request',
        message: 'Missing or invalid "user_id" (must be a non-empty string).',
      });
      return;
    }

    if (payload === undefined || payload === null) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'Missing "payload".',
      });
      return;
    }

    // --- Rate-limit check (synchronous — atomic in Node's event loop) -------
    const result = rateLimiter.isAllowed(user_id);

    if (!result.allowed) {
      const retryAfterSec = Math.ceil((result.retryAfterMs ?? 0) / 1000);
      res.set('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Too Many Requests',
        message: `Rate limit exceeded for user "${user_id}". Max 5 requests per minute.`,
        retryAfterMs: result.retryAfterMs,
      });
      return;
    }

    // --- Record the request -------------------------------------------------
    requestStore.record(user_id);

    res.status(200).json({
      status: 'accepted',
      user_id,
      requestsInWindow: result.currentCount,
    });
  });

  /**
   * GET /stats
   * Returns merged per-user stats (rate-limiter window + cumulative store).
   */
  router.get('/stats', (_req: Request, res: Response) => {
    const rateStats = rateLimiter.getStats();
    const storeStats = requestStore.getStats();

    // Merge both stat sources keyed by user_id
    const allUserIds = new Set([
      ...Object.keys(rateStats),
      ...Object.keys(storeStats),
    ]);

    const merged: Record<
      string,
      {
        totalRequests: number;
        windowRequests: number;
        lastRequestAt: string | null;
      }
    > = {};

    for (const uid of allUserIds) {
      merged[uid] = {
        totalRequests: storeStats[uid]?.totalRequests ?? 0,
        windowRequests: rateStats[uid]?.windowRequests ?? 0,
        lastRequestAt: storeStats[uid]?.lastRequestAt ?? null,
      };
    }

    res.status(200).json(merged);
  });

  return router;
}
