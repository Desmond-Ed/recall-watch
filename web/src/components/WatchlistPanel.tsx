import { useCallback, useEffect, useState } from 'react';
import type { RecallDataSource } from '../api/RecallDataSource';
import type {
  NewRecallAlert,
  RecallChangeField,
  UpdatedRecallAlert,
  WatchlistAlerts,
  WatchlistItem,
} from '../api/types';
import { displayValue, formatDate } from '../lib/format';

const FIELD_LABELS: Record<RecallChangeField, string> = {
  status: 'Status',
  classification: 'Classification',
  terminationDate: 'Termination date',
};

export interface WatchlistPanelProps {
  dataSource: RecallDataSource;
  onOpenRecall: (recallNumber: string) => void;
}

function alertReason(alert: NewRecallAlert | UpdatedRecallAlert): string {
  return alert.drugTerm;
}

export function WatchlistPanel({ dataSource, onOpenRecall }: WatchlistPanelProps) {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [alerts, setAlerts] = useState<WatchlistAlerts>({ newRecalls: [], updatedRecalls: [] });
  const [term, setTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    const [nextItems, nextAlerts] = await Promise.all([
      dataSource.listWatchlist(),
      dataSource.getWatchlistAlerts(),
    ]);
    setItems(nextItems);
    setAlerts(nextAlerts);
  }, [dataSource]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    refresh()
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Could not load the watch list.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  async function runAction(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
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
      setTerm('');
      setNotice(`Now watching ${drugTerm}.`);
      await refresh();
    });
  }

  async function handleRemove(drugTerm: string) {
    await runAction(async () => {
      await dataSource.removeFromWatchlist(drugTerm);
      setNotice(`Stopped watching ${drugTerm}.`);
      await refresh();
    });
  }

  async function handleMarkSeen() {
    await runAction(async () => {
      await dataSource.markWatchlistSeen();
      setNotice('Alerts marked as seen.');
      await refresh();
    });
  }

  const alertCount = alerts.newRecalls.length + alerts.updatedRecalls.length;

  return (
    <section aria-label="Watch list" className="watchlist">
      <h2>Watch list</h2>
      <p className="hint">
        Recalls for drugs you follow. The watch list is stored against an anonymous browser id, not
        an account.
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

      {error && (
        <div className="state-box state-error" role="alert">
          <p>Could not update the watch list. {error}</p>
        </div>
      )}

      {!loading && items.length === 0 && <p className="hint">No drugs on your watch list yet.</p>}

      {items.length > 0 && (
        <ul className="watchlist-items">
          {items.map((item) => (
            <li key={item.drugTerm}>
              <span>{item.drugTerm}</span>
              <button
                type="button"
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

          {alerts.newRecalls.length > 0 && (
            <div>
              <h4>New recalls</h4>
              <ul className="recent-list">
                {alerts.newRecalls.map((alert) => (
                  <li key={`new-${alert.recall.recallNumber}`}>
                    <div>
                      <strong>{alert.recall.recallNumber}</strong> {alertReason(alert)},{' '}
                      {displayValue(alert.recall.classification)},{' '}
                      {formatDate(alert.recall.reportDate)}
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
                  <li key={`updated-${alert.recall.recallNumber}-${alert.changedAt}`}>
                    <div>
                      <strong>{alert.recall.recallNumber}</strong> {alertReason(alert)},{' '}
                      {displayValue(alert.recall.classification)}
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
