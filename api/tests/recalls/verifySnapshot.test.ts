import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSnapshotExport } from '../../src/recalls/snapshot.js';
import type { SnapshotSourceRow } from '../../src/recalls/queries.js';
import { verifySnapshotDirectory } from '../../src/recalls/verifySnapshot.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'recall-watch-snapshot-'));
  tempDirs.push(dir);
  return dir;
}

function makeRow(recallNumber: string, reportDate: string | null): SnapshotSourceRow {
  return {
    recall_number: recallNumber,
    event_id: 'evt-1',
    status: 'Ongoing',
    classification: 'Class II',
    product_type: 'Drugs',
    recalling_firm: 'Example Pharma',
    product_description: 'Example capsules',
    reason_for_recall: 'Mislabeling',
    distribution_pattern: 'Nationwide',
    brand_names: ['BrandA'],
    generic_names: ['genericA'],
    city: 'Austin',
    state: 'TX',
    country: 'US',
    recall_initiation_date: '2026-01-01',
    center_classification_date: '2026-01-05',
    termination_date: null,
    report_date: reportDate,
    updated_at: new Date('2026-01-10T00:00:00.000Z'),
    product_quantity: '100 bottles',
    code_info: 'LOT 1',
    more_code_info: null,
    initial_firm_notification: 'Letter',
    voluntary_mandated: 'Voluntary: Firm initiated',
    created_at: new Date('2026-01-10T00:00:00.000Z'),
  };
}

async function writeValidSnapshot(dir: string): Promise<void> {
  const { index, detailsByBucket, meta } = buildSnapshotExport(
    [makeRow('D-2026-1', '2026-02-01'), makeRow('D-UNK-1', null)],
    '2026-12-06T00:00:00.000Z',
  );
  await mkdir(join(dir, 'details'), { recursive: true });
  await writeFile(join(dir, 'meta.json'), JSON.stringify(meta));
  await writeFile(join(dir, 'recalls-index.json'), JSON.stringify(index));
  for (const [bucket, data] of Object.entries(detailsByBucket)) {
    await writeFile(join(dir, 'details', `${bucket}.json`), JSON.stringify(data));
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('verifySnapshotDirectory', () => {
  it('passes for a valid v2 snapshot directory', async () => {
    const dir = await makeTempDir();
    await writeValidSnapshot(dir);

    const summary = await verifySnapshotDirectory(dir);

    expect(summary).toEqual({
      schemaVersion: 2,
      recordCount: 2,
      detailBucketCount: 2,
      verifiedDetails: 2,
    });
  });

  it('rejects a snapshot with zero records', async () => {
    const dir = await makeTempDir();
    await mkdir(join(dir, 'details'), { recursive: true });
    await writeFile(
      join(dir, 'meta.json'),
      JSON.stringify({ schemaVersion: 2, recordCount: 0, detailBuckets: [] }),
    );
    await writeFile(join(dir, 'recalls-index.json'), '[]');

    await expect(verifySnapshotDirectory(dir)).rejects.toThrow(/recordCount/);
  });

  it('rejects a snapshot when a detail bucket file is missing', async () => {
    const dir = await makeTempDir();
    await writeValidSnapshot(dir);
    await rm(join(dir, 'details', 'unknown.json'));

    await expect(verifySnapshotDirectory(dir)).rejects.toThrow(/unknown\.json/);
  });

  it('rejects a snapshot when recalls-index.json length mismatches meta.json', async () => {
    const dir = await makeTempDir();
    await writeValidSnapshot(dir);
    await writeFile(join(dir, 'recalls-index.json'), '[]');

    await expect(verifySnapshotDirectory(dir)).rejects.toThrow(/does not match/);
  });

  it('rejects a snapshot when a recall is missing from its detail bucket', async () => {
    const dir = await makeTempDir();
    await writeValidSnapshot(dir);
    await writeFile(join(dir, 'details', '2026.json'), '{}');

    await expect(verifySnapshotDirectory(dir)).rejects.toThrow(/Missing detail entry for D-2026-1/);
  });
});
