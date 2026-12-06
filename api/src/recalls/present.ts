import type { RecallDetailRow, RecallListRow } from './queries.js';

export function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export interface RecallListItem {
  recallNumber: string;
  eventId: string | null;
  status: string | null;
  classification: string | null;
  productType: string | null;
  recallingFirm: string | null;
  productDescription: string | null;
  reasonForRecall: string | null;
  distributionPattern: string | null;
  brandNames: string[];
  genericNames: string[];
  city: string | null;
  state: string | null;
  country: string | null;
  recallInitiationDate: string | null;
  centerClassificationDate: string | null;
  terminationDate: string | null;
  reportDate: string | null;
  updatedAt: string;
}

export function presentRecallListItem(row: RecallListRow): RecallListItem {
  return {
    recallNumber: row.recall_number,
    eventId: row.event_id,
    status: row.status,
    classification: row.classification,
    productType: row.product_type,
    recallingFirm: row.recalling_firm,
    productDescription: row.product_description,
    reasonForRecall: row.reason_for_recall,
    distributionPattern: row.distribution_pattern,
    brandNames: row.brand_names,
    genericNames: row.generic_names,
    city: row.city,
    state: row.state,
    country: row.country,
    recallInitiationDate: row.recall_initiation_date,
    centerClassificationDate: row.center_classification_date,
    terminationDate: row.termination_date,
    reportDate: row.report_date,
    updatedAt: toIsoString(row.updated_at),
  };
}

export interface RecallDetail extends RecallListItem {
  productQuantity: string | null;
  codeInfo: string | null;
  moreCodeInfo: string | null;
  initialFirmNotification: string | null;
  voluntaryMandated: string | null;
  openfda: Record<string, unknown> | null;
  createdAt: string;
}

export function presentRecallDetail(row: RecallDetailRow): RecallDetail {
  return {
    ...presentRecallListItem(row),
    productQuantity: row.product_quantity,
    codeInfo: row.code_info,
    moreCodeInfo: row.more_code_info,
    initialFirmNotification: row.initial_firm_notification,
    voluntaryMandated: row.voluntary_mandated,
    openfda: row.openfda,
    createdAt: toIsoString(row.created_at),
  };
}
