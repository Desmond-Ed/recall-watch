import { useEffect, useState } from 'react';
import type { RecallDataSource } from '../api/RecallDataSource';
import type { DrugSummary } from '../api/types';
import { displayValue, formatDate } from '../lib/format';

export interface DrugSummaryViewProps {
  dataSource: RecallDataSource;
  drug: string;
  onBack: () => void;
  onOpenRecall: (recallNumber: string) => void;
}

export function DrugSummaryView({ dataSource, drug, onBack, onOpenRecall }: DrugSummaryViewProps) {
  const [summary, setSummary] = useState<DrugSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    dataSource
      .getDrugSummary(drug)
      .then((next) => {
        if (cancelled) {
          return;
        }
        setSummary(next);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Something went wrong.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dataSource, drug, attempt]);

  return (
    <section aria-label="Drug summary" className="summary-view">
      <button type="button" onClick={onBack}>
        Back to search
      </button>
      <h2>Summary for {drug}</h2>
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
