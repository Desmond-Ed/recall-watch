export interface RecallRow {
  recallNumber: string;
  eventId: string | null;
  status: string | null;
  classification: string | null;
  productType: string | null;
  recallingFirm: string | null;
  productDescription: string | null;
  reasonForRecall: string | null;
  distributionPattern: string | null;
  productQuantity: string | null;
  codeInfo: string | null;
  moreCodeInfo: string | null;
  initialFirmNotification: string | null;
  voluntaryMandated: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  recallInitiationDate: string | null;
  centerClassificationDate: string | null;
  terminationDate: string | null;
  reportDate: string | null;
  brandNames: string[];
  genericNames: string[];
  searchText: string;
  openfda: Record<string, unknown> | null;
  raw: Record<string, unknown>;
}
