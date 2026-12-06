import { describe, expect, it } from 'vitest';
import { buildSearchText, fdaDateToIso, mapRecall, toNullableText } from '../../src/recalls/map.js';
import { cloneFixtureRecord, fixtureRecords } from '../helpers/fixtures.js';

describe('fdaDateToIso', () => {
  it.each([
    ['20200522', '2020-05-22'],
    ['20240229', '2024-02-29'],
    [' 20261231 ', '2026-12-31'],
  ])('converts %s to %s', (input, expected) => {
    expect(fdaDateToIso(input)).toBe(expected);
  });

  it.each(['20261345', '20260231', '20260229', '2026-05-22', '', 'not-a-date'])(
    'returns null for invalid date %s',
    (input) => {
      expect(fdaDateToIso(input)).toBeNull();
    },
  );

  it('returns null for missing dates', () => {
    expect(fdaDateToIso(undefined)).toBeNull();
    expect(fdaDateToIso(null)).toBeNull();
  });
});

describe('toNullableText', () => {
  it('converts empty and whitespace-only strings to null', () => {
    expect(toNullableText('')).toBeNull();
    expect(toNullableText('   ')).toBeNull();
    expect(toNullableText(undefined)).toBeNull();
  });

  it('trims surrounding whitespace and keeps real source text such as N/A', () => {
    expect(toNullableText('N/A')).toBe('N/A');
    expect(toNullableText(' text ')).toBe('text');
  });
});

describe('buildSearchText', () => {
  it('lowercases, trims and collapses whitespace across all parts', () => {
    expect(
      buildSearchText({
        brandNames: ['  Advil  '],
        genericNames: ['Ibuprofen'],
        recallingFirm: 'Pfizer   Consumer',
        productDescription: 'Pain Relief',
      }),
    ).toBe('advil ibuprofen pfizer consumer pain relief');
  });

  it('omits null parts rather than writing the word null', () => {
    const text = buildSearchText({
      brandNames: [],
      genericNames: [],
      recallingFirm: null,
      productDescription: null,
    });

    expect(text).toBe('');
    expect(text).not.toContain('null');
  });
});

describe('mapRecall', () => {
  it('maps a real fixture record and keeps the raw record unchanged', () => {
    const record = cloneFixtureRecord(0);
    const mapped = mapRecall(record);

    expect(mapped.ok).toBe(true);
    if (!mapped.ok) {
      return;
    }
    expect(mapped.row.recallNumber).toBe('D-321-2016');
    expect(mapped.row.reportDate).toBe('2015-11-25');
    expect(mapped.row.recallInitiationDate).toBe('2015-09-03');
    expect(mapped.row.terminationDate).toBe('2017-12-29');
    expect(mapped.row.brandNames).toEqual([]);
    expect(mapped.row.genericNames).toEqual([]);
    expect(mapped.row.searchText).toContain('kalman health');
    expect(mapped.row.raw).toEqual(record);
  });

  it('reads brand and generic names from the openfda object', () => {
    const mapped = mapRecall(cloneFixtureRecord(4));

    expect(mapped.ok).toBe(true);
    if (!mapped.ok) {
      return;
    }
    expect(mapped.row.brandNames[0]).toContain('DEXTROAMPHETAMINE');
    expect(mapped.row.genericNames[0]).toContain('DEXTROAMPHETAMINE');
  });

  it('converts empty source fields to null', () => {
    const record = cloneFixtureRecord(1);
    record.code_info = '';
    record.more_code_info = '';
    record.voluntary_mandated = '';

    const mapped = mapRecall(record);

    expect(mapped.ok).toBe(true);
    if (!mapped.ok) {
      return;
    }
    expect(mapped.row.codeInfo).toBeNull();
    expect(mapped.row.moreCodeInfo).toBeNull();
    expect(mapped.row.voluntaryMandated).toBeNull();
  });

  it('converts an invalid source date to null', () => {
    const record = cloneFixtureRecord(0);
    record.report_date = '20261345';

    const mapped = mapRecall(record);

    expect(mapped.ok).toBe(true);
    if (!mapped.ok) {
      return;
    }
    expect(mapped.row.reportDate).toBeNull();
  });

  it.each(['', '   '])('skips a record with an empty recall_number %j', (recallNumber) => {
    const record = cloneFixtureRecord(0);
    record.recall_number = recallNumber;

    expect(mapRecall(record)).toEqual({ ok: false, reason: 'missing_recall_number' });
  });

  it('maps every saved fixture record except empty keys', () => {
    const mapped = fixtureRecords.map((record) => mapRecall(record));

    expect(mapped).toHaveLength(5);
    expect(mapped.every((result) => result.ok)).toBe(true);
  });
});
