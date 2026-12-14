import { useCallback, useEffect, useState } from 'react';
import type { RecallDataSource } from './api/RecallDataSource';
import { httpRecallDataSource } from './api/httpRecallDataSource';
import type { SnapshotInfo, WatchlistItem } from './api/types';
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
import { useCriticalRecalls, useRecalls } from './hooks/useRecalls';
import { formatCount, formatSnapshotDate } from './lib/format';
import { parseHash, viewToHash, type View } from './lib/hashRoute';

export interface AppProps {
  dataSource?: RecallDataSource;
}

type DetailReturnTarget = { name: 'search' } | { name: 'summary'; drug: string };

function normalizeWatchTerm(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function App({ dataSource = httpRecallDataSource }: AppProps) {
  const [view, setView] = useState<View>(() => parseHash(window.location.hash));
  const [detailReturnTo, setDetailReturnTo] = useState<DetailReturnTarget>({ name: 'search' });
  const [filters, setFilters] = useState<SearchFilters>(EMPTY_SEARCH_FILTERS);
  const [snapshotInfo, setSnapshotInfo] = useState<SnapshotInfo | null>(null);
  const [watchlistRefreshSignal, setWatchlistRefreshSignal] = useState(0);
  const [watchedTerms, setWatchedTerms] = useState<ReadonlySet<string>>(() => new Set());
  const recalls = useRecalls(dataSource);
  const criticalRecalls = useCriticalRecalls(dataSource);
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
        // A missing snapshot header pill must not stop the app from working.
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

  const handleWatchlistItemsChange = useCallback((items: WatchlistItem[]) => {
    setWatchedTerms(new Set(items.map((item) => normalizeWatchTerm(item.drugTerm))));
  }, []);

  const handleAddToWatchlist = useCallback(
    (drugTerm: string) => {
      const trimmed = drugTerm.trim();
      if (!trimmed) {
        return;
      }
      void dataSource
        .addToWatchlist(trimmed)
        .then(() => {
          setWatchedTerms((current) => {
            const next = new Set(current);
            next.add(normalizeWatchTerm(trimmed));
            return next;
          });
          setWatchlistRefreshSignal((current) => current + 1);
        })
        .catch(() => {
          // Watchlist errors are surfaced in the watchlist panel when interacted with directly.
        });
    },
    [dataSource],
  );

  const detailBackLabel = detailReturnTo.name === 'summary' ? 'Back to summary' : 'Back to search';
  const statusPillText = snapshotInfo
    ? `openFDA Dataset Snapshot: ${formatSnapshotDate(snapshotInfo.generatedAt)} · ${formatCount(snapshotInfo.recordCount)} Recalls · Updated Weekly`
    : 'openFDA Drug Enforcement Dataset · Updated Weekly';

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="app-header">
        <div className="app-brand">
          <img
            src="./logo.png"
            alt=""
            className="app-brand-logo"
            width={38}
            height={38}
            aria-hidden="true"
          />
          <div>
            <h1>recall-watch</h1>
            <p className="app-subtitle">openFDA Drug Recall Explorer</p>
          </div>
        </div>

        <div className="header-status-pill" role="status">
          <span className="header-status-dot" aria-hidden="true" />
          <span>{statusPillText}</span>
        </div>

        <nav className="header-links" aria-label="Project links">
          <a
            href="https://github.com/Desmond-Ed/recall-watch"
            target="_blank"
            rel="noreferrer noopener"
          >
            GitHub ↗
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
        <div className="search-pane" hidden={view.name !== 'search'}>
          <SearchForm
            disabled={recalls.state === 'loading'}
            filters={filters}
            onFiltersChange={setFilters}
            onSearch={recalls.search}
            onQuickSearch={handleQuickSearch}
            onReset={recalls.reset}
          />

          <div className="workspace-grid">
            <div className="workspace-primary">
              <RecallResults
                state={recalls.state}
                result={recalls.result}
                error={recalls.error}
                submittedQuery={recalls.submittedQuery}
                activeDrug={activeDrug}
                criticalRecalls={criticalRecalls.recalls}
                criticalState={criticalRecalls.state}
                criticalError={criticalRecalls.error}
                watchedTerms={watchedTerms}
                onRetry={recalls.retry}
                onRetryCritical={criticalRecalls.retry}
                onPageChange={recalls.goToPage}
                onOpenRecall={(recallNumber) =>
                  navigate({ name: 'detail', recallNumber }, { name: 'search' })
                }
                onAddToWatchlist={handleAddToWatchlist}
                onOpenDrugSummary={(drug) => navigate({ name: 'summary', drug })}
                onQuickSearch={handleQuickSearch}
                onRemoveFilter={handleRemoveFilter}
                onReset={handleReset}
              />
            </div>

            <aside className="watchlist-sidebar">
              <WatchlistPanel
                dataSource={dataSource}
                isDemo={snapshotInfo !== null}
                refreshSignal={watchlistRefreshSignal}
                onSelectDrug={handleSelectWatchedDrug}
                onItemsChange={handleWatchlistItemsChange}
                onOpenRecall={(recallNumber) =>
                  navigate({ name: 'detail', recallNumber }, { name: 'search' })
                }
              />
            </aside>
          </div>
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
