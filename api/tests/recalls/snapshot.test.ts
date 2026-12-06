import { describe, expect, it } from 'vitest';
import type { SnapshotSourceRow } from '../../src/recalls/queries.js';
import { buildSnapshotExport, detailBucketForReportDate } from '../../src/recalls/snapshot.js';

function row(overrides: Partial<SnapshotSourceRow> = {}): SnapshotSourceRow {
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
    created_at: new Date('2026-01-16T00:00:00.000Z'),
    ...overrides,
  };
}

describe('detailBucketForReportDate', () => {
  it('extracts the report year or falls back to unknown', () => {
    expect(detailBucketForReportDate('2026-01-15')).toBe('2026');
    expect(detailBucketForReportDate(null)).toBe('unknown');
    expect(detailBucketForReportDate('not-a-date')).toBe('unknown');
  });
});

describe('buildSnapshotExport', () => {
  it('splits slim index items from year-bucketed detail fields', () => {
    const exported = buildSnapshotExport(
      [
        row({ recall_number: 'D-001-2026', report_date: '2026-01-15' }),
        row({ recall_number: 'D-002-null', report_date: null, code_info: 'Lot NULL' }),
        row({
          recall_number: 'D-003-2024',
          report_date: '2024-05-01',
          product_quantity: '5 cases',
        }),
      ],
      '2026-12-06T00:00:00.000Z',
    );

    expect(exported.index).toHaveLength(3);
    expect(exported.index[0]).toMatchObject({
      recallNumber: 'D-001-2026',
      reportDate: '2026-01-15',
    });
    expect('codeInfo' in exported.index[0]!).toBe(false);
    expect('productQuantity' in exported.index[0]!).toBe(false);
    expect('openfda' in exported.index[0]!).toBe(false);

    expect(exported.detailsByBucket['2026']?.['D-001-2026']).toEqual({
      productQuantity: '1000 bottles',
      codeInfo: 'Lot 1',
      moreCodeInfo: null,
      initialFirmNotification: 'Letter',
      voluntaryMandated: 'Voluntary',
      createdAt: '2026-01-16T00:00:00.000Z',
    });
    expect(exported.detailsByBucket['2024']?.['D-003-2024']?.productQuantity).toBe('5 cases');
    expect(exported.detailsByBucket['unknown']?.['D-002-null']?.codeInfo).toBe('Lot NULL');

    expect(exported.meta).toEqual({
      schemaVersion: 2,
      generatedAt: '2026-12-06T00:00:00.000Z',
      recordCount: 3,
      earliestReportDate: '2024-05-01',
      latestReportDate: '2026-01-15',
      omittedFields: ['openfda'],
      detailBuckets: ['2024', '2026', 'unknown'],
    });
  });

  it('handles an empty snapshot', () => {
    const exported = buildSnapshotExport([], '2026-12-06T00:00:00.000Z');
    expect(exported.index).toEqual([]);
    expect(exported.detailsByBucket).toEqual({});
    expect(exported.meta).toEqual({
      schemaVersion: 2,
      generatedAt: '2026-12-06T00:00:00.000Z',
      recordCount: 0,
      earliestReportDate: null,
      latestReportDate: null,
      omittedFields: ['openfda'],
      detailBuckets: [],
    });
  });
});
