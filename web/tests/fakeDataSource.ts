import { vi } from 'vitest';
import type { RecallDataSource } from '../src/api/RecallDataSource';
import type { WatchlistItem } from '../src/api/types';

export const FAKE_WATCHLIST_ITEM: WatchlistItem = {
  drugTerm: 'semaglutide',
  createdAt: '2026-01-01T00:00:00.000Z',
  lastSeenAt: '2026-01-01T00:00:00.000Z',
};

const EMPTY_RECALL_PAGE = {
  recalls: [],
  pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
};

export function createFakeDataSource() {
  const listRecalls = vi.fn<RecallDataSource['listRecalls']>().mockResolvedValue(EMPTY_RECALL_PAGE);
  const getRecall = vi.fn<RecallDataSource['getRecall']>();
  const getDrugSummary = vi.fn<RecallDataSource['getDrugSummary']>();
  const listWatchlist = vi.fn<RecallDataSource['listWatchlist']>().mockResolvedValue([]);
  const addToWatchlist = vi
    .fn<RecallDataSource['addToWatchlist']>()
    .mockResolvedValue(FAKE_WATCHLIST_ITEM);
  const removeFromWatchlist = vi
    .fn<RecallDataSource['removeFromWatchlist']>()
    .mockResolvedValue(undefined);
  const getWatchlistAlerts = vi
    .fn<RecallDataSource['getWatchlistAlerts']>()
    .mockResolvedValue({ newRecalls: [], updatedRecalls: [] });
  const markWatchlistSeen = vi
    .fn<RecallDataSource['markWatchlistSeen']>()
    .mockResolvedValue(undefined);

  const dataSource: RecallDataSource = {
    listRecalls,
    getRecall,
    getDrugSummary,
    listWatchlist,
    addToWatchlist,
    removeFromWatchlist,
    getWatchlistAlerts,
    markWatchlistSeen,
  };

  return {
    dataSource,
    listRecalls,
    getRecall,
    getDrugSummary,
    listWatchlist,
    addToWatchlist,
    removeFromWatchlist,
    getWatchlistAlerts,
    markWatchlistSeen,
  };
}
