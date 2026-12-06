import { useCallback, useEffect, useState } from 'react';
import type { RecallDataSource } from './api/RecallDataSource';
import { httpRecallDataSource } from './api/httpRecallDataSource';
import type { SnapshotInfo } from './api/types';
import { DrugSummaryView } from './components/DrugSummaryView';
import { RecallDetailView } from './components/RecallDetailView';
import { RecallResults } from './components/RecallResults';
import { EMPTY_SEARCH_FILTERS, SearchForm, type SearchFilters } from './components/SearchForm';
import { WatchlistPanel } from './components/WatchlistPanel';
import { useRecalls } from './hooks/useRecalls';
import { parseHash, viewToHash, type View } from './lib/hashRoute';

export interface AppProps {
  dataSource?: RecallDataSource;
}

type DetailReturnTarget = { name: 'search' } | { name: 'summary'; drug: string };

export function App({ dataSource = httpRecallDataSource }: AppProps) {
  const [view, setView] = useState<View>(() => parseHash(window.location.hash));
  const [detailReturnTo, setDetailReturnTo] = useState<DetailReturnTarget>({ name: 'search' });
  const [filters, setFilters] = useState<SearchFilters>(EMPTY_SEARCH_FILTERS);
  const [snapshotInfo, setSnapshotInfo] = useState<SnapshotInfo | null>(null);
  const [watchlistRefreshSignal, setWatchlistRefreshSignal] = useState(0);
  const recalls = useRecalls(dataSource);
  const activeDrug = recalls.submittedQuery?.drug;

  const navigate = useCallback((nextView: View, returnTo?: DetailReturnTarget) => {
    if (returnTo) {
      setDetailReturnTo(returnTo);
    } else if (nextView.name !== 'detail') {
      setDetailReturnTo({ name: 'search' });
    }
    setView(nextView);
    const nextHash = viewToHash(nextView);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parseHash(window.location.hash);
      setView(parsed);
      if (parsed.name !== 'detail') {
        setDetailReturnTo({ name: 'search' });
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  useEffect(() => {
    const getSnapshotInfo = dataSource.getSnapshotInfo;
    if (!getSnapshotInfo) {
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    getSnapshotInfo
      .call(dataSource, { signal: controller.signal })
      .then((info) => {
        if (!cancelled) {
          setSnapshotInfo(info);
        }
      })
      .catch(() => {
        // A missing snapshot banner must not stop the app from working.
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dataSource]);

  const detailBackLabel = detailReturnTo.name === 'summary' ? 'Back to summary' : 'Back to search';

  return (
    <div className="app">
      <header className="app-header">
        <h1>recall-watch</h1>
        <p>Search drug recall records from the free openFDA drug enforcement dataset.</p>
      </header>
      <main className="app-main">
        {snapshotInfo && (
          <div className="snapshot-banner" role="status">
            <strong>Static snapshot</strong> generated {snapshotInfo.generatedAt.slice(0, 10)} with{' '}
            {snapshotInfo.recordCount} recalls. It is not live data.
          </div>
        )}
        <div className="search-pane" hidden={view.name !== 'search'}>
          <SearchForm
            disabled={recalls.state === 'loading'}
            filters={filters}
            onFiltersChange={setFilters}
            onSearch={recalls.search}
            onReset={recalls.reset}
          />
          {activeDrug && (
            <button
              type="button"
              className="summary-link"
              onClick={() => navigate({ name: 'summary', drug: activeDrug })}
            >
              View drug summary for {activeDrug}
            </button>
          )}
          <RecallResults
            state={recalls.state}
            result={recalls.result}
            error={recalls.error}
            onRetry={recalls.retry}
            onPageChange={recalls.goToPage}
            onOpenRecall={(recallNumber) =>
              navigate({ name: 'detail', recallNumber }, { name: 'search' })
            }
          />
          <WatchlistPanel
            dataSource={dataSource}
            isDemo={snapshotInfo !== null}
            refreshSignal={watchlistRefreshSignal}
            onOpenRecall={(recallNumber) =>
              navigate({ name: 'detail', recallNumber }, { name: 'search' })
            }
          />
        </div>
        {view.name === 'detail' && (
          <RecallDetailView
            dataSource={dataSource}
            recallNumber={view.recallNumber}
            backLabel={detailBackLabel}
            onBack={() => navigate(detailReturnTo)}
          />
        )}
        {view.name === 'summary' && (
          <DrugSummaryView
            dataSource={dataSource}
            drug={view.drug}
            onBack={() => navigate({ name: 'search' })}
            onWatchAdded={() => setWatchlistRefreshSignal((current) => current + 1)}
            onOpenRecall={(recallNumber) =>
              navigate({ name: 'detail', recallNumber }, { name: 'summary', drug: view.drug })
            }
          />
        )}
      </main>
      <footer className="app-footer">
        <p>
          This is an information tool, not medical advice. openFDA recall data does not prove harm.
        </p>
        <p>
          Data source:{' '}
          <a
            href="https://open.fda.gov/apis/drug/enforcement/"
            target="_blank"
            rel="noreferrer noopener"
          >
            openFDA drug enforcement
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
