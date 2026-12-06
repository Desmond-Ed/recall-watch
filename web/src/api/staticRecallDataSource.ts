import type { RecallDataSource, RecallListQuery } from './RecallDataSource';
import type { StorageLike } from './storage';
import type {
  ClassificationCount,
  DrugSummary,
  RecallDetail,
  RecallListItem,
  RecallPage,
  SnapshotInfo,
  SnapshotMeta,
  SnapshotRecall,
  StatusCount,
  WatchlistAlerts,
  WatchlistItem,
} from './types';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 100000;
const RECENT_RECALL_LIMIT = 5;
const WATCHLIST_STORAGE_KEY = 'recall-watch.watchlist.v1';

export interface SnapshotData {
  recalls: SnapshotRecall[];
  meta: SnapshotMeta;
}

export interface StaticRecallDataSourceOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: StorageLike | null;
  now?: () => Date;
}

export interface StaticFromDataOptions {
  storage?: StorageLike | null;
  now?: () => Date;
}

interface IndexedRecall {
  recall: SnapshotRecall;
  searchText: string;
}

function buildSearchText(recall: SnapshotRecall): string {
  return [
    ...recall.brandNames,
    ...recall.genericNames,
    recall.recallingFirm ?? '',
    recall.productDescription ?? '',
  ]
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function compareRecalls(a: SnapshotRecall, b: SnapshotRecall): number {
  if (a.reportDate !== b.reportDate) {
    if (a.reportDate === null) {
      return 1;
    }
    if (b.reportDate === null) {
      return -1;
    }
    return a.reportDate < b.reportDate ? 1 : -1;
  }
  if (a.recallNumber === b.recallNumber) {
    return 0;
  }
  return a.recallNumber < b.recallNumber ? -1 : 1;
}

function normalizePage(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 1;
  }
  const page = Math.trunc(value);
  if (page < 1) {
    return 1;
  }
  return Math.min(page, MAX_PAGE);
}

function normalizePageSize(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return DEFAULT_PAGE_SIZE;
  }
  const pageSize = Math.trunc(value);
  if (pageSize < 1) {
    return DEFAULT_PAGE_SIZE;
  }
  return Math.min(pageSize, MAX_PAGE_SIZE);
}

function matchesFilters(
  recall: SnapshotRecall,
  searchText: string,
  query: RecallListQuery,
): boolean {
  const drug = query.drug?.trim().toLowerCase();
  if (drug && !searchText.includes(drug)) {
    return false;
  }
  const classification = query.classification?.trim().toLowerCase();
  if (classification && recall.classification?.toLowerCase() !== classification) {
    return false;
  }
  const status = query.status?.trim().toLowerCase();
  if (status && recall.status?.toLowerCase() !== status) {
    return false;
  }
  const since = query.since?.trim();
  if (since && (recall.reportDate === null || recall.reportDate < since)) {
    return false;
  }
  return true;
}

function compareNamedValues(a: string | null, b: string | null): number {
  if (a === b) {
    return 0;
  }
  if (a === null) {
    return 1;
  }
  if (b === null) {
    return -1;
  }
  return a < b ? -1 : 1;
}

function countBy<T extends string | null>(
  recalls: SnapshotRecall[],
  read: (recall: SnapshotRecall) => T,
): Array<[T, number]> {
  const counts = new Map<T, number>();
  for (const recall of recalls) {
    const value = read(recall);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()];
}

function toClassificationCounts(recalls: SnapshotRecall[]): ClassificationCount[] {
  return countBy(recalls, (recall) => recall.classification)
    .map(([classification, count]) => ({ classification, count }))
    .sort((a, b) => b.count - a.count || compareNamedValues(a.classification, b.classification));
}

function toStatusCounts(recalls: SnapshotRecall[]): StatusCount[] {
  return countBy(recalls, (recall) => recall.status)
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count || compareNamedValues(a.status, b.status));
}

function toDrugSummary(recalls: SnapshotRecall[], drug: string): DrugSummary {
  const dates = recalls
    .map((recall) => recall.reportDate)
    .filter((date): date is string => date !== null)
    .sort();

  return {
    drug: drug.trim(),
    total: recalls.length,
    earliestReportDate: dates[0] ?? null,
    latestReportDate: dates[dates.length - 1] ?? null,
    byClassification: toClassificationCounts(recalls),
    byStatus: toStatusCounts(recalls),
    recentRecalls: recalls.slice(0, RECENT_RECALL_LIMIT).map(toListItem),
  };
}

function toListItem(recall: SnapshotRecall): RecallListItem {
  return { ...recall };
}

function isWatchlistItem(value: unknown): value is WatchlistItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.drugTerm === 'string' &&
    typeof item.createdAt === 'string' &&
    typeof item.lastSeenAt === 'string'
  );
}

function createLocalWatchlist(storage: StorageLike | null, now: () => Date) {
  let items: WatchlistItem[] | null = null;

  function load(): WatchlistItem[] {
    if (items) {
      return items;
    }
    items = [];
    if (storage) {
      try {
        const raw = storage.getItem(WATCHLIST_STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            items = parsed.filter(isWatchlistItem);
          }
        }
      } catch {
        items = [];
      }
    }
    return items;
  }

  function persist(): void {
    if (!storage) {
      return;
    }
    try {
      storage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(items ?? []));
    } catch {
      // A blocked storage must not stop the watch list from working.
    }
  }

  return {
    list(): WatchlistItem[] {
      return load().map((item) => ({ ...item }));
    },
    add(term: string): WatchlistItem {
      const current = load();
      const drugTerm = term.trim().toLowerCase();
      const existing = current.find((item) => item.drugTerm === drugTerm);
      if (existing) {
        return { ...existing };
      }
      const timestamp = now().toISOString();
      const item: WatchlistItem = { drugTerm, createdAt: timestamp, lastSeenAt: timestamp };
      current.push(item);
      persist();
      return { ...item };
    },
    remove(term: string): void {
      const drugTerm = term.trim().toLowerCase();
      items = load().filter((item) => item.drugTerm !== drugTerm);
      persist();
    },
    markSeen(): void {
      const timestamp = now().toISOString();
      items = load().map((item) => ({ ...item, lastSeenAt: timestamp }));
      persist();
    },
    alerts(): WatchlistAlerts {
      return { newRecalls: [], updatedRecalls: [] };
    },
  };
}

export function createStaticRecallDataSourceFromData(
  data: SnapshotData,
  options: StaticFromDataOptions = {},
): RecallDataSource {
  const indexed: IndexedRecall[] = data.recalls
    .map((recall) => ({ recall, searchText: buildSearchText(recall) }))
    .sort((a, b) => compareRecalls(a.recall, b.recall));

  const snapshotInfo: SnapshotInfo = {
    generatedAt: data.meta.generatedAt,
    recordCount: data.meta.recordCount,
    earliestReportDate: data.meta.earliestReportDate,
    latestReportDate: data.meta.latestReportDate,
  };

  const watchlist = createLocalWatchlist(
    options.storage ?? null,
    options.now ?? (() => new Date()),
  );

  return {
    async listRecalls(query: RecallListQuery): Promise<RecallPage> {
      const page = normalizePage(query.page);
      const pageSize = normalizePageSize(query.pageSize);
      const matched = indexed.filter((entry) =>
        matchesFilters(entry.recall, entry.searchText, query),
      );
      const total = matched.length;
      const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
      const start = (page - 1) * pageSize;

      return {
        recalls: matched.slice(start, start + pageSize).map((entry) => toListItem(entry.recall)),
        pagination: { page, pageSize, total, totalPages },
      };
    },

    async getRecall(recallNumber: string): Promise<RecallDetail> {
      const found = data.recalls.find((recall) => recall.recallNumber === recallNumber);
      if (!found) {
        throw new Error(`Recall ${recallNumber} was not found in the snapshot`);
      }
      return { ...found, openfda: null };
    },

    async getDrugSummary(drug: string): Promise<DrugSummary> {
      const term = drug.trim().toLowerCase();
      const matched = term
        ? indexed.filter((entry) => entry.searchText.includes(term)).map((entry) => entry.recall)
        : [];
      return toDrugSummary(matched, drug);
    },

    async getSnapshotInfo(): Promise<SnapshotInfo> {
      return snapshotInfo;
    },

    async listWatchlist(): Promise<WatchlistItem[]> {
      return watchlist.list();
    },

    async addToWatchlist(drugTerm: string): Promise<WatchlistItem> {
      return watchlist.add(drugTerm);
    },

    async removeFromWatchlist(drugTerm: string): Promise<void> {
      watchlist.remove(drugTerm);
    },

    async getWatchlistAlerts(): Promise<WatchlistAlerts> {
      return watchlist.alerts();
    },

    async markWatchlistSeen(): Promise<void> {
      watchlist.markSeen();
    },
  };
}

function snapshotUrl(baseUrl: string, file: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${file}`;
}

async function requestJson<T>(fetchImpl: typeof fetch, url: string): Promise<T> {
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`Could not load ${url} (status ${response.status})`);
  }
  return (await response.json()) as T;
}

export function createStaticRecallDataSource(
  options: StaticRecallDataSourceOptions = {},
): RecallDataSource {
  const baseUrl = options.baseUrl ?? `${import.meta.env.BASE_URL}snapshot`;
  const fetchImpl = options.fetchImpl ?? fetch;
  const storage =
    options.storage === undefined
      ? typeof globalThis.localStorage === 'undefined'
        ? null
        : globalThis.localStorage
      : options.storage;
  const now = options.now ?? (() => new Date());

  let dataPromise: Promise<SnapshotData> | null = null;
  function load(): Promise<SnapshotData> {
    if (!dataPromise) {
      dataPromise = Promise.all([
        requestJson<SnapshotRecall[]>(fetchImpl, snapshotUrl(baseUrl, 'recalls.json')),
        requestJson<SnapshotMeta>(fetchImpl, snapshotUrl(baseUrl, 'meta.json')),
      ]).then(([recalls, meta]) => ({ recalls, meta }));
    }
    return dataPromise;
  }

  let sourcePromise: Promise<RecallDataSource> | null = null;
  function source(): Promise<RecallDataSource> {
    if (!sourcePromise) {
      sourcePromise = load().then((data) =>
        createStaticRecallDataSourceFromData(data, { storage, now }),
      );
    }
    return sourcePromise;
  }

  return {
    async listRecalls(query) {
      return (await source()).listRecalls(query);
    },
    async getRecall(recallNumber) {
      return (await source()).getRecall(recallNumber);
    },
    async getDrugSummary(drug) {
      return (await source()).getDrugSummary(drug);
    },
    async getSnapshotInfo() {
      const info = await (await source()).getSnapshotInfo?.();
      return info ?? null;
    },
    async listWatchlist() {
      return (await source()).listWatchlist();
    },
    async addToWatchlist(drugTerm) {
      return (await source()).addToWatchlist(drugTerm);
    },
    async removeFromWatchlist(drugTerm) {
      await (await source()).removeFromWatchlist(drugTerm);
    },
    async getWatchlistAlerts() {
      return (await source()).getWatchlistAlerts();
    },
    async markWatchlistSeen() {
      await (await source()).markWatchlistSeen();
    },
  };
}
