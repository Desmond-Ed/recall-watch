import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequiredDatabaseUrl, loadScriptConfig } from '../config.js';
import { closePool, createPool } from '../db/pool.js';
import { loadRepoEnv } from '../env.js';
import { sanitizeErrorMessage } from '../errors.js';
import { collectSecrets } from '../lib/secrets.js';
import { listAllRecallDetails } from '../recalls/queries.js';
import { buildSnapshotMeta, toSnapshotRecord } from '../recalls/snapshot.js';

loadRepoEnv();

const config = loadScriptConfig();
const outputDir = fileURLToPath(new URL('../../../web/public/snapshot/', import.meta.url));

try {
  const databaseUrl = getRequiredDatabaseUrl(config, 'DATABASE_URL');
  const pool = createPool(databaseUrl);
  const rows = await listAllRecallDetails(pool);
  const records = rows.map(toSnapshotRecord);
  const meta = buildSnapshotMeta(records, new Date().toISOString());

  await mkdir(outputDir, { recursive: true });

  const recallsJson = JSON.stringify(records);
  const metaJson = `${JSON.stringify(meta, null, 2)}\n`;
  await writeFile(resolve(outputDir, 'recalls.json'), recallsJson);
  await writeFile(resolve(outputDir, 'meta.json'), metaJson);

  console.log(
    JSON.stringify(
      {
        ...meta,
        outputDir,
        recallsBytes: Buffer.byteLength(recallsJson),
        metaBytes: Buffer.byteLength(metaJson),
      },
      null,
      2,
    ),
  );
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
} finally {
  await closePool();
}
