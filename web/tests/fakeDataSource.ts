import { vi } from 'vitest';
import type { RecallDataSource } from '../src/api/RecallDataSource';

export function createFakeDataSource() {
  const listRecalls = vi.fn<RecallDataSource['listRecalls']>();
  const getRecall = vi.fn<RecallDataSource['getRecall']>();
  const getDrugSummary = vi.fn<RecallDataSource['getDrugSummary']>();
  const dataSource: RecallDataSource = { listRecalls, getRecall, getDrugSummary };
  return { dataSource, listRecalls, getRecall, getDrugSummary };
}
