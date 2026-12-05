import { sanitizeErrorMessage } from '../errors.js';
import { mapRecall } from '../recalls/map.js';
import type { RecallRow } from '../recalls/types.js';
import type { OpenFdaClient } from './openfda/client.js';
import { openFdaRecallSchema } from './openfda/types.js';

export const SYNC_PAGE_LIMIT = 1000;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface SyncCounts {
  fetched: number;
  upserted: number;
  skipped: number;
  rejected: number;
}

export interface SyncLogger {
  info(details: Record<string, unknown>, message: string): void;
  warn(details: Record<string, unknown>, message: string): void;
  debug(details: Record<string, unknown>, message: string): void;
}

export interface SyncStore {
  startRun(): Promise<string>;
  finishRunSuccess(id: string, counts: SyncCounts): Promise<void>;
  finishRunFailure(id: string, counts: SyncCounts, message: string): Promise<void>;
  upsertPage(rows: RecallRow[]): Promise<number>;
}

export interface SyncOptions {
  client: OpenFdaClient;
  store: SyncStore;
  logger: SyncLogger;
  max?: number;
  since?: string;
  now?: () => Date;
  redactValues?: readonly string[];
}

export interface SyncSummary extends SyncCounts {
  runId: string;
  pages: number;
  status: 'success';
}

export function isoDateToFdaDate(value: string): string | null {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}${match[2]}${match[3]}`;
}

export function formatFdaDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function readEventId(record: unknown): string | null {
  if (typeof record !== 'object' || record === null || !('event_id' in record)) {
    return null;
  }
  const value = (record as { event_id?: unknown }).event_id;
  return typeof value === 'string' ? value : null;
}

export async function runSync(options: SyncOptions): Promise<SyncSummary> {
  if (options.max !== undefined && (!Number.isSafeInteger(options.max) || options.max <= 0)) {
    throw new Error('--max must be a positive integer');
  }

  let dateFrom: string | undefined;
  if (options.since !== undefined) {
    const parsed = isoDateToFdaDate(options.since);
    if (!parsed) {
      throw new Error('--since must be a valid YYYY-MM-DD date');
    }
    dateFrom = parsed;
  }

  const now = options.now ?? (() => new Date());
  const dateTo = dateFrom ? formatFdaDate(now()) : undefined;
  const firstPageOptions =
    dateFrom && dateTo ? { limit: SYNC_PAGE_LIMIT, dateFrom, dateTo } : { limit: SYNC_PAGE_LIMIT };

  const runId = await options.store.startRun();
  let fetched = 0;
  let upserted = 0;
  let skipped = 0;
  let rejected = 0;
  let pages = 0;

  try {
    let page = await options.client.fetchRecallsPage(firstPageOptions);

    for (;;) {
      pages += 1;
      const capacity =
        options.max === undefined ? page.results.length : Math.max(0, options.max - fetched);
      const records = page.results.slice(0, capacity);
      const rows: RecallRow[] = [];

      for (const record of records) {
        const parsed = openFdaRecallSchema.safeParse(record);
        if (!parsed.success) {
          rejected += 1;
          options.logger.debug(
            { eventId: readEventId(record) },
            'rejected record that failed schema validation',
          );
          continue;
        }

        const mapped = mapRecall(parsed.data);
        if (mapped.ok) {
          rows.push(mapped.row);
        } else {
          skipped += 1;
          options.logger.debug(
            { eventId: parsed.data.event_id },
            'skipped record without a usable recall_number',
          );
        }
      }

      fetched += records.length;
      if (rows.length > 0) {
        upserted += await options.store.upsertPage(rows);
      }

      options.logger.info({ pages, fetched, upserted, skipped, rejected }, 'sync page processed');

      if (options.max !== undefined && fetched >= options.max) {
        break;
      }
      if (!page.nextUrl) {
        break;
      }
      page = await options.client.fetchNextPage(page.nextUrl);
    }

    const counts = { fetched, upserted, skipped, rejected };
    await options.store.finishRunSuccess(runId, counts);
    return { runId, pages, status: 'success', ...counts };
  } catch (error) {
    const message = sanitizeErrorMessage(error, options.redactValues);
    const counts = { fetched, upserted, skipped, rejected };
    try {
      await options.store.finishRunFailure(runId, counts, message);
    } catch (recordError) {
      options.logger.warn(
        { message: sanitizeErrorMessage(recordError, options.redactValues) },
        'could not record the failed sync run',
      );
    }
    throw new Error(message, { cause: error });
  }
}
