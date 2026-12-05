import { readFileSync } from 'node:fs';
import {
  openFdaRecallSchema,
  openFdaResponseSchema,
  type OpenFdaRecall,
} from '../../src/services/openfda/types.js';

const fixtureText = readFileSync(
  new URL('../fixtures/openfda-enforcement-sample.json', import.meta.url),
  'utf8',
);

const fixture = openFdaResponseSchema.parse(JSON.parse(fixtureText) as unknown);

export const fixtureRecords: OpenFdaRecall[] = fixture.results.map((record) =>
  openFdaRecallSchema.parse(record),
);

export function cloneFixtureRecord(index: number): OpenFdaRecall {
  const record = fixtureRecords[index];
  if (!record) {
    throw new Error(`Fixture record ${index} does not exist`);
  }
  return structuredClone(record);
}
