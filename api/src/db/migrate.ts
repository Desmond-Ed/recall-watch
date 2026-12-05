import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

export const MIGRATIONS_TABLE = 'pgmigrations';

export type MigrationDirection = 'up' | 'down';

function migrationsDirectory(): string {
  const apiDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  return path.join(apiDirectory, 'migrations');
}

export async function runMigrations(
  databaseUrl: string,
  direction: MigrationDirection,
  count?: number,
): Promise<void> {
  await runner({
    databaseUrl,
    dir: migrationsDirectory(),
    migrationsTable: MIGRATIONS_TABLE,
    direction,
    count,
    singleTransaction: true,
  });
}
