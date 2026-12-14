import type { RecallListQuery } from '../api/RecallDataSource';
import type { RecallListItem, RecallPage } from '../api/types';
import type { LoadState } from '../hooks/useRecalls';
import { displayValue, formatCount, formatDate, joinNames } from '../lib/format';
import { EMPTY_SEARCH_FILTERS, type SearchFilters } from './SearchForm';
import { CLASSIFICATION_DEFINITIONS, SeverityBadge, StatusBadge } from './SeverityBadge';

export interface RecallResultsProps {
  state: LoadState;
  result: RecallPage | null;
  error: string | null;
  submittedQuery?: RecallListQuery | null;
  activeDrug?: string;
  criticalRecalls?: RecallListItem[];
  criticalState?: Exclude<LoadState, 'idle'>;
  criticalError?: string | null;
  watchedTerms?: ReadonlySet<string>;
  onRetry: () => void;
  onRetryCritical?: () => void;
  onPageChange: (page: number) => void;
  onOpenRecall: (recallNumber: string) => void;
  onAddToWatchlist?: (drugTerm: string) => void;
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

function getWatchTermForRecall(recall: RecallListItem): string {
  const generic = recall.genericNames.map((name) => name.trim()).find(Boolean);
  if (generic) {
    return generic;
  }
  const brand = recall.brandNames.map((name) => name.trim()).find(Boolean);
  if (brand) {
    return brand;
  }
  const firm = recall.recallingFirm?.trim();
  if (firm) {
    return firm;
  }
  return recall.recallNumber;
}

function normalizeTerm(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, ' ');
}

function SeverityLegend() {
  return (
    <div className="severity-guide" aria-label="FDA recall classification guide">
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
  );
}

function LoadingSkeletons({ message }: { message: string }) {
  return (
    <section aria-label="Loading recalls" aria-busy="true" className="loading-section">
      <p className="hint" role="status">
        {message}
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

interface RecallCardListProps {
  recalls: RecallListItem[];
  watchedTerms?: ReadonlySet<string>;
  onOpenRecall: (recallNumber: string) => void;
  onAddToWatchlist?: (drugTerm: string) => void;
}

function RecallCardList({
  recalls,
  watchedTerms,
  onOpenRecall,
  onAddToWatchlist,
}: RecallCardListProps) {
  return (
    <ul className="recall-list">
      {recalls.map((recall) => {
        const names = joinNames(recall.brandNames) || joinNames(recall.genericNames);
        const watchTerm = getWatchTermForRecall(recall);
        const isWatched = watchedTerms?.has(normalizeTerm(watchTerm)) ?? false;

        return (
          <li key={recall.recallNumber} className="recall-card">
            <div className="recall-card-header">
              <div className="recall-card-title-group">
                <h3>{recall.recallNumber}</h3>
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
              <div className="recall-card-actions">
                {onAddToWatchlist && (
                  <button
                    type="button"
                    className={
                      isWatched ? 'recall-watchlist-button is-watched' : 'recall-watchlist-button'
                    }
                    disabled={isWatched}
                    onClick={() => onAddToWatchlist(watchTerm)}
                    aria-label={
                      isWatched ? `${watchTerm} is in watchlist` : `Add ${watchTerm} to Watchlist`
                    }
                  >
                    {isWatched ? 'In Watchlist' : '+ Add to Watchlist'}
                  </button>
                )}
                <button
                  type="button"
                  className="recall-open-button"
                  onClick={() => onOpenRecall(recall.recallNumber)}
                >
                  View recall
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function RecallResults({
  state,
  result,
  error,
  submittedQuery,
  activeDrug,
  criticalRecalls = [],
  criticalState = 'success',
  criticalError = null,
  watchedTerms,
  onRetry,
  onRetryCritical,
  onPageChange,
  onOpenRecall,
  onAddToWatchlist,
  onOpenDrugSummary,
  onQuickSearch,
  onRemoveFilter,
  onReset,
}: RecallResultsProps) {
  const activeChips = getActiveFilterChips(submittedQuery);

  if (state === 'idle') {
    return (
      <section aria-label="Recent Critical Drug Recalls (Class I & II)" className="results-section">
        <SeverityLegend />

        <div className="results-toolbar">
          <div className="results-toolbar-main">
            <h2 className="results-section-title">
              Recent Critical Drug Recalls (Class I &amp; II)
            </h2>
            {criticalState === 'success' && criticalRecalls.length > 0 && (
              <p className="result-count" role="status" aria-live="polite">
                Showing <strong>{criticalRecalls.length}</strong> most recent ongoing Class I &amp;
                II recalls
              </p>
            )}
          </div>
        </div>

        {criticalState === 'loading' && (
          <LoadingSkeletons message="Loading recent critical drug recalls..." />
        )}

        {criticalState === 'error' && (
          <div className="state-box state-error" role="alert">
            <p>Could not load recent critical recalls. {criticalError}</p>
            {onRetryCritical && (
              <button type="button" onClick={onRetryCritical}>
                Retry
              </button>
            )}
          </div>
        )}

        {criticalState === 'success' && criticalRecalls.length > 0 && (
          <RecallCardList
            recalls={criticalRecalls}
            watchedTerms={watchedTerms}
            onOpenRecall={onOpenRecall}
            onAddToWatchlist={onAddToWatchlist}
          />
        )}

        {criticalState === 'success' && criticalRecalls.length === 0 && (
          <div className="state-box state-empty">
            <p className="hint">
              No ongoing Class I or Class II recalls in the current dataset. Use the search bar
              above to explore all drug recalls.
            </p>
          </div>
        )}
      </section>
    );
  }

  if (state === 'loading') {
    return (
      <div className="results-section">
        <SeverityLegend />
        <LoadingSkeletons message="Loading recalls..." />
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="results-section">
        <SeverityLegend />
        <div className="state-box state-error" role="alert">
          <p>Could not load recalls. {error}</p>
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!result || result.recalls.length === 0) {
    return (
      <div className="results-section">
        <SeverityLegend />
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
      </div>
    );
  }

  const { pagination } = result;
  const totalPages = Math.max(pagination.totalPages, 1);
  const recallWord = pagination.total === 1 ? 'recall' : 'recalls';

  return (
    <section aria-label="Search results" className="results-section">
      <SeverityLegend />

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

      <RecallCardList
        recalls={result.recalls}
        watchedTerms={watchedTerms}
        onOpenRecall={onOpenRecall}
        onAddToWatchlist={onAddToWatchlist}
      />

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
