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

export interface RecallDetail extends RecallListItem {
  productQuantity: string | null;
  codeInfo: string | null;
  moreCodeInfo: string | null;
  initialFirmNotification: string | null;
  voluntaryMandated: string | null;
  openfda: Record<string, unknown> | null;
  createdAt: string;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface RecallPage {
  recalls: RecallListItem[];
  pagination: Pagination;
}

export interface RecallListResponse {
  data: RecallListItem[];
  pagination: Pagination;
}

export interface RecallDetailResponse {
  data: RecallDetail;
}

export interface ClassificationCount {
  classification: string | null;
  count: number;
}

export interface StatusCount {
  status: string | null;
  count: number;
}

export interface DrugSummary {
  drug: string;
  total: number;
  earliestReportDate: string | null;
  latestReportDate: string | null;
  byClassification: ClassificationCount[];
  byStatus: StatusCount[];
  recentRecalls: RecallListItem[];
}

export interface DrugSummaryResponse {
  data: DrugSummary;
}

export type SnapshotRecall = Omit<RecallDetail, 'openfda'>;

export interface SnapshotMeta {
  generatedAt: string;
  recordCount: number;
  earliestReportDate: string | null;
  latestReportDate: string | null;
  omittedFields: string[];
}

export type SnapshotInfo = Pick<
  SnapshotMeta,
  'generatedAt' | 'recordCount' | 'earliestReportDate' | 'latestReportDate'
>;

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}
