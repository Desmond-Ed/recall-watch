import pg from 'pg';
import { getRequiredDatabaseUrl, loadScriptConfig } from '../../src/config.js';
import { runMigrations } from '../../src/db/migrate.js';
import { loadRepoEnv } from '../../src/env.js';
import type { RecallRow } from '../../src/recalls/types.js';
import { mapRecall } from '../../src/recalls/map.js';
import { fixtureRecords } from '../helpers/fixtures.js';

loadRepoEnv();

const config = loadScriptConfig();

export const TEST_DATABASE_URL = getRequiredDatabaseUrl(config, 'TEST_DATABASE_URL');

export function createTestPool(): pg.Pool {
  return new pg.Pool({ connectionString: TEST_DATABASE_URL });
}

export async function resetTestDatabase(pool: pg.Pool): Promise<void> {
  await pool.query('DROP TABLE IF EXISTS watchlist');
  await pool.query('DROP TABLE IF EXISTS recall_changes');
  await pool.query('DROP TABLE IF EXISTS sync_runs');
  await pool.query('DROP TABLE IF EXISTS recalls');
  await pool.query('DROP TABLE IF EXISTS pgmigrations');
  await pool.query('DROP EXTENSION IF EXISTS pg_trgm');
}

export async function migrateTestDatabaseUp(): Promise<void> {
  await runMigrations(TEST_DATABASE_URL, 'up');
}

export async function migrateTestDatabaseDown(): Promise<void> {
  await runMigrations(TEST_DATABASE_URL, 'down', 1000);
}

export function fixtureRows(): RecallRow[] {
  return fixtureRecords.map((record) => {
    const mapped = mapRecall(record);
    if (!mapped.ok) {
      throw new Error('Every saved fixture record should map');
    }
    return mapped.row;
  });
}
