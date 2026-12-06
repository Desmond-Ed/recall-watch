import request from 'supertest';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';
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

  it('returns 503 degraded when the database check exceeds healthCheckTimeoutMs', async () => {
    const app = createApp({
      logger,
      db,
      healthCheckTimeoutMs: 30,
      checkDatabase: () => new Promise(() => {}),
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'degraded', database: 'down' });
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

describe('security headers', () => {
  it('sets helmet headers on responses', async () => {
    const app = createApp({ logger, db });

    const res = await request(app).get('/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });
});

describe('request id', () => {
  it('sets a unique X-Request-Id header and logs it', async () => {
    const lines: string[] = [];
    const requestLogger = createLogger(
      { LOG_LEVEL: 'info' },
      {
        write(message: string) {
          lines.push(message);
        },
      },
    );
    const app = createApp({ logger: requestLogger, db });

    const first = await request(app).get('/health');
    const second = await request(app).get('/health');
    await new Promise((resolve) => setTimeout(resolve, 20));

    const firstId = first.headers['x-request-id'];
    expect(firstId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.headers['x-request-id']).not.toBe(firstId);
    expect(lines.join('\n')).toContain(firstId);
  });

  it('strips query parameters from logged request paths', async () => {
    const lines: string[] = [];
    const requestLogger = createLogger(
      { LOG_LEVEL: 'info' },
      {
        write(message: string) {
          lines.push(message);
        },
      },
    );
    const app = createApp({ logger: requestLogger, db });

    const res = await request(app).get('/recalls?drug=semaglutide');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(res.status).toBe(200);
    const logText = lines.join('\n');
    expect(logText).toContain('"/recalls"');
    expect(logText).not.toContain('semaglutide');
  });
});

describe('CORS', () => {
  it('allows an origin that is on ALLOWED_ORIGINS', async () => {
    const app = createApp({
      logger,
      db,
      allowedOrigins: ['https://app.example'],
    });

    const res = await request(app).get('/health').set('Origin', 'https://app.example');

    expect(res.headers['access-control-allow-origin']).toBe('https://app.example');
  });

  it('does not allow an origin that is not on ALLOWED_ORIGINS', async () => {
    const app = createApp({
      logger,
      db,
      allowedOrigins: ['https://app.example'],
    });

    const res = await request(app).get('/health').set('Origin', 'https://evil.example');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not allow any cross-origin request by default', async () => {
    const app = createApp({ logger, db });

    const res = await request(app).get('/health').set('Origin', 'https://app.example');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers a preflight request from an allowed origin', async () => {
    const app = createApp({
      logger,
      db,
      allowedOrigins: ['https://app.example'],
    });

    const res = await request(app)
      .options('/watchlist')
      .set('Origin', 'https://app.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://app.example');
  });
});

describe('body size limit', () => {
  it('returns 413 with the standard error shape when the JSON body is too large', async () => {
    const app = createApp({ logger, db, jsonBodyLimit: '1kb' });

    const res = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', 'client-123')
      .send({ drugTerm: 'x'.repeat(2_000) });

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
    });
  });
});

describe('write rate limit', () => {
  it('returns 429 after the limit, per client id, and leaves reads alone', async () => {
    const app = createApp({
      logger,
      db,
      writeRateLimit: { windowMs: 60_000, max: 2 },
    });

    const remove = (clientId: string) =>
      request(app).delete('/watchlist/semaglutide').set('X-Client-Id', clientId);

    expect((await remove('client-123')).status).toBe(204);
    expect((await remove('client-123')).status).toBe(204);
    const limited = await remove('client-123');
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      error: { code: 'RATE_LIMITED', message: 'Too many write requests. Try again later.' },
    });

    expect((await remove('client-456')).status).toBe(204);

    const read = await request(app).get('/watchlist').set('X-Client-Id', 'client-123');
    expect(read.status).toBe(200);
  });

  it('rate limits writes per IP even when X-Client-Id rotates', async () => {
    const app = createApp({
      logger,
      db,
      writeRateLimit: { windowMs: 60_000, max: 100 },
      writeIpRateLimit: { windowMs: 60_000, max: 2 },
    });

    const removeWith = (clientId: string) =>
      request(app).delete('/watchlist/semaglutide').set('X-Client-Id', clientId);

    expect((await removeWith('client-11111111')).status).toBe(204);
    expect((await removeWith('client-22222222')).status).toBe(204);
    const limited = await removeWith('client-33333333');
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      error: { code: 'RATE_LIMITED', message: 'Too many write requests. Try again later.' },
    });
  });
});

describe('read rate limit', () => {
  it('returns 429 on read routes after the IP limit and keeps /health exempt', async () => {
    const app = createApp({
      logger,
      db,
      readRateLimit: { windowMs: 60_000, max: 2 },
    });

    expect((await request(app).get('/recalls')).status).toBe(200);
    expect((await request(app).get('/sync/status')).status).toBe(200);

    const limited = await request(app).get('/watchlist').set('X-Client-Id', 'client-123');
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' },
    });

    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
  });
});

describe('secret redaction', () => {
  it('keeps DATABASE_URL and OPENFDA_API_KEY out of logs and responses', async () => {
    const databaseUrl = 'postgresql://user:db-secret-password@db.example:5432/app';
    const apiKey = 'openfda-key-secret';
    const lines: string[] = [];
    const secretLogger = createLogger(
      { LOG_LEVEL: 'info', DATABASE_URL: databaseUrl, OPENFDA_API_KEY: apiKey },
      {
        write(message: string) {
          lines.push(message);
        },
      },
    );
    const app = createApp({
      logger: secretLogger,
      db,
      checkDatabase: async () => {
        throw new Error(`database failed at ${databaseUrl} with key ${apiKey}`);
      },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    const responseText = JSON.stringify(res.body);
    expect(responseText).not.toContain(databaseUrl);
    expect(responseText).not.toContain('db-secret-password');
    expect(responseText).not.toContain(apiKey);

    const logText = lines.join('\n');
    expect(logText).not.toContain(databaseUrl);
    expect(logText).not.toContain('db-secret-password');
    expect(logText).not.toContain(apiKey);
    expect(logText).toContain('[redacted]');
  });
});
