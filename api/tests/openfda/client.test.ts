import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildProductDescriptionSearch,
  createOpenFdaClient,
  OpenFdaError,
  parseNextLink,
  parseRetryAfter,
  redactUrl,
  type FetchFn,
  type OpenFdaLogger,
} from '../../src/services/openfda/client.js';

const fixtureText = readFileSync(
  new URL('../fixtures/openfda-enforcement-sample.json', import.meta.url),
  'utf8',
);
const KEY = 'TEST_KEY_123';
const NEXT_URL = 'https://api.fda.gov/drug/enforcement.json?limit=1&skip=0&search_after=0%3Dabc';

function fixtureResponse(headers: Record<string, string> = {}): Response {
  return new Response(fixtureText, {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function sequenceFetch(responses: Array<() => Response>): {
  fetchFn: FetchFn;
  calls: URL[];
} {
  const calls: URL[] = [];
  let index = 0;

  const fetchFn: FetchFn = async (input) => {
    calls.push(new URL(input.toString()));
    const next = responses[Math.min(index, responses.length - 1)];
    index += 1;
    return next!();
  };

  return { fetchFn, calls };
}

async function expectOpenFdaError(promise: Promise<unknown>): Promise<OpenFdaError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(OpenFdaError);
    return error as OpenFdaError;
  }
  throw new Error('Expected the promise to reject with OpenFdaError');
}

describe('openFDA URL building', () => {
  it('puts api_key first and includes the default sort and limit', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ apiKey: KEY, fetchFn });

    await client.fetchRecallsPage({ limit: 10 });

    const url = calls[0]!;
    expect(url.search.startsWith(`?api_key=${KEY}&`)).toBe(true);
    expect(url.searchParams.get('api_key')).toBe(KEY);
    expect(url.searchParams.get('sort')).toBe('report_date:desc');
    expect(url.searchParams.get('limit')).toBe('10');
  });

  it('omits api_key when no key is configured', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });

    await client.fetchRecallsPage();

    const url = calls[0]!;
    expect(url.searchParams.has('api_key')).toBe(false);
    expect(url.searchParams.get('sort')).toBe('report_date:desc');
  });

  it('clamps limit to the supported range and uses 1000 as the default', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });

    await client.fetchRecallsPage({ limit: 0 });
    await client.fetchRecallsPage({ limit: 9999 });
    await client.fetchRecallsPage();

    expect(calls.map((url) => url.searchParams.get('limit'))).toEqual(['1', '1000', '1000']);
  });

  it('rejects an unsafe sort value', async () => {
    const { fetchFn } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });

    await expect(client.fetchRecallsPage({ sort: 'report_date;drop' })).rejects.toMatchObject({
      code: 'INVALID_SORT',
    });
  });
});

describe('openFDA search building', () => {
  it('escapes quotes, backslashes, spaces and plus signs', async () => {
    const term = 'ace"ta\\min + 5';
    const expected = 'product_description:"ace\\"ta\\\\min + 5"';

    expect(buildProductDescriptionSearch(term)).toBe(expected);

    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });
    await client.fetchRecallsPage({ search: term, limit: 1 });

    const url = calls[0]!;
    expect(url.searchParams.get('search')).toBe(expected);
    expect(url.search).toContain('%5C%22');
    expect(url.search).toContain('%5C%5C');
    expect(url.search).toContain('%2B');
    expect(url.search).toContain('+');
  });

  it('rejects an empty search term helper', () => {
    expect(() => buildProductDescriptionSearch('   ')).toThrow(OpenFdaError);
  });

  it('builds the verified date range syntax with plus encoded spaces', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });

    await client.fetchRecallsPage({
      dateFrom: '20260101',
      dateTo: '20261231',
      limit: 1,
    });

    const url = calls[0]!;
    expect(url.searchParams.get('search')).toBe('report_date:[20260101 TO 20261231]');
    expect(url.search).toContain('report_date%3A%5B20260101+TO+20261231%5D');
    expect(url.search).not.toContain('%2BTO');
  });

  it('combines a search term and a date range with AND', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });

    await client.fetchRecallsPage({
      search: 'ibuprofen',
      dateFrom: '20260101',
      dateTo: '20261231',
      limit: 1,
    });

    const url = calls[0]!;
    expect(url.searchParams.get('search')).toBe(
      'product_description:"ibuprofen" AND report_date:[20260101 TO 20261231]',
    );
    expect(url.search).toContain('+AND+');
  });

  it('rejects invalid dates and incomplete date ranges before fetching', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });

    await expect(
      client.fetchRecallsPage({ dateFrom: '20260231', dateTo: '20260301' }),
    ).rejects.toMatchObject({ code: 'INVALID_DATE' });
    await expect(
      client.fetchRecallsPage({ dateFrom: '2026-01-01', dateTo: '20261231' }),
    ).rejects.toMatchObject({ code: 'INVALID_DATE' });
    await expect(client.fetchRecallsPage({ dateFrom: '20260101' })).rejects.toMatchObject({
      code: 'INVALID_DATE_RANGE',
    });

    expect(calls).toHaveLength(0);
  });
});

describe('openFDA not found handling', () => {
  it('returns an empty page for the standard no matches body', async () => {
    const { fetchFn, calls } = sequenceFetch([
      () => errorResponse(404, 'NOT_FOUND', 'No matches found!'),
    ]);
    const client = createOpenFdaClient({ fetchFn });

    const page = await client.fetchRecallsPage({ limit: 1 });

    expect(page).toEqual({ results: [], total: 0, nextUrl: null });
    expect(calls).toHaveLength(1);
  });

  it('throws for a 404 with a different body', async () => {
    const { fetchFn, calls } = sequenceFetch([
      () => errorResponse(404, 'SOMETHING_ELSE', 'Different body'),
    ]);
    const client = createOpenFdaClient({ fetchFn });

    const error = await expectOpenFdaError(client.fetchRecallsPage({ limit: 1 }));

    expect(error.code).toBe('UNEXPECTED_NOT_FOUND');
    expect(calls).toHaveLength(1);
  });
});

describe('openFDA retries', () => {
  it('retries a 429 and returns the next successful response', async () => {
    const sleeps: number[] = [];
    const { fetchFn, calls } = sequenceFetch([
      () => errorResponse(429, 'RATE_LIMITED', 'slow down', { 'retry-after': '2' }),
      fixtureResponse,
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    const page = await client.fetchRecallsPage({ limit: 1 });

    expect(page.total).toBe(18194);
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([2000]);
  });

  it('uses growing delays for repeated 429 responses without Retry-After', async () => {
    const sleeps: number[] = [];
    const { fetchFn, calls } = sequenceFetch([
      () => errorResponse(429, 'RATE_LIMITED', 'slow down'),
      () => errorResponse(429, 'RATE_LIMITED', 'slow down'),
      fixtureResponse,
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      maxAttempts: 3,
      randomFn: () => 0.5,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    await client.fetchRecallsPage({ limit: 1 });

    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([375, 750]);
  });

  it('caps a huge Retry-After value', async () => {
    const sleeps: number[] = [];
    const { fetchFn } = sequenceFetch([
      () => errorResponse(429, 'RATE_LIMITED', 'slow down', { 'retry-after': '3600' }),
      fixtureResponse,
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    await client.fetchRecallsPage({ limit: 1 });

    expect(sleeps).toEqual([30000]);
  });

  it('uses growing jittered delays for repeated 5xx responses', async () => {
    const sleeps: number[] = [];
    const { fetchFn, calls } = sequenceFetch([
      () => errorResponse(500, 'SERVER_ERROR', 'boom'),
      () => errorResponse(500, 'SERVER_ERROR', 'boom'),
      fixtureResponse,
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      maxAttempts: 3,
      randomFn: () => 0.5,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    await client.fetchRecallsPage({ limit: 1 });

    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([375, 750]);
  });

  it.each([400, 403])('does not retry HTTP %i', async (status) => {
    const sleeps: number[] = [];
    const { fetchFn, calls } = sequenceFetch([
      () => errorResponse(status, 'REQUEST_REJECTED', 'no retry'),
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    const error = await expectOpenFdaError(client.fetchRecallsPage({ limit: 1 }));

    expect(error.status).toBe(status);
    expect(error.retryable).toBe(false);
    expect(calls).toHaveLength(1);
    expect(sleeps).toHaveLength(0);
  });

  it('gives up after maxAttempts', async () => {
    const sleeps: number[] = [];
    const { fetchFn, calls } = sequenceFetch([
      () => errorResponse(503, 'SERVICE_UNAVAILABLE', 'down'),
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      maxAttempts: 3,
      randomFn: () => 0.5,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    const error = await expectOpenFdaError(client.fetchRecallsPage({ limit: 1 }));

    expect(error.status).toBe(503);
    expect(error.retryable).toBe(true);
    expect(error.message).toContain('503');
    expect(calls).toHaveLength(3);
    expect(sleeps).toHaveLength(2);
  });

  it('retries a timeout and throws a clear error after maxAttempts', async () => {
    const sleeps: number[] = [];
    const { fetchFn, calls } = sequenceFetch([
      () => {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      },
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      maxAttempts: 2,
      randomFn: () => 0.5,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    const error = await expectOpenFdaError(client.fetchRecallsPage({ limit: 1 }));

    expect(error.code).toBe('TIMEOUT');
    expect(error.retryable).toBe(true);
    expect(calls).toHaveLength(2);
    expect(sleeps).toHaveLength(1);
  });

  it('retries a network error and can then succeed', async () => {
    const sleeps: number[] = [];
    const { fetchFn, calls } = sequenceFetch([
      () => {
        throw new TypeError('fetch failed');
      },
      fixtureResponse,
    ]);
    const client = createOpenFdaClient({
      fetchFn,
      sleepFn: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    const page = await client.fetchRecallsPage({ limit: 1 });

    expect(page.total).toBe(18194);
    expect(calls).toHaveLength(2);
    expect(sleeps).toHaveLength(1);
  });
});

describe('openFDA Link header handling', () => {
  it('extracts rel next and returns null when missing', () => {
    expect(parseNextLink(null)).toBeNull();
    expect(parseNextLink(`<${NEXT_URL}>; rel="last"`)).toBeNull();
    expect(parseNextLink(`<${NEXT_URL}>; rel="next", <https://api.fda.gov/last>; rel="last"`)).toBe(
      NEXT_URL,
    );
    expect(parseNextLink(`<${NEXT_URL}>; rel="Next"`)).toBe(NEXT_URL);
  });

  it('returns nextUrl from a page and null when there is no Link header', async () => {
    const withLink = sequenceFetch([() => fixtureResponse({ link: `<${NEXT_URL}>; rel="next"` })]);
    const clientWithLink = createOpenFdaClient({ fetchFn: withLink.fetchFn });
    const pageWithLink = await clientWithLink.fetchRecallsPage({ limit: 1 });
    expect(pageWithLink.nextUrl).toBe(NEXT_URL);

    const withoutLink = sequenceFetch([fixtureResponse]);
    const clientWithoutLink = createOpenFdaClient({ fetchFn: withoutLink.fetchFn });
    const pageWithoutLink = await clientWithoutLink.fetchRecallsPage({ limit: 1 });
    expect(pageWithoutLink.nextUrl).toBeNull();
  });

  it('rejects non-https URLs, wrong hosts and wrong paths in Link headers', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse]);
    const client = createOpenFdaClient({ fetchFn });

    for (const nextUrl of [
      'http://api.fda.gov/drug/enforcement.json?limit=1',
      'https://evil.example/drug/enforcement.json?limit=1',
      'https://api.fda.gov.evil.example/drug/enforcement.json?limit=1',
      'https://api.fda.gov:8443/drug/enforcement.json?limit=1',
      'https://api.fda.gov/drug/event.json?limit=1',
      'not a url',
    ]) {
      await expect(client.fetchNextPage(nextUrl)).rejects.toMatchObject({
        code: 'INVALID_NEXT_URL',
      });
    }

    expect(calls).toHaveLength(0);
  });

  it('disables HTTP redirects and treats redirect errors as non-retryable', async () => {
    const seenInits: Array<RequestInit | undefined> = [];
    const fetchFn: FetchFn = async (_input, init) => {
      seenInits.push(init);
      throw new TypeError('fetch failed', { cause: new Error('unexpected redirect') });
    };
    const client = createOpenFdaClient({ fetchFn, maxAttempts: 3 });

    const error = await expectOpenFdaError(client.fetchRecallsPage({ limit: 1 }));

    expect(seenInits).toHaveLength(1);
    expect(seenInits[0]?.redirect).toBe('error');
    expect(error.code).toBe('UNEXPECTED_REDIRECT');
    expect(error.retryable).toBe(false);
  });

  it('adds api_key first when following a next URL and does not duplicate an existing key', async () => {
    const { fetchFn, calls } = sequenceFetch([fixtureResponse, fixtureResponse]);
    const client = createOpenFdaClient({ apiKey: KEY, fetchFn });

    await client.fetchNextPage(NEXT_URL);
    await client.fetchNextPage(`https://api.fda.gov/drug/enforcement.json?api_key=${KEY}&limit=1`);

    expect(calls[0]!.search.startsWith(`?api_key=${KEY}&`)).toBe(true);
    expect(calls[0]!.searchParams.get('skip')).toBe('0');
    expect(calls[1]!.searchParams.getAll('api_key')).toEqual([KEY]);
  });
});

describe('openFDA malformed responses', () => {
  it('throws for invalid JSON', async () => {
    const { fetchFn, calls } = sequenceFetch([() => new Response('{not json', { status: 200 })]);
    const client = createOpenFdaClient({ fetchFn });

    const error = await expectOpenFdaError(client.fetchRecallsPage({ limit: 1 }));

    expect(error.code).toBe('INVALID_JSON');
    expect(calls).toHaveLength(1);
  });

  it('throws for a body that fails the schema', async () => {
    const { fetchFn, calls } = sequenceFetch([
      () => new Response(JSON.stringify({ meta: {}, results: [] }), { status: 200 }),
    ]);
    const client = createOpenFdaClient({ fetchFn });

    const error = await expectOpenFdaError(client.fetchRecallsPage({ limit: 1 }));

    expect(error.code).toBe('INVALID_RESPONSE');
    expect(calls).toHaveLength(1);
  });
});

describe('openFDA secret handling', () => {
  it('parses Retry-After seconds, HTTP dates and caps the value', () => {
    const now = Date.UTC(2026, 11, 2, 12, 0, 0);

    expect(parseRetryAfter('2')).toBe(2000);
    expect(parseRetryAfter('3600')).toBe(30000);
    expect(parseRetryAfter(new Date(now + 5000).toUTCString(), now)).toBe(5000);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('not-a-date')).toBeNull();
  });

  it('redacts the key in URLs', () => {
    const redacted = redactUrl(`https://api.fda.gov/drug/enforcement.json?api_key=${KEY}&limit=1`);

    expect(redacted).not.toContain(KEY);
    expect(redacted).toContain('REDACTED');
  });

  it('never puts the key in logger output or thrown errors', async () => {
    const logs: unknown[] = [];
    const logger = {
      warn: (details: unknown, message?: string) => {
        logs.push(details, message);
      },
    } as unknown as OpenFdaLogger;

    const retrying = sequenceFetch([
      () => errorResponse(500, 'SERVER_ERROR', 'boom'),
      fixtureResponse,
    ]);
    const client = createOpenFdaClient({
      apiKey: KEY,
      logger,
      maxAttempts: 2,
      randomFn: () => 0.5,
      sleepFn: async () => {},
      fetchFn: retrying.fetchFn,
    });

    await client.fetchRecallsPage({ limit: 1 });

    expect(JSON.stringify(logs)).not.toContain(KEY);
    expect(JSON.stringify(logs)).toContain('REDACTED');

    const failing = sequenceFetch([() => errorResponse(403, 'API_KEY_MISSING', 'missing')]);
    const failingClient = createOpenFdaClient({
      apiKey: KEY,
      maxAttempts: 1,
      fetchFn: failing.fetchFn,
    });
    const error = await expectOpenFdaError(failingClient.fetchRecallsPage({ limit: 1 }));

    expect(error.message).not.toContain(KEY);
    expect(String(error)).not.toContain(KEY);
    expect(JSON.stringify(error)).not.toContain(KEY);
  });
});
