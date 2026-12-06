import type { Pool } from 'pg';
import { AppError } from '../errors.js';
import { drugSearchPattern, RECALL_LIST_COLUMNS, type RecallListRow } from '../recalls/queries.js';
import type { Queryable } from '../recalls/repository.js';

export const MAX_WATCHLIST_ITEMS = 50;
export const MAX_ALERTS = 100;

export interface WatchlistRow {
  drug_term: string;
  created_at: Date;
  last_seen_at: Date;
}

export function normalizeDrugTerm(term: string): string {
  return term.trim().toLowerCase();
}

export async function listWatchlist(db: Queryable, clientId: string): Promise<WatchlistRow[]> {
  const result = await db.query<WatchlistRow>(
    `SELECT drug_term, created_at, last_seen_at
       FROM watchlist
      WHERE client_id = $1
      ORDER BY created_at ASC, drug_term ASC`,
    [clientId],
  );
  return result.rows;
}

export interface AddWatchResult {
  row: WatchlistRow;
  created: boolean;
}

async function findWatch(
  db: Queryable,
  clientId: string,
  drugTerm: string,
): Promise<WatchlistRow | null> {
  const result = await db.query<WatchlistRow>(
    `SELECT drug_term, created_at, last_seen_at
       FROM watchlist
      WHERE client_id = $1 AND drug_term = $2`,
    [clientId, drugTerm],
  );
  return result.rows[0] ?? null;
}

function isPool(db: Queryable): db is Pool {
  return typeof (db as Partial<Pool>).connect === 'function';
}

async function addWatchLocked(
  client: Queryable,
  clientId: string,
  drugTerm: string,
): Promise<AddWatchResult> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [clientId]);

  const existing = await findWatch(client, clientId, drugTerm);
  if (existing) {
    return { row: existing, created: false };
  }

  const count = await client.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM watchlist WHERE client_id = $1',
    [clientId],
  );
  if ((count.rows[0]?.count ?? 0) >= MAX_WATCHLIST_ITEMS) {
    throw new AppError(
      409,
      'WATCHLIST_LIMIT_REACHED',
      `A client can watch at most ${MAX_WATCHLIST_ITEMS} drug terms.`,
    );
  }

  const inserted = await client.query<WatchlistRow>(
    `INSERT INTO watchlist (client_id, drug_term)
     VALUES ($1, $2)
     ON CONFLICT (client_id, drug_term) DO NOTHING
     RETURNING drug_term, created_at, last_seen_at`,
    [clientId, drugTerm],
  );
  const insertedRow = inserted.rows[0];
  if (insertedRow) {
    return { row: insertedRow, created: true };
  }

  const raced = await findWatch(client, clientId, drugTerm);
  if (!raced) {
    throw new Error('Could not add the watch term');
  }
  return { row: raced, created: false };
}

export async function addWatch(
  db: Queryable,
  clientId: string,
  term: string,
): Promise<AddWatchResult> {
  const drugTerm = normalizeDrugTerm(term);
  if (!isPool(db)) {
    return addWatchLocked(db, clientId, drugTerm);
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await addWatchLocked(client, clientId, drugTerm);
    await client.query('COMMIT');
    return result;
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

export async function removeWatch(db: Queryable, clientId: string, term: string): Promise<boolean> {
  const result = await db.query('DELETE FROM watchlist WHERE client_id = $1 AND drug_term = $2', [
    clientId,
    normalizeDrugTerm(term),
  ]);
  return (result.rowCount ?? 0) > 0;
}

export async function markWatchlistSeen(
  db: Queryable,
  clientId: string,
  term?: string,
): Promise<void> {
  if (term === undefined) {
    await db.query('UPDATE watchlist SET last_seen_at = now() WHERE client_id = $1', [clientId]);
    return;
  }
  await db.query(
    'UPDATE watchlist SET last_seen_at = now() WHERE client_id = $1 AND drug_term = $2',
    [clientId, normalizeDrugTerm(term)],
  );
}

interface WatchedTerm {
  drug_term: string;
  search_pattern: string;
  last_seen_at: Date;
}

function toWatchedTerms(rows: WatchlistRow[]): WatchedTerm[] {
  return rows.map((row) => ({
    drug_term: row.drug_term,
    search_pattern: drugSearchPattern(row.drug_term),
    last_seen_at: row.last_seen_at,
  }));
}

interface WatchedValues {
  sql: string;
  params: unknown[];
}

function buildWatchedValues(terms: WatchedTerm[]): WatchedValues {
  const params: unknown[] = [];
  const tuples = terms.map((term) => {
    const offset = params.length;
    params.push(term.drug_term, term.search_pattern, term.last_seen_at);
    return `($${offset + 1}::text, $${offset + 2}::text, $${offset + 3}::timestamptz)`;
  });
  return { sql: tuples.join(', '), params };
}

export interface NewAlertRow extends RecallListRow {
  drug_term: string;
}

export interface UpdatedAlertRow extends RecallListRow {
  drug_term: string;
  changed_at: Date;
  status_before: string | null;
  status_after: string | null;
  classification_before: string | null;
  classification_after: string | null;
  termination_date_before: string | null;
  termination_date_after: string | null;
}

export interface WatchlistAlertRows {
  newRecalls: NewAlertRow[];
  updatedRecalls: UpdatedAlertRow[];
}

export async function getWatchlistAlertRows(
  db: Queryable,
  clientId: string,
): Promise<WatchlistAlertRows> {
  const watched = toWatchedTerms(await listWatchlist(db, clientId));
  if (watched.length === 0) {
    return { newRecalls: [], updatedRecalls: [] };
  }

  const { sql, params } = buildWatchedValues(watched);
  const limitIndex = params.length + 1;

  const [newRecalls, updatedRecalls] = await Promise.all([
    db.query<NewAlertRow>(
      `WITH watched (drug_term, search_pattern, last_seen_at) AS (VALUES ${sql})
       SELECT watched.drug_term, ${RECALL_LIST_COLUMNS}
         FROM watched
         JOIN recalls
           ON recalls.search_text LIKE watched.search_pattern ESCAPE '\\'
          AND recalls.first_seen_at > watched.last_seen_at
        ORDER BY recalls.first_seen_at DESC, recalls.recall_number ASC
        LIMIT $${limitIndex}`,
      [...params, MAX_ALERTS],
    ),
    db.query<UpdatedAlertRow>(
      `WITH watched (drug_term, search_pattern, last_seen_at) AS (VALUES ${sql})
       SELECT watched.drug_term,
              changes.changed_at,
              changes.status_before,
              changes.status_after,
              changes.classification_before,
              changes.classification_after,
              changes.termination_date_before::text AS termination_date_before,
              changes.termination_date_after::text AS termination_date_after,
              ${RECALL_LIST_COLUMNS}
         FROM watched
         JOIN recalls
           ON recalls.search_text LIKE watched.search_pattern ESCAPE '\\'
         JOIN recall_changes AS changes
           ON changes.recall_number = recalls.recall_number
          AND changes.changed_at > watched.last_seen_at
        ORDER BY changes.changed_at DESC, recalls.recall_number ASC
        LIMIT $${limitIndex}`,
      [...params, MAX_ALERTS],
    ),
  ]);

  return { newRecalls: newRecalls.rows, updatedRecalls: updatedRecalls.rows };
}
