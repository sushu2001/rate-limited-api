# Rate-Limited API Service

A production-considerate, in-memory rate-limited REST API built with **Express** and **TypeScript**.

---

## Features

- `POST /request` — accepts `{ user_id, payload }`, enforces per-user rate limits.
- `GET /stats` — returns per-user request statistics.
- Sliding-window-log rate limiting: **5 requests per user per 60-second window**.
- Concurrency-safe under Node.js's single-threaded event loop.
- Fully tested with Jest and Supertest.

---

## Getting Started

### Prerequisites

- **Node.js** ≥ 18
- **npm** ≥ 9

### Install

```bash
npm install
```

### Run (development)

```bash
npm run dev
```

Server starts on `http://localhost:3000` (override with `PORT` env var).

### Build & run (production)

```bash
npm run build
npm start
```

### Run tests

```bash
npm test
```

---

## API Reference

### `POST /request`

**Request body:**

```json
{
  "user_id": "alice",
  "payload": { "action": "click", "page": "/home" }
}
```

**200 OK** — request accepted:

```json
{
  "status": "accepted",
  "user_id": "alice",
  "requestsInWindow": 3
}
```

**400 Bad Request** — missing/invalid `user_id` or `payload`:

```json
{
  "error": "Bad Request",
  "message": "Missing or invalid \"user_id\" (must be a non-empty string)."
}
```

**429 Too Many Requests** — rate limit exceeded (includes `Retry-After` header):

```json
{
  "error": "Too Many Requests",
  "message": "Rate limit exceeded for user \"alice\". Max 5 requests per minute.",
  "retryAfterMs": 42000
}
```

### `GET /stats`

**200 OK:**

```json
{
  "alice": {
    "totalRequests": 12,
    "windowRequests": 3,
    "lastRequestAt": "2026-04-21T10:00:00.000Z"
  },
  "bob": {
    "totalRequests": 5,
    "windowRequests": 1,
    "lastRequestAt": "2026-04-21T09:59:30.000Z"
  }
}
```

---

## Design Decisions

### 1. Sliding Window Log Algorithm

Instead of a fixed-window counter (which allows bursts at window boundaries) or a token bucket (more complex), the rate limiter uses a **sliding window log**:

- Each user has an array of request timestamps.
- On each request, expired timestamps (> 60 s old) are pruned, then the count is checked against the limit.
- This provides accurate, smooth rate limiting with no boundary burst issues.

### 2. Concurrency Safety Without Locks

Node.js executes JavaScript on a **single thread**. The rate-limit check-and-record in `RateLimiter.isAllowed()` runs as a single synchronous block — there is no `await` between reading the count and writing the new timestamp. This means even when many concurrent HTTP requests arrive in parallel, each `isAllowed()` call runs to completion before the next one begins. No mutex or lock is needed.

### 3. Separation of Concerns

- **`RateLimiter`** — owns only the sliding window logic and per-window stats.
- **`RequestStore`** — owns cumulative per-user counters and metadata.
- **`routes.ts`** — thin HTTP layer that orchestrates the two.
- **`app.ts`** — Express wiring, accepts injected dependencies (for testability).

This makes each component independently testable and replaceable.

### 4. Dependency Injection for Testing

`createApp()` accepts optional `RateLimiter` and `RequestStore` instances. Tests inject fresh instances per test case, ensuring isolation without global state leaking between tests.

### 5. `Retry-After` Header

When a 429 is returned, the response includes a standard `Retry-After` header (in seconds) so well-behaved clients can back off correctly.

---

## What I Would Improve With More Time

| Area | Improvement |
|---|---|
| **Persistence** | Replace in-memory storage with Redis. Use Redis sorted sets for the sliding window — this also enables multi-instance deployments. |
| **Clustering** | The current in-memory approach breaks under `cluster` mode or multiple server instances. A shared store (Redis) solves this. |
| **Memory management** | Add a periodic cleanup interval to evict data for users who haven't made requests recently, preventing unbounded memory growth. |
| **Configuration** | Externalize rate-limit parameters (max requests, window size) via environment variables or a config file; support per-user or per-tier limits. |
| **Input validation** | Use a schema validation library (e.g., Zod) for request body validation with rich error messages. |
| **Observability** | Add structured logging (e.g., pino), request IDs, and metrics (Prometheus counters for accepted/rejected requests). |
| **Authentication** | Add API key or JWT-based auth so `user_id` is derived from the token rather than trusted from the request body. |
| **Graceful shutdown** | Handle `SIGTERM`/`SIGINT` to drain in-flight requests before exiting. |
| **Docker** | Add a `Dockerfile` and `docker-compose.yml` for containerized deployment. |
| **CI/CD** | Add GitHub Actions workflow for lint, test, and build on every PR. |
| **Load testing** | Add k6 or Artillery scripts to validate rate-limiting accuracy under sustained load. |

---

## Project Structure

```
src/
  app.ts             # Express app factory (dependency injection)
  server.ts          # Entry point — starts the HTTP server
  rate-limiter.ts    # Sliding-window-log rate limiter
  request-store.ts   # Per-user cumulative request stats
  routes.ts          # Express router (POST /request, GET /stats)
tests/
  rate-limiter.test.ts   # Unit tests for RateLimiter
  routes.test.ts         # Integration tests for API routes
```

---

## License

ISC
