import { describe, expect, it, vi } from 'vitest';
import { sanitizeErrorMessage } from '../../src/errors.js';
import type { RecallRow } from '../../src/recalls/types.js';
import type {
  FetchRecallsPageOptions,
  OpenFdaClient,
  RecallsPage,
} from '../../src/services/openfda/client.js';
import {
  formatFdaDate,
  isoDateToFdaDate,
  runSync,
  type SyncCounts,
  type SyncLogger,
  type SyncStore,
} from '../../src/services/sync.js';
import { cloneFixtureRecord } from '../helpers/fixtures.js';

interface FirstCall {
  kind: 'first';
  options?: FetchRecallsPageOptions;
}

interface NextCall {
  kind: 'next';
  url: string;
}

type ClientCall = FirstCall | NextCall;

function page(records: unknown[], nextUrl: string | null = null): RecallsPage {
  return { results: records, total: records.length, nextUrl };
}

function makeFakeClient(pages: RecallsPage[]): {
  client: OpenFdaClient;
  calls: ClientCall[];
} {
  const calls: ClientCall[] = [];
  let nextIndex = 0;

  const client: OpenFdaClient = {
    async fetchRecallsPage(options) {
      calls.push({ kind: 'first', options });
      const first = pages[0];
      if (!first) {
        throw new Error('fake client has no first page');
      }
      nextIndex = 1;
      return first;
    },
    async fetchNextPage(url) {
      calls.push({ kind: 'next', url });
      const next = pages[nextIndex];
      if (!next) {
        throw new Error('fake client has no next page');
      }
      nextIndex += 1;
      return next;
    },
  };

  return { client, calls };
}

class FakeStore implements SyncStore {
  startRunCalls = 0;
  success: { id: string; counts: SyncCounts } | null = null;
  failure: { id: string; counts: SyncCounts; message: string } | null = null;
  upsertedPages: RecallRow[][] = [];

  async startRun(): Promise<string> {
    this.startRunCalls += 1;
    return 'run-1';
  }

  async finishRunSuccess(id: string, counts: SyncCounts): Promise<void> {
    this.success = { id, counts };
  }

  async finishRunFailure(id: string, counts: SyncCounts, message: string): Promise<void> {
    this.failure = { id, counts, message };
  }

  async upsertPage(rows: RecallRow[]): Promise<number> {
    this.upsertedPages.push(rows);
    return rows.length;
  }
}

function makeLogger(): SyncLogger {
  return { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
}

describe('sync date helpers', () => {
  it('converts strict ISO dates to openFDA dates and rejects invalid calendar dates', () => {
    expect(isoDateToFdaDate('2024-02-29')).toBe('20240229');
    expect(isoDateToFdaDate('2026-02-29')).toBeNull();
    expect(isoDateToFdaDate('2026-02-31')).toBeNull();
    expect(isoDateToFdaDate('2026-2-3')).toBeNull();
    expect(isoDateToFdaDate('not-a-date')).toBeNull();
  });

  it('formats a Date as an openFDA date using UTC', () => {
    expect(formatFdaDate(new Date(Date.UTC(2026, 0, 5, 23, 59, 59)))).toBe('20260105');
  });
});

describe('runSync', () => {
  it('stops at --max without following the next link', async () => {
    const store = new FakeStore();
    const logger = makeLogger();
    const { client, calls } = makeFakeClient([
      page([cloneFixtureRecord(0), cloneFixtureRecord(1), cloneFixtureRecord(2)], 'https://next'),
    ]);

    const summary = await runSync({ client, store, logger, max: 2 });

    expect(summary).toMatchObject({
      runId: 'run-1',
      status: 'success',
      pages: 1,
      fetched: 2,
      upserted: 2,
      skipped: 0,
      rejected: 0,
    });
    expect(calls).toHaveLength(1);
    expect(store.upsertedPages[0]).toHaveLength(2);
    expect(store.success?.counts).toEqual({ fetched: 2, upserted: 2, skipped: 0, rejected: 0 });
    expect(store.failure).toBeNull();
  });

  it('follows Link pages until there is no next page', async () => {
    const store = new FakeStore();
    const logger = makeLogger();
    const { client, calls } = makeFakeClient([
      page([cloneFixtureRecord(0), cloneFixtureRecord(1)], 'https://next-page'),
      page([cloneFixtureRecord(2)]),
    ]);

    const summary = await runSync({ client, store, logger });

    expect(summary).toMatchObject({ pages: 2, fetched: 3, upserted: 3, skipped: 0, rejected: 0 });
    expect(calls.map((call) => call.kind)).toEqual(['first', 'next']);
    expect(store.success?.counts).toEqual({ fetched: 3, upserted: 3, skipped: 0, rejected: 0 });
  });

  it('counts and skips a record with an empty recall_number', async () => {
    const store = new FakeStore();
    const logger = makeLogger();
    const skipped = cloneFixtureRecord(1);
    skipped.recall_number = '';
    const { client } = makeFakeClient([page([cloneFixtureRecord(0), skipped])]);

    const summary = await runSync({ client, store, logger });

    expect(summary).toMatchObject({ fetched: 2, upserted: 1, skipped: 1, rejected: 0 });
    expect(store.upsertedPages[0]).toHaveLength(1);
    expect(logger.debug).toHaveBeenCalledTimes(1);
  });

  it('rejects one record that fails per-record validation without failing the page', async () => {
    const store = new FakeStore();
    const logger = makeLogger();
    const invalid = { event_id: 'evt-invalid', recall_number: 42 };
    const { client } = makeFakeClient([
      page([cloneFixtureRecord(0), invalid, cloneFixtureRecord(2)]),
    ]);

    const summary = await runSync({ client, store, logger });

    expect(summary).toMatchObject({ fetched: 3, upserted: 2, skipped: 0, rejected: 1 });
    expect(store.upsertedPages[0]).toHaveLength(2);
    expect(store.success?.counts).toEqual({ fetched: 3, upserted: 2, skipped: 0, rejected: 1 });
    expect(logger.warn).toHaveBeenCalledWith(
      { eventId: 'evt-invalid', issues: ['recall_number'] },
      'rejected record that failed schema validation',
    );
  });

  it('records a failed sync run when aborted by an AbortSignal', async () => {
    const store = new FakeStore();
    const logger = makeLogger();
    const controller = new AbortController();
    const client: OpenFdaClient = {
      async fetchRecallsPage() {
        controller.abort();
        return page([cloneFixtureRecord(0)]);
      },
      async fetchNextPage() {
        throw new Error('unused');
      },
    };

    await expect(runSync({ client, store, logger, signal: controller.signal })).rejects.toThrow(
      'Sync aborted',
    );

    expect(store.success).toBeNull();
    expect(store.failure).toMatchObject({
      id: 'run-1',
      counts: { fetched: 1, upserted: 0, skipped: 0, rejected: 0 },
      message: 'Sync aborted',
    });
  });

  it('passes --since as a report_date range ending today', async () => {
    const store = new FakeStore();
    const logger = makeLogger();
    const { client, calls } = makeFakeClient([page([])]);
    const now = new Date(Date.UTC(2026, 11, 4, 12, 0, 0));

    await runSync({ client, store, logger, since: '2026-11-01', now: () => now });

    const first = calls[0];
    expect(first?.kind).toBe('first');
    if (first?.kind === 'first') {
      expect(first.options).toMatchObject({
        limit: 1000,
        dateFrom: '20261101',
        dateTo: '20261204',
      });
    }
  });

  it('records a sanitised failed run when the client throws', async () => {
    const secret = 'postgresql://user:topsecret@localhost:5434/recall_watch';
    const store = new FakeStore();
    const logger = makeLogger();
    const client: OpenFdaClient = {
      async fetchRecallsPage() {
        throw new Error(`connection failed for ${secret}`);
      },
      async fetchNextPage() {
        throw new Error('unused');
      },
    };

    let caught: Error | null = null;
    try {
      await runSync({ client, store, logger, redactValues: [secret] });
    } catch (error) {
      caught = error as Error;
    }

    expect(caught).not.toBeNull();
    expect(caught?.message).not.toContain('topsecret');
    expect(store.success).toBeNull();
    expect(store.failure?.id).toBe('run-1');
    expect(store.failure?.counts).toEqual({ fetched: 0, upserted: 0, skipped: 0, rejected: 0 });
    expect(store.failure?.message).toContain('[REDACTED]');
    expect(store.failure?.message).not.toContain('topsecret');
  });

  it('validates flags before creating a sync run', async () => {
    const store = new FakeStore();
    const logger = makeLogger();
    const { client } = makeFakeClient([page([])]);

    await expect(runSync({ client, store, logger, max: 0 })).rejects.toThrow('--max');
    await expect(runSync({ client, store, logger, max: 1.5 })).rejects.toThrow('--max');
    await expect(runSync({ client, store, logger, since: '2026-02-31' })).rejects.toThrow(
      '--since',
    );
    await expect(runSync({ client, store, logger, since: '2026-2-3' })).rejects.toThrow('--since');

    expect(store.startRunCalls).toBe(0);
  });
});

describe('sanitizeErrorMessage', () => {
  it('removes every supplied secret from the message', () => {
    expect(sanitizeErrorMessage(new Error('a s3cret b'), ['s3cret'])).toBe('a [REDACTED] b');
  });
});
