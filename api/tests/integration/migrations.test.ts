import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestPool,
  migrateTestDatabaseDown,
  migrateTestDatabaseUp,
  resetTestDatabase,
} from './helpers.js';

let pool: pg.Pool;

async function publicTables(): Promise<string[]> {
  const result = await pool.query<{ table_name: string }>(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('recalls', 'recall_changes', 'sync_runs', 'watchlist')
      ORDER BY table_name`,
  );
  return result.rows.map((row) => row.table_name);
}

beforeAll(async () => {
  pool = createTestPool();
  await resetTestDatabase(pool);
});

afterAll(async () => {
  await pool.end();
});

describe('migrations', () => {
  it('applies the schema, rolls it back and applies it again', async () => {
    await migrateTestDatabaseUp();

    expect(await publicTables()).toEqual(['recall_changes', 'recalls', 'sync_runs', 'watchlist']);

    const extension = await pool.query("SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm'");
    expect(extension.rowCount).toBe(1);

    const recallColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'recalls'
          AND column_name = 'first_seen_at'`,
    );
    expect(recallColumns.rows.map((row) => row.column_name)).toEqual(['first_seen_at']);

    const watchlistUniques = await pool.query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE tablename = 'watchlist' ORDER BY indexname",
    );
    const watchlistIndexes = watchlistUniques.rows.map((row) => row.indexname);
    expect(watchlistIndexes).toContain('watchlist_client_id_drug_term_key');
    expect(watchlistIndexes).not.toContain('watchlist_client_id_idx');

    const syncRunColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'sync_runs'
          AND column_name IN ('skipped_count', 'rejected_count')
        ORDER BY column_name`,
    );
    expect(syncRunColumns.rows.map((row) => row.column_name)).toEqual([
      'rejected_count',
      'skipped_count',
    ]);

    const indexes = await pool.query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE tablename = 'recalls' ORDER BY indexname",
    );
    const indexNames = indexes.rows.map((row) => row.indexname);
    expect(indexNames).toContain('recalls_report_date_recall_number_idx');
    expect(indexNames).toContain('recalls_lower_classification_idx');
    expect(indexNames).toContain('recalls_lower_status_idx');
    expect(indexNames).toContain('recalls_search_text_trgm_idx');
    expect(indexNames).not.toContain('recalls_report_date_idx');
    expect(indexNames).not.toContain('recalls_classification_idx');

    await migrateTestDatabaseDown();
    expect(await publicTables()).toEqual([]);

    await migrateTestDatabaseUp();
    expect(await publicTables()).toEqual(['recall_changes', 'recalls', 'sync_runs', 'watchlist']);
  });
});
