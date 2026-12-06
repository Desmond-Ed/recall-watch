import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openFdaRecallSchema, openFdaResponseSchema } from '../../src/services/openfda/types.js';

const fixtureText = readFileSync(
  new URL('../fixtures/openfda-enforcement-sample.json', import.meta.url),
  'utf8',
);
const fixture = JSON.parse(fixtureText) as unknown;

describe('openFDA schemas', () => {
  it('parses the saved real fixture', () => {
    const parsed = openFdaResponseSchema.parse(fixture);

    expect(parsed.meta.results.total).toBe(18194);
    expect(parsed.results).toHaveLength(5);
    expect(openFdaRecallSchema.parse(parsed.results[0]).recall_number).toBe('D-321-2016');
  });

  it('parses records with missing optional fields', () => {
    const response = structuredClone(fixture) as {
      results: Array<Record<string, unknown>>;
    };
    const recordWithoutOptionalFields = response.results.find(
      (record) => !('termination_date' in record) && !('more_code_info' in record),
    );

    expect(recordWithoutOptionalFields).toBeDefined();
    delete response.results[0]!.center_classification_date;
    const parsed = openFdaResponseSchema.parse(response);
    const records = parsed.results.map((record) => openFdaRecallSchema.parse(record));

    expect(records).toHaveLength(5);
    expect(records[0]!.center_classification_date).toBeUndefined();
    expect(records.some((record) => record.termination_date === undefined)).toBe(true);
    expect(records.some((record) => record.more_code_info === undefined)).toBe(true);
  });

  it('tolerates unknown extra fields', () => {
    const response = structuredClone(fixture) as {
      unexpected_meta_field?: string;
      results: Array<Record<string, unknown>>;
    };
    response.unexpected_meta_field = 'still allowed';
    response.results[0]!.unexpected_record_field = 'still allowed';

    const parsed = openFdaResponseSchema.parse(response);

    expect(parsed.results).toHaveLength(5);
    expect(openFdaRecallSchema.parse(parsed.results[0]).recall_number).toBe('D-321-2016');
  });

  it('accepts the envelope when one record is invalid and rejects that record on its own', () => {
    const response = structuredClone(fixture) as {
      results: unknown[];
    };
    response.results[0] = { event_id: 'evt-invalid', recall_number: 42 };

    const parsed = openFdaResponseSchema.parse(response);

    expect(parsed.results).toHaveLength(5);
    expect(openFdaRecallSchema.safeParse(parsed.results[1]).success).toBe(true);
    expect(openFdaRecallSchema.safeParse(parsed.results[0]).success).toBe(false);
  });

  it('allows missing or null optional fields while still rejecting wrong types', () => {
    const record = structuredClone(
      (fixture as { results: Array<Record<string, unknown>> }).results[0]!,
    );
    delete record.address_2;
    delete record.postal_code;
    record.city = null;
    record.openfda = null;

    expect(openFdaRecallSchema.safeParse(record).success).toBe(true);

    expect(openFdaRecallSchema.safeParse({ ...record, status: 123 }).success).toBe(false);
    expect(openFdaRecallSchema.safeParse({ ...record, recall_number: 42 }).success).toBe(false);
    expect(openFdaRecallSchema.safeParse({ ...record, openfda: 'bad' }).success).toBe(false);
  });
});
