import express from 'express';
import { createRouter } from './routes';
import { RateLimiter } from './rate-limiter';
import { RequestStore } from './request-store';

export function createApp(
  rateLimiter = new RateLimiter(),
  requestStore = new RequestStore(),
) {
  const app = express();

  app.use(express.json());

  app.use(createRouter(rateLimiter, requestStore));

  return { app, rateLimiter, requestStore };
}
