import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { createApp } from '../src/app.js';
import type { Queryable } from '../src/recalls/repository.js';

interface SchemaObject {
  $ref?: string;
  allOf?: SchemaObject[];
  type?: string;
  nullable?: boolean;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, SchemaObject>;
  items?: SchemaObject;
  format?: string;
  minimum?: number;
  maximum?: number;
  additionalProperties?: boolean | SchemaObject;
}

interface OpenApiDocument {
  paths: Record<string, Record<string, { responses?: Record<string, SchemaObject> }>>;
  components: {
    parameters: Record<string, { schema?: SchemaObject }>;
    responses: Record<string, { content?: { 'application/json'?: { schema: SchemaObject } } }>;
    schemas: Record<string, SchemaObject>;
  };
}

const openApiPath = fileURLToPath(new URL('../../docs/openapi.yaml', import.meta.url));
const openApiSpec = parseYaml(readFileSync(openApiPath, 'utf8')) as OpenApiDocument;

function resolveRef<T>(ref: string): T {
  const parts = ref.replace(/^#\//, '').split('/');
  let current: unknown = openApiSpec;
  for (const part of parts) {
    if (!current || typeof current !== 'object' || !(part in current)) {
      throw new Error(`Unresolved OpenAPI $ref: ${ref}`);
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current as T;
}

function getResponseSchema(pathKey: string, method: string, status: string): SchemaObject {
  const op = openApiSpec.paths[pathKey]?.[method];
  if (!op?.responses?.[status]) {
    throw new Error(`Missing OpenAPI response ${method.toUpperCase()} ${pathKey} -> ${status}`);
  }
  const raw = op.responses[status]!;
  const resolved = raw.$ref
    ? resolveRef<{ content?: { 'application/json'?: { schema: SchemaObject } } }>(raw.$ref)
    : (raw as unknown as { content?: { 'application/json'?: { schema: SchemaObject } } });
  const schema = resolved.content?.['application/json']?.schema;
  if (!schema) {
    throw new Error(`Missing JSON schema for ${method.toUpperCase()} ${pathKey} -> ${status}`);
  }
  return schema;
}

function assertMatchesSchema(value: unknown, rawSchema: SchemaObject, path = '$'): void {
  const schema = rawSchema.$ref ? resolveRef<SchemaObject>(rawSchema.$ref) : rawSchema;

  if (schema.allOf) {
    for (const part of schema.allOf) {
      assertMatchesSchema(value, part, path);
    }
    return;
  }

  if (value === null) {
    expect(schema.nullable, `${path} should be nullable`).toBe(true);
    return;
  }

  if (schema.enum) {
    expect(schema.enum, `${path} enum`).toContain(value);
  }

  if (schema.type === 'object') {
    expect(typeof value === 'object' && !Array.isArray(value), `${path} should be object`).toBe(
      true,
    );
    const record = value as Record<string, unknown>;
    for (const reqKey of schema.required ?? []) {
      expect(record, `${path} missing required key ${reqKey}`).toHaveProperty(reqKey);
    }
    for (const [propKey, propSchema] of Object.entries(schema.properties ?? {})) {
      if (propKey in record) {
        assertMatchesSchema(record[propKey], propSchema, `${path}.${propKey}`);
      }
    }
    return;
  }

  if (schema.type === 'array') {
    expect(Array.isArray(value), `${path} should be array`).toBe(true);
    if (schema.items) {
      for (const [index, item] of (value as unknown[]).entries()) {
        assertMatchesSchema(item, schema.items, `${path}[${index}]`);
      }
    }
    return;
  }

  if (schema.type === 'integer') {
    expect(Number.isInteger(value), `${path} should be integer`).toBe(true);
    if (schema.minimum !== undefined) {
      expect(value as number, `${path} >= ${schema.minimum}`).toBeGreaterThanOrEqual(
        schema.minimum,
      );
    }
    return;
  }

  if (schema.type === 'boolean') {
    expect(typeof value, `${path} should be boolean`).toBe('boolean');
    return;
  }

  if (schema.type === 'string') {
    expect(typeof value, `${path} should be string`).toBe('string');
    if (schema.format === 'date') {
      expect(value, `${path} ISO date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    } else if (schema.format === 'date-time') {
      expect(Number.isNaN(Date.parse(value as string)), `${path} ISO date-time`).toBe(false);
    }
  }
}

const SAMPLE_LIST_ROW = {
  recall_number: 'D-0115-2026',
  event_id: '95412',
  status: 'Ongoing',
  classification: 'Class II',
  product_type: 'Drugs',
  recalling_firm: 'Example Pharma',
  product_description: 'Semaglutide injection',
  reason_for_recall: 'Labeling mix-up',
  distribution_pattern: 'Nationwide',
  brand_names: ['Ozempic'],
  generic_names: ['semaglutide'],
  city: 'Princeton',
  state: 'NJ',
  country: 'United States',
  recall_initiation_date: '2026-01-10',
  center_classification_date: '2026-01-20',
  termination_date: null,
  report_date: '2026-01-25',
  updated_at: new Date('2026-02-01T10:00:00.000Z'),
};

const SAMPLE_DETAIL_ROW = {
  ...SAMPLE_LIST_ROW,
  product_quantity: '1000 vials',
  code_info: 'LOT 123',
  more_code_info: null,
  initial_firm_notification: 'Letter',
  voluntary_mandated: 'Voluntary: Firm initiated',
  openfda: { brand_name: ['Ozempic'] },
  created_at: new Date('2026-01-26T00:00:00.000Z'),
};

function createContractDb(): Queryable {
  const watchlistItem = {
    drug_term: 'semaglutide',
    created_at: new Date('2026-12-01T00:00:00.000Z'),
    last_seen_at: new Date('2026-12-01T00:00:00.000Z'),
  };

  return {
    query: async (sql: string, params?: unknown[]) => {
      if (sql === 'SELECT 1') {
        return { rows: [{ '?column?': 1 }], rowCount: 1 };
      }
      if (sql.includes('SELECT now() AS checked_at')) {
        return { rows: [{ checked_at: new Date('2026-12-06T12:00:00.000Z') }], rowCount: 1 };
      }
      if (sql.includes('FROM sync_runs') && sql.includes("status = 'success'")) {
        return { rows: [{ finished_at: new Date('2026-12-06T08:44:39.165Z') }], rowCount: 1 };
      }
      if (sql.includes('FROM sync_runs') && sql.includes('ORDER BY started_at DESC')) {
        return { rows: [{ status: 'success' }], rowCount: 1 };
      }
      if (sql.includes('SELECT count(*)::int AS total FROM recalls')) {
        return { rows: [{ total: 1 }], rowCount: 1 };
      }
      if (sql.includes('min(recalls.report_date)')) {
        return {
          rows: [
            { total: 1, earliest_report_date: '2026-01-25', latest_report_date: '2026-01-25' },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('GROUP BY recalls.classification')) {
        return { rows: [{ value: 'Class II', count: 1 }], rowCount: 1 };
      }
      if (sql.includes('GROUP BY recalls.status')) {
        return { rows: [{ value: 'Ongoing', count: 1 }], rowCount: 1 };
      }
      if (sql.includes('WHERE recall_number = $1')) {
        const recallNumber = params?.[0];
        return recallNumber === 'D-0115-2026'
          ? { rows: [SAMPLE_DETAIL_ROW], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes('FROM recalls') && sql.includes('LIMIT')) {
        return { rows: [SAMPLE_LIST_ROW], rowCount: 1 };
      }
      if (sql.includes('FROM watched') && sql.includes('recall_changes')) {
        return {
          rows: [
            {
              ...SAMPLE_LIST_ROW,
              drug_term: 'semaglutide',
              changed_at: new Date('2026-12-05T00:00:00.000Z'),
              status_before: 'Ongoing',
              status_after: 'Terminated',
              classification_before: 'Class II',
              classification_after: 'Class II',
              termination_date_before: null,
              termination_date_after: null,
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM watched')) {
        return { rows: [{ ...SAMPLE_LIST_ROW, drug_term: 'semaglutide' }], rowCount: 1 };
      }
      if (sql.includes('FROM watchlist') && sql.includes('AND drug_term = $2')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('SELECT count(*)::int AS count FROM watchlist')) {
        return { rows: [{ count: 0 }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO watchlist')) {
        return { rows: [watchlistItem], rowCount: 1 };
      }
      if (sql.includes('FROM watchlist')) {
        return { rows: [watchlistItem], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Queryable;
}

const logger = pino({ level: 'silent' });
const CLIENT_ID = 'contract-client-1234';

describe('OpenAPI contract alignment', () => {
  it('documents expected parameter bounds and status codes', () => {
    expect(openApiSpec.components.parameters.PageQuery?.schema?.maximum).toBe(100000);
    expect(openApiSpec.paths['/sync/status']?.get).toBeDefined();
    expect(openApiSpec.paths['/recalls/{recallNumber}']?.get?.responses?.['400']).toBeDefined();
    expect(openApiSpec.paths['/recalls']?.get?.responses?.['429']).toBeDefined();
    expect(openApiSpec.paths['/recalls/{recallNumber}']?.get?.responses?.['429']).toBeDefined();
    expect(openApiSpec.paths['/drugs/{name}/summary']?.get?.responses?.['429']).toBeDefined();
    expect(openApiSpec.paths['/watchlist']?.get?.responses?.['429']).toBeDefined();
    expect(openApiSpec.paths['/watchlist/alerts']?.get?.responses?.['429']).toBeDefined();
  });

  it('matches /health 200 and 503 responses against HealthResponse', async () => {
    const okApp = createApp({ logger, db: createContractDb() });
    const okRes = await request(okApp).get('/health');
    expect(okRes.status).toBe(200);
    assertMatchesSchema(okRes.body, getResponseSchema('/health', 'get', '200'));

    const downApp = createApp({
      logger,
      db: createContractDb(),
      checkDatabase: async () => {
        throw new Error('down');
      },
    });
    const downRes = await request(downApp).get('/health');
    expect(downRes.status).toBe(503);
    assertMatchesSchema(downRes.body, getResponseSchema('/health', 'get', '503'));
  });

  it('matches /recalls, /recalls/:recallNumber, /drugs/:name/summary, and /sync/status', async () => {
    const app = createApp({ logger, db: createContractDb() });

    const listRes = await request(app).get('/recalls?drug=semaglutide');
    expect(listRes.status).toBe(200);
    assertMatchesSchema(listRes.body, getResponseSchema('/recalls', 'get', '200'));

    const badPageRes = await request(app).get('/recalls?page=100001');
    expect(badPageRes.status).toBe(400);
    assertMatchesSchema(badPageRes.body, getResponseSchema('/recalls', 'get', '400'));

    const detailRes = await request(app).get('/recalls/D-0115-2026');
    expect(detailRes.status).toBe(200);
    assertMatchesSchema(detailRes.body, getResponseSchema('/recalls/{recallNumber}', 'get', '200'));

    const badParamRes = await request(app).get(`/recalls/${'x'.repeat(201)}`);
    expect(badParamRes.status).toBe(400);
    assertMatchesSchema(
      badParamRes.body,
      getResponseSchema('/recalls/{recallNumber}', 'get', '400'),
    );

    const notFoundRes = await request(app).get('/recalls/UNKNOWN');
    expect(notFoundRes.status).toBe(404);
    assertMatchesSchema(
      notFoundRes.body,
      getResponseSchema('/recalls/{recallNumber}', 'get', '404'),
    );

    const summaryRes = await request(app).get('/drugs/semaglutide/summary');
    expect(summaryRes.status).toBe(200);
    assertMatchesSchema(summaryRes.body, getResponseSchema('/drugs/{name}/summary', 'get', '200'));

    const syncRes = await request(app).get('/sync/status');
    expect(syncRes.status).toBe(200);
    assertMatchesSchema(syncRes.body, getResponseSchema('/sync/status', 'get', '200'));
  });

  it('matches /watchlist endpoints and 429 rate-limit error responses', async () => {
    const app = createApp({
      logger,
      db: createContractDb(),
      readRateLimit: { windowMs: 60_000, max: 3 },
      writeRateLimit: { windowMs: 60_000, max: 3 },
      jsonBodyLimit: '1kb',
    });

    const listRes = await request(app).get('/watchlist').set('X-Client-Id', CLIENT_ID);
    expect(listRes.status).toBe(200);
    assertMatchesSchema(listRes.body, getResponseSchema('/watchlist', 'get', '200'));

    const alertsRes = await request(app).get('/watchlist/alerts').set('X-Client-Id', CLIENT_ID);
    expect(alertsRes.status).toBe(200);
    assertMatchesSchema(alertsRes.body, getResponseSchema('/watchlist/alerts', 'get', '200'));

    const addRes = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_ID)
      .send({ drugTerm: 'semaglutide' });
    expect(addRes.status).toBe(201);
    assertMatchesSchema(addRes.body, getResponseSchema('/watchlist', 'post', '201'));

    const seenRes = await request(app)
      .post('/watchlist/alerts/seen')
      .set('X-Client-Id', CLIENT_ID)
      .send({ seenThrough: '2026-12-06T12:00:00.000Z' });
    expect(seenRes.status).toBe(204);

    const badSeenRes = await request(app)
      .post('/watchlist/alerts/seen')
      .set('X-Client-Id', CLIENT_ID)
      .send({ seenThrough: 'not-a-timestamp' });
    expect(badSeenRes.status).toBe(400);
    assertMatchesSchema(
      badSeenRes.body,
      getResponseSchema('/watchlist/alerts/seen', 'post', '400'),
    );

    const largeRes = await request(app)
      .post('/watchlist')
      .set('X-Client-Id', CLIENT_ID)
      .send({ drugTerm: 'x'.repeat(2_000) });
    expect(largeRes.status).toBe(413);
    assertMatchesSchema(largeRes.body, getResponseSchema('/watchlist', 'post', '413'));

    const limitedWriteRes = await request(app)
      .delete('/watchlist/semaglutide')
      .set('X-Client-Id', CLIENT_ID);
    expect(limitedWriteRes.status).toBe(429);
    assertMatchesSchema(
      limitedWriteRes.body,
      getResponseSchema('/watchlist/{drugTerm}', 'delete', '429'),
    );

    await request(app).get('/sync/status');
    const limitedReadRes = await request(app).get('/sync/status');
    expect(limitedReadRes.status).toBe(429);
    assertMatchesSchema(limitedReadRes.body, getResponseSchema('/sync/status', 'get', '429'));
  });
});
