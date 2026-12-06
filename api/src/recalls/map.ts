import { fdaDateToIso } from '../lib/dates.js';
import type { OpenFdaRecall } from '../services/openfda/types.js';
import type { RecallRow } from './types.js';

export { fdaDateToIso };

export type RecallMapping =
  { ok: true; row: RecallRow } | { ok: false; reason: 'missing_recall_number' };

export function toNullableText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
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
