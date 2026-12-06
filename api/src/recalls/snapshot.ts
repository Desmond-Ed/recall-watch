import { presentRecallListItem, toIsoString, type RecallListItem } from './present.js';
import type { SnapshotSourceRow } from './queries.js';

export interface SnapshotDetailExtra {
  productQuantity: string | null;
  codeInfo: string | null;
  moreCodeInfo: string | null;
  initialFirmNotification: string | null;
  voluntaryMandated: string | null;
  createdAt: string;
}

export interface SnapshotMeta {
  schemaVersion: 2;
  generatedAt: string;
  recordCount: number;
  earliestReportDate: string | null;
  latestReportDate: string | null;
  omittedFields: string[];
  detailBuckets: string[];
}

export interface SnapshotExport {
  index: RecallListItem[];
  detailsByBucket: Record<string, Record<string, SnapshotDetailExtra>>;
  meta: SnapshotMeta;
}

const REPORT_YEAR_PATTERN = /^(\d{4})-/;

export function detailBucketForReportDate(reportDate: string | null): string {
  if (!reportDate) {
    return 'unknown';
  }
  const match = REPORT_YEAR_PATTERN.exec(reportDate);
  return match ? match[1]! : 'unknown';
}

function toSnapshotDetailExtra(row: SnapshotSourceRow): SnapshotDetailExtra {
  return {
    productQuantity: row.product_quantity,
    codeInfo: row.code_info,
    moreCodeInfo: row.more_code_info,
    initialFirmNotification: row.initial_firm_notification,
    voluntaryMandated: row.voluntary_mandated,
    createdAt: toIsoString(row.created_at),
  };
}

export function buildSnapshotExport(
  rows: SnapshotSourceRow[],
  generatedAt: string,
): SnapshotExport {
  const index: RecallListItem[] = [];
  const detailsByBucket: Record<string, Record<string, SnapshotDetailExtra>> = {};
  const dates: string[] = [];

  for (const row of rows) {
    const item = presentRecallListItem(row);
    index.push(item);

    if (item.reportDate !== null) {
      dates.push(item.reportDate);
    }

    const bucket = detailBucketForReportDate(item.reportDate);
    let bucketMap = detailsByBucket[bucket];
    if (!bucketMap) {
      bucketMap = {};
      detailsByBucket[bucket] = bucketMap;
    }
    bucketMap[item.recallNumber] = toSnapshotDetailExtra(row);
  }

  dates.sort();
  const detailBuckets = Object.keys(detailsByBucket).sort();

  return {
    index,
    detailsByBucket,
    meta: {
      schemaVersion: 2,
      generatedAt,
      recordCount: index.length,
      earliestReportDate: dates[0] ?? null,
      latestReportDate: dates[dates.length - 1] ?? null,
      omittedFields: ['openfda'],
      detailBuckets,
    },
  };
}
