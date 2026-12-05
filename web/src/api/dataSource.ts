import type { RecallDataSource } from './RecallDataSource';
import { createHttpRecallDataSource } from './httpRecallDataSource';
import { createStaticRecallDataSource } from './staticRecallDataSource';

export function createConfiguredRecallDataSource(): RecallDataSource {
  if (import.meta.env.MODE === 'demo') {
    return createStaticRecallDataSource();
  }
  return createHttpRecallDataSource();
}
