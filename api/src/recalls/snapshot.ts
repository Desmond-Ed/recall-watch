import { presentRecallDetail, type RecallDetail } from './present.js';
import type { RecallDetailRow } from './queries.js';

export type SnapshotRecall = Omit<RecallDetail, 'openfda'>;

export interface SnapshotMeta {
  generatedAt: string;
  recordCount: number;
  earliestReportDate: string | null;
  latestReportDate: string | null;
  omittedFields: string[];
}

export function toSnapshotRecord(row: RecallDetailRow): SnapshotRecall {
  const { openfda, ...record } = presentRecallDetail(row);
  void openfda;
  return record;
}

export function buildSnapshotMeta(records: SnapshotRecall[], generatedAt: string): SnapshotMeta {
  const dates = records
    .map((record) => record.reportDate)
    .filter((date): date is string => date !== null)
    .sort();

  return {
    generatedAt,
    recordCount: records.length,
    earliestReportDate: dates[0] ?? null,
    latestReportDate: dates[dates.length - 1] ?? null,
    omittedFields: ['openfda'],
  };
}
