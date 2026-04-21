import request from 'supertest';
import { createApp } from '../src/app';
import { RateLimiter } from '../src/rate-limiter';
import { RequestStore } from '../src/request-store';

describe('API Routes', () => {
  let app: ReturnType<typeof createApp>['app'];
  let rateLimiter: RateLimiter;
  let requestStore: RequestStore;

  beforeEach(() => {
    rateLimiter = new RateLimiter(5, 60_000);
    requestStore = new RequestStore();
    ({ app } = createApp(rateLimiter, requestStore));
  });

  // ── POST /request ──────────────────────────────────────────────────────

  describe('POST /request', () => {
    const validBody = { user_id: 'u1', payload: { data: 'hello' } };

    it('returns 200 for a valid request', async () => {
      const res = await request(app).post('/request').send(validBody);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('accepted');
      expect(res.body.user_id).toBe('u1');
      expect(res.body.requestsInWindow).toBe(1);
    });

    it('returns 400 when user_id is missing', async () => {
      const res = await request(app)
        .post('/request')
        .send({ payload: 'hi' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Bad Request');
    });

    it('returns 400 when payload is missing', async () => {
      const res = await request(app)
        .post('/request')
        .send({ user_id: 'u1' });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/payload/i);
    });

    it('returns 429 after exceeding rate limit', async () => {
      for (let i = 0; i < 5; i++) {
        await request(app).post('/request').send(validBody);
      }

      const res = await request(app).post('/request').send(validBody);
      expect(res.status).toBe(429);
      expect(res.body.error).toBe('Too Many Requests');
      expect(res.headers['retry-after']).toBeDefined();
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('allows requests from different users independently', async () => {
      for (let i = 0; i < 5; i++) {
        await request(app).post('/request').send(validBody);
      }
      // u1 is blocked
      const blocked = await request(app).post('/request').send(validBody);
      expect(blocked.status).toBe(429);

      // u2 is fine
      const ok = await request(app)
        .post('/request')
        .send({ user_id: 'u2', payload: 'hi' });
      expect(ok.status).toBe(200);
    });

    it('handles concurrent requests correctly', async () => {
      // Fire 7 requests in parallel for the same user
      const results = await Promise.all(
        Array.from({ length: 7 }, () =>
          request(app).post('/request').send(validBody),
        ),
      );

      const accepted = results.filter((r) => r.status === 200);
      const rejected = results.filter((r) => r.status === 429);

      expect(accepted.length).toBe(5);
      expect(rejected.length).toBe(2);
    });
  });

  // ── GET /stats ─────────────────────────────────────────────────────────

  describe('GET /stats', () => {
    it('returns empty object when no requests have been made', async () => {
      const res = await request(app).get('/stats');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({});
    });

    it('returns correct per-user stats', async () => {
      await request(app)
        .post('/request')
        .send({ user_id: 'a', payload: 1 });
      await request(app)
        .post('/request')
        .send({ user_id: 'a', payload: 2 });
      await request(app)
        .post('/request')
        .send({ user_id: 'b', payload: 3 });

      const res = await request(app).get('/stats');
      expect(res.status).toBe(200);
      expect(res.body['a'].totalRequests).toBe(2);
      expect(res.body['a'].windowRequests).toBe(2);
      expect(res.body['b'].totalRequests).toBe(1);
    });
  });
});
