import type { DrugSummary, RecallDetail, RecallPage, SnapshotInfo } from './types';

export interface RecallListQuery {
  drug?: string;
  classification?: string;
  status?: string;
  since?: string;
  page?: number;
  pageSize?: number;
}

export interface RecallDataSource {
  listRecalls(query: RecallListQuery): Promise<RecallPage>;
  getRecall(recallNumber: string): Promise<RecallDetail>;
  getDrugSummary(drug: string): Promise<DrugSummary>;
  getSnapshotInfo?(): Promise<SnapshotInfo | null>;
}
