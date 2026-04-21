import { RateLimiter } from '../src/rate-limiter';

describe('RateLimiter', () => {
  let limiter: RateLimiter;

  beforeEach(() => {
    jest.useRealTimers();
    limiter = new RateLimiter(5, 60_000); // 5 req / 60 s
  });

  it('allows up to maxRequests within the window', () => {
    for (let i = 1; i <= 5; i++) {
      const result = limiter.isAllowed('user1');
      expect(result.allowed).toBe(true);
      expect(result.currentCount).toBe(i);
    }
  });

  it('blocks the request that exceeds the limit', () => {
    for (let i = 0; i < 5; i++) {
      limiter.isAllowed('user1');
    }
    const result = limiter.isAllowed('user1');
    expect(result.allowed).toBe(false);
    expect(result.retryAfterMs).toBeGreaterThan(0);
    expect(result.currentCount).toBe(5);
  });

  it('tracks users independently', () => {
    for (let i = 0; i < 5; i++) {
      limiter.isAllowed('user1');
    }
    // user1 is blocked
    expect(limiter.isAllowed('user1').allowed).toBe(false);
    // user2 is unaffected
    expect(limiter.isAllowed('user2').allowed).toBe(true);
  });

  it('allows requests again after the window expires', () => {
    jest.useFakeTimers();

    for (let i = 0; i < 5; i++) {
      limiter.isAllowed('user1');
    }
    expect(limiter.isAllowed('user1').allowed).toBe(false);

    // Advance time past the window
    jest.advanceTimersByTime(60_001);

    const result = limiter.isAllowed('user1');
    expect(result.allowed).toBe(true);
    expect(result.currentCount).toBe(1);
  });

  it('returns correct retryAfterMs', () => {
    jest.useFakeTimers();

    for (let i = 0; i < 5; i++) {
      limiter.isAllowed('user1');
      jest.advanceTimersByTime(1_000); // 1 s between requests
    }

    // 5 seconds have passed since the first request
    const result = limiter.isAllowed('user1');
    expect(result.allowed).toBe(false);
    // The oldest timestamp is ~5 s old; it expires at 60 s, so retryAfter ≈ 55 s
    expect(result.retryAfterMs).toBeGreaterThanOrEqual(54_000);
    expect(result.retryAfterMs).toBeLessThanOrEqual(56_000);
  });

  describe('getStats()', () => {
    it('returns per-user window stats', () => {
      limiter.isAllowed('a');
      limiter.isAllowed('a');
      limiter.isAllowed('b');

      const stats = limiter.getStats();
      expect(stats['a'].windowRequests).toBe(2);
      expect(stats['b'].windowRequests).toBe(1);
    });

    it('prunes expired entries on read', () => {
      jest.useFakeTimers();

      limiter.isAllowed('a');
      jest.advanceTimersByTime(60_001);

      const stats = limiter.getStats();
      expect(stats['a'].windowRequests).toBe(0);
    });
  });

  it('reset() clears all data', () => {
    limiter.isAllowed('a');
    limiter.reset();
    expect(limiter.getStats()).toEqual({});
  });
});
