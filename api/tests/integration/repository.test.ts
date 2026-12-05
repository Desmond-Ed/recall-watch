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
  await pool.query('TRUNCATE recalls RESTART IDENTITY');
});

afterAll(async () => {
  await pool.end();
});

describe('recalls repository', () => {
  it('upserts the five fixture records and stays at five on a second run', async () => {
    const rows = fixtureRows();

    expect(await upsertRecalls(pool, rows)).toBe(5);
    expect(await countRecalls(pool)).toBe(5);

    expect(await upsertRecalls(pool, rows)).toBe(5);
    expect(await countRecalls(pool)).toBe(5);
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
});
