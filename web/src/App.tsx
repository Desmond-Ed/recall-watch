import { useEffect, useState } from 'react';
import type { RecallDataSource } from './api/RecallDataSource';
import { httpRecallDataSource } from './api/httpRecallDataSource';
import type { SnapshotInfo } from './api/types';
import { DrugSummaryView } from './components/DrugSummaryView';
import { RecallDetailView } from './components/RecallDetailView';
import { RecallResults } from './components/RecallResults';
import { SearchForm } from './components/SearchForm';
import { WatchlistPanel } from './components/WatchlistPanel';
import { useRecalls } from './hooks/useRecalls';

type View =
  { name: 'search' } | { name: 'detail'; recallNumber: string } | { name: 'summary'; drug: string };

export interface AppProps {
  dataSource?: RecallDataSource;
}

export function App({ dataSource = httpRecallDataSource }: AppProps) {
  const [view, setView] = useState<View>({ name: 'search' });
  const [snapshotInfo, setSnapshotInfo] = useState<SnapshotInfo | null>(null);
  const recalls = useRecalls(dataSource);
  const activeDrug = recalls.submittedQuery?.drug;

  useEffect(() => {
    const getSnapshotInfo = dataSource.getSnapshotInfo;
    if (!getSnapshotInfo) {
      return;
    }
    let cancelled = false;
    getSnapshotInfo
      .call(dataSource)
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
    };
  }, [dataSource]);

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
        {view.name === 'search' && (
          <>
            <SearchForm disabled={recalls.state === 'loading'} onSearch={recalls.search} />
            {activeDrug && (
              <button
                type="button"
                className="summary-link"
                onClick={() => setView({ name: 'summary', drug: activeDrug })}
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
              onOpenRecall={(recallNumber) => setView({ name: 'detail', recallNumber })}
            />
            <WatchlistPanel
              dataSource={dataSource}
              onOpenRecall={(recallNumber) => setView({ name: 'detail', recallNumber })}
            />
          </>
        )}
        {view.name === 'detail' && (
          <RecallDetailView
            dataSource={dataSource}
            recallNumber={view.recallNumber}
            onBack={() => setView({ name: 'search' })}
          />
        )}
        {view.name === 'summary' && (
          <DrugSummaryView
            dataSource={dataSource}
            drug={view.drug}
            onBack={() => setView({ name: 'search' })}
            onOpenRecall={(recallNumber) => setView({ name: 'detail', recallNumber })}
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
