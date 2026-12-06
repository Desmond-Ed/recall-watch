import { loadScriptConfig } from '../config.js';
import { loadRepoEnv } from '../env.js';
import { sanitizeErrorMessage } from '../errors.js';
import { createOpenFdaClient, type FetchFn } from '../services/openfda/client.js';
import { openFdaRecallSchema } from '../services/openfda/types.js';

loadRepoEnv();

const config = loadScriptConfig();
let httpStatus: number | null = null;
const fetchFn: FetchFn = async (input, init) => {
  const response = await fetch(input, init);
  httpStatus = response.status;
  return response;
};

const client = createOpenFdaClient({
  apiKey: config.OPENFDA_API_KEY,
  fetchFn,
});

function toFirstRecord(
  record: unknown,
): { recall_number: string; recalling_firm: string | null } | null {
  const parsed = openFdaRecallSchema.safeParse(record);
  if (!parsed.success) {
    return null;
  }
  return {
    recall_number: parsed.data.recall_number,
    recalling_firm: parsed.data.recalling_firm ?? null,
  };
}

try {
  const page = await client.fetchRecallsPage({ limit: 5 });
  const first = page.results[0];

  console.log(
    JSON.stringify(
      {
        httpStatus,
        resultCount: page.results.length,
        total: page.total,
        hasNextPage: page.nextUrl !== null,
        firstRecord: toFirstRecord(first),
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(sanitizeErrorMessage(error, [config.OPENFDA_API_KEY ?? '']));
  process.exitCode = 1;
}
