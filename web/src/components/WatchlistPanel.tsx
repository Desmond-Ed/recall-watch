import { useCallback, useEffect, useRef, useState } from 'react';
import type { RecallDataSource } from '../api/RecallDataSource';
import type { RecallChangeField, WatchlistAlerts, WatchlistItem } from '../api/types';
import { displayValue, formatDate } from '../lib/format';
import { SeverityBadge } from './SeverityBadge';

const FIELD_LABELS: Record<RecallChangeField, string> = {
  status: 'Status',
  classification: 'Classification',
  terminationDate: 'Termination date',
};

export interface WatchlistPanelProps {
  dataSource: RecallDataSource;
  onOpenRecall: (recallNumber: string) => void;
  onSelectDrug?: (drugTerm: string) => void;
  isDemo?: boolean;
  refreshSignal?: number;
}

function isAbortError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === 'AbortError';
}

export function WatchlistPanel({
  dataSource,
  onOpenRecall,
  onSelectDrug,
  isDemo = false,
  refreshSignal = 0,
}: WatchlistPanelProps) {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [alerts, setAlerts] = useState<WatchlistAlerts>({ newRecalls: [], updatedRecalls: [] });
  const [term, setTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const [nextItems, nextAlerts] = await Promise.all([
        dataSource.listWatchlist({ signal }),
        dataSource.getWatchlistAlerts({ signal }),
      ]);
      if (!mountedRef.current || signal?.aborted) {
        return;
      }
      setLoadError(null);
      setItems(nextItems);
      setAlerts(nextAlerts);
    },
    [dataSource],
  );

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    refresh(controller.signal)
      .catch((cause: unknown) => {
        if (cancelled || isAbortError(cause)) {
          return;
        }
        setLoadError(cause instanceof Error ? cause.message : 'Could not load the watch list.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [refresh, attempt, refreshSignal]);

  async function runAction(action: () => Promise<void>) {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await action();
    } catch (cause) {
      if (!mountedRef.current) {
        return;
      }
      setActionError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  }

  async function handleAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const drugTerm = term.trim();
    if (!drugTerm) {
      return;
    }
    await runAction(async () => {
      await dataSource.addToWatchlist(drugTerm);
      if (!mountedRef.current) {
        return;
      }
      setTerm('');
      setNotice(`Now watching ${drugTerm}.`);
      await refresh();
    });
  }

  async function handleRemove(drugTerm: string) {
    await runAction(async () => {
      await dataSource.removeFromWatchlist(drugTerm);
      if (!mountedRef.current) {
        return;
      }
      setNotice(`Stopped watching ${drugTerm}.`);
      await refresh();
    });
  }

  async function handleMarkSeen() {
    await runAction(async () => {
      await dataSource.markWatchlistSeen(alerts.checkedAt);
      if (!mountedRef.current) {
        return;
      }
      setNotice('Alerts marked as seen.');
      await refresh();
    });
  }

  const alertCount = alerts.newRecalls.length + alerts.updatedRecalls.length;
  const isTruncated = Boolean(alerts.truncated?.newRecalls || alerts.truncated?.updatedRecalls);

  return (
    <section aria-label="Watch list" className="watchlist">
      <div className="watchlist-header">
        <div className="watchlist-title-group">
          <h2>Watch list</h2>
          <span className="badge badge-muted" aria-label={`${items.length} of 50 watched drugs`}>
            {items.length} / 50
          </span>
        </div>
        {isDemo && <span className="badge badge-muted">Local browser storage</span>}
      </div>
      <p className="hint">
        {isDemo
          ? 'Recalls for drugs you follow. In static snapshot mode, your watch list is saved in browser localStorage and alerts are empty.'
          : 'Recalls for drugs you follow. The watch list is stored against an anonymous browser id, not an account.'}
      </p>

      <form className="watchlist-form" onSubmit={handleAdd}>
        <label htmlFor="watchlist-term">Drug to watch</label>
        <div className="watchlist-form-row">
          <input
            id="watchlist-term"
            name="watchlist-term"
            type="text"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="e.g. semaglutide"
            maxLength={200}
            autoComplete="off"
          />
          <button type="submit" disabled={busy || !term.trim()}>
            Add to watch list
          </button>
        </div>
      </form>

      {loading && (
        <p className="hint" role="status">
          Loading watch list...
        </p>
      )}

      {notice && (
        <p className="watchlist-notice" role="status">
          {notice}
        </p>
      )}

      {loadError && (
        <div className="state-box state-error" role="alert">
          <p>Could not load the watch list. {loadError}</p>
          <button type="button" onClick={() => setAttempt((current) => current + 1)}>
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <div className="state-box state-error" role="alert">
          <p>Could not update the watch list. {actionError}</p>
        </div>
      )}

      {!loading && !loadError && items.length === 0 && (
        <p className="hint">No drugs on your watch list yet.</p>
      )}

      {items.length > 0 && (
        <ul className="watchlist-items">
          {items.map((item) => (
            <li key={item.drugTerm}>
              {onSelectDrug ? (
                <button
                  type="button"
                  className="watchlist-term-button"
                  onClick={() => onSelectDrug(item.drugTerm)}
                  title={`Search recalls for ${item.drugTerm}`}
                >
                  {item.drugTerm}
                </button>
              ) : (
                <span className="watchlist-term-label">{item.drugTerm}</span>
              )}
              <button
                type="button"
                className="watchlist-remove-button"
                disabled={busy}
                onClick={() => handleRemove(item.drugTerm)}
                aria-label={`Stop watching ${item.drugTerm}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {alertCount > 0 && (
        <div className="watchlist-alerts">
          <div className="watchlist-alerts-header">
            <h3>{alertCount} alert(s) since you last checked</h3>
            <button type="button" disabled={busy} onClick={handleMarkSeen}>
              Mark as seen
            </button>
          </div>

          {isTruncated && (
            <p className="watchlist-truncated">
              Showing the newest 100 alerts per category. Mark alerts as seen to check for older
              updates.
            </p>
          )}

          {alerts.newRecalls.length > 0 && (
            <div>
              <h4>New recalls</h4>
              <ul className="recent-list">
                {alerts.newRecalls.map((alert) => (
                  <li key={`new-${alert.drugTerm}-${alert.recall.recallNumber}`}>
                    <div className="recent-item-info">
                      <strong>{alert.recall.recallNumber}</strong>
                      <span>{alert.drugTerm}</span>
                      <SeverityBadge classification={alert.recall.classification} />
                      <span className="recent-item-date">
                        {formatDate(alert.recall.reportDate)}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`View recall ${alert.recall.recallNumber}`}
                      onClick={() => onOpenRecall(alert.recall.recallNumber)}
                    >
                      View recall
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {alerts.updatedRecalls.length > 0 && (
            <div>
              <h4>Updated recalls</h4>
              <ul className="recent-list">
                {alerts.updatedRecalls.map((alert) => (
                  <li
                    key={`updated-${alert.drugTerm}-${alert.recall.recallNumber}-${alert.changedAt}`}
                  >
                    <div className="recent-item-info">
                      <strong>{alert.recall.recallNumber}</strong>
                      <span>{alert.drugTerm}</span>
                      <SeverityBadge classification={alert.recall.classification} />
                    </div>
                    <ul className="watchlist-changes">
                      {alert.changes.map((change) => (
                        <li
                          key={`${change.field}-${change.before ?? 'none'}-${change.after ?? 'none'}`}
                        >
                          {FIELD_LABELS[change.field]}: {displayValue(change.before)} to{' '}
                          {displayValue(change.after)}
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      aria-label={`View recall ${alert.recall.recallNumber}`}
                      onClick={() => onOpenRecall(alert.recall.recallNumber)}
                    >
                      View recall
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
