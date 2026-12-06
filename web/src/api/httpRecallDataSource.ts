import type { RecallDataSource, RecallListQuery } from './RecallDataSource';
import type { StorageLike } from './storage';
import type {
  ApiErrorBody,
  DrugSummaryResponse,
  RecallDetailResponse,
  RecallListResponse,
  WatchlistAlertsResponse,
  WatchlistItemResponse,
  WatchlistListResponse,
} from './types';

const DEFAULT_BASE_URL = '/api';
const CLIENT_ID_STORAGE_KEY = 'recall-watch.client-id';

export class HttpError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export interface HttpRecallDataSourceOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  clientId?: string;
  storage?: StorageLike | null;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

function fallbackClientId(): string {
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
      if (stored && stored.length >= 8) {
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
}

export function createHttpRecallDataSource(
  options: HttpRecallDataSourceOptions = {},
): RecallDataSource {
  const configuredBaseUrl =
    options.baseUrl ?? (import.meta.env.VITE_API_BASE_URL?.trim() || DEFAULT_BASE_URL);
  const baseUrl = configuredBaseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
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

    const init: RequestInit = { headers };
    if (requestOptions.method && requestOptions.method !== 'GET') {
      init.method = requestOptions.method;
    }
    if (requestOptions.body !== undefined) {
      init.body = JSON.stringify(requestOptions.body);
    }

    const response = await fetchImpl(`${baseUrl}${path}`, init);
    if (!response.ok) {
      const { message, code } = await readErrorMessage(response);
      throw new HttpError(message, response.status, code);
    }
    return response;
  }

  async function requestJson<T>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
    const response = await send(path, requestOptions);
    return (await response.json()) as T;
  }

  return {
    async listRecalls(query) {
      const body = await requestJson<RecallListResponse>(`/recalls${buildQueryString(query)}`);
      return { recalls: body.data, pagination: body.pagination };
    },
    async getRecall(recallNumber) {
      const body = await requestJson<RecallDetailResponse>(
        `/recalls/${encodeURIComponent(recallNumber)}`,
      );
      return body.data;
    },
    async getDrugSummary(drug) {
      const body = await requestJson<DrugSummaryResponse>(
        `/drugs/${encodeURIComponent(drug.trim())}/summary`,
      );
      return body.data;
    },
    async listWatchlist() {
      const body = await requestJson<WatchlistListResponse>('/watchlist', { clientId: true });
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
    async getWatchlistAlerts() {
      const body = await requestJson<WatchlistAlertsResponse>('/watchlist/alerts', {
        clientId: true,
      });
      return body.data;
    },
    async markWatchlistSeen() {
      await send('/watchlist/alerts/seen', {
        method: 'POST',
        clientId: true,
        body: {},
      });
    },
  };
}

export const httpRecallDataSource = createHttpRecallDataSource();
