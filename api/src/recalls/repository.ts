import type { Pool, PoolClient } from 'pg';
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

const INSERT_PREFIX = `INSERT INTO recalls (${INSERT_COLUMNS.join(', ')}) VALUES `;

const INSERT_SUFFIX = ` ON CONFLICT (recall_number) DO UPDATE SET ${CONFLICT_UPDATE_COLUMNS.map(
  (column) => `${column} = EXCLUDED.${column}`,
).join(', ')}, updated_at = now() RETURNING id`;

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
  return [...byNumber.values()];
}

export async function upsertRecalls(db: Queryable, rows: RecallRow[]): Promise<number> {
  const uniqueRows = deduplicateByRecallNumber(rows);
  let written = 0;

  for (let start = 0; start < uniqueRows.length; start += UPSERT_CHUNK_SIZE) {
    const chunk = uniqueRows.slice(start, start + UPSERT_CHUNK_SIZE);
    if (chunk.length === 0) {
      continue;
    }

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
  }

  return written;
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
