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
  return vi.fn(async () => {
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
      { headers: { Accept: 'application/json' } },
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
});
