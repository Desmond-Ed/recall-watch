import { describe, expect, it } from 'vitest';
import { auditNameFields } from '../../src/recalls/quality.js';

describe('auditNameFields', () => {
  it('counts missing, empty and present brand and generic names', () => {
    const audit = auditNameFields([
      { openfda: { brand_name: ['Advil'], generic_name: ['Ibuprofen'] } },
      { openfda: { brand_name: [], generic_name: [''] } },
      { openfda: { brand_name: ['  '], generic_name: [] } },
      { openfda: {} },
      { recall_number: 'no-openfda' },
      null,
      'not-an-object',
    ]);

    expect(audit).toEqual({
      records: 7,
      missingOpenfda: 3,
      brandNamesMissing: 4,
      brandNamesEmpty: 2,
      brandNamesPresent: 1,
      genericNamesMissing: 4,
      genericNamesEmpty: 2,
      genericNamesPresent: 1,
    });
  });

  it('treats a non-array name field as missing', () => {
    const audit = auditNameFields([{ openfda: { brand_name: 'Advil', generic_name: 7 } }]);

    expect(audit.brandNamesMissing).toBe(1);
    expect(audit.genericNamesMissing).toBe(1);
    expect(audit.brandNamesPresent).toBe(0);
  });
});
