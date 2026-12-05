import request from 'supertest';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Queryable } from '../src/recalls/repository.js';

const logger = pino({ level: 'silent' });

const db = {
  query: async () => ({ rows: [], rowCount: 0 }),
} as unknown as Queryable;

describe('GET /health', () => {
  it('returns 200 with an up database, uptime and an ISO time', async () => {
    const app = createApp({ logger, db });

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      database: 'up',
      uptimeSeconds: expect.any(Number),
      time: expect.any(String),
    });
    expect(new Date(res.body.time).toISOString()).toBe(res.body.time);
  });

  it('returns 503 degraded when the database check fails', async () => {
    const app = createApp({
      logger,
      db,
      checkDatabase: async () => {
        throw new Error('database is down');
      },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'degraded',
      database: 'down',
      uptimeSeconds: expect.any(Number),
      time: expect.any(String),
    });
  });
});

describe('unknown routes', () => {
  it('return 404 with the standard error shape', async () => {
    const app = createApp({ logger, db });

    const res = await request(app).get('/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) },
    });
  });
});
