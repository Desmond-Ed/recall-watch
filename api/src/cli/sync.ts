import { parseArgs } from 'node:util';
import { getRequiredDatabaseUrl, loadScriptConfig } from '../config.js';
import { closePool, createPool } from '../db/pool.js';
import { loadRepoEnv } from '../env.js';
import { sanitizeErrorMessage } from '../errors.js';
import { collectSecrets } from '../lib/secrets.js';
import { createLogger } from '../logger.js';
import { createPostgresSyncStore } from '../recalls/postgresSyncStore.js';
import { createOpenFdaClient } from '../services/openfda/client.js';
import { runSync } from '../services/sync.js';

loadRepoEnv();

let redactValues: string[] = [];
const controller = new AbortController();
const handleSignal = () => {
  controller.abort();
};
process.on('SIGINT', handleSignal);
process.on('SIGTERM', handleSignal);

try {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      max: { type: 'string' },
      since: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  });

  const config = loadScriptConfig();
  const databaseUrl = getRequiredDatabaseUrl(config, 'DATABASE_URL');
  redactValues = collectSecrets({
    databaseUrl,
    testDatabaseUrl: config.TEST_DATABASE_URL,
    openFdaApiKey: config.OPENFDA_API_KEY,
  });
  const logger = createLogger(config);

  const max = values.max === undefined ? undefined : Number(values.max);
  const pool = createPool(databaseUrl, logger);
  const client = createOpenFdaClient({ apiKey: config.OPENFDA_API_KEY, logger });
  const store = createPostgresSyncStore(pool);

  const summary = await runSync({
    client,
    store,
    logger,
    max,
    since: values.since,
    redactValues,
    signal: controller.signal,
  });

  logger.info(summary, 'sync finished');
} catch (error) {
  console.error(sanitizeErrorMessage(error, redactValues));
  process.exitCode = 1;
} finally {
  process.off('SIGINT', handleSignal);
  process.off('SIGTERM', handleSignal);
  await closePool();
}
