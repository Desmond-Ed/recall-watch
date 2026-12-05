import { describe, expect, it } from 'vitest';
import type { RecallDetailRow } from '../../src/recalls/queries.js';
import { buildSnapshotMeta, toSnapshotRecord } from '../../src/recalls/snapshot.js';

function row(overrides: Partial<RecallDetailRow> = {}): RecallDetailRow {
  return {
    recall_number: 'D-001-2026',
    event_id: 'evt-1',
    status: 'Ongoing',
    classification: 'Class II',
    product_type: 'Drugs',
    recalling_firm: 'Example Labs',
    product_description: 'Example tablets',
    reason_for_recall: 'Failed dissolution',
    distribution_pattern: 'Nationwide',
    brand_names: ['Example'],
    generic_names: ['example'],
    city: 'Austin',
    state: 'TX',
    country: 'United States',
    recall_initiation_date: '2026-01-02',
    center_classification_date: '2026-01-10',
    termination_date: null,
    report_date: '2026-01-15',
    updated_at: new Date('2026-01-16T00:00:00.000Z'),
    product_quantity: '1000 bottles',
    code_info: 'Lot 1',
    more_code_info: null,
    initial_firm_notification: 'Letter',
    voluntary_mandated: 'Voluntary',
    openfda: { application_number: ['NDA000001'] },
    created_at: new Date('2026-01-16T00:00:00.000Z'),
    ...overrides,
  };
}

describe('snapshot export', () => {
  it('keeps the API detail fields and drops openfda', () => {
    const record = toSnapshotRecord(row());

    expect(record).toMatchObject({
      recallNumber: 'D-001-2026',
      productQuantity: '1000 bottles',
      codeInfo: 'Lot 1',
      createdAt: '2026-01-16T00:00:00.000Z',
    });
    expect('openfda' in record).toBe(false);
  });

  it('builds metadata with the record count and date range', () => {
    const records = [
      toSnapshotRecord(row({ report_date: '2026-01-15' })),
      toSnapshotRecord(row({ recall_number: 'D-002-2026', report_date: null })),
      toSnapshotRecord(row({ recall_number: 'D-003-2026', report_date: '2024-05-01' })),
    ];

    expect(buildSnapshotMeta(records, '2026-12-05T00:00:00.000Z')).toEqual({
      generatedAt: '2026-12-05T00:00:00.000Z',
      recordCount: 3,
      earliestReportDate: '2024-05-01',
      latestReportDate: '2026-01-15',
      omittedFields: ['openfda'],
    });
  });

  it('handles an empty snapshot', () => {
    expect(buildSnapshotMeta([], '2026-12-05T00:00:00.000Z')).toMatchObject({
      recordCount: 0,
      earliestReportDate: null,
      latestReportDate: null,
    });
  });
});
