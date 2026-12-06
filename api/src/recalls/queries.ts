import { toIsoString } from './present.js';
import type { Queryable } from './repository.js';

export interface RecallListFilters {
  drug?: string;
  classification?: string;
  status?: string;
  since?: string;
  page: number;
  pageSize: number;
}

export interface RecallListRow {
  recall_number: string;
  event_id: string | null;
  status: string | null;
  classification: string | null;
  product_type: string | null;
  recalling_firm: string | null;
  product_description: string | null;
  reason_for_recall: string | null;
  distribution_pattern: string | null;
  brand_names: string[];
  generic_names: string[];
  city: string | null;
  state: string | null;
  country: string | null;
  recall_initiation_date: string | null;
  center_classification_date: string | null;
  termination_date: string | null;
  report_date: string | null;
  updated_at: Date;
}

export interface RecallDetailRow extends RecallListRow {
  product_quantity: string | null;
  code_info: string | null;
  more_code_info: string | null;
  initial_firm_notification: string | null;
  voluntary_mandated: string | null;
  openfda: Record<string, unknown> | null;
  created_at: Date;
}

export interface RecallListResult {
  rows: RecallListRow[];
  total: number;
}

export interface NamedCountRow {
  value: string | null;
  count: number;
}

export interface DrugSummary {
  total: number;
  earliestReportDate: string | null;
  latestReportDate: string | null;
  byClassification: NamedCountRow[];
  byStatus: NamedCountRow[];
}

export const RECALL_LIST_COLUMNS = `
  recalls.recall_number,
  recalls.event_id,
  recalls.status,
  recalls.classification,
  recalls.product_type,
  recalls.recalling_firm,
  recalls.product_description,
  recalls.reason_for_recall,
  recalls.distribution_pattern,
  recalls.brand_names,
  recalls.generic_names,
  recalls.city,
  recalls.state,
  recalls.country,
  recalls.recall_initiation_date::text AS recall_initiation_date,
  recalls.center_classification_date::text AS center_classification_date,
  recalls.termination_date::text AS termination_date,
  recalls.report_date::text AS report_date,
  recalls.updated_at
`;

const SNAPSHOT_COLUMNS = `${RECALL_LIST_COLUMNS},
  recalls.product_quantity,
  recalls.code_info,
  recalls.more_code_info,
  recalls.initial_firm_notification,
  recalls.voluntary_mandated,
  recalls.created_at
`;

const DETAIL_COLUMNS = `${SNAPSHOT_COLUMNS},
  recalls.openfda
`;

export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function drugSearchPattern(drug: string): string {
  const normalized = drug.trim().toLowerCase().replace(/\s+/g, ' ');
  return `%${escapeLikePattern(normalized)}%`;
}

interface FilterClause {
  where: string;
  params: unknown[];
}

function buildFilterClause(filters: RecallListFilters): FilterClause {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.drug !== undefined) {
    params.push(drugSearchPattern(filters.drug));
    clauses.push(`recalls.search_text LIKE $${params.length} ESCAPE '\\'`);
  }
  if (filters.classification !== undefined) {
    params.push(filters.classification);
    clauses.push(`lower(recalls.classification) = lower($${params.length})`);
  }
  if (filters.status !== undefined) {
    params.push(filters.status);
    clauses.push(`lower(recalls.status) = lower($${params.length})`);
  }
  if (filters.since !== undefined) {
    params.push(filters.since);
    clauses.push(`recalls.report_date >= $${params.length}::date`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return { where, params };
}

export async function listRecalls(
  db: Queryable,
  filters: RecallListFilters,
): Promise<RecallListResult> {
  const { where, params } = buildFilterClause(filters);
  const offset = (filters.page - 1) * filters.pageSize;
  const limitIndex = params.length + 1;
  const offsetIndex = params.length + 2;

  const [listResult, countResult] = await Promise.all([
    db.query<RecallListRow>(
      `SELECT ${RECALL_LIST_COLUMNS}
         FROM recalls
         ${where}
        ORDER BY recalls.report_date DESC NULLS LAST, recalls.recall_number ASC
        LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
      [...params, filters.pageSize, offset],
    ),
    db.query<{ total: number }>(`SELECT count(*)::int AS total FROM recalls ${where}`, params),
  ]);

  return { rows: listResult.rows, total: countResult.rows[0]?.total ?? 0 };
}

export async function findRecallByNumber(
  db: Queryable,
  recallNumber: string,
): Promise<RecallDetailRow | null> {
  const result = await db.query<RecallDetailRow>(
    `SELECT ${DETAIL_COLUMNS} FROM recalls WHERE recall_number = $1`,
    [recallNumber],
  );
  return result.rows[0] ?? null;
}

export type SnapshotSourceRow = Omit<RecallDetailRow, 'openfda'>;

export async function listAllSnapshotRows(db: Queryable): Promise<SnapshotSourceRow[]> {
  const result = await db.query<SnapshotSourceRow>(
    `SELECT ${SNAPSHOT_COLUMNS}
       FROM recalls
      ORDER BY recalls.report_date DESC NULLS LAST, recalls.recall_number ASC`,
  );
  return result.rows;
}

export async function listRecentRecallsForDrug(
  db: Queryable,
  drug: string,
  limit: number,
): Promise<RecallListRow[]> {
  const pattern = drugSearchPattern(drug);
  const result = await db.query<RecallListRow>(
    `SELECT ${RECALL_LIST_COLUMNS}
       FROM recalls
      WHERE recalls.search_text LIKE $1 ESCAPE '\\'
      ORDER BY recalls.report_date DESC NULLS LAST, recalls.recall_number ASC
      LIMIT $2`,
    [pattern, limit],
  );
  return result.rows;
}

export async function getDrugSummary(db: Queryable, drug: string): Promise<DrugSummary> {
  const pattern = drugSearchPattern(drug);
  const where = `WHERE recalls.search_text LIKE $1 ESCAPE '\\'`;

  const [totals, classifications, statuses] = await Promise.all([
    db.query<{
      total: number;
      earliest_report_date: string | null;
      latest_report_date: string | null;
    }>(
      `SELECT count(*)::int AS total,
              min(recalls.report_date)::text AS earliest_report_date,
              max(recalls.report_date)::text AS latest_report_date
         FROM recalls
         ${where}`,
      [pattern],
    ),
    db.query<NamedCountRow>(
      `SELECT recalls.classification AS value, count(*)::int AS count
         FROM recalls
         ${where}
        GROUP BY recalls.classification
        ORDER BY count DESC, recalls.classification ASC NULLS LAST`,
      [pattern],
    ),
    db.query<NamedCountRow>(
      `SELECT recalls.status AS value, count(*)::int AS count
         FROM recalls
         ${where}
        GROUP BY recalls.status
        ORDER BY count DESC, recalls.status ASC NULLS LAST`,
      [pattern],
    ),
  ]);

  const summary = totals.rows[0];
  return {
    total: summary?.total ?? 0,
    earliestReportDate: summary?.earliest_report_date ?? null,
    latestReportDate: summary?.latest_report_date ?? null,
    byClassification: classifications.rows,
    byStatus: statuses.rows,
  };
}

export type SyncRunStatus = 'running' | 'success' | 'failed';

export interface SyncStatus {
  lastSuccessfulSyncAt: string | null;
  lastRunStatus: SyncRunStatus | null;
  totalRecalls: number;
}

export async function getSyncStatus(db: Queryable): Promise<SyncStatus> {
  const [lastSuccess, lastRun, total] = await Promise.all([
    db.query<{ finished_at: Date | string }>(
      `SELECT finished_at
         FROM sync_runs
        WHERE status = 'success' AND finished_at IS NOT NULL
        ORDER BY finished_at DESC
        LIMIT 1`,
    ),
    db.query<{ status: SyncRunStatus }>(
      `SELECT status
         FROM sync_runs
        ORDER BY started_at DESC, id DESC
        LIMIT 1`,
    ),
    db.query<{ total: number }>('SELECT count(*)::int AS total FROM recalls'),
  ]);

  const finishedAt = lastSuccess.rows[0]?.finished_at;
  return {
    lastSuccessfulSyncAt: finishedAt ? toIsoString(finishedAt) : null,
    lastRunStatus: lastRun.rows[0]?.status ?? null,
    totalRecalls: total.rows[0]?.total ?? 0,
  };
}
