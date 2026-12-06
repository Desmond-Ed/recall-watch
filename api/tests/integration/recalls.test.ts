import request from 'supertest';
import { pino } from 'pino';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { upsertRecalls } from '../../src/recalls/repository.js';
import {
  createTestPool,
  fixtureRows,
  migrateTestDatabaseUp,
  resetTestDatabase,
} from './helpers.js';

let pool: pg.Pool;
let app: ReturnType<typeof createApp>;

const logger = pino({ level: 'silent' });

async function seed(): Promise<void> {
  await upsertRecalls(pool, fixtureRows());
}

beforeAll(async () => {
  pool = createTestPool();
  await resetTestDatabase(pool);
  await migrateTestDatabaseUp();
  app = createApp({ logger, db: pool });
});

beforeEach(async () => {
  await pool.query('TRUNCATE recall_changes, watchlist, sync_runs, recalls RESTART IDENTITY');
  await seed();
});

afterAll(async () => {
  await pool.end();
});

describe('GET /recalls', () => {
  it('lists recalls newest report date first with pagination metadata', async () => {
    const res = await request(app).get('/recalls');

    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 20, total: 5, totalPages: 1 });
    expect(res.body.data).toHaveLength(5);
    expect(res.body.data.map((item: { recallNumber: string }) => item.recallNumber)).toEqual([
      'D-0145-2027',
      'D-0115-2026',
      'D-0080-2021',
      'D-1285-2020',
      'D-321-2016',
    ]);
    expect(res.body.data[0].reportDate).toBe('2026-11-11');
    expect(res.body.data[0].updatedAt).toEqual(expect.any(String));
  });

  it('filters by drug text without case sensitivity', async () => {
    const res = await request(app).get('/recalls').query({ drug: 'semaglutide' });

    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(1);
    expect(res.body.data[0].recallNumber).toBe('D-0115-2026');
  });

  it('handles a single quote inside the drug search safely', async () => {
    const rows = fixtureRows();
    const quoted = {
      ...rows[0]!,
      recallNumber: 'QUOTE-1',
      productDescription: "O'Brien topical gel",
      searchText: "o'brien topical gel",
    };
    await upsertRecalls(pool, [quoted]);

    const match = await request(app).get('/recalls').query({ drug: "O'Brien" });
    expect(match.status).toBe(200);
    expect(match.body.pagination.total).toBe(1);
    expect(match.body.data[0].recallNumber).toBe('QUOTE-1');

    const alone = await request(app).get('/recalls').query({ drug: "'" });
    expect(alone.status).toBe(200);
    expect(alone.body.pagination.total).toBe(1);
    expect(alone.body.data[0].recallNumber).toBe('QUOTE-1');
  });

  it('treats LIKE wildcards in the search term as literal characters', async () => {
    const res = await request(app).get('/recalls').query({ drug: '%' });

    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(1);
    expect(res.body.data[0].recallNumber).toBe('D-0080-2021');
  });

  it('returns an empty page instead of an error when nothing matches', async () => {
    const res = await request(app).get('/recalls').query({ drug: 'zzzz-not-a-drug' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });

  it('filters by classification and status case-insensitively', async () => {
    const byClass = await request(app).get('/recalls').query({ classification: 'class ii' });
    expect(byClass.body.pagination.total).toBe(5);

    const byStatus = await request(app).get('/recalls').query({ status: 'terminated' });
    expect(byStatus.body.pagination.total).toBe(2);
  });

  it('filters by a report date on or after since', async () => {
    const res = await request(app).get('/recalls').query({ since: '2025-01-01' });

    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(2);
    expect(res.body.data.map((item: { recallNumber: string }) => item.recallNumber)).toEqual([
      'D-0145-2027',
      'D-0115-2026',
    ]);
  });

  it('paginates with page and pageSize', async () => {
    const res = await request(app).get('/recalls').query({ page: 2, pageSize: 2 });

    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((item: { recallNumber: string }) => item.recallNumber)).toEqual([
      'D-0080-2021',
      'D-1285-2020',
    ]);
  });

  it('rejects an invalid pageSize with the standard error shape', async () => {
    const res = await request(app).get('/recalls').query({ pageSize: 101 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /recalls/:recallNumber', () => {
  it('returns the full recall for a known number', async () => {
    const res = await request(app).get('/recalls/D-321-2016');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      recallNumber: 'D-321-2016',
      classification: 'Class II',
      status: 'Terminated',
      reportDate: '2015-11-25',
    });
    expect(res.body.data.openfda).toEqual(expect.any(Object));
    expect(res.body.data.createdAt).toEqual(expect.any(String));
  });

  it('returns 404 in the standard error shape for an unknown number', async () => {
    const res = await request(app).get('/recalls/DOES-NOT-EXIST');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Recall not found' },
    });
  });
});

describe('GET /drugs/:name/summary', () => {
  it('summarises matching recalls by classification and status', async () => {
    const res = await request(app).get('/drugs/Dextroamphetamine/summary');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      drug: 'Dextroamphetamine',
      total: 1,
      earliestReportDate: '2020-06-10',
      latestReportDate: '2020-06-10',
      byClassification: [{ classification: 'Class II', count: 1 }],
      byStatus: [{ status: 'Terminated', count: 1 }],
    });
    expect(res.body.data.recentRecalls).toHaveLength(1);
    expect(res.body.data.recentRecalls[0].recallNumber).toBe('D-1285-2020');
  });

  it('returns a zero summary for an unknown drug', async () => {
    const res = await request(app).get('/drugs/zzzz-not-a-drug/summary');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      total: 0,
      earliestReportDate: null,
      latestReportDate: null,
      byClassification: [],
      byStatus: [],
      recentRecalls: [],
    });
  });
});

describe('GET /health with a real database', () => {
  it('reports the database as up', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });
});
