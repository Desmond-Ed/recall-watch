import { getRequiredDatabaseUrl, loadScriptConfig } from '../config.js';
import { runMigrations, type MigrationDirection } from '../db/migrate.js';
import { loadRepoEnv } from '../env.js';
import { sanitizeErrorMessage } from '../errors.js';
import { collectSecrets } from '../lib/secrets.js';

loadRepoEnv();

function readDirection(value: string | undefined): MigrationDirection {
  if (value === 'up' || value === 'down') {
    return value;
  }
  throw new Error('Usage: tsx src/scripts/migrate.ts <up|down> [--test]');
}

const args = process.argv.slice(2);
const useTestDatabase = args.includes('--test');
const direction = readDirection(args.find((argument) => argument !== '--test'));
const config = loadScriptConfig();
const databaseKey = useTestDatabase ? 'TEST_DATABASE_URL' : 'DATABASE_URL';

try {
  const databaseUrl = getRequiredDatabaseUrl(config, databaseKey);
  const count = direction === 'down' ? 1 : undefined;
  await runMigrations(databaseUrl, direction, count);
  console.log(`Migrations ${direction} completed for ${databaseKey}.`);
} catch (error) {
  console.error(
    sanitizeErrorMessage(
      error,
      collectSecrets({
        databaseUrl: config.DATABASE_URL,
        testDatabaseUrl: config.TEST_DATABASE_URL,
        openFdaApiKey: config.OPENFDA_API_KEY,
      }),
    ),
  );
  process.exitCode = 1;
}
