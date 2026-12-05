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
        AND table_name IN ('recalls', 'sync_runs')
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

    expect(await publicTables()).toEqual(['recalls', 'sync_runs']);

    const extension = await pool.query("SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm'");
    expect(extension.rowCount).toBe(1);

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
    expect(indexNames).toContain('recalls_report_date_idx');
    expect(indexNames).toContain('recalls_classification_idx');
    expect(indexNames).toContain('recalls_search_text_trgm_idx');

    await migrateTestDatabaseDown();
    expect(await publicTables()).toEqual([]);

    await migrateTestDatabaseUp();
    expect(await publicTables()).toEqual(['recalls', 'sync_runs']);
  });
});
