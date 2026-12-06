import { useEffect, useRef, useState } from 'react';
import type { RecallDataSource } from '../api/RecallDataSource';
import type { DrugSummary } from '../api/types';
import { displayValue, formatDate } from '../lib/format';

export interface DrugSummaryViewProps {
  dataSource: RecallDataSource;
  drug: string;
  onBack: () => void;
  onOpenRecall: (recallNumber: string) => void;
  onWatchAdded?: () => void;
}

function isAbortError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === 'AbortError';
}

export function DrugSummaryView({
  dataSource,
  drug,
  onBack,
  onOpenRecall,
  onWatchAdded,
}: DrugSummaryViewProps) {
  const [summary, setSummary] = useState<DrugSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [watching, setWatching] = useState(false);
  const [watchNotice, setWatchNotice] = useState<string | null>(null);
  const [watchError, setWatchError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
    setWatchNotice(null);
    setWatchError(null);
  }, [drug]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setError(null);
    dataSource
      .getDrugSummary(drug, { signal: controller.signal })
      .then((next) => {
        if (cancelled) {
          return;
        }
        setSummary(next);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled || isAbortError(cause)) {
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Something went wrong.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dataSource, drug, attempt]);

  async function handleWatchDrug() {
    setWatching(true);
    setWatchNotice(null);
    setWatchError(null);
    try {
      const item = await dataSource.addToWatchlist(drug);
      if (!mountedRef.current) {
        return;
      }
      setWatchNotice(`Now watching ${item.drugTerm}.`);
      onWatchAdded?.();
    } catch (cause) {
      if (!mountedRef.current) {
        return;
      }
      setWatchError(cause instanceof Error ? cause.message : 'Could not watch this drug.');
    } finally {
      if (mountedRef.current) {
        setWatching(false);
      }
    }
  }

  return (
    <section aria-label="Drug summary" className="summary-view">
      <div className="view-actions">
        <button type="button" onClick={onBack}>
          Back to search
        </button>
        <button type="button" disabled={watching} onClick={handleWatchDrug}>
          Watch this drug
        </button>
      </div>
      <h2 ref={headingRef} tabIndex={-1}>
        Summary for {drug}
      </h2>
      {watchNotice && (
        <p className="watchlist-notice" role="status">
          {watchNotice}
        </p>
      )}
      {watchError && (
        <div className="state-box state-error" role="alert">
          <p>Could not watch this drug. {watchError}</p>
        </div>
      )}
      {loading && (
        <p className="hint" role="status">
          Loading summary...
        </p>
      )}
      {error && (
        <div className="state-box state-error" role="alert">
          <p>Could not load this summary. {error}</p>
          <button type="button" onClick={() => setAttempt((current) => current + 1)}>
            Retry
          </button>
        </div>
      )}
      {summary && !loading && !error && (
        <>
          <p>
            {summary.total} matching recall(s). Report dates from{' '}
            {formatDate(summary.earliestReportDate)} to {formatDate(summary.latestReportDate)}.
          </p>
          <div className="summary-grid">
            <div>
              <h3>By classification</h3>
              {summary.byClassification.length === 0 ? (
                <p className="hint">No classifications.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Classification</th>
                      <th scope="col">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byClassification.map((row) => (
                      <tr key={row.classification ?? 'none'}>
                        <td>{displayValue(row.classification)}</td>
                        <td>{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div>
              <h3>By status</h3>
              {summary.byStatus.length === 0 ? (
                <p className="hint">No statuses.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Status</th>
                      <th scope="col">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byStatus.map((row) => (
                      <tr key={row.status ?? 'none'}>
                        <td>{displayValue(row.status)}</td>
                        <td>{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
          <h3>Five newest recalls</h3>
          {summary.recentRecalls.length === 0 ? (
            <p className="hint">No recalls to show.</p>
          ) : (
            <ul className="recent-list">
              {summary.recentRecalls.map((recall) => (
                <li key={recall.recallNumber}>
                  <div>
                    <strong>{recall.recallNumber}</strong> {displayValue(recall.classification)},{' '}
                    {formatDate(recall.reportDate)}
                  </div>
                  <button type="button" onClick={() => onOpenRecall(recall.recallNumber)}>
                    View recall
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
