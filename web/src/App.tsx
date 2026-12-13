import { useCallback, useEffect, useState } from 'react';
import type { RecallDataSource } from './api/RecallDataSource';
import { httpRecallDataSource } from './api/httpRecallDataSource';
import type { SnapshotInfo } from './api/types';
import { DrugSummaryView } from './components/DrugSummaryView';
import { RecallDetailView } from './components/RecallDetailView';
import { RecallResults } from './components/RecallResults';
import {
  EMPTY_SEARCH_FILTERS,
  SearchForm,
  filtersToQuery,
  type SearchFilters,
} from './components/SearchForm';
import { WatchlistPanel } from './components/WatchlistPanel';
import { useRecalls } from './hooks/useRecalls';
import { formatCount } from './lib/format';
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

  const handleQuickSearch = useCallback(
    (nextFilters: SearchFilters) => {
      setFilters(nextFilters);
      recalls.search(filtersToQuery(nextFilters));
    },
    [recalls],
  );

  const handleReset = useCallback(() => {
    setFilters(EMPTY_SEARCH_FILTERS);
    recalls.reset();
  }, [recalls]);

  const handleRemoveFilter = useCallback(
    (field: keyof SearchFilters) => {
      const nextFilters: SearchFilters = { ...filters, [field]: '' };
      setFilters(nextFilters);
      const hasAny = Boolean(
        nextFilters.drug.trim() ||
        nextFilters.classification ||
        nextFilters.status ||
        nextFilters.since,
      );
      if (hasAny) {
        recalls.search(filtersToQuery(nextFilters));
      } else {
        recalls.reset();
      }
    },
    [filters, recalls],
  );

  const handleSelectWatchedDrug = useCallback(
    (drugTerm: string) => {
      const nextFilters: SearchFilters = { ...EMPTY_SEARCH_FILTERS, drug: drugTerm };
      setFilters(nextFilters);
      recalls.search(filtersToQuery(nextFilters));
    },
    [recalls],
  );

  const detailBackLabel = detailReturnTo.name === 'summary' ? 'Back to summary' : 'Back to search';
  const snapshotDate = snapshotInfo ? snapshotInfo.generatedAt.slice(0, 10) : null;
  const hasDateSpan = Boolean(snapshotInfo?.earliestReportDate && snapshotInfo?.latestReportDate);

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="app-header">
        <div className="app-brand">
          <div className="app-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="28" height="28" focusable="false">
              <rect width="32" height="32" rx="7" fill="currentColor" />
              <path d="M16 8v16M8 16h16" stroke="#ffffff" strokeWidth="3.6" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h1>recall-watch</h1>
            <p>Search drug recall records from the free openFDA drug enforcement dataset.</p>
          </div>
        </div>
        <nav className="header-links" aria-label="Project links">
          <a
            href="https://github.com/Desmond-Ed/recall-watch"
            target="_blank"
            rel="noreferrer noopener"
          >
            GitHub
          </a>
          <a
            href="https://open.fda.gov/apis/drug/enforcement/"
            target="_blank"
            rel="noreferrer noopener"
          >
            openFDA API
          </a>
        </nav>
      </header>

      <main id="main-content" className="app-main">
        {snapshotInfo && snapshotDate && (
          <div className="snapshot-banner" role="status">
            <div className="snapshot-banner-main">
              <span className="snapshot-pill">Static snapshot</span>
              <span>
                As of <strong>{snapshotDate}</strong> (generated {snapshotDate}) with{' '}
                <strong>{formatCount(snapshotInfo.recordCount)} recalls</strong>.
                {hasDateSpan && (
                  <>
                    {' '}
                    Report dates: {snapshotInfo.earliestReportDate} to{' '}
                    {snapshotInfo.latestReportDate}.
                  </>
                )}{' '}
                Updated weekly. It is not live data.
              </span>
            </div>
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
          <RecallResults
            state={recalls.state}
            result={recalls.result}
            error={recalls.error}
            submittedQuery={recalls.submittedQuery}
            activeDrug={activeDrug}
            isDemo={snapshotInfo !== null}
            onRetry={recalls.retry}
            onPageChange={recalls.goToPage}
            onOpenRecall={(recallNumber) =>
              navigate({ name: 'detail', recallNumber }, { name: 'search' })
            }
            onOpenDrugSummary={(drug) => navigate({ name: 'summary', drug })}
            onQuickSearch={handleQuickSearch}
            onRemoveFilter={handleRemoveFilter}
            onReset={handleReset}
          />
          <WatchlistPanel
            dataSource={dataSource}
            isDemo={snapshotInfo !== null}
            refreshSignal={watchlistRefreshSignal}
            onSelectDrug={handleSelectWatchedDrug}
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
        <p className="footer-disclaimer">
          <strong>Medical disclaimer:</strong> This is an information tool, not medical advice.
          openFDA recall data does not prove harm. Do not rely on openFDA data to make decisions
          regarding medical care; always speak with a healthcare provider about the risks and
          benefits of FDA-regulated products.
        </p>
        <p className="footer-provenance">
          Data provided by the U.S. Food and Drug Administration (
          <a
            href="https://open.fda.gov/apis/drug/enforcement/"
            target="_blank"
            rel="noreferrer noopener"
          >
            openFDA drug enforcement
          </a>
          ,{' '}
          <a href="https://open.fda.gov/terms/" target="_blank" rel="noreferrer noopener">
            terms
          </a>
          ). Not affiliated with or endorsed by the FDA. Source code on{' '}
          <a
            href="https://github.com/Desmond-Ed/recall-watch"
            target="_blank"
            rel="noreferrer noopener"
          >
            GitHub
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
