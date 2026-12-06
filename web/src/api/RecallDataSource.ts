import type {
  DrugSummary,
  RecallDetail,
  RecallPage,
  SnapshotInfo,
  WatchlistAlerts,
  WatchlistItem,
} from './types';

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
  listWatchlist(): Promise<WatchlistItem[]>;
  addToWatchlist(drugTerm: string): Promise<WatchlistItem>;
  removeFromWatchlist(drugTerm: string): Promise<void>;
  getWatchlistAlerts(): Promise<WatchlistAlerts>;
  markWatchlistSeen(): Promise<void>;
}
