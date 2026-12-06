import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequiredDatabaseUrl, loadScriptConfig } from '../config.js';
import { closePool, createPool } from '../db/pool.js';
import { loadRepoEnv } from '../env.js';
import { sanitizeErrorMessage } from '../errors.js';
import { collectSecrets } from '../lib/secrets.js';
import { listAllSnapshotRows } from '../recalls/queries.js';
import { buildSnapshotExport } from '../recalls/snapshot.js';

loadRepoEnv();

async function writeFileAtomic(targetPath: string, content: string): Promise<number> {
  const tempPath = `${targetPath}.tmp`;
  await writeFile(tempPath, content);
  await rename(tempPath, targetPath);
  return Buffer.byteLength(content);
}

const config = loadScriptConfig();
const outputDir = fileURLToPath(new URL('../../../web/public/snapshot/', import.meta.url));
const detailsDir = resolve(outputDir, 'details');

try {
  const databaseUrl = getRequiredDatabaseUrl(config, 'DATABASE_URL');
  const pool = createPool(databaseUrl);
  const rows = await listAllSnapshotRows(pool);
  const { index, detailsByBucket, meta } = buildSnapshotExport(rows, new Date().toISOString());

  await mkdir(detailsDir, { recursive: true });

  let detailsTotalBytes = 0;
  const activeDetailFiles = new Set<string>();
  for (const bucket of meta.detailBuckets) {
    const fileName = `${bucket}.json`;
    activeDetailFiles.add(fileName);
    const json = JSON.stringify(detailsByBucket[bucket]);
    detailsTotalBytes += await writeFileAtomic(resolve(detailsDir, fileName), json);
  }

  for (const existing of await readdir(detailsDir)) {
    if (!activeDetailFiles.has(existing)) {
      await rm(resolve(detailsDir, existing), { force: true });
    }
  }
  await rm(resolve(outputDir, 'recalls.json'), { force: true });

  const recallsIndexBytes = await writeFileAtomic(
    resolve(outputDir, 'recalls-index.json'),
    JSON.stringify(index),
  );
  const metaBytes = await writeFileAtomic(
    resolve(outputDir, 'meta.json'),
    `${JSON.stringify(meta, null, 2)}\n`,
  );

  console.log(
    JSON.stringify(
      {
        ...meta,
        outputDir,
        recallsIndexBytes,
        detailsTotalBytes,
        detailBucketCount: meta.detailBuckets.length,
        metaBytes,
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
