import type { Pool } from 'pg';
import type { SyncCounts, SyncStore } from '../services/sync.js';
import { finishSyncRun, startSyncRun, upsertRecalls } from './repository.js';
import type { RecallRow } from './types.js';

export function createPostgresSyncStore(pool: Pool): SyncStore {
  return {
    startRun: () => startSyncRun(pool),

    finishRunSuccess: async (id: string, counts: SyncCounts) => {
      await finishSyncRun(pool, id, { status: 'success', ...counts });
    },

    finishRunFailure: async (id: string, counts: SyncCounts, message: string) => {
      await finishSyncRun(pool, id, { status: 'failed', ...counts, errorMessage: message });
    },

    upsertPage: async (rows: RecallRow[]) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const written = await upsertRecalls(client, rows);
        await client.query('COMMIT');
        return written;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
