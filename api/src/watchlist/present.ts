import { presentRecallListItem, toIsoString } from '../recalls/present.js';
import type { NewAlertRow, UpdatedAlertRow, WatchlistRow } from './queries.js';

export interface WatchlistItem {
  drugTerm: string;
  createdAt: string;
  lastSeenAt: string;
}

export function presentWatchlistItem(row: WatchlistRow): WatchlistItem {
  return {
    drugTerm: row.drug_term,
    createdAt: toIsoString(row.created_at),
    lastSeenAt: toIsoString(row.last_seen_at),
  };
}

export type RecallChangeField = 'status' | 'classification' | 'terminationDate';

export interface RecallChange {
  field: RecallChangeField;
  before: string | null;
  after: string | null;
}

function pushIfChanged(
  changes: RecallChange[],
  field: RecallChangeField,
  before: string | null,
  after: string | null,
): void {
  if (before !== after) {
    changes.push({ field, before, after });
  }
}

export function presentRecallChanges(row: UpdatedAlertRow): RecallChange[] {
  const changes: RecallChange[] = [];
  pushIfChanged(changes, 'status', row.status_before, row.status_after);
  pushIfChanged(changes, 'classification', row.classification_before, row.classification_after);
  pushIfChanged(
    changes,
    'terminationDate',
    row.termination_date_before,
    row.termination_date_after,
  );
  return changes;
}

export interface NewRecallAlert {
  drugTerm: string;
  recall: ReturnType<typeof presentRecallListItem>;
}

export function presentNewAlert(row: NewAlertRow): NewRecallAlert {
  return {
    drugTerm: row.drug_term,
    recall: presentRecallListItem(row),
  };
}

export interface UpdatedRecallAlert {
  drugTerm: string;
  changedAt: string;
  changes: RecallChange[];
  recall: ReturnType<typeof presentRecallListItem>;
}

export function presentUpdatedAlert(row: UpdatedAlertRow): UpdatedRecallAlert {
  return {
    drugTerm: row.drug_term,
    changedAt: toIsoString(row.changed_at),
    changes: presentRecallChanges(row),
    recall: presentRecallListItem(row),
  };
}
