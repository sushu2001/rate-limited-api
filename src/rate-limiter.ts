export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs?: number;
  currentCount: number;
}

export interface UserRateStats {
  windowRequests: number;
  oldestTimestamp: number | null;
}

/**
 * Sliding-window-log rate limiter.
 *
 * Stores an array of request timestamps per user. On each call to `isAllowed`,
 * expired entries (older than `windowMs`) are pruned, then the count is checked
 * against `maxRequests`. If under the limit the new timestamp is appended
 * atomically in the same synchronous tick — Node's single-threaded event loop
 * guarantees no interleaving between concurrent async handlers, so no mutex is
 * needed.
 */
export class RateLimiter {
  private readonly windows: Map<string, number[]> = new Map();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 5, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  /**
   * Check whether `userId` is allowed to make a request right now.
   * If allowed, the request is recorded atomically (same sync tick).
   */
  isAllowed(userId: string): RateLimitResult {
    const now = Date.now();
    const cutoff = now - this.windowMs;

    let timestamps = this.windows.get(userId);
    if (!timestamps) {
      timestamps = [];
      this.windows.set(userId, timestamps);
    }

    // Prune expired entries
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }

    if (timestamps.length >= this.maxRequests) {
      // Earliest timestamp still in window → how long until it expires
      const retryAfterMs = timestamps[0] - cutoff;
      return { allowed: false, retryAfterMs, currentCount: timestamps.length };
    }

    // Record this request in the same synchronous tick
    timestamps.push(now);
    return { allowed: true, currentCount: timestamps.length };
  }

  /** Return per-user stats for the current sliding window. */
  getStats(): Record<string, UserRateStats> {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const stats: Record<string, UserRateStats> = {};

    for (const [userId, timestamps] of this.windows.entries()) {
      // Prune while reading
      while (timestamps.length > 0 && timestamps[0] <= cutoff) {
        timestamps.shift();
      }
      stats[userId] = {
        windowRequests: timestamps.length,
        oldestTimestamp: timestamps.length > 0 ? timestamps[0] : null,
      };
    }

    return stats;
  }

  /** Reset all data (useful for tests). */
  reset(): void {
    this.windows.clear();
  }
}
