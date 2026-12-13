import type { RecallListQuery } from '../api/RecallDataSource';
import type { RecallPage } from '../api/types';
import type { LoadState } from '../hooks/useRecalls';
import { displayValue, formatCount, formatDate, joinNames } from '../lib/format';
import { EMPTY_SEARCH_FILTERS, type SearchFilters } from './SearchForm';
import {
  CLASSIFICATION_DEFINITIONS,
  SeverityBadge,
  StatusBadge,
  getClassificationDefinition,
} from './SeverityBadge';

interface SampleSearch {
  label: string;
  filters: SearchFilters;
}

const SAMPLE_SEARCHES: readonly SampleSearch[] = [
  { label: 'semaglutide', filters: { ...EMPTY_SEARCH_FILTERS, drug: 'semaglutide' } },
  { label: 'metformin', filters: { ...EMPTY_SEARCH_FILTERS, drug: 'metformin' } },
  { label: 'ibuprofen', filters: { ...EMPTY_SEARCH_FILTERS, drug: 'ibuprofen' } },
  {
    label: 'Class I: Ongoing',
    filters: { ...EMPTY_SEARCH_FILTERS, classification: 'Class I', status: 'Ongoing' },
  },
];

export interface RecallResultsProps {
  state: LoadState;
  result: RecallPage | null;
  error: string | null;
  submittedQuery?: RecallListQuery | null;
  activeDrug?: string;
  isDemo?: boolean;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onOpenRecall: (recallNumber: string) => void;
  onOpenDrugSummary?: (drug: string) => void;
  onQuickSearch?: (filters: SearchFilters) => void;
  onRemoveFilter?: (field: keyof SearchFilters) => void;
  onReset?: () => void;
}

interface ActiveFilterChip {
  field: keyof SearchFilters;
  label: string;
}

function getActiveFilterChips(query: RecallListQuery | null | undefined): ActiveFilterChip[] {
  if (!query) {
    return [];
  }
  const chips: ActiveFilterChip[] = [];
  if (query.drug) {
    chips.push({ field: 'drug', label: `Drug: ${query.drug}` });
  }
  if (query.classification) {
    chips.push({ field: 'classification', label: query.classification });
  }
  if (query.status) {
    chips.push({ field: 'status', label: `Status: ${query.status}` });
  }
  if (query.since) {
    chips.push({ field: 'since', label: `Since: ${query.since}` });
  }
  return chips;
}

export function RecallResults({
  state,
  result,
  error,
  submittedQuery,
  activeDrug,
  isDemo = false,
  onRetry,
  onPageChange,
  onOpenRecall,
  onOpenDrugSummary,
  onQuickSearch,
  onRemoveFilter,
  onReset,
}: RecallResultsProps) {
  const activeChips = getActiveFilterChips(submittedQuery);

  if (state === 'idle') {
    return (
      <section aria-label="Getting started" className="idle-panel">
        <div className="idle-intro">
          <p className="hint">
            Search by drug name, then narrow by classification, status or report date.
          </p>
          {onQuickSearch && (
            <div className="quick-searches">
              <span className="quick-searches-label">Try a sample search:</span>
              <div className="quick-searches-list">
                {SAMPLE_SEARCHES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    className="chip-button"
                    onClick={() => onQuickSearch(sample.filters)}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="severity-guide" aria-label="FDA recall classification guide">
          <h2 className="severity-guide-title">FDA recall classifications</h2>
          <dl className="severity-guide-grid">
            {CLASSIFICATION_DEFINITIONS.map((def) => (
              <div key={def.code} className="severity-guide-item">
                <dt>
                  <SeverityBadge classification={def.code} showShortRisk />
                </dt>
                <dd>{def.description}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    );
  }

  if (state === 'loading') {
    return (
      <section aria-label="Loading search results" aria-busy="true" className="loading-section">
        <p className="hint" role="status">
          {isDemo ? 'Loading recalls from the static snapshot...' : 'Loading recalls...'}
        </p>
        <div className="skeleton-list" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="skeleton-card">
              <div className="skeleton-row">
                <span className="skeleton-pill skeleton-w-28" />
                <span className="skeleton-pill skeleton-w-20" />
                <span className="skeleton-pill skeleton-w-20" />
              </div>
              <span className="skeleton-line skeleton-w-50" />
              <span className="skeleton-line skeleton-w-90" />
              <span className="skeleton-line skeleton-w-70" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (state === 'error') {
    return (
      <div className="state-box state-error" role="alert">
        <p>Could not load recalls. {error}</p>
        <button type="button" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  if (!result || result.recalls.length === 0) {
    return (
      <section aria-label="No search results" className="state-box state-empty">
        <h2 className="state-empty-title">No recalls found.</h2>
        <p className="hint">
          Try a different drug name, generic ingredient, manufacturer, or broaden your filters.
        </p>
        {activeChips.length > 0 && (
          <div className="active-filters" aria-label="Active filters">
            {activeChips.map((chip) => (
              <span key={chip.field} className="filter-chip">
                <span>{chip.label}</span>
                {onRemoveFilter && (
                  <button
                    type="button"
                    className="filter-chip-remove"
                    aria-label={`Remove filter ${chip.label}`}
                    onClick={() => onRemoveFilter(chip.field)}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        <div className="state-empty-actions">
          {onReset && (
            <button type="button" className="button-primary" onClick={onReset}>
              Clear filters
            </button>
          )}
          {onQuickSearch && (
            <button
              type="button"
              onClick={() => onQuickSearch({ ...EMPTY_SEARCH_FILTERS, drug: 'semaglutide' })}
            >
              Try semaglutide
            </button>
          )}
        </div>
      </section>
    );
  }

  const { pagination } = result;
  const totalPages = Math.max(pagination.totalPages, 1);
  const recallWord = pagination.total === 1 ? 'recall' : 'recalls';

  return (
    <section aria-label="Search results" className="results-section">
      <div className="results-toolbar">
        <div className="results-toolbar-main">
          <p className="result-count" role="status" aria-live="polite">
            <strong>{formatCount(pagination.total)}</strong> matching {recallWord}. Page{' '}
            {pagination.page} of {totalPages}.
          </p>
          {activeDrug && onOpenDrugSummary && (
            <button
              type="button"
              className="summary-link"
              onClick={() => onOpenDrugSummary(activeDrug)}
            >
              View drug summary for {activeDrug}
            </button>
          )}
        </div>
        {activeChips.length > 0 && (
          <div className="active-filters" aria-label="Active filters">
            {activeChips.map((chip) => (
              <span key={chip.field} className="filter-chip">
                <span>{chip.label}</span>
                {onRemoveFilter && (
                  <button
                    type="button"
                    className="filter-chip-remove"
                    aria-label={`Remove filter ${chip.label}`}
                    onClick={() => onRemoveFilter(chip.field)}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
            {onReset && activeChips.length > 1 && (
              <button type="button" className="link-button" onClick={onReset}>
                Clear all
              </button>
            )}
          </div>
        )}
      </div>

      <ul className="recall-list">
        {result.recalls.map((recall) => {
          const names = joinNames(recall.brandNames) || joinNames(recall.genericNames);
          const def = getClassificationDefinition(recall.classification);
          const cardClass = def?.level === 1 ? 'recall-card recall-card-class-1' : 'recall-card';

          return (
            <li key={recall.recallNumber} className={cardClass}>
              <div className="recall-card-header">
                <div className="recall-card-title-group">
                  <h2>{recall.recallNumber}</h2>
                  <SeverityBadge classification={recall.classification} />
                  <StatusBadge status={recall.status} />
                </div>
                <span className="recall-card-date">Reported {formatDate(recall.reportDate)}</span>
              </div>
              {names && <p className="recall-names">{names}</p>}
              <p className="recall-description">{displayValue(recall.productDescription)}</p>
              {recall.reasonForRecall && (
                <p className="recall-reason">
                  <strong>Reason:</strong> {recall.reasonForRecall}
                </p>
              )}
              <div className="recall-card-footer">
                <dl className="recall-meta">
                  <div>
                    <dt>Recalling firm</dt>
                    <dd>{displayValue(recall.recallingFirm)}</dd>
                  </div>
                  <div>
                    <dt>Report date</dt>
                    <dd>{formatDate(recall.reportDate)}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  className="recall-open-button"
                  onClick={() => onOpenRecall(recall.recallNumber)}
                >
                  View recall
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <nav className="pagination" aria-label="Pagination">
        <button
          type="button"
          disabled={pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          Previous
        </button>
        <span className="pagination-status">
          Page {pagination.page} of {totalPages}
        </span>
        <button
          type="button"
          disabled={pagination.page >= totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next
        </button>
      </nav>
    </section>
  );
}
