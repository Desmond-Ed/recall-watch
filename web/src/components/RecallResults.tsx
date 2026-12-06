import type { RecallPage } from '../api/types';
import type { LoadState } from '../hooks/useRecalls';
import { displayValue, formatDate, joinNames } from '../lib/format';

export interface RecallResultsProps {
  state: LoadState;
  result: RecallPage | null;
  error: string | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onOpenRecall: (recallNumber: string) => void;
}

function classificationBadgeClass(classification: string | null): string {
  const normalized = classification?.trim().toLowerCase();
  if (normalized === 'class i') {
    return 'badge badge-class-1';
  }
  if (normalized === 'class ii') {
    return 'badge badge-class-2';
  }
  if (normalized === 'class iii') {
    return 'badge badge-class-3';
  }
  return 'badge';
}

export function RecallResults({
  state,
  result,
  error,
  onRetry,
  onPageChange,
  onOpenRecall,
}: RecallResultsProps) {
  if (state === 'idle') {
    return (
      <p className="hint">
        Search by drug name, then narrow by classification, status or report date.
      </p>
    );
  }

  if (state === 'loading') {
    return (
      <p className="hint" role="status">
        Loading recalls...
      </p>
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
    return <p className="hint">No recalls found. Try a different drug name or filter.</p>;
  }

  const { pagination } = result;
  const totalPages = Math.max(pagination.totalPages, 1);

  return (
    <section aria-label="Search results">
      <p className="result-count">
        {pagination.total} matching recall(s). Page {pagination.page} of {totalPages}.
      </p>
      <ul className="recall-list">
        {result.recalls.map((recall) => {
          const names = joinNames(recall.brandNames) || joinNames(recall.genericNames);
          return (
            <li key={recall.recallNumber} className="recall-card">
              <div className="recall-card-header">
                <h2>{recall.recallNumber}</h2>
                <span className={classificationBadgeClass(recall.classification)}>
                  {displayValue(recall.classification)}
                </span>
                <span className="badge badge-muted">{displayValue(recall.status)}</span>
              </div>
              {names && <p className="recall-names">{names}</p>}
              <p>{displayValue(recall.productDescription)}</p>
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
              <button type="button" onClick={() => onOpenRecall(recall.recallNumber)}>
                View recall
              </button>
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
        <span>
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
