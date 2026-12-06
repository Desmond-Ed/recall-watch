import request from 'supertest';
import { pino } from 'pino';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { upsertRecalls } from '../../src/recalls/repository.js';
import type { RecallRow } from '../../src/recalls/types.js';
import { MAX_WATCHLIST_ITEMS } from '../../src/watchlist/queries.js';
import {
  createTestPool,
  fixtureRows,
  migrateTestDatabaseUp,
  resetTestDatabase,
} from './helpers.js';

let pool: pg.Pool;
let app: ReturnType<typeof createApp>;

const logger = pino({ level: 'silent' });
const CLIENT_A = 'client-aaaaaaaa';
const CLIENT_B = 'client-bbbbbbbb';

function semaglutideRecall(recallNumber: string): RecallRow {
  return {
    ...fixtureRows()[0]!,
    recallNumber,
    searchText: 'semaglutide injection',
    brandNames: ['Ozempic'],
    genericNames: ['semaglutide'],
    status: 'Ongoing',
    classification: 'Class II',
    terminationDate: null,
  };
}

beforeAll(async () => {
  pool = createTestPool();
  await resetTestDatabase(pool);
  await migrateTestDatabaseUp();
  app = createApp({ logger, db: pool });
});

beforeEach(async () => {
  await pool.query('TRUNCATE recall_changes, watchlist, sync_runs, recalls RESTART IDENTITY');
});

afterAll(async () => {
  await pool.end();
});

describe('watch list client id', () => {
  it('rejects a request without an X-Client-Id header', async () => {
    const res = await request(app).get('/watchlist');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CLIENT_ID_REQUIRED');
  });

  it('rejects a client id that is too short', async () => {
    const res = await request(app).get('/watchlist').set('X-Client-Id', 'short');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CLIENT_ID_REQUIRED');
  });
});

describe('watch list items', () => {
  it('adds a term, normalises it and treats a repeat add as idempotent', async () => {
    const first = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: '  SemaGlutide ' });

    expect(first.status).toBe(201);
    expect(first.body.data.drugTerm).toBe('semaglutide');

    const second = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });

    expect(second.status).toBe(200);
    expect(second.body.data.drugTerm).toBe('semaglutide');

    const list = await request(app).get('/watchlist').set('X-Client-Id', CLIENT_A);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({
      drugTerm: 'semaglutide',
      createdAt: expect.any(String),
      lastSeenAt: expect.any(String),
    });
  });

  it('keeps each client id separate', async () => {
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });

    const other = await request(app).get('/watchlist').set('X-Client-Id', CLIENT_B);

    expect(other.status).toBe(200);
    expect(other.body.data).toEqual([]);
  });

  it('removes a term and allows removing it again', async () => {
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });

    const first = await request(app).delete('/watchlist/Semaglutide').set('X-Client-Id', CLIENT_A);
    expect(first.status).toBe(204);

    const list = await request(app).get('/watchlist').set('X-Client-Id', CLIENT_A);
    expect(list.body.data).toEqual([]);

    const second = await request(app).delete('/watchlist/semaglutide').set('X-Client-Id', CLIENT_A);
    expect(second.status).toBe(204);
  });

  it('enforces the per-client item limit but still accepts an existing term', async () => {
    await pool.query(
      `INSERT INTO watchlist (client_id, drug_term)
       SELECT $1, 'term-' || value FROM generate_series(1, $2) AS value`,
      [CLIENT_A, MAX_WATCHLIST_ITEMS],
    );

    const rejected = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });

    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe('WATCHLIST_LIMIT_REACHED');

    const existing = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'term-1' });

    expect(existing.status).toBe(200);
  });

  it('enforces the 50-item cap atomically under concurrent requests', async () => {
    await pool.query(
      `INSERT INTO watchlist (client_id, drug_term)
       SELECT $1, 'term-' || value FROM generate_series(1, $2) AS value`,
      [CLIENT_A, MAX_WATCHLIST_ITEMS - 1],
    );

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        request(app)
          .post('/watchlist')
          .set('X-Client-Id', CLIENT_A)
          .send({ drugTerm: `race-term-${index}` }),
      ),
    );

    const created = responses.filter((res) => res.status === 201);
    const rejected = responses.filter((res) => res.status === 409);

    expect(created).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    for (const res of rejected) {
      expect(res.body.error.code).toBe('WATCHLIST_LIMIT_REACHED');
    }

    const countResult = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM watchlist WHERE client_id = $1',
      [CLIENT_A],
    );
    expect(countResult.rows[0]?.count).toBe(MAX_WATCHLIST_ITEMS);
  });

  it('validates the request body and JSON', async () => {
    const empty = await request(app).post('/watchlist').set('X-Client-Id', CLIENT_A).send({});

    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');

    const malformed = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .type('json')
      .send('{not-json');

    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_JSON');
  });
});

describe('watch list alerts', () => {
  it('reports a recall inserted after the watch as new', async () => {
    await upsertRecalls(pool, [semaglutideRecall('ALERT-NEW-1')]);
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });
    await pool.query(
      "UPDATE watchlist SET last_seen_at = '2026-01-01T00:00:00Z' WHERE client_id = $1",
      [CLIENT_A],
    );
    await pool.query(
      "UPDATE recalls SET first_seen_at = '2026-01-02T00:00:00Z' WHERE recall_number = 'ALERT-NEW-1'",
    );

    const res = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.newRecalls).toHaveLength(1);
    expect(res.body.data.newRecalls[0]).toMatchObject({
      drugTerm: 'semaglutide',
      recall: { recallNumber: 'ALERT-NEW-1' },
    });
    expect(res.body.data.updatedRecalls).toEqual([]);
  });

  it('does not treat older stored records as new when a watch is added', async () => {
    await upsertRecalls(pool, [semaglutideRecall('BACKFILL-1')]);
    await pool.query(
      "UPDATE recalls SET first_seen_at = '2025-01-01T00:00:00Z' WHERE recall_number = 'BACKFILL-1'",
    );

    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });

    const res = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.newRecalls).toEqual([]);
  });

  it('reports a tracked field change after the last seen time as updated', async () => {
    const recall = semaglutideRecall('ALERT-UPD-1');
    await upsertRecalls(pool, [recall]);
    await pool.query(
      "UPDATE recalls SET first_seen_at = '2025-01-01T00:00:00Z' WHERE recall_number = 'ALERT-UPD-1'",
    );

    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });
    await pool.query(
      "UPDATE watchlist SET last_seen_at = '2026-01-01T00:00:00Z' WHERE client_id = $1",
      [CLIENT_A],
    );

    await upsertRecalls(pool, [{ ...recall, status: 'Terminated' }]);

    const res = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.newRecalls).toEqual([]);
    expect(res.body.data.updatedRecalls).toHaveLength(1);
    expect(res.body.data.updatedRecalls[0]).toMatchObject({
      drugTerm: 'semaglutide',
      recall: { recallNumber: 'ALERT-UPD-1', status: 'Terminated' },
      changes: [{ field: 'status', before: 'Ongoing', after: 'Terminated' }],
    });
    expect(res.body.data.updatedRecalls[0].changedAt).toEqual(expect.any(String));
  });

  it('clears alerts after they are marked seen', async () => {
    await upsertRecalls(pool, [semaglutideRecall('SEEN-1')]);
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });
    await pool.query(
      "UPDATE watchlist SET last_seen_at = '2026-01-01T00:00:00Z' WHERE client_id = $1",
      [CLIENT_A],
    );
    await pool.query(
      "UPDATE recalls SET first_seen_at = '2026-01-02T00:00:00Z' WHERE recall_number = 'SEEN-1'",
    );

    const before = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);
    expect(before.body.data.newRecalls).toHaveLength(1);

    const seen = await request(app)
      .post('/watchlist/alerts/seen')
      .set('X-Client-Id', CLIENT_A)
      .send({});

    expect(seen.status).toBe(204);

    const after = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);
    expect(after.body.data).toEqual({
      checkedAt: expect.any(String),
      newRecalls: [],
      updatedRecalls: [],
      truncated: { newRecalls: false, updatedRecalls: false },
    });
  });

  it('collapses internal whitespace when adding and matching watched terms', async () => {
    const added = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: '  Novo   Nordisk  ' });

    expect(added.status).toBe(201);
    expect(added.body.data.drugTerm).toBe('novo nordisk');
  });

  it('marks only one watched term as seen when drugTerm is provided', async () => {
    await upsertRecalls(pool, [
      semaglutideRecall('TERM-SEMA-1'),
      {
        ...semaglutideRecall('TERM-MET-1'),
        searchText: 'metformin hydrochloride',
        brandNames: ['Glucophage'],
        genericNames: ['metformin'],
      },
    ]);
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'metformin' });
    await pool.query(
      "UPDATE watchlist SET last_seen_at = '2026-01-01T00:00:00Z' WHERE client_id = $1",
      [CLIENT_A],
    );
    await pool.query(
      "UPDATE recalls SET first_seen_at = '2026-01-02T00:00:00Z' WHERE recall_number IN ('TERM-SEMA-1', 'TERM-MET-1')",
    );

    const seen = await request(app)
      .post('/watchlist/alerts/seen')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });
    expect(seen.status).toBe(204);

    const alerts = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);
    expect(alerts.status).toBe(200);
    expect(alerts.body.data.newRecalls).toHaveLength(1);
    expect(alerts.body.data.newRecalls[0].drugTerm).toBe('metformin');
  });

  it('preserves alerts arriving after checkedAt when seenThrough is sent', async () => {
    await upsertRecalls(pool, [semaglutideRecall('CURSOR-BEFORE')]);
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });
    await pool.query(
      "UPDATE watchlist SET last_seen_at = '2026-01-01T00:00:00Z' WHERE client_id = $1",
      [CLIENT_A],
    );
    await pool.query(
      "UPDATE recalls SET first_seen_at = '2026-01-02T00:00:00Z' WHERE recall_number = 'CURSOR-BEFORE'",
    );

    const firstAlerts = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);
    expect(firstAlerts.body.data.newRecalls).toHaveLength(1);
    const checkedAt = firstAlerts.body.data.checkedAt as string;

    await new Promise((resolve) => setTimeout(resolve, 20));
    await upsertRecalls(pool, [semaglutideRecall('CURSOR-AFTER')]);

    const seen = await request(app)
      .post('/watchlist/alerts/seen')
      .set('X-Client-Id', CLIENT_A)
      .send({ seenThrough: checkedAt });
    expect(seen.status).toBe(204);

    const secondAlerts = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);
    expect(secondAlerts.body.data.newRecalls).toHaveLength(1);
    expect(secondAlerts.body.data.newRecalls[0].recall.recallNumber).toBe('CURSOR-AFTER');
  });

  it('reports truncated metadata when more than 100 matching alerts exist', async () => {
    const many = Array.from({ length: 101 }, (_, index) =>
      semaglutideRecall(`MANY-${String(index).padStart(3, '0')}`),
    );
    await upsertRecalls(pool, many);
    await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_A)
      .send({ drugTerm: 'semaglutide' });
    await pool.query(
      "UPDATE watchlist SET last_seen_at = '2026-01-01T00:00:00Z' WHERE client_id = $1",
      [CLIENT_A],
    );
    await pool.query("UPDATE recalls SET first_seen_at = '2026-01-02T00:00:00Z'");

    const res = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_A);
    expect(res.status).toBe(200);
    expect(res.body.data.newRecalls).toHaveLength(100);
    expect(res.body.data.truncated).toEqual({ newRecalls: true, updatedRecalls: false });
  });
});
