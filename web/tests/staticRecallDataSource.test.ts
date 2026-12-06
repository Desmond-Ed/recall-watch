import { describe, expect, it, vi } from 'vitest';
import {
  createStaticRecallDataSource,
  createStaticRecallDataSourceFromData,
  type SnapshotData,
} from '../src/api/staticRecallDataSource';
import type { SnapshotMeta, SnapshotRecall } from '../src/api/types';
import { makeRecallDetail } from './fixtures';

function makeSnapshotRecall(overrides: Partial<SnapshotRecall> = {}): SnapshotRecall {
  const { openfda, ...detail } = makeRecallDetail(overrides);
  void openfda;
  return detail;
}

const records: SnapshotRecall[] = [
  makeSnapshotRecall({
    recallNumber: 'D-A',
    brandNames: ['Ozempic'],
    genericNames: ['semaglutide'],
    recallingFirm: 'Novo Nordisk',
    productDescription: 'Ozempic injection',
    classification: 'Class II',
    status: 'Ongoing',
    reportDate: '2026-01-10',
  }),
  makeSnapshotRecall({
    recallNumber: 'D-B',
    brandNames: ['Wegovy'],
    genericNames: ['semaglutide'],
    recallingFirm: 'Novo Nordisk',
    productDescription: 'Wegovy injection',
    classification: 'Class I',
    status: 'Terminated',
    reportDate: '2026-02-10',
  }),
  makeSnapshotRecall({
    recallNumber: 'D-C',
    brandNames: ['Ozempic'],
    genericNames: ['semaglutide'],
    recallingFirm: 'Novo Nordisk',
    productDescription: 'Ozempic injection',
    classification: 'Class II',
    status: 'Ongoing',
    reportDate: '2026-03-05',
  }),
  makeSnapshotRecall({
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

const meta: SnapshotMeta = {
  generatedAt: '2026-12-05T00:00:00.000Z',
  recordCount: records.length,
  earliestReportDate: '2026-01-10',
  latestReportDate: '2026-03-05',
  omittedFields: ['openfda'],
};

const dataSource = createStaticRecallDataSourceFromData({ recalls: records, meta });

describe('static recall data source', () => {
  it('finds recalls by drug text', async () => {
    const page = await dataSource.listRecalls({ drug: 'OZEMPIC' });

    expect(page.recalls.map((recall) => recall.recallNumber)).toEqual(['D-C', 'D-A']);
    expect(page.pagination).toEqual({ page: 1, pageSize: 20, total: 2, totalPages: 1 });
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

  it('rejects a recall that is not in the snapshot', async () => {
    await expect(dataSource.getRecall('D-ZZZ')).rejects.toThrow('D-ZZZ');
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

describe('static recall data source loader', () => {
  it('loads the two snapshot files once and serves queries from memory', async () => {
    const data: SnapshotData = { recalls: records, meta };
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith('recalls.json') ? records : meta;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const loaded = createStaticRecallDataSource({
      baseUrl: 'https://demo.test/snapshot/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const first = await loaded.listRecalls({ pageSize: 2 });
    const second = await loaded.listRecalls({ pageSize: 2 });

    expect(first.pagination.total).toBe(data.recalls.length);
    expect(second.pagination.total).toBe(data.recalls.length);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl).toHaveBeenCalledWith('https://demo.test/snapshot/recalls.json', {
      headers: { Accept: 'application/json' },
    });
    expect(fetchImpl).toHaveBeenCalledWith('https://demo.test/snapshot/meta.json', {
      headers: { Accept: 'application/json' },
    });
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
  it('adds one normalized term and removes it without caring about case', async () => {
    const storage = createMemoryStorage();
    const source = createStaticRecallDataSourceFromData(
      { recalls: records, meta },
      { storage, now: () => new Date('2026-04-01T12:00:00.000Z') },
    );

    const item = await source.addToWatchlist('  Semaglutide ');
    expect(item).toEqual({
      drugTerm: 'semaglutide',
      createdAt: '2026-04-01T12:00:00.000Z',
      lastSeenAt: '2026-04-01T12:00:00.000Z',
    });

    const duplicate = await source.addToWatchlist('SEMAGLUTIDE');
    expect(duplicate).toEqual(item);
    expect(await source.listWatchlist()).toHaveLength(1);

    await source.removeFromWatchlist('SEMAGLUTIDE');
    expect(await source.listWatchlist()).toEqual([]);
  });

  it('persists the watch list and mark-seen timestamp in storage', async () => {
    const storage = createMemoryStorage();
    const first = createStaticRecallDataSourceFromData(
      { recalls: records, meta },
      { storage, now: () => new Date('2026-04-01T12:00:00.000Z') },
    );
    await first.addToWatchlist('metformin');

    const second = createStaticRecallDataSourceFromData(
      { recalls: records, meta },
      { storage, now: () => new Date('2026-04-02T09:30:00.000Z') },
    );
    expect(await second.listWatchlist()).toEqual([
      {
        drugTerm: 'metformin',
        createdAt: '2026-04-01T12:00:00.000Z',
        lastSeenAt: '2026-04-01T12:00:00.000Z',
      },
    ]);

    await second.markWatchlistSeen();
    const afterSeen = await second.listWatchlist();
    expect(afterSeen).toEqual([
      {
        drugTerm: 'metformin',
        createdAt: '2026-04-01T12:00:00.000Z',
        lastSeenAt: '2026-04-02T09:30:00.000Z',
      },
    ]);

    const stored = JSON.parse(storage.dump().get('recall-watch.watchlist.v1') ?? '[]') as Array<{
      drugTerm: string;
    }>;
    expect(stored[0]?.drugTerm).toBe('metformin');
  });

  it('returns no alerts in demo mode', async () => {
    const source = createStaticRecallDataSourceFromData({ recalls: records, meta });

    expect(await source.getWatchlistAlerts()).toEqual({ newRecalls: [], updatedRecalls: [] });
  });
});
