import type { RecallDataSource, RecallListQuery } from './RecallDataSource';
import type {
  ApiErrorBody,
  DrugSummaryResponse,
  RecallDetailResponse,
  RecallListResponse,
} from './types';

const DEFAULT_BASE_URL = '/api';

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

export function createHttpRecallDataSource(
  options: HttpRecallDataSourceOptions = {},
): RecallDataSource {
  const configuredBaseUrl =
    options.baseUrl ?? (import.meta.env.VITE_API_BASE_URL?.trim() || DEFAULT_BASE_URL);
  const baseUrl = configuredBaseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request<T>(path: string): Promise<T> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      const { message, code } = await readErrorMessage(response);
      throw new HttpError(message, response.status, code);
    }
    return (await response.json()) as T;
  }

  return {
    async listRecalls(query) {
      const body = await request<RecallListResponse>(`/recalls${buildQueryString(query)}`);
      return { recalls: body.data, pagination: body.pagination };
    },
    async getRecall(recallNumber) {
      const body = await request<RecallDetailResponse>(
        `/recalls/${encodeURIComponent(recallNumber)}`,
      );
      return body.data;
    },
    async getDrugSummary(drug) {
      const body = await request<DrugSummaryResponse>(
        `/drugs/${encodeURIComponent(drug.trim())}/summary`,
      );
      return body.data;
    },
  };
}

export const httpRecallDataSource = createHttpRecallDataSource();
