import { useCallback, useEffect, useState } from 'react';
import type { RecallDataSource, RecallListQuery } from '../api/RecallDataSource';
import type { RecallListItem, RecallPage } from '../api/types';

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
  reset: () => void;
}

export interface CriticalRecallsState {
  recalls: RecallListItem[];
  state: Exclude<LoadState, 'idle'>;
  error: string | null;
  retry: () => void;
}

const CRITICAL_CLASSIFICATIONS = new Set(['class i', 'class ii']);
const CRITICAL_RECALL_LIMIT = 10;

function isAbortError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === 'AbortError';
}

function isCriticalClassification(classification: string | null | undefined): boolean {
  if (!classification) {
    return false;
  }
  return CRITICAL_CLASSIFICATIONS.has(classification.trim().toLowerCase());
}

export function useCriticalRecalls(dataSource: RecallDataSource): CriticalRecallsState {
  const [recalls, setRecalls] = useState<RecallListItem[]>([]);
  const [state, setState] = useState<Exclude<LoadState, 'idle'>>('loading');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setState('loading');
    setError(null);

    Promise.resolve(
      dataSource.listRecalls({ status: 'Ongoing', pageSize: 50 }, { signal: controller.signal }),
    )
      .then((page) => {
        if (cancelled) {
          return;
        }
        const items = page?.recalls ?? [];
        const critical = items
          .filter((item) => isCriticalClassification(item.classification))
          .slice(0, CRITICAL_RECALL_LIMIT);
        setRecalls(critical);
        setState('success');
      })
      .catch((cause: unknown) => {
        if (cancelled || isAbortError(cause)) {
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Something went wrong.');
        setState('error');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [dataSource, attempt]);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  return { recalls, state, error, retry };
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
    const controller = new AbortController();
    let cancelled = false;
    setState('loading');
    setError(null);
    dataSource
      .listRecalls({ ...submittedQuery, page }, { signal: controller.signal })
      .then((next) => {
        if (cancelled) {
          return;
        }
        setResult(next);
        setState('success');
      })
      .catch((cause: unknown) => {
        if (cancelled || isAbortError(cause)) {
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Something went wrong.');
        setState('error');
      });
    return () => {
      cancelled = true;
      controller.abort();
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

  const reset = useCallback(() => {
    setSubmittedQuery(null);
    setPage(1);
    setResult(null);
    setState('idle');
    setError(null);
  }, []);

  return { submittedQuery, page, result, state, error, search, goToPage, retry, reset };
}
