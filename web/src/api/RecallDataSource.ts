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

export interface ReadRequestOptions {
  signal?: AbortSignal;
}

export interface RecallDataSource {
  listRecalls(query: RecallListQuery, options?: ReadRequestOptions): Promise<RecallPage>;
  getRecall(recallNumber: string, options?: ReadRequestOptions): Promise<RecallDetail>;
  getDrugSummary(drug: string, options?: ReadRequestOptions): Promise<DrugSummary>;
  getSnapshotInfo?(options?: ReadRequestOptions): Promise<SnapshotInfo | null>;
  listWatchlist(options?: ReadRequestOptions): Promise<WatchlistItem[]>;
  addToWatchlist(drugTerm: string): Promise<WatchlistItem>;
  removeFromWatchlist(drugTerm: string): Promise<void>;
  getWatchlistAlerts(options?: ReadRequestOptions): Promise<WatchlistAlerts>;
  markWatchlistSeen(seenThrough?: string): Promise<void>;
}
