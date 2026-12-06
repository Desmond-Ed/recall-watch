import type { Pool, PoolClient } from 'pg';
import { isPool } from '../db/pool.js';
import type { RecallRow } from './types.js';

export type Queryable = Pool | PoolClient;

export const UPSERT_CHUNK_SIZE = 100;

const INSERT_COLUMNS = [
  'recall_number',
  'event_id',
  'status',
  'classification',
  'product_type',
  'recalling_firm',
  'product_description',
  'reason_for_recall',
  'distribution_pattern',
  'product_quantity',
  'code_info',
  'more_code_info',
  'initial_firm_notification',
  'voluntary_mandated',
  'city',
  'state',
  'country',
  'recall_initiation_date',
  'center_classification_date',
  'termination_date',
  'report_date',
  'brand_names',
  'generic_names',
  'search_text',
  'openfda',
  'raw',
] as const;

const CONFLICT_UPDATE_COLUMNS = INSERT_COLUMNS.filter((column) => column !== 'recall_number');

const CHANGE_PREDICATE = CONFLICT_UPDATE_COLUMNS.map(
  (column) => `recalls.${column} IS DISTINCT FROM EXCLUDED.${column}`,
).join(' OR ');

const INSERT_PREFIX = `INSERT INTO recalls (${INSERT_COLUMNS.join(', ')}) VALUES `;

const INSERT_SUFFIX = ` ON CONFLICT (recall_number) DO UPDATE SET ${CONFLICT_UPDATE_COLUMNS.map(
  (column) => `${column} = EXCLUDED.${column}`,
).join(', ')}, updated_at = now() WHERE ${CHANGE_PREDICATE} RETURNING id`;

function rowValues(row: RecallRow): unknown[] {
  return [
    row.recallNumber,
    row.eventId,
    row.status,
    row.classification,
    row.productType,
    row.recallingFirm,
    row.productDescription,
    row.reasonForRecall,
    row.distributionPattern,
    row.productQuantity,
    row.codeInfo,
    row.moreCodeInfo,
    row.initialFirmNotification,
    row.voluntaryMandated,
    row.city,
    row.state,
    row.country,
    row.recallInitiationDate,
    row.centerClassificationDate,
    row.terminationDate,
    row.reportDate,
    row.brandNames,
    row.genericNames,
    row.searchText,
    row.openfda,
    row.raw,
  ];
}

function deduplicateByRecallNumber(rows: RecallRow[]): RecallRow[] {
  const byNumber = new Map<string, RecallRow>();
  for (const row of rows) {
    byNumber.set(row.recallNumber, row);
  }
  return [...byNumber.values()].sort((a, b) =>
    a.recallNumber < b.recallNumber ? -1 : a.recallNumber > b.recallNumber ? 1 : 0,
  );
}

export interface ExistingRecallState {
  recall_number: string;
  status: string | null;
  classification: string | null;
  termination_date: string | null;
}

export interface RecallChangeInput {
  recallNumber: string;
  statusBefore: string | null;
  statusAfter: string | null;
  classificationBefore: string | null;
  classificationAfter: string | null;
  terminationDateBefore: string | null;
  terminationDateAfter: string | null;
}

async function fetchExistingRecallStates(
  db: Queryable,
  recallNumbers: string[],
): Promise<Map<string, ExistingRecallState>> {
  if (recallNumbers.length === 0) {
    return new Map();
  }
  const result = await db.query<ExistingRecallState>(
    `SELECT recall_number, status, classification, termination_date::text AS termination_date
       FROM recalls
      WHERE recall_number = ANY($1::text[])
      ORDER BY recall_number ASC
        FOR UPDATE`,
    [recallNumbers],
  );
  return new Map(result.rows.map((row) => [row.recall_number, row]));
}

export function buildRecallChanges(
  rows: RecallRow[],
  existing: Map<string, ExistingRecallState>,
): RecallChangeInput[] {
  const changes: RecallChangeInput[] = [];
  for (const row of rows) {
    const previous = existing.get(row.recallNumber);
    if (!previous) {
      continue;
    }
    if (
      previous.status === row.status &&
      previous.classification === row.classification &&
      previous.termination_date === row.terminationDate
    ) {
      continue;
    }
    changes.push({
      recallNumber: row.recallNumber,
      statusBefore: previous.status,
      statusAfter: row.status,
      classificationBefore: previous.classification,
      classificationAfter: row.classification,
      terminationDateBefore: previous.termination_date,
      terminationDateAfter: row.terminationDate,
    });
  }
  return changes;
}

const CHANGE_INSERT_PREFIX = `INSERT INTO recall_changes (
  recall_number,
  status_before,
  status_after,
  classification_before,
  classification_after,
  termination_date_before,
  termination_date_after
) VALUES `;

const CHANGE_COLUMN_COUNT = 7;

async function insertRecallChanges(db: Queryable, changes: RecallChangeInput[]): Promise<void> {
  for (let start = 0; start < changes.length; start += UPSERT_CHUNK_SIZE) {
    const chunk = changes.slice(start, start + UPSERT_CHUNK_SIZE);
    if (chunk.length === 0) {
      continue;
    }

    const parameters: unknown[] = [];
    const tuples = chunk.map((change) => {
      const offset = parameters.length;
      parameters.push(
        change.recallNumber,
        change.statusBefore,
        change.statusAfter,
        change.classificationBefore,
        change.classificationAfter,
        change.terminationDateBefore,
        change.terminationDateAfter,
      );
      const placeholders = Array.from(
        { length: CHANGE_COLUMN_COUNT },
        (_, index) => `$${offset + index + 1}`,
      );
      return `(${placeholders.join(', ')})`;
    });

    await db.query(`${CHANGE_INSERT_PREFIX}${tuples.join(', ')}`, parameters);
  }
}

async function upsertRecallsInClient(db: Queryable, rows: RecallRow[]): Promise<number> {
  const uniqueRows = deduplicateByRecallNumber(rows);
  let written = 0;

  for (let start = 0; start < uniqueRows.length; start += UPSERT_CHUNK_SIZE) {
    const chunk = uniqueRows.slice(start, start + UPSERT_CHUNK_SIZE);
    if (chunk.length === 0) {
      continue;
    }

    const existing = await fetchExistingRecallStates(
      db,
      chunk.map((row) => row.recallNumber),
    );

    const parameters: unknown[] = [];
    const tuples = chunk.map((row) => {
      const values = rowValues(row);
      const offset = parameters.length;
      parameters.push(...values);
      const placeholders = values.map((_, index) => `$${offset + index + 1}`);
      return `(${placeholders.join(', ')})`;
    });

    const result = await db.query(
      `${INSERT_PREFIX}${tuples.join(', ')}${INSERT_SUFFIX}`,
      parameters,
    );
    written += result.rowCount ?? 0;

    await insertRecallChanges(db, buildRecallChanges(chunk, existing));
  }

  return written;
}

export async function upsertRecalls(db: Queryable, rows: RecallRow[]): Promise<number> {
  if (rows.length === 0) {
    return 0;
  }
  if (!isPool(db)) {
    return upsertRecallsInClient(db, rows);
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const written = await upsertRecallsInClient(client, rows);
    await client.query('COMMIT');
    return written;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve the original failure when rollback cannot run.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function countRecalls(db: Queryable): Promise<number> {
  const result = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM recalls');
  return result.rows[0]?.count ?? 0;
}

export async function startSyncRun(db: Queryable): Promise<string> {
  const result = await db.query<{ id: string }>(
    "INSERT INTO sync_runs (status) VALUES ('running') RETURNING id",
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Could not create a sync run');
  }
  return row.id;
}

export interface SyncRunCounts {
  fetched: number;
  upserted: number;
  skipped: number;
  rejected: number;
}

export interface SyncRunOutcome extends SyncRunCounts {
  status: 'success' | 'failed';
  errorMessage?: string | null;
}

export async function finishSyncRun(
  db: Queryable,
  id: string,
  outcome: SyncRunOutcome,
): Promise<void> {
  await db.query(
    `UPDATE sync_runs
       SET finished_at = now(),
           status = $2,
           fetched_count = $3,
           upserted_count = $4,
           skipped_count = $5,
           rejected_count = $6,
           error_message = $7
     WHERE id = $1`,
    [
      id,
      outcome.status,
      outcome.fetched,
      outcome.upserted,
      outcome.skipped,
      outcome.rejected,
      outcome.errorMessage ?? null,
    ],
  );
}
