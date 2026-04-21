export interface UserRequestStats {
  totalRequests: number;
  lastRequestAt: string; // ISO-8601
}

/**
 * In-memory store that tracks cumulative per-user request statistics.
 * Separated from the rate limiter so each concern is independently testable.
 */
export class RequestStore {
  private readonly store: Map<string, UserRequestStats> = new Map();

  /** Record a successful request for `userId`. */
  record(userId: string): void {
    const existing = this.store.get(userId);
    if (existing) {
      existing.totalRequests += 1;
      existing.lastRequestAt = new Date().toISOString();
    } else {
      this.store.set(userId, {
        totalRequests: 1,
        lastRequestAt: new Date().toISOString(),
      });
    }
  }

  /** Return per-user cumulative stats. */
  getStats(): Record<string, UserRequestStats> {
    const result: Record<string, UserRequestStats> = {};
    for (const [userId, stats] of this.store.entries()) {
      result[userId] = { ...stats };
    }
    return result;
  }

  /** Reset all data (useful for tests). */
  reset(): void {
    this.store.clear();
  }
}
