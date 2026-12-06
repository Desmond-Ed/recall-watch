import { HttpError } from './errors';
import type { ReadRequestOptions, RecallDataSource, RecallListQuery } from './RecallDataSource';
import { defaultStorage, type StorageLike } from './storage';
import type {
  ClassificationCount,
  DrugSummary,
  RecallDetail,
  RecallListItem,
  RecallPage,
  SnapshotDetailExtra,
  SnapshotInfo,
  SnapshotMeta,
  StatusCount,
  WatchlistAlerts,
  WatchlistItem,
} from './types';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 100000;
const RECENT_RECALL_LIMIT = 5;
const WATCHLIST_STORAGE_KEY = 'recall-watch.watchlist.v1';
const MAX_WATCHLIST_ITEMS = 50;
const MAX_TERM_LENGTH = 200;
const REPORT_YEAR_PATTERN = /^(\d{4})-/;

export interface SnapshotData {
  index: RecallListItem[];
  detailsByBucket: Record<string, Record<string, SnapshotDetailExtra>>;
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
  recall: RecallListItem;
  searchText: string;
}

export function detailBucketForReportDate(reportDate: string | null): string {
  if (!reportDate) {
    return 'unknown';
  }
  const match = REPORT_YEAR_PATTERN.exec(reportDate);
  return match ? match[1]! : 'unknown';
}

export function normalizeSearchTerm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildSearchText(recall: RecallListItem): string {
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

function compareRecalls(a: RecallListItem, b: RecallListItem): number {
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

function isAlreadySorted(items: readonly IndexedRecall[]): boolean {
  for (let i = 1; i < items.length; i += 1) {
    if (compareRecalls(items[i - 1]!.recall, items[i]!.recall) > 0) {
      return false;
    }
  }
  return true;
}

function createAbortError(): Error {
  const error = new Error('The operation was aborted');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

async function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  throwIfAborted(signal);
  if (!signal) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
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
  recall: RecallListItem,
  searchText: string,
  query: RecallListQuery,
): boolean {
  const drug = query.drug ? normalizeSearchTerm(query.drug) : '';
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
  recalls: RecallListItem[],
  read: (recall: RecallListItem) => T,
): Array<[T, number]> {
  const counts = new Map<T, number>();
  for (const recall of recalls) {
    const value = read(recall);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()];
}

function toClassificationCounts(recalls: RecallListItem[]): ClassificationCount[] {
  return countBy(recalls, (recall) => recall.classification)
    .map(([classification, count]) => ({ classification, count }))
    .sort((a, b) => b.count - a.count || compareNamedValues(a.classification, b.classification));
}

function toStatusCounts(recalls: RecallListItem[]): StatusCount[] {
  return countBy(recalls, (recall) => recall.status)
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count || compareNamedValues(a.status, b.status));
}

function toDrugSummary(recalls: RecallListItem[], drug: string): DrugSummary {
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

function toListItem(recall: RecallListItem): RecallListItem {
  return { ...recall };
}

function mergeRecallDetail(
  item: RecallListItem,
  extra: SnapshotDetailExtra | undefined,
): RecallDetail {
  return {
    ...item,
    productQuantity: extra?.productQuantity ?? null,
    codeInfo: extra?.codeInfo ?? null,
    moreCodeInfo: extra?.moreCodeInfo ?? null,
    initialFirmNotification: extra?.initialFirmNotification ?? null,
    voluntaryMandated: extra?.voluntaryMandated ?? null,
    openfda: null,
    createdAt: extra?.createdAt ?? item.updatedAt,
  };
}

function buildIndexLookup(items: RecallListItem[]): {
  indexed: IndexedRecall[];
  byRecallNumber: Map<string, RecallListItem>;
} {
  const indexed = items.map((recall) => ({ recall, searchText: buildSearchText(recall) }));
  if (!isAlreadySorted(indexed)) {
    indexed.sort((a, b) => compareRecalls(a.recall, b.recall));
  }
  const byRecallNumber = new Map<string, RecallListItem>();
  for (const entry of indexed) {
    byRecallNumber.set(entry.recall.recallNumber, entry.recall);
  }
  return { indexed, byRecallNumber };
}

function queryIndexedRecalls(
  indexed: readonly IndexedRecall[],
  query: RecallListQuery,
): RecallPage {
  const page = normalizePage(query.page);
  const pageSize = normalizePageSize(query.pageSize);
  const matched = indexed.filter((entry) => matchesFilters(entry.recall, entry.searchText, query));
  const total = matched.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  const start = (page - 1) * pageSize;

  return {
    recalls: matched.slice(start, start + pageSize).map((entry) => toListItem(entry.recall)),
    pagination: { page, pageSize, total, totalPages },
  };
}

function queryDrugSummary(indexed: readonly IndexedRecall[], drug: string): DrugSummary {
  const term = normalizeSearchTerm(drug);
  const matched = term
    ? indexed.filter((entry) => entry.searchText.includes(term)).map((entry) => entry.recall)
    : [];
  return toDrugSummary(matched, drug);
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

function resolveSeenTimestamp(nowDate: Date, seenThrough?: string): string {
  const nowMs = nowDate.getTime();
  if (!seenThrough) {
    return nowDate.toISOString();
  }
  const parsedMs = Date.parse(seenThrough);
  if (Number.isNaN(parsedMs)) {
    return nowDate.toISOString();
  }
  return new Date(Math.min(parsedMs, nowMs)).toISOString();
}

function laterIsoTimestamp(a: string, b: string): string {
  const aMs = Date.parse(a);
  const bMs = Date.parse(b);
  if (Number.isNaN(aMs)) {
    return b;
  }
  if (Number.isNaN(bMs)) {
    return a;
  }
  return aMs >= bMs ? a : b;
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
      const drugTerm = normalizeSearchTerm(term);
      if (drugTerm.length === 0 || drugTerm.length > MAX_TERM_LENGTH) {
        throw new HttpError(
          `Drug term must be between 1 and ${MAX_TERM_LENGTH} characters.`,
          400,
          'VALIDATION_ERROR',
        );
      }

      const current = load();
      const existing = current.find((item) => item.drugTerm === drugTerm);
      if (existing) {
        return { ...existing };
      }

      if (current.length >= MAX_WATCHLIST_ITEMS) {
        throw new HttpError(
          `A client can watch at most ${MAX_WATCHLIST_ITEMS} drug terms.`,
          409,
          'WATCHLIST_LIMIT_REACHED',
        );
      }

      const timestamp = now().toISOString();
      const item: WatchlistItem = { drugTerm, createdAt: timestamp, lastSeenAt: timestamp };
      current.push(item);
      persist();
      return { ...item };
    },
    remove(term: string): void {
      const drugTerm = normalizeSearchTerm(term);
      items = load().filter((item) => item.drugTerm !== drugTerm);
      persist();
    },
    markSeen(seenThrough?: string): void {
      const targetIso = resolveSeenTimestamp(now(), seenThrough);
      items = load().map((item) => ({
        ...item,
        lastSeenAt: laterIsoTimestamp(item.lastSeenAt, targetIso),
      }));
      persist();
    },
    alerts(): WatchlistAlerts {
      return {
        newRecalls: [],
        updatedRecalls: [],
        truncated: { newRecalls: false, updatedRecalls: false },
      };
    },
  };
}

export function createStaticRecallDataSourceFromData(
  data: SnapshotData,
  options: StaticFromDataOptions = {},
): RecallDataSource {
  const { indexed, byRecallNumber } = buildIndexLookup(data.index);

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
    async listRecalls(query: RecallListQuery, requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      return queryIndexedRecalls(indexed, query);
    },

    async getRecall(recallNumber: string, requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      const found = byRecallNumber.get(recallNumber);
      if (!found) {
        throw new HttpError(
          `Recall ${recallNumber} was not found in the snapshot`,
          404,
          'NOT_FOUND',
        );
      }
      const bucket = detailBucketForReportDate(found.reportDate);
      const extra = data.detailsByBucket[bucket]?.[recallNumber];
      return mergeRecallDetail(found, extra);
    },

    async getDrugSummary(drug: string, requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      return queryDrugSummary(indexed, drug);
    },

    async getSnapshotInfo(requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      return snapshotInfo;
    },

    async listWatchlist(requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      return watchlist.list();
    },

    async addToWatchlist(drugTerm: string) {
      return watchlist.add(drugTerm);
    },

    async removeFromWatchlist(drugTerm: string) {
      watchlist.remove(drugTerm);
    },

    async getWatchlistAlerts(requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      return watchlist.alerts();
    },

    async markWatchlistSeen(seenThrough?: string) {
      watchlist.markSeen(seenThrough);
    },
  };
}

function snapshotUrl(baseUrl: string, file: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/${file}`;
}

async function requestJson<T>(fetchImpl: typeof fetch, url: string): Promise<T> {
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new HttpError(`Could not load ${url} (status ${response.status})`, response.status);
  }
  return (await response.json()) as T;
}

interface LoadedIndex {
  indexed: IndexedRecall[];
  byRecallNumber: Map<string, RecallListItem>;
}

export function createStaticRecallDataSource(
  options: StaticRecallDataSourceOptions = {},
): RecallDataSource {
  const baseUrl = options.baseUrl ?? `${import.meta.env.BASE_URL}snapshot`;
  const fetchImpl = options.fetchImpl ?? fetch;
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const now = options.now ?? (() => new Date());
  const watchlist = createLocalWatchlist(storage, now);

  let metaPromise: Promise<SnapshotInfo> | null = null;
  function loadMeta(): Promise<SnapshotInfo> {
    if (!metaPromise) {
      metaPromise = requestJson<SnapshotMeta>(fetchImpl, snapshotUrl(baseUrl, 'meta.json'))
        .then((meta) => ({
          generatedAt: meta.generatedAt,
          recordCount: meta.recordCount,
          earliestReportDate: meta.earliestReportDate,
          latestReportDate: meta.latestReportDate,
        }))
        .catch((error: unknown) => {
          metaPromise = null;
          throw error;
        });
    }
    return metaPromise;
  }

  let indexPromise: Promise<LoadedIndex> | null = null;
  function loadIndex(): Promise<LoadedIndex> {
    if (!indexPromise) {
      indexPromise = requestJson<RecallListItem[]>(
        fetchImpl,
        snapshotUrl(baseUrl, 'recalls-index.json'),
      )
        .then((items) => buildIndexLookup(items))
        .catch((error: unknown) => {
          indexPromise = null;
          throw error;
        });
    }
    return indexPromise;
  }

  const bucketPromises = new Map<string, Promise<Record<string, SnapshotDetailExtra>>>();
  function loadDetailBucket(bucket: string): Promise<Record<string, SnapshotDetailExtra>> {
    const existing = bucketPromises.get(bucket);
    if (existing) {
      return existing;
    }
    const promise = requestJson<Record<string, SnapshotDetailExtra>>(
      fetchImpl,
      snapshotUrl(baseUrl, `details/${encodeURIComponent(bucket)}.json`),
    ).catch((error: unknown) => {
      bucketPromises.delete(bucket);
      throw error;
    });
    bucketPromises.set(bucket, promise);
    return promise;
  }

  return {
    async listRecalls(query: RecallListQuery, requestOptions?: ReadRequestOptions) {
      const { indexed } = await raceWithAbort(loadIndex(), requestOptions?.signal);
      return queryIndexedRecalls(indexed, query);
    },

    async getRecall(recallNumber: string, requestOptions?: ReadRequestOptions) {
      const { byRecallNumber } = await raceWithAbort(loadIndex(), requestOptions?.signal);
      const found = byRecallNumber.get(recallNumber);
      if (!found) {
        throw new HttpError(
          `Recall ${recallNumber} was not found in the snapshot`,
          404,
          'NOT_FOUND',
        );
      }
      const bucket = detailBucketForReportDate(found.reportDate);
      const details = await raceWithAbort(loadDetailBucket(bucket), requestOptions?.signal);
      return mergeRecallDetail(found, details[recallNumber]);
    },

    async getDrugSummary(drug: string, requestOptions?: ReadRequestOptions) {
      const { indexed } = await raceWithAbort(loadIndex(), requestOptions?.signal);
      return queryDrugSummary(indexed, drug);
    },

    async getSnapshotInfo(requestOptions?: ReadRequestOptions) {
      return raceWithAbort(loadMeta(), requestOptions?.signal);
    },

    async listWatchlist(requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      return watchlist.list();
    },

    async addToWatchlist(drugTerm: string) {
      return watchlist.add(drugTerm);
    },

    async removeFromWatchlist(drugTerm: string) {
      watchlist.remove(drugTerm);
    },

    async getWatchlistAlerts(requestOptions?: ReadRequestOptions) {
      throwIfAborted(requestOptions?.signal);
      return watchlist.alerts();
    },

    async markWatchlistSeen(seenThrough?: string) {
      watchlist.markSeen(seenThrough);
    },
  };
}
