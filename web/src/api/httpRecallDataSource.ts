import { HttpError } from './errors';
import type { ReadRequestOptions, RecallDataSource, RecallListQuery } from './RecallDataSource';
import { defaultStorage, type StorageLike } from './storage';
import type {
  ApiErrorBody,
  DrugSummaryResponse,
  RecallDetailResponse,
  RecallListResponse,
  WatchlistAlertsResponse,
  WatchlistItemResponse,
  WatchlistListResponse,
} from './types';

export { HttpError };

const DEFAULT_BASE_URL = '/api';
const DEFAULT_TIMEOUT_MS = 15_000;
const CLIENT_ID_STORAGE_KEY = 'recall-watch.client-id';
const CLIENT_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export interface HttpRecallDataSourceOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  clientId?: string;
  storage?: StorageLike | null;
  timeoutMs?: number;
}

function fallbackClientId(): string {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
    return `web-${hex}`;
  }
  const random = Math.random().toString(36).slice(2);
  return `web-${Date.now().toString(36)}-${random}`.slice(0, 128);
}

function createClientIdResolver(
  explicit: string | undefined,
  storage: StorageLike | null,
): () => string {
  let cached: string | null = explicit ?? null;
  return () => {
    if (cached) {
      return cached;
    }
    try {
      const stored = storage?.getItem(CLIENT_ID_STORAGE_KEY);
      if (stored && CLIENT_ID_PATTERN.test(stored)) {
        cached = stored;
        return stored;
      }
    } catch {
      // Ignore storage errors and fall back to a generated id.
    }
    const generated =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : fallbackClientId();
    try {
      storage?.setItem(CLIENT_ID_STORAGE_KEY, generated);
    } catch {
      // A blocked storage must not stop requests.
    }
    cached = generated;
    return generated;
  };
}

function createRequestSignal(
  timeoutMs: number,
  callerSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  const onCallerAbort = () => {
    controller.abort();
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    },
  };
}

function buildQueryString(query: RecallListQuery): string {
  const params = new URLSearchParams();
  const drug = query.drug?.trim();
  if (drug) {
    params.set('drug', drug);
  }
  if (query.classification) {
    params.set('classification', query.classification);
  }
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.since) {
    params.set('since', query.since);
  }
  if (query.page !== undefined) {
    params.set('page', String(query.page));
  }
  if (query.pageSize !== undefined) {
    params.set('pageSize', String(query.pageSize));
  }
  const queryString = params.toString();
  return queryString ? `?${queryString}` : '';
}

async function readErrorMessage(response: Response): Promise<{ message: string; code?: string }> {
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    if (body.error?.message) {
      return { message: body.error.message, code: body.error.code };
    }
  } catch {
    // The response was not JSON, so fall back to a generic message.
  }
  return { message: `Request failed with status ${response.status}` };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  clientId?: boolean;
  signal?: AbortSignal;
}

export function createHttpRecallDataSource(
  options: HttpRecallDataSourceOptions = {},
): RecallDataSource {
  const configuredBaseUrl =
    options.baseUrl ?? (import.meta.env.VITE_API_BASE_URL?.trim() || DEFAULT_BASE_URL);
  const baseUrl = configuredBaseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const resolveClientId = createClientIdResolver(
    options.clientId,
    options.storage === undefined ? defaultStorage() : options.storage,
  );

  async function send(path: string, requestOptions: RequestOptions = {}): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (requestOptions.clientId) {
      headers['X-Client-Id'] = resolveClientId();
    }
    if (requestOptions.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const { signal, cleanup } = createRequestSignal(timeoutMs, requestOptions.signal);
    const init: RequestInit = { headers, signal };
    if (requestOptions.method && requestOptions.method !== 'GET') {
      init.method = requestOptions.method;
    }
    if (requestOptions.body !== undefined) {
      init.body = JSON.stringify(requestOptions.body);
    }

    try {
      const response = await fetchImpl(`${baseUrl}${path}`, init);
      if (!response.ok) {
        const { message, code } = await readErrorMessage(response);
        throw new HttpError(message, response.status, code);
      }
      return response;
    } finally {
      cleanup();
    }
  }

  async function requestJson<T>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
    const response = await send(path, requestOptions);
    return (await response.json()) as T;
  }

  return {
    async listRecalls(query, readOptions?: ReadRequestOptions) {
      const body = await requestJson<RecallListResponse>(`/recalls${buildQueryString(query)}`, {
        signal: readOptions?.signal,
      });
      return { recalls: body.data, pagination: body.pagination };
    },
    async getRecall(recallNumber, readOptions?: ReadRequestOptions) {
      const body = await requestJson<RecallDetailResponse>(
        `/recalls/${encodeURIComponent(recallNumber)}`,
        { signal: readOptions?.signal },
      );
      return body.data;
    },
    async getDrugSummary(drug, readOptions?: ReadRequestOptions) {
      const body = await requestJson<DrugSummaryResponse>(
        `/drugs/${encodeURIComponent(drug.trim())}/summary`,
        { signal: readOptions?.signal },
      );
      return body.data;
    },
    async listWatchlist(readOptions?: ReadRequestOptions) {
      const body = await requestJson<WatchlistListResponse>('/watchlist', {
        clientId: true,
        signal: readOptions?.signal,
      });
      return body.data;
    },
    async addToWatchlist(drugTerm) {
      const body = await requestJson<WatchlistItemResponse>('/watchlist', {
        method: 'POST',
        clientId: true,
        body: { drugTerm: drugTerm.trim() },
      });
      return body.data;
    },
    async removeFromWatchlist(drugTerm) {
      await send(`/watchlist/${encodeURIComponent(drugTerm.trim())}`, {
        method: 'DELETE',
        clientId: true,
      });
    },
    async getWatchlistAlerts(readOptions?: ReadRequestOptions) {
      const body = await requestJson<WatchlistAlertsResponse>('/watchlist/alerts', {
        clientId: true,
        signal: readOptions?.signal,
      });
      return body.data;
    },
    async markWatchlistSeen(seenThrough?: string) {
      await send('/watchlist/alerts/seen', {
        method: 'POST',
        clientId: true,
        body: seenThrough ? { seenThrough } : {},
      });
    },
  };
}

export const httpRecallDataSource = createHttpRecallDataSource();
