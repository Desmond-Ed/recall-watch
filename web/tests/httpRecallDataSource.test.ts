import { describe, expect, it, vi } from 'vitest';
import { createHttpRecallDataSource, HttpError } from '../src/api/httpRecallDataSource';
import { makeDrugSummary, makeRecall, makeRecallDetail } from './fixtures';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function makeFetch(...responses: Response[]) {
  const queue = [...responses];
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) {
      throw new Error('No queued response');
    }
    return next;
  });
}

function asFetch(fetchImpl: ReturnType<typeof makeFetch>): typeof fetch {
  return fetchImpl as unknown as typeof fetch;
}

describe('createHttpRecallDataSource', () => {
  it('builds the query string and unwraps the list envelope', async () => {
    const pagination = { page: 2, pageSize: 20, total: 25, totalPages: 2 };
    const fetchImpl = makeFetch(jsonResponse({ data: [makeRecall()], pagination }));
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test/',
      fetchImpl: asFetch(fetchImpl),
    });

    const page = await dataSource.listRecalls({
      drug: '  Semaglutide ',
      classification: 'Class II',
      page: 2,
      pageSize: 20,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api.test/recalls?drug=Semaglutide&classification=Class+II&page=2&pageSize=20',
      { headers: { Accept: 'application/json' }, signal: expect.any(AbortSignal) },
    );
    expect(page.recalls).toHaveLength(1);
    expect(page.pagination).toEqual(pagination);
  });

  it('encodes the recall number in the detail path', async () => {
    const fetchImpl = makeFetch(jsonResponse({ data: makeRecallDetail() }));
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
    });

    await dataSource.getRecall('D-321/2016');

    expect(fetchImpl).toHaveBeenCalledWith('http://api.test/recalls/D-321%2F2016', {
      headers: { Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    });
  });

  it('trims the drug name for the summary path', async () => {
    const fetchImpl = makeFetch(jsonResponse({ data: makeDrugSummary() }));
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
    });

    await dataSource.getDrugSummary('  semaglutide ');

    expect(fetchImpl).toHaveBeenCalledWith('http://api.test/drugs/semaglutide/summary', {
      headers: { Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    });
  });

  it('throws HttpError with the API code and message', async () => {
    const fetchImpl = makeFetch(
      jsonResponse({ error: { code: 'NOT_FOUND', message: 'Recall not found' } }, 404),
    );
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
    });

    const error = await dataSource.getRecall('missing').catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Recall not found',
    });
  });

  it('falls back to a status message when the error body is not JSON', async () => {
    const fetchImpl = makeFetch({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json');
      },
    } as unknown as Response);
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
    });

    await expect(dataSource.getRecall('x')).rejects.toMatchObject({
      status: 500,
      message: 'Request failed with status 500',
    });
  });

  it('sends the client id only on watch list requests', async () => {
    const fetchImpl = makeFetch(jsonResponse({ data: [] }), jsonResponse({ data: [] }));
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
      clientId: 'client-123',
      storage: null,
    });

    await dataSource.listWatchlist();
    await dataSource.listRecalls({});

    expect(fetchImpl).toHaveBeenNthCalledWith(1, 'http://api.test/watchlist', {
      headers: { Accept: 'application/json', 'X-Client-Id': 'client-123' },
      signal: expect.any(AbortSignal),
    });
    expect(fetchImpl).toHaveBeenNthCalledWith(2, 'http://api.test/recalls', {
      headers: { Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    });
  });

  it('adds a watch item with a trimmed term and returns the item', async () => {
    const item = {
      drugTerm: 'semaglutide',
      createdAt: '2026-01-01T00:00:00.000Z',
      lastSeenAt: '2026-01-01T00:00:00.000Z',
    };
    const fetchImpl = makeFetch(jsonResponse({ data: item }, 201));
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
      clientId: 'client-123',
      storage: null,
    });

    const result = await dataSource.addToWatchlist('  semaglutide ');

    expect(fetchImpl).toHaveBeenCalledWith('http://api.test/watchlist', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Client-Id': 'client-123',
      },
      body: JSON.stringify({ drugTerm: 'semaglutide' }),
      signal: expect.any(AbortSignal),
    });
    expect(result).toEqual(item);
  });

  it('removes a watch item by encoded drug term', async () => {
    const fetchImpl = makeFetch(jsonResponse(undefined, 204));
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
      clientId: 'client-123',
      storage: null,
    });

    await dataSource.removeFromWatchlist('  Metformin / ER ');

    expect(fetchImpl).toHaveBeenCalledWith('http://api.test/watchlist/Metformin%20%2F%20ER', {
      method: 'DELETE',
      headers: { Accept: 'application/json', 'X-Client-Id': 'client-123' },
      signal: expect.any(AbortSignal),
    });
  });

  it('generates a client id and replaces invalid stored values', async () => {
    const store = new Map<string, string>([['recall-watch.client-id', 'invalid id with spaces']]);
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    const fetchImpl = makeFetch(jsonResponse({ data: [] }), jsonResponse({ data: [] }));
    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: asFetch(fetchImpl),
      storage,
    });

    await dataSource.listWatchlist();
    await dataSource.listWatchlist();

    const firstHeaders = fetchImpl.mock.calls[0]?.[1]?.headers as Record<string, string>;
    const secondHeaders = fetchImpl.mock.calls[1]?.[1]?.headers as Record<string, string>;
    const generated = firstHeaders['X-Client-Id'];
    expect(generated).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(secondHeaders['X-Client-Id']).toBe(generated);
    expect(store.get('recall-watch.client-id')).toBe(generated);
  });

  it('propagates caller AbortSignal and forwards seenThrough on markWatchlistSeen', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal?.aborted) {
        const error = new Error('Aborted');
        error.name = 'AbortError';
        throw error;
      }
      return jsonResponse(undefined, 204);
    });

    const dataSource = createHttpRecallDataSource({
      baseUrl: 'http://api.test',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      clientId: 'client-123',
      storage: null,
    });

    controller.abort();
    await expect(dataSource.listRecalls({}, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });

    await dataSource.markWatchlistSeen('2026-04-01T00:00:00.000Z');
    expect(fetchImpl).toHaveBeenLastCalledWith('http://api.test/watchlist/alerts/seen', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Client-Id': 'client-123',
      },
      body: JSON.stringify({ seenThrough: '2026-04-01T00:00:00.000Z' }),
      signal: expect.any(AbortSignal),
    });
  });
});
