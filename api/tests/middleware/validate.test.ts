import express from 'express';
import request from 'supertest';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createErrorHandler } from '../../src/middleware/errorHandler.js';
import {
  getValidatedParams,
  getValidatedQuery,
  validateParams,
  validateQuery,
} from '../../src/middleware/validate.js';
import {
  recallListQuerySchema,
  recallNumberParamsSchema,
  type RecallListQuery,
  type RecallNumberParams,
} from '../../src/recalls/schemas.js';

function buildApp() {
  const app = express();

  app.get('/search', validateQuery(recallListQuerySchema), (_req, res) => {
    res.json({ query: getValidatedQuery<RecallListQuery>(res) });
  });

  app.get('/items/:recallNumber', validateParams(recallNumberParamsSchema), (_req, res) => {
    res.json({ params: getValidatedParams<RecallNumberParams>(res) });
  });

  app.use(createErrorHandler(pino({ level: 'silent' })));
  return app;
}

describe('validateQuery', () => {
  it('applies defaults and parses numbers for a valid query', async () => {
    const res = await request(buildApp()).get('/search');

    expect(res.status).toBe(200);
    expect(res.body.query).toEqual({ page: 1, pageSize: 20 });
  });

  it('treats blank optional values as absent', async () => {
    const res = await request(buildApp()).get('/search?drug=&page=&pageSize=');

    expect(res.status).toBe(200);
    expect(res.body.query).toEqual({ page: 1, pageSize: 20 });
  });

  it('returns the standard 400 error shape for a pageSize over the maximum', async () => {
    const res = await request(buildApp()).get('/search?pageSize=101');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: expect.stringContaining('pageSize'),
      },
    });
  });

  it('rejects an invalid calendar date for since', async () => {
    const res = await request(buildApp()).get('/search?since=2026-02-31');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('since');
  });
});

describe('validateParams', () => {
  it('passes validated params to the handler', async () => {
    const res = await request(buildApp()).get('/items/D-321-2016');

    expect(res.status).toBe(200);
    expect(res.body.params).toEqual({ recallNumber: 'D-321-2016' });
  });

  it('rejects a parameter over the maximum length', async () => {
    const res = await request(buildApp()).get(`/items/${'x'.repeat(201)}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
