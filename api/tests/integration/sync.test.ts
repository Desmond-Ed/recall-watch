import type pg from 'pg';
import request from 'supertest';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  createPostgresSyncStore,
  SYNC_LOCK_CLASS_ID,
  SYNC_LOCK_KEY_ID,
} from '../../src/recalls/postgresSyncStore.js';
import { countRecalls } from '../../src/recalls/repository.js';
import type { OpenFdaClient, RecallsPage } from '../../src/services/openfda/client.js';
import { runSync, type SyncLogger } from '../../src/services/sync.js';
import { cloneFixtureRecord } from '../helpers/fixtures.js';
import { createTestPool, migrateTestDatabaseUp, resetTestDatabase } from './helpers.js';

let pool: pg.Pool;

function page(records: unknown[], nextUrl: string | null = null): RecallsPage {
  return { results: records, total: records.length, nextUrl };
}

function makeClient(pages: RecallsPage[]): OpenFdaClient {
  let nextIndex = 0;
  return {
    async fetchRecallsPage() {
      const first = pages[0];
      if (!first) {
        throw new Error('fake client has no first page');
      }
      nextIndex = 1;
      return first;
    },
    async fetchNextPage() {
      const next = pages[nextIndex];
      if (!next) {
        throw new Error('fake client has no next page');
      }
      nextIndex += 1;
      return next;
    },
  };
}

function makeLogger(): SyncLogger {
  return { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
}

interface LatestRun {
  status: string;
  fetched_count: number;
  upserted_count: number;
  skipped_count: number;
  rejected_count: number;
  error_message: string | null;
}

async function latestRun(): Promise<LatestRun> {
  const result = await pool.query<LatestRun>(
    `SELECT status, fetched_count, upserted_count, skipped_count, rejected_count, error_message
       FROM sync_runs
      ORDER BY id DESC
      LIMIT 1`,
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Expected a sync run row');
  }
  return row;
}

beforeAll(async () => {
  pool = createTestPool();
  await resetTestDatabase(pool);
  await migrateTestDatabaseUp();
});

beforeEach(async () => {
  await pool.query('TRUNCATE recall_changes, watchlist, sync_runs, recalls RESTART IDENTITY');
});

afterAll(async () => {
  await pool.end();
});

describe('sync integration', () => {
  it('records a failed run with a sanitised error message', async () => {
    const secret = 'postgresql://user:topsecret@localhost:5434/recall_watch_test';
    const client: OpenFdaClient = {
      async fetchRecallsPage() {
        throw new Error(`upstream failed for ${secret}`);
      },
      async fetchNextPage() {
        throw new Error('unused');
      },
    };
    const store = createPostgresSyncStore(pool);

    await expect(
      runSync({ client, store, logger: makeLogger(), redactValues: [secret] }),
    ).rejects.toThrow('upstream failed');

    const run = await latestRun();
    expect(run.status).toBe('failed');
    expect(run.error_message).toContain('upstream failed');
    expect(run.error_message).not.toContain('topsecret');
    expect(run.error_message).not.toContain(secret);
    expect(run.fetched_count).toBe(0);
  });

  it('records fetched, upserted and skipped counts across two pages', async () => {
    const skipped = cloneFixtureRecord(1);
    skipped.recall_number = '';
    const client = makeClient([
      page([cloneFixtureRecord(0), skipped], 'https://next-page'),
      page([cloneFixtureRecord(2)]),
    ]);
    const logger = makeLogger();
    const store = createPostgresSyncStore(pool);

    const summary = await runSync({ client, store, logger });

    expect(summary).toMatchObject({ fetched: 3, upserted: 2, skipped: 1, rejected: 0, pages: 2 });
    expect(await countRecalls(pool)).toBe(2);

    const run = await latestRun();
    expect(run).toMatchObject({
      status: 'success',
      fetched_count: 3,
      upserted_count: 2,
      skipped_count: 1,
      rejected_count: 0,
      error_message: null,
    });
  });

  it('stores the rejected count and keeps valid records from the same page', async () => {
    const client = makeClient([
      page([
        cloneFixtureRecord(0),
        { event_id: 'evt-invalid', recall_number: 42 },
        cloneFixtureRecord(2),
      ]),
    ]);
    const store = createPostgresSyncStore(pool);

    const summary = await runSync({ client, store, logger: makeLogger() });

    expect(summary).toMatchObject({ fetched: 3, upserted: 2, skipped: 0, rejected: 1 });
    expect(await countRecalls(pool)).toBe(2);
    expect(await latestRun()).toMatchObject({
      status: 'success',
      fetched_count: 3,
      upserted_count: 2,
      skipped_count: 0,
      rejected_count: 1,
    });
  });

  it('leaves the row count unchanged and reports zero upserts when the same pages sync twice', async () => {
    const client = makeClient([
      page([cloneFixtureRecord(0), cloneFixtureRecord(1)], 'https://next-page'),
      page([cloneFixtureRecord(2)]),
    ]);
    const store = createPostgresSyncStore(pool);

    const first = await runSync({ client, store, logger: makeLogger() });
    expect(first.upserted).toBe(3);
    expect(await countRecalls(pool)).toBe(3);

    const second = await runSync({ client, store, logger: makeLogger() });
    expect(second.upserted).toBe(0);
    expect(await countRecalls(pool)).toBe(3);
  });

  it('rolls back an entire page inside upsertPage when an error happens mid-transaction', async () => {
    const rows = Array.from({ length: 101 }, (_, index) => ({
      ...cloneFixtureRecord(0),
      recall_number: `ROLLBACK-${index}`,
      event_id: `evt-${index}`,
    }));
    const store = createPostgresSyncStore(pool);
    const { mapRecall } = await import('../../src/recalls/map.js');
    const mapped = rows.map((record) => {
      const result = mapRecall(record);
      if (!result.ok) {
        throw new Error('Expected mapped row');
      }
      return result.row;
    });
    mapped[100] = {
      ...mapped[100]!,
      raw: null as unknown as Record<string, unknown>,
    };

    const client = makeClient([page(rows)]);
    const badStore = {
      ...store,
      upsertPage: async () => store.upsertPage(mapped),
    };

    await expect(runSync({ client, store: badStore, logger: makeLogger() })).rejects.toThrow();
    expect(await countRecalls(pool)).toBe(0);
    expect(await latestRun()).toMatchObject({ status: 'failed' });
  });

  it('prevents overlapping sync runs with the 2-arg advisory lock', async () => {
    const lockClient = await pool.connect();
    try {
      const lock = await lockClient.query<{ acquired: boolean }>(
        'SELECT pg_try_advisory_lock($1::int4, $2::int4) AS acquired',
        [SYNC_LOCK_CLASS_ID, SYNC_LOCK_KEY_ID],
      );
      expect(lock.rows[0]?.acquired).toBe(true);

      const store = createPostgresSyncStore(pool);
      const client = makeClient([page([cloneFixtureRecord(0)])]);

      await expect(runSync({ client, store, logger: makeLogger() })).rejects.toThrow(
        'Another sync is already running',
      );
      const runs = await pool.query('SELECT 1 FROM sync_runs');
      expect(runs.rowCount).toBe(0);
    } finally {
      await lockClient.query('SELECT pg_advisory_unlock($1::int4, $2::int4)', [
        SYNC_LOCK_CLASS_ID,
        SYNC_LOCK_KEY_ID,
      ]);
      lockClient.release();
    }
  });
});

describe('GET /sync/status', () => {
  it('returns null timestamps on an empty database, then tracks success and failed runs without leaking errors', async () => {
    const app = createApp({ logger: pino({ level: 'silent' }), db: pool });

    const empty = await request(app).get('/sync/status');
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({
      data: {
        lastSuccessfulSyncAt: null,
        lastRunStatus: null,
        totalRecalls: 0,
      },
    });

    const store = createPostgresSyncStore(pool);
    await runSync({
      client: makeClient([page([cloneFixtureRecord(0), cloneFixtureRecord(1)])]),
      store,
      logger: makeLogger(),
    });

    const afterSuccess = await request(app).get('/sync/status');
    expect(afterSuccess.status).toBe(200);
    expect(afterSuccess.body.data).toMatchObject({
      lastRunStatus: 'success',
      totalRecalls: 2,
    });
    const firstSuccessAt = afterSuccess.body.data.lastSuccessfulSyncAt;
    expect(typeof firstSuccessAt).toBe('string');

    const failingClient: OpenFdaClient = {
      async fetchRecallsPage() {
        throw new Error('sensitive-sync-error');
      },
      async fetchNextPage() {
        throw new Error('unused');
      },
    };
    await expect(runSync({ client: failingClient, store, logger: makeLogger() })).rejects.toThrow();

    const afterFailure = await request(app).get('/sync/status');
    expect(afterFailure.status).toBe(200);
    expect(afterFailure.body).toEqual({
      data: {
        lastSuccessfulSyncAt: firstSuccessAt,
        lastRunStatus: 'failed',
        totalRecalls: 2,
      },
    });
    expect(JSON.stringify(afterFailure.body)).not.toContain('sensitive-sync-error');
  });
});
