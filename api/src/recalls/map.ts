import type { OpenFdaRecall } from '../services/openfda/types.js';
import type { RecallRow } from './types.js';

const FDA_DATE_PATTERN = /^\d{8}$/;

export type RecallMapping =
  { ok: true; row: RecallRow } | { ok: false; reason: 'missing_recall_number' };

export function fdaDateToIso(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!FDA_DATE_PATTERN.test(trimmed)) {
    return null;
  }
  const year = Number(trimmed.slice(0, 4));
  const month = Number(trimmed.slice(4, 6));
  const day = Number(trimmed.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
}

export function toNullableText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  return value.trim() === '' ? null : value;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

export function buildSearchText(parts: {
  brandNames: string[];
  genericNames: string[];
  recallingFirm: string | null;
  productDescription: string | null;
}): string {
  return [
    ...parts.brandNames,
    ...parts.genericNames,
    parts.recallingFirm ?? '',
    parts.productDescription ?? '',
  ]
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function mapRecall(record: OpenFdaRecall): RecallMapping {
  const recallNumber = typeof record.recall_number === 'string' ? record.recall_number.trim() : '';
  if (recallNumber === '') {
    return { ok: false, reason: 'missing_recall_number' };
  }

  const brandNames = readStringArray(record.openfda?.brand_name);
  const genericNames = readStringArray(record.openfda?.generic_name);
  const recallingFirm = toNullableText(record.recalling_firm);
  const productDescription = toNullableText(record.product_description);

  return {
    ok: true,
    row: {
      recallNumber,
      eventId: toNullableText(record.event_id),
      status: toNullableText(record.status),
      classification: toNullableText(record.classification),
      productType: toNullableText(record.product_type),
      recallingFirm,
      productDescription,
      reasonForRecall: toNullableText(record.reason_for_recall),
      distributionPattern: toNullableText(record.distribution_pattern),
      productQuantity: toNullableText(record.product_quantity),
      codeInfo: toNullableText(record.code_info),
      moreCodeInfo: toNullableText(record.more_code_info),
      initialFirmNotification: toNullableText(record.initial_firm_notification),
      voluntaryMandated: toNullableText(record.voluntary_mandated),
      city: toNullableText(record.city),
      state: toNullableText(record.state),
      country: toNullableText(record.country),
      recallInitiationDate: fdaDateToIso(record.recall_initiation_date),
      centerClassificationDate: fdaDateToIso(record.center_classification_date),
      terminationDate: fdaDateToIso(record.termination_date),
      reportDate: fdaDateToIso(record.report_date),
      brandNames,
      genericNames,
      searchText: buildSearchText({
        brandNames,
        genericNames,
        recallingFirm,
        productDescription,
      }),
      openfda: record.openfda ?? null,
      raw: record as Record<string, unknown>,
    },
  };
}
