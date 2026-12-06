import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countRecalls, upsertRecalls, UPSERT_CHUNK_SIZE } from '../../src/recalls/repository.js';
import type { RecallRow } from '../../src/recalls/types.js';
import {
  createTestPool,
  fixtureRows,
  migrateTestDatabaseUp,
  resetTestDatabase,
} from './helpers.js';

let pool: pg.Pool;

beforeAll(async () => {
  pool = createTestPool();
  await resetTestDatabase(pool);
  await migrateTestDatabaseUp();
});

beforeEach(async () => {
  await pool.query('TRUNCATE recall_changes, watchlist, sync_runs, recalls RESTART IDENTITY');
});

afterAll(async () => {
  await pool.end();
});

describe('recalls repository', () => {
  it('upserts the five fixture records, skips unchanged rows and stays at five', async () => {
    const rows = fixtureRows();

    expect(await upsertRecalls(pool, rows)).toBe(5);
    expect(await countRecalls(pool)).toBe(5);

    const before = await pool.query<{ updated_at: Date }>(
      "SELECT updated_at FROM recalls WHERE recall_number = 'D-321-2016'",
    );
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(await upsertRecalls(pool, rows)).toBe(0);
    expect(await countRecalls(pool)).toBe(5);

    const after = await pool.query<{ updated_at: Date }>(
      "SELECT updated_at FROM recalls WHERE recall_number = 'D-321-2016'",
    );
    expect(after.rows[0]!.updated_at.getTime()).toBe(before.rows[0]!.updated_at.getTime());
  });

  it('updates a changed field and moves updated_at forward', async () => {
    const rows = fixtureRows();
    await upsertRecalls(pool, rows);

    const first = await pool.query<{ updated_at: Date }>(
      "SELECT updated_at FROM recalls WHERE recall_number = 'D-321-2016'",
    );
    const firstUpdatedAt = first.rows[0]!.updated_at;

    await new Promise((resolve) => setTimeout(resolve, 10));

    const changed = rows.map((row) =>
      row.recallNumber === 'D-321-2016'
        ? { ...row, productDescription: 'Updated description' }
        : row,
    );
    await upsertRecalls(pool, changed);

    const second = await pool.query<{ product_description: string; updated_at: Date }>(
      "SELECT product_description, updated_at FROM recalls WHERE recall_number = 'D-321-2016'",
    );

    expect(second.rows[0]!.product_description).toBe('Updated description');
    expect(second.rows[0]!.updated_at.getTime()).toBeGreaterThan(firstUpdatedAt.getTime());
    expect(await countRecalls(pool)).toBe(5);
  });

  it('handles more than one chunk in a single call', async () => {
    const template = fixtureRows()[0]!;
    const total = UPSERT_CHUNK_SIZE + 50;
    const rows: RecallRow[] = Array.from({ length: total }, (_, index) => ({
      ...template,
      recallNumber: `CHUNK-${index}`,
    }));

    expect(await upsertRecalls(pool, rows)).toBe(total);
    expect(await countRecalls(pool)).toBe(total);
  });

  it('returns zero for an empty batch', async () => {
    expect(await upsertRecalls(pool, [])).toBe(0);
  });

  it('deduplicates repeated recall numbers within the same batch using the last row', async () => {
    const base = fixtureRows()[0]!;
    const updated = { ...base, productDescription: 'Latest version in batch' };

    expect(await upsertRecalls(pool, [base, updated])).toBe(1);
    expect(await countRecalls(pool)).toBe(1);

    const saved = await pool.query<{ product_description: string }>(
      'SELECT product_description FROM recalls WHERE recall_number = $1',
      [base.recallNumber],
    );
    expect(saved.rows[0]!.product_description).toBe('Latest version in batch');
  });

  it('records a change row when the status changes', async () => {
    const rows = fixtureRows();
    await upsertRecalls(pool, rows);

    const changed = rows.map((row) =>
      row.recallNumber === 'D-0115-2026' ? { ...row, status: 'Terminated' } : row,
    );
    await upsertRecalls(pool, changed);

    const changes = await pool.query<{
      recall_number: string;
      status_before: string | null;
      status_after: string | null;
    }>('SELECT recall_number, status_before, status_after FROM recall_changes');

    expect(changes.rows).toEqual([
      {
        recall_number: 'D-0115-2026',
        status_before: 'Ongoing',
        status_after: 'Terminated',
      },
    ]);
  });

  it('records classification and termination date changes', async () => {
    const rows = fixtureRows();
    await upsertRecalls(pool, rows);

    const before = await pool.query<{
      classification: string | null;
      termination_date: string | null;
    }>(
      "SELECT classification, termination_date::text AS termination_date FROM recalls WHERE recall_number = 'D-1285-2020'",
    );
    const changed = rows.map((row) =>
      row.recallNumber === 'D-1285-2020'
        ? { ...row, classification: 'Class I', terminationDate: '2026-01-01' }
        : row,
    );
    await upsertRecalls(pool, changed);

    const change = await pool.query<{
      classification_before: string | null;
      classification_after: string | null;
      termination_date_before: string | null;
      termination_date_after: string | null;
    }>(
      `SELECT classification_before,
              classification_after,
              termination_date_before::text AS termination_date_before,
              termination_date_after::text AS termination_date_after
         FROM recall_changes`,
    );

    expect(change.rows[0]).toEqual({
      classification_before: before.rows[0]!.classification,
      classification_after: 'Class I',
      termination_date_before: before.rows[0]!.termination_date,
      termination_date_after: '2026-01-01',
    });
  });

  it('does not record a change when only an untracked field changes', async () => {
    const rows = fixtureRows();
    await upsertRecalls(pool, rows);

    const changed = rows.map((row) =>
      row.recallNumber === 'D-0115-2026'
        ? { ...row, productDescription: 'A new product description' }
        : row,
    );
    await upsertRecalls(pool, changed);

    const changes = await pool.query('SELECT 1 FROM recall_changes');
    expect(changes.rowCount).toBe(0);
  });

  it('keeps first_seen_at when a recall is updated', async () => {
    const rows = fixtureRows();
    await upsertRecalls(pool, rows);

    const before = await pool.query<{ first_seen_at: Date }>(
      "SELECT first_seen_at FROM recalls WHERE recall_number = 'D-0115-2026'",
    );

    await new Promise((resolve) => setTimeout(resolve, 10));

    const changed = rows.map((row) =>
      row.recallNumber === 'D-0115-2026' ? { ...row, status: 'Completed' } : row,
    );
    await upsertRecalls(pool, changed);

    const after = await pool.query<{ first_seen_at: Date; status: string }>(
      "SELECT first_seen_at, status FROM recalls WHERE recall_number = 'D-0115-2026'",
    );

    expect(after.rows[0]!.status).toBe('Completed');
    expect(after.rows[0]!.first_seen_at.getTime()).toBe(before.rows[0]!.first_seen_at.getTime());
  });
});
