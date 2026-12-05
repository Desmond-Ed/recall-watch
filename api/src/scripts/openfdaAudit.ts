import { loadScriptConfig } from '../config.js';
import { loadRepoEnv } from '../env.js';
import { sanitizeErrorMessage } from '../errors.js';
import { auditNameFields } from '../recalls/quality.js';
import { createOpenFdaClient, type FetchFn } from '../services/openfda/client.js';
import { openFdaRecallSchema } from '../services/openfda/types.js';

loadRepoEnv();

const config = loadScriptConfig();

interface CapturedResponse {
  status: number;
  body: string;
}

const captured: CapturedResponse[] = [];

const fetchFn: FetchFn = async (input, init) => {
  const response = await fetch(input, init);
  const body = await response.text();
  captured.push({ status: response.status, body });
  return new Response(body, { status: response.status, headers: response.headers });
};

const client = createOpenFdaClient({ apiKey: config.OPENFDA_API_KEY, fetchFn });

const rawRecords: unknown[] = [];
let pages = 0;

function extractResults(body: string): unknown[] {
  const json = JSON.parse(body) as { results?: unknown };
  return Array.isArray(json.results) ? json.results : [];
}

try {
  let page = await client.fetchRecallsPage({ limit: 1000 });
  pages += 1;
  rawRecords.push(...extractResults(captured[captured.length - 1]!.body));

  while (page.nextUrl) {
    const nextUrl: string = page.nextUrl;
    page = await client.fetchNextPage(nextUrl);
    pages += 1;
    rawRecords.push(...extractResults(captured[captured.length - 1]!.body));
  }
} catch (error) {
  console.error(
    'audit stopped early:',
    sanitizeErrorMessage(error, [config.OPENFDA_API_KEY ?? '']),
  );
}

const missingRecallNumber = rawRecords.filter((record) => {
  if (!record || typeof record !== 'object') {
    return true;
  }
  return (
    !('recall_number' in record) || (record as { recall_number?: unknown }).recall_number == null
  );
}).length;

const emptyRecallNumber = rawRecords.filter(
  (record) =>
    record !== null &&
    typeof record === 'object' &&
    (record as { recall_number?: unknown }).recall_number === '',
).length;

const whitespaceRecallNumber = rawRecords.filter((record) => {
  if (record === null || typeof record !== 'object') {
    return false;
  }
  const value = (record as { recall_number?: unknown }).recall_number;
  return typeof value === 'string' && value.trim() === '' && value !== '';
}).length;

const keyCounts = new Map<string, number>();
for (const record of rawRecords) {
  if (record === null || typeof record !== 'object') {
    continue;
  }
  const value = (record as { recall_number?: unknown }).recall_number;
  if (typeof value === 'string' && value.trim() !== '') {
    const key = value.trim();
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }
}
const duplicateValues = [...keyCounts.values()].filter((count) => count > 1);
const duplicateRows = duplicateValues.reduce((total, count) => total + count - 1, 0);

const fieldFailures = new Map<string, number>();
let schemaFailures = 0;
for (const record of rawRecords) {
  const parsed = openFdaRecallSchema.safeParse(record);
  if (!parsed.success) {
    schemaFailures += 1;
    for (const issue of parsed.error.issues) {
      const path = issue.path.map(String).join('.') || '(root)';
      fieldFailures.set(path, (fieldFailures.get(path) ?? 0) + 1);
    }
  }
}

function distinctCounts(field: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const record of rawRecords) {
    if (record === null || typeof record !== 'object') {
      continue;
    }
    const value = (record as Record<string, unknown>)[field];
    const key = typeof value === 'string' ? value : '<missing or non-string>';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

const summary = {
  measuredAt: new Date().toISOString(),
  pagesFetched: pages,
  recordsFetched: rawRecords.length,
  missingRecallNumber,
  emptyRecallNumber,
  whitespaceRecallNumber,
  nonEmptyRecallNumbers: keyCounts.size,
  duplicateKeyValues: duplicateValues.length,
  duplicateRows,
  schemaFailures,
  schemaFailureFields: Object.fromEntries([...fieldFailures.entries()].sort()),
  nameFields: auditNameFields(rawRecords),
  classification: distinctCounts('classification'),
  status: distinctCounts('status'),
  voluntaryMandated: distinctCounts('voluntary_mandated'),
};

console.log(JSON.stringify(summary, null, 2));
