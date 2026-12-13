import { useEffect, useRef, useState } from 'react';
import type { RecallDataSource } from '../api/RecallDataSource';
import type { DrugSummary } from '../api/types';
import { formatCount, formatDate } from '../lib/format';
import { SeverityBadge, StatusBadge } from './SeverityBadge';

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

function percentage(part: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((part / total) * 100);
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
        <button
          type="button"
          className="button-primary"
          disabled={watching}
          onClick={handleWatchDrug}
        >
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
        <div className="loading-section" aria-busy="true">
          <p className="hint" role="status">
            Loading summary...
          </p>
          <div className="skeleton-card" aria-hidden="true">
            <span className="skeleton-line skeleton-w-50" />
            <span className="skeleton-line skeleton-w-90" />
            <span className="skeleton-line skeleton-w-70" />
          </div>
        </div>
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
          <div className="summary-stats" aria-label="Summary overview">
            <div className="stat-card">
              <span className="stat-label">Matching recalls</span>
              <strong className="stat-value">{formatCount(summary.total)}</strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Earliest report</span>
              <strong className="stat-value">{formatDate(summary.earliestReportDate)}</strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Latest report</span>
              <strong className="stat-value">{formatDate(summary.latestReportDate)}</strong>
            </div>
          </div>

          <div className="summary-grid">
            <div>
              <h3>By classification</h3>
              {summary.byClassification.length === 0 ? (
                <p className="hint">No classifications.</p>
              ) : (
                <table className="breakdown-table">
                  <thead>
                    <tr>
                      <th scope="col">Classification</th>
                      <th scope="col">Share</th>
                      <th scope="col" className="num-col">
                        Count
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byClassification.map((row) => {
                      const pct = percentage(row.count, summary.total);
                      return (
                        <tr key={row.classification ?? 'none'}>
                          <td>
                            <SeverityBadge classification={row.classification} />
                          </td>
                          <td>
                            <div className="bar-cell">
                              <div className="bar-track" aria-hidden="true">
                                <div className="bar-fill" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="bar-pct">{pct}%</span>
                            </div>
                          </td>
                          <td className="num-col">{formatCount(row.count)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div>
              <h3>By status</h3>
              {summary.byStatus.length === 0 ? (
                <p className="hint">No statuses.</p>
              ) : (
                <table className="breakdown-table">
                  <thead>
                    <tr>
                      <th scope="col">Status</th>
                      <th scope="col">Share</th>
                      <th scope="col" className="num-col">
                        Count
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byStatus.map((row) => {
                      const pct = percentage(row.count, summary.total);
                      return (
                        <tr key={row.status ?? 'none'}>
                          <td>
                            <StatusBadge status={row.status} />
                          </td>
                          <td>
                            <div className="bar-cell">
                              <div className="bar-track" aria-hidden="true">
                                <div className="bar-fill" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="bar-pct">{pct}%</span>
                            </div>
                          </td>
                          <td className="num-col">{formatCount(row.count)}</td>
                        </tr>
                      );
                    })}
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
                  <div className="recent-item-info">
                    <strong>{recall.recallNumber}</strong>
                    <SeverityBadge classification={recall.classification} />
                    <StatusBadge status={recall.status} />
                    <span className="recent-item-date">{formatDate(recall.reportDate)}</span>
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
