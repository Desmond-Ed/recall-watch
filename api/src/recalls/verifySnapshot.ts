import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { detailBucketForReportDate } from './snapshot.js';

export interface SnapshotVerificationSummary {
  schemaVersion: number;
  recordCount: number;
  detailBucketCount: number;
  verifiedDetails: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readJsonFile(filePath: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Missing or unreadable snapshot file ${filePath}: ${message}`, {
      cause: error,
    });
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`Invalid JSON in snapshot file ${filePath}`, { cause: error });
  }
}

export async function verifySnapshotDirectory(
  snapshotDir: string,
): Promise<SnapshotVerificationSummary> {
  const metaRaw = await readJsonFile(resolve(snapshotDir, 'meta.json'));
  if (!isPlainRecord(metaRaw)) {
    throw new Error('meta.json must be a JSON object');
  }

  const { schemaVersion, recordCount, detailBuckets } = metaRaw;
  if (schemaVersion !== 2) {
    throw new Error(`Expected meta.json schemaVersion 2, got ${String(schemaVersion)}`);
  }
  if (typeof recordCount !== 'number' || !Number.isInteger(recordCount) || recordCount <= 0) {
    throw new Error(`Expected positive integer meta.json recordCount, got ${String(recordCount)}`);
  }
  if (
    !Array.isArray(detailBuckets) ||
    detailBuckets.length === 0 ||
    detailBuckets.some((bucket) => typeof bucket !== 'string' || bucket.trim() === '')
  ) {
    throw new Error('Expected non-empty string array for meta.json detailBuckets');
  }

  const indexRaw = await readJsonFile(resolve(snapshotDir, 'recalls-index.json'));
  if (!Array.isArray(indexRaw)) {
    throw new Error('recalls-index.json must be a JSON array');
  }
  if (indexRaw.length !== recordCount) {
    throw new Error(
      `recalls-index.json length (${indexRaw.length}) does not match meta.json recordCount (${recordCount})`,
    );
  }

  const buckets = new Map<string, Record<string, unknown>>();
  let totalBucketEntries = 0;
  for (const bucket of detailBuckets) {
    const bucketPath = resolve(snapshotDir, 'details', `${bucket}.json`);
    const bucketRaw = await readJsonFile(bucketPath);
    if (!isPlainRecord(bucketRaw)) {
      throw new Error(`Detail bucket ${bucket}.json must be a JSON object`);
    }
    buckets.set(bucket, bucketRaw);
    totalBucketEntries += Object.keys(bucketRaw).length;
  }

  for (const item of indexRaw) {
    if (!isPlainRecord(item) || typeof item.recallNumber !== 'string' || !item.recallNumber) {
      throw new Error('Every recalls-index.json entry must have a non-empty recallNumber');
    }
    const reportDate = item.reportDate;
    if (reportDate !== null && reportDate !== undefined && typeof reportDate !== 'string') {
      throw new Error(`Invalid reportDate for recall ${item.recallNumber}`);
    }
    const bucketName = detailBucketForReportDate(reportDate ?? null);
    const bucket = buckets.get(bucketName);
    if (!bucket) {
      throw new Error(
        `Recall ${item.recallNumber} expects detail bucket "${bucketName}" which is not listed in meta.json`,
      );
    }
    if (!Object.hasOwn(bucket, item.recallNumber)) {
      throw new Error(
        `Missing detail entry for ${item.recallNumber} in details/${bucketName}.json`,
      );
    }
  }

  if (totalBucketEntries !== recordCount) {
    throw new Error(
      `Detail buckets contain ${totalBucketEntries} entries, expected ${recordCount} to match meta.json`,
    );
  }

  return {
    schemaVersion,
    recordCount,
    detailBucketCount: detailBuckets.length,
    verifiedDetails: totalBucketEntries,
  };
}
