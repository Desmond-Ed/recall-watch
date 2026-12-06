import { fileURLToPath } from 'node:url';
import { verifySnapshotDirectory } from '../recalls/verifySnapshot.js';

const snapshotDir = fileURLToPath(new URL('../../../web/public/snapshot/', import.meta.url));

try {
  const summary = await verifySnapshotDirectory(snapshotDir);
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
