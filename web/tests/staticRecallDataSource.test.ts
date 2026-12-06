import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../src/api/httpRecallDataSource';
import {
  createStaticRecallDataSource,
  createStaticRecallDataSourceFromData,
  detailBucketForReportDate,
  type SnapshotData,
} from '../src/api/staticRecallDataSource';
import type { RecallListItem, SnapshotDetailExtra, SnapshotMeta } from '../src/api/types';
import { makeRecall } from './fixtures';

function makeDetailExtra(overrides: Partial<SnapshotDetailExtra> = {}): SnapshotDetailExtra {
  return {
    productQuantity: '10 vials',
    codeInfo: 'LOT 1',
    moreCodeInfo: null,
    initialFirmNotification: 'Letter',
    voluntaryMandated: 'Voluntary',
    createdAt: '2026-01-11T00:00:00.000Z',
    ...overrides,
  };
}

const indexRecords: RecallListItem[] = [
  makeRecall({
    recallNumber: 'D-A',
    brandNames: ['Ozempic'],
    genericNames: ['semaglutide'],
    recallingFirm: 'Novo Nordisk',
    productDescription: 'Ozempic injection',
    classification: 'Class II',
    status: 'Ongoing',
    reportDate: '2026-01-10',
  }),
  makeRecall({
    recallNumber: 'D-B',
    brandNames: ['Wegovy'],
    genericNames: ['semaglutide'],
    recallingFirm: 'Novo Nordisk',
    productDescription: 'Wegovy injection',
    classification: 'Class I',
    status: 'Terminated',
    reportDate: '2026-02-10',
  }),
  makeRecall({
    recallNumber: 'D-C',
    brandNames: ['Ozempic'],
    genericNames: ['semaglutide'],
    recallingFirm: 'Novo Nordisk',
    productDescription: 'Ozempic injection',
    classification: 'Class II',
    status: 'Ongoing',
    reportDate: '2026-03-05',
  }),
  makeRecall({
    recallNumber: 'D-D',
    brandNames: ['Metformin'],
    genericNames: ['metformin'],
    recallingFirm: 'Acme Labs',
    productDescription: 'Metformin tablets',
    classification: 'Class III',
    status: 'Completed',
    reportDate: null,
  }),
];

const detailsByBucket: Record<string, Record<string, SnapshotDetailExtra>> = {
  '2026': {
    'D-A': makeDetailExtra(),
    'D-B': makeDetailExtra({ codeInfo: 'LOT B' }),
    'D-C': makeDetailExtra({ codeInfo: 'LOT C' }),
  },
  unknown: {
    'D-D': makeDetailExtra({ codeInfo: 'LOT D' }),
  },
};

const meta: SnapshotMeta = {
  schemaVersion: 2,
  generatedAt: '2026-12-05T00:00:00.000Z',
  recordCount: indexRecords.length,
  earliestReportDate: '2026-01-10',
  latestReportDate: '2026-03-05',
  omittedFields: ['openfda'],
  detailBuckets: ['2026', 'unknown'],
};

const snapshotData: SnapshotData = {
  index: indexRecords,
  detailsByBucket,
  meta,
};

const dataSource = createStaticRecallDataSourceFromData(snapshotData);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('detailBucketForReportDate', () => {
  it('maps ISO dates to year buckets and missing dates to unknown', () => {
    expect(detailBucketForReportDate('2026-01-10')).toBe('2026');
    expect(detailBucketForReportDate(null)).toBe('unknown');
    expect(detailBucketForReportDate('invalid')).toBe('unknown');
  });
});

describe('static recall data source', () => {
  it('finds recalls by drug text including collapsed internal whitespace', async () => {
    const page = await dataSource.listRecalls({ drug: '  OZEMPIC  ' });

    expect(page.recalls.map((recall) => recall.recallNumber)).toEqual(['D-C', 'D-A']);
    expect(page.pagination).toEqual({ page: 1, pageSize: 20, total: 2, totalPages: 1 });

    const spaced = await dataSource.listRecalls({ drug: 'novo   nordisk' });
    expect(spaced.recalls.map((recall) => recall.recallNumber)).toEqual(['D-C', 'D-B', 'D-A']);
  });

  it('filters by classification and status without caring about case', async () => {
    const byClassification = await dataSource.listRecalls({ classification: 'class ii' });
    expect(byClassification.recalls.map((recall) => recall.recallNumber)).toEqual(['D-C', 'D-A']);

    const byStatus = await dataSource.listRecalls({ status: 'TERMINATED' });
    expect(byStatus.recalls.map((recall) => recall.recallNumber)).toEqual(['D-B']);
  });

  it('filters by a since date', async () => {
    const page = await dataSource.listRecalls({ since: '2026-02-01' });

    expect(page.recalls.map((recall) => recall.recallNumber)).toEqual(['D-C', 'D-B']);
    expect(page.pagination.total).toBe(2);
  });

  it('paginates in report date order with nulls last', async () => {
    const first = await dataSource.listRecalls({ page: 1, pageSize: 2 });
    expect(first.recalls.map((recall) => recall.recallNumber)).toEqual(['D-C', 'D-B']);
    expect(first.pagination).toEqual({ page: 1, pageSize: 2, total: 4, totalPages: 2 });

    const second = await dataSource.listRecalls({ page: 2, pageSize: 2 });
    expect(second.recalls.map((recall) => recall.recallNumber)).toEqual(['D-A', 'D-D']);
  });

  it('returns a recall detail with openfda set to null', async () => {
    const recall = await dataSource.getRecall('D-A');

    expect(recall).toMatchObject({
      recallNumber: 'D-A',
      codeInfo: 'LOT 1',
      productQuantity: '10 vials',
      openfda: null,
    });
  });

  it('rejects a missing recall with a 404 HttpError', async () => {
    const error = await dataSource.getRecall('D-ZZZ').catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('summarises a drug in the snapshot', async () => {
    const summary = await dataSource.getDrugSummary('semaglutide');

    expect(summary).toMatchObject({
      drug: 'semaglutide',
      total: 3,
      earliestReportDate: '2026-01-10',
      latestReportDate: '2026-03-05',
      byClassification: [
        { classification: 'Class II', count: 2 },
        { classification: 'Class I', count: 1 },
      ],
      byStatus: [
        { status: 'Ongoing', count: 2 },
        { status: 'Terminated', count: 1 },
      ],
    });
    expect(summary.recentRecalls.map((recall) => recall.recallNumber)).toEqual([
      'D-C',
      'D-B',
      'D-A',
    ]);
  });

  it('exposes snapshot info', async () => {
    expect(await dataSource.getSnapshotInfo?.()).toEqual({
      generatedAt: '2026-12-05T00:00:00.000Z',
      recordCount: 4,
      earliestReportDate: '2026-01-10',
      latestReportDate: '2026-03-05',
    });
  });
});

describe('static recall data source lazy loader', () => {
  it('loads meta, index, and detail buckets lazily and caches each', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('meta.json')) {
        return new Response(JSON.stringify(meta), { status: 200 });
      }
      if (url.endsWith('recalls-index.json')) {
        return new Response(JSON.stringify(indexRecords), { status: 200 });
      }
      if (url.endsWith('details/2026.json')) {
        return new Response(JSON.stringify(detailsByBucket['2026']), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    });

    const loaded = createStaticRecallDataSource({
      baseUrl: 'https://demo.test/snapshot/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      storage: null,
    });

    expect(await loaded.getSnapshotInfo?.()).toMatchObject({ recordCount: 4 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenLastCalledWith('https://demo.test/snapshot/meta.json', {
      headers: { Accept: 'application/json' },
    });

    const first = await loaded.listRecalls({ pageSize: 2 });
    const second = await loaded.listRecalls({ pageSize: 2 });
    expect(first.pagination.total).toBe(4);
    expect(second.pagination.total).toBe(4);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl).toHaveBeenLastCalledWith('https://demo.test/snapshot/recalls-index.json', {
      headers: { Accept: 'application/json' },
    });

    const detailA = await loaded.getRecall('D-A');
    const detailB = await loaded.getRecall('D-B');
    expect(detailA.codeInfo).toBe('LOT 1');
    expect(detailB.codeInfo).toBe('LOT B');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl).toHaveBeenLastCalledWith('https://demo.test/snapshot/details/2026.json', {
      headers: { Accept: 'application/json' },
    });
  });

  it('recovers on retry after transient index or detail bucket fetch failures', async () => {
    let failIndex = true;
    let failDetail = true;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('recalls-index.json')) {
        if (failIndex) {
          failIndex = false;
          return new Response('oops', { status: 503 });
        }
        return new Response(JSON.stringify(indexRecords), { status: 200 });
      }
      if (url.endsWith('details/2026.json')) {
        if (failDetail) {
          failDetail = false;
          return new Response('oops', { status: 503 });
        }
        return new Response(JSON.stringify(detailsByBucket['2026']), { status: 200 });
      }
      return new Response(JSON.stringify(meta), { status: 200 });
    });

    const loaded = createStaticRecallDataSource({
      baseUrl: 'https://demo.test/snapshot',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      storage: null,
    });

    await expect(loaded.listRecalls({})).rejects.toThrow('status 503');
    const retriedList = await loaded.listRecalls({});
    expect(retriedList.pagination.total).toBe(4);

    await expect(loaded.getRecall('D-A')).rejects.toThrow('status 503');
    const retriedDetail = await loaded.getRecall('D-A');
    expect(retriedDetail.codeInfo).toBe('LOT 1');
  });

  it('survives SecurityError when accessing globalThis.localStorage', async () => {
    vi.stubGlobal('localStorage', {
      get getItem() {
        throw new Error('SecurityError');
      },
    });
    const fetchImpl = vi.fn();

    const loaded = createStaticRecallDataSource({
      baseUrl: 'https://demo.test/snapshot',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(await loaded.listWatchlist()).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('serves watchlist operations immediately without fetching the snapshot', async () => {
    const fetchImpl = vi.fn();
    const loaded = createStaticRecallDataSource({
      baseUrl: 'https://demo.test/snapshot',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      storage: null,
    });

    await loaded.addToWatchlist('semaglutide');
    expect(await loaded.listWatchlist()).toHaveLength(1);
    expect(await loaded.getWatchlistAlerts()).toMatchObject({
      newRecalls: [],
      updatedRecalls: [],
    });
    await loaded.markWatchlistSeen();
    await loaded.removeFromWatchlist('semaglutide');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    dump: () => store,
  };
}

describe('static recall data source watch list', () => {
  it('adds one normalized term and removes it without caring about case or spaces', async () => {
    const storage = createMemoryStorage();
    const source = createStaticRecallDataSourceFromData(snapshotData, {
      storage,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });

    const item = await source.addToWatchlist('  Novo   Nordisk ');
    expect(item).toEqual({
      drugTerm: 'novo nordisk',
      createdAt: '2026-04-01T12:00:00.000Z',
      lastSeenAt: '2026-04-01T12:00:00.000Z',
    });

    const duplicate = await source.addToWatchlist('NOVO NORDISK');
    expect(duplicate).toEqual(item);
    expect(await source.listWatchlist()).toHaveLength(1);

    await source.removeFromWatchlist('NOVO  NORDISK');
    expect(await source.listWatchlist()).toEqual([]);
  });

  it('enforces term validation and the 50-item watchlist cap', async () => {
    const storage = createMemoryStorage();
    const source = createStaticRecallDataSourceFromData(snapshotData, {
      storage,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });

    await expect(source.addToWatchlist('   ')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    await expect(source.addToWatchlist('x'.repeat(201))).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });

    for (let i = 1; i <= 50; i += 1) {
      await source.addToWatchlist(`term-${i}`);
    }

    await expect(source.addToWatchlist('term-51')).rejects.toMatchObject({
      status: 409,
      code: 'WATCHLIST_LIMIT_REACHED',
    });
    await expect(source.addToWatchlist('term-1')).resolves.toMatchObject({ drugTerm: 'term-1' });
  });

  it('persists the watch list and mark-seen timestamp in storage', async () => {
    const storage = createMemoryStorage();
    const first = createStaticRecallDataSourceFromData(snapshotData, {
      storage,
      now: () => new Date('2026-04-01T12:00:00.000Z'),
    });
    await first.addToWatchlist('metformin');

    const second = createStaticRecallDataSourceFromData(snapshotData, {
      storage,
      now: () => new Date('2026-04-02T09:30:00.000Z'),
    });
    expect(await second.listWatchlist()).toEqual([
      {
        drugTerm: 'metformin',
        createdAt: '2026-04-01T12:00:00.000Z',
        lastSeenAt: '2026-04-01T12:00:00.000Z',
      },
    ]);

    await second.markWatchlistSeen('2026-04-02T09:00:00.000Z');
    const afterSeen = await second.listWatchlist();
    expect(afterSeen).toEqual([
      {
        drugTerm: 'metformin',
        createdAt: '2026-04-01T12:00:00.000Z',
        lastSeenAt: '2026-04-02T09:00:00.000Z',
      },
    ]);

    const stored = JSON.parse(storage.dump().get('recall-watch.watchlist.v1') ?? '[]') as Array<{
      drugTerm: string;
    }>;
    expect(stored[0]?.drugTerm).toBe('metformin');
  });

  it('returns no alerts in demo mode', async () => {
    const source = createStaticRecallDataSourceFromData(snapshotData);

    expect(await source.getWatchlistAlerts()).toEqual({
      newRecalls: [],
      updatedRecalls: [],
      truncated: { newRecalls: false, updatedRecalls: false },
    });
  });
});
