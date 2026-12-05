import { useCallback, useEffect, useState } from 'react';
import type { RecallDataSource, RecallListQuery } from '../api/RecallDataSource';
import type { RecallPage } from '../api/types';

export type LoadState = 'idle' | 'loading' | 'success' | 'error';

export interface RecallsState {
  submittedQuery: RecallListQuery | null;
  page: number;
  result: RecallPage | null;
  state: LoadState;
  error: string | null;
  search: (query: RecallListQuery) => void;
  goToPage: (page: number) => void;
  retry: () => void;
}

export function useRecalls(dataSource: RecallDataSource): RecallsState {
  const [submittedQuery, setSubmittedQuery] = useState<RecallListQuery | null>(null);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<RecallPage | null>(null);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!submittedQuery) {
      return;
    }
    let cancelled = false;
    setState('loading');
    setError(null);
    dataSource
      .listRecalls({ ...submittedQuery, page })
      .then((next) => {
        if (cancelled) {
          return;
        }
        setResult(next);
        setState('success');
      })
      .catch((cause: unknown) => {
        if (cancelled) {
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Something went wrong.');
        setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [dataSource, submittedQuery, page, attempt]);

  const search = useCallback((query: RecallListQuery) => {
    setSubmittedQuery(query);
    setPage(1);
  }, []);

  const goToPage = useCallback((nextPage: number) => {
    setPage(nextPage);
  }, []);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  return { submittedQuery, page, result, state, error, search, goToPage, retry };
}
