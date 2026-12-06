import type { Logger } from 'pino';
import { openFdaResponseSchema } from './types.js';

export const DEFAULT_OPENFDA_BASE_URL = 'https://api.fda.gov/drug/enforcement.json';
export const DEFAULT_LIMIT = 1000;
export const MAX_LIMIT = 1000;
export const DEFAULT_TIMEOUT_MS = 15000;
export const DEFAULT_MAX_ATTEMPTS = 4;
export const MAX_RETRY_AFTER_MS = 30000;

const DEFAULT_SORT = 'report_date:desc';
const BASE_RETRY_DELAY_MS = 500;
const SORT_PATTERN = /^[a-z_]+:(asc|desc)$/;
const FDA_DATE_PATTERN = /^\d{8}$/;

export type FetchFn = typeof fetch;
export type SleepFn = (milliseconds: number) => Promise<void>;
export type RandomFn = () => number;
export type OpenFdaLogger = Pick<Logger, 'warn'>;

export interface OpenFdaClientOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchFn?: FetchFn;
  sleepFn?: SleepFn;
  randomFn?: RandomFn;
  logger?: OpenFdaLogger;
  timeoutMs?: number;
  maxAttempts?: number;
}

export interface FetchRecallsPageOptions {
  search?: string;
  limit?: number;
  sort?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface RecallsPage {
  results: unknown[];
  total: number;
  nextUrl: string | null;
}

export interface OpenFdaClient {
  fetchRecallsPage(options?: FetchRecallsPageOptions): Promise<RecallsPage>;
  fetchNextPage(nextUrl: string): Promise<RecallsPage>;
}

export class OpenFdaError extends Error {
  readonly status?: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, options: { code: string; retryable: boolean; status?: number }) {
    super(message);
    this.name = 'OpenFdaError';
    this.code = options.code;
    this.retryable = options.retryable;
    this.status = options.status;
  }
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function normalizeLimit(limit?: number): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return DEFAULT_LIMIT;
  }
  return Math.min(MAX_LIMIT, Math.max(1, Math.trunc(limit)));
}

function normalizeSort(sort?: string): string {
  const value = sort ?? DEFAULT_SORT;
  if (!SORT_PATTERN.test(value)) {
    throw new OpenFdaError('sort must be a field followed by :asc or :desc', {
      code: 'INVALID_SORT',
      retryable: false,
    });
  }
  return value;
}

export function buildProductDescriptionSearch(term: string): string {
  const trimmed = term.trim();
  if (!trimmed) {
    throw new OpenFdaError('search term must not be empty', {
      code: 'INVALID_SEARCH',
      retryable: false,
    });
  }
  const escaped = trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `product_description:"${escaped}"`;
}

function isValidFdaDate(value: string): boolean {
  if (!FDA_DATE_PATTERN.test(value)) {
    return false;
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function buildSearchExpression(options: FetchRecallsPageOptions): string | null {
  const clauses: string[] = [];
  const term = options.search?.trim();

  if (term) {
    clauses.push(buildProductDescriptionSearch(term));
  }

  const hasFrom = options.dateFrom !== undefined;
  const hasTo = options.dateTo !== undefined;
  if (hasFrom !== hasTo) {
    throw new OpenFdaError('dateFrom and dateTo must be provided together', {
      code: 'INVALID_DATE_RANGE',
      retryable: false,
    });
  }
  if (options.dateFrom !== undefined && options.dateTo !== undefined) {
    if (!isValidFdaDate(options.dateFrom)) {
      throw new OpenFdaError('dateFrom must be a valid YYYYMMDD date', {
        code: 'INVALID_DATE',
        retryable: false,
      });
    }
    if (!isValidFdaDate(options.dateTo)) {
      throw new OpenFdaError('dateTo must be a valid YYYYMMDD date', {
        code: 'INVALID_DATE',
        retryable: false,
      });
    }
    clauses.push(`report_date:[${options.dateFrom} TO ${options.dateTo}]`);
  }

  return clauses.length > 0 ? clauses.join(' AND ') : null;
}

export function parseNextLink(header: string | null): string | null {
  if (!header) {
    return null;
  }
  const match = header.match(/<([^>]+)>\s*;\s*rel="next"/i);
  return match ? match[1] : null;
}

export function redactUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  if (url.searchParams.has('api_key')) {
    url.searchParams.set('api_key', '[REDACTED]');
  }
  return url.toString();
}

export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (/^\d+$/.test(trimmed)) {
    return Math.min(MAX_RETRY_AFTER_MS, Number(trimmed) * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isNaN(dateMs)) {
    return null;
  }
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, dateMs - now));
}

function backoffDelay(attempt: number, randomFn: RandomFn): number {
  const ceiling = BASE_RETRY_DELAY_MS * 2 ** (attempt - 1);
  const jitter = ceiling * (0.5 + randomFn() * 0.5);
  return Math.min(MAX_RETRY_AFTER_MS, Math.round(jitter));
}

function extractErrorDetails(value: unknown): { code: string | null; message: string | null } {
  if (!value || typeof value !== 'object') {
    return { code: null, message: null };
  }
  const error = (value as { error?: unknown }).error;
  if (!error || typeof error !== 'object') {
    return { code: null, message: null };
  }
  const code = (error as { code?: unknown }).code;
  const message = (error as { message?: unknown }).message;
  return {
    code: typeof code === 'string' ? code : null,
    message: typeof message === 'string' ? message : null,
  };
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function isRedirectError(error: unknown): boolean {
  if (!(error instanceof TypeError)) {
    return false;
  }
  const message = error.message.toLowerCase();
  const cause =
    'cause' in error && error.cause !== undefined ? String(error.cause).toLowerCase() : '';
  return message.includes('redirect') || cause.includes('redirect');
}

function toOpenFdaError(error: unknown): OpenFdaError {
  if (error instanceof OpenFdaError) {
    return error;
  }
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return new OpenFdaError('openFDA request timed out', {
      code: 'TIMEOUT',
      retryable: true,
    });
  }
  if (isRedirectError(error)) {
    return new OpenFdaError('openFDA request was unexpectedly redirected', {
      code: 'UNEXPECTED_REDIRECT',
      retryable: false,
    });
  }
  return new OpenFdaError('openFDA network request failed', {
    code: 'NETWORK_ERROR',
    retryable: true,
  });
}

function assertAllowedNextUrl(nextUrl: string, baseUrl: URL): URL {
  let url: URL;
  try {
    url = new URL(nextUrl);
  } catch {
    throw new OpenFdaError('openFDA next page URL is not valid', {
      code: 'INVALID_NEXT_URL',
      retryable: false,
    });
  }
  if (url.protocol !== 'https:' || url.host !== baseUrl.host || url.pathname !== baseUrl.pathname) {
    throw new OpenFdaError(
      `openFDA next page URL must use https and match ${baseUrl.host}${baseUrl.pathname}`,
      {
        code: 'INVALID_NEXT_URL',
        retryable: false,
      },
    );
  }
  return url;
}

function addApiKeyFirst(url: URL, apiKey?: string): URL {
  if (!apiKey || url.searchParams.has('api_key')) {
    return url;
  }
  const params = new URLSearchParams();
  params.set('api_key', apiKey);
  for (const [key, value] of url.searchParams) {
    params.append(key, value);
  }
  const nextUrl = new URL(url.toString());
  nextUrl.search = params.toString();
  return nextUrl;
}

export function createOpenFdaClient(options: OpenFdaClientOptions = {}): OpenFdaClient {
  const {
    apiKey,
    baseUrl = DEFAULT_OPENFDA_BASE_URL,
    fetchFn = fetch,
    sleepFn = defaultSleep,
    randomFn = Math.random,
    logger,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
  } = options;
  const parsedBaseUrl = new URL(baseUrl);

  async function parsePage(response: Response): Promise<RecallsPage> {
    const body = await response.text();
    const json = safeJsonParse(body);
    if (json === null) {
      throw new OpenFdaError('openFDA response was not valid JSON', {
        code: 'INVALID_JSON',
        retryable: false,
      });
    }
    const parsed = openFdaResponseSchema.safeParse(json);
    if (!parsed.success) {
      throw new OpenFdaError('openFDA response did not match the expected schema', {
        code: 'INVALID_RESPONSE',
        retryable: false,
      });
    }
    return {
      results: parsed.data.results,
      total: parsed.data.meta.results.total,
      nextUrl: parseNextLink(response.headers.get('link')),
    };
  }

  async function parseNotFound(response: Response): Promise<RecallsPage> {
    const body = await response.text();
    const details = extractErrorDetails(safeJsonParse(body));
    if (details.code === 'NOT_FOUND' && details.message === 'No matches found!') {
      return { results: [], total: 0, nextUrl: null };
    }
    throw new OpenFdaError('openFDA returned 404 with an unexpected response body', {
      status: 404,
      code: 'UNEXPECTED_NOT_FOUND',
      retryable: false,
    });
  }

  async function requestPage(url: URL): Promise<RecallsPage> {
    let lastError: OpenFdaError | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      let retryAfterMs: number | null = null;
      try {
        const response = await fetchFn(url, {
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'error',
        });

        if (response.status === 404) {
          return await parseNotFound(response);
        }

        if (!response.ok) {
          retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
          const details = extractErrorDetails(safeJsonParse(await response.text()));
          throw new OpenFdaError(
            `openFDA request failed with status ${response.status}${
              details.code ? ` (${details.code})` : ''
            }`,
            {
              status: response.status,
              code: details.code ?? `HTTP_${response.status}`,
              retryable: response.status === 429 || response.status >= 500,
            },
          );
        }

        return await parsePage(response);
      } catch (error) {
        const openFdaError = toOpenFdaError(error);
        lastError = openFdaError;

        if (!openFdaError.retryable || attempt >= maxAttempts) {
          throw openFdaError;
        }

        logger?.warn(
          {
            attempt,
            status: openFdaError.status ?? null,
            url: redactUrl(url.toString()),
          },
          'openFDA request failed, retrying',
        );
        await sleepFn(retryAfterMs ?? backoffDelay(attempt, randomFn));
      }
    }

    throw (
      lastError ??
      new OpenFdaError('openFDA request failed', {
        code: 'UNKNOWN_ERROR',
        retryable: false,
      })
    );
  }

  async function fetchRecallsPage(options: FetchRecallsPageOptions = {}): Promise<RecallsPage> {
    const limit = normalizeLimit(options.limit);
    const sort = normalizeSort(options.sort);
    const search = buildSearchExpression(options);

    const url = new URL(baseUrl);
    const params = new URLSearchParams();
    if (apiKey) {
      params.set('api_key', apiKey);
    }
    params.set('sort', sort);
    params.set('limit', String(limit));
    if (search) {
      params.set('search', search);
    }
    url.search = params.toString();

    return requestPage(url);
  }

  async function fetchNextPage(nextUrl: string): Promise<RecallsPage> {
    const url = addApiKeyFirst(assertAllowedNextUrl(nextUrl, parsedBaseUrl), apiKey);
    return requestPage(url);
  }

  return { fetchRecallsPage, fetchNextPage };
}
