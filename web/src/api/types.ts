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

export interface SnapshotDetailExtra {
  productQuantity: string | null;
  codeInfo: string | null;
  moreCodeInfo: string | null;
  initialFirmNotification: string | null;
  voluntaryMandated: string | null;
  createdAt: string;
}

export interface SnapshotMeta {
  schemaVersion: 2;
  generatedAt: string;
  recordCount: number;
  earliestReportDate: string | null;
  latestReportDate: string | null;
  omittedFields: string[];
  detailBuckets: string[];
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

export interface WatchlistItem {
  drugTerm: string;
  createdAt: string;
  lastSeenAt: string;
}

export type RecallChangeField = 'status' | 'classification' | 'terminationDate';

export interface RecallChange {
  field: RecallChangeField;
  before: string | null;
  after: string | null;
}

export interface NewRecallAlert {
  drugTerm: string;
  recall: RecallListItem;
}

export interface UpdatedRecallAlert {
  drugTerm: string;
  changedAt: string;
  changes: RecallChange[];
  recall: RecallListItem;
}

export interface WatchlistAlerts {
  checkedAt?: string;
  newRecalls: NewRecallAlert[];
  updatedRecalls: UpdatedRecallAlert[];
  truncated?: {
    newRecalls: boolean;
    updatedRecalls: boolean;
  };
}

export interface WatchlistListResponse {
  data: WatchlistItem[];
}

export interface WatchlistItemResponse {
  data: WatchlistItem;
}

export interface WatchlistAlertsResponse {
  data: WatchlistAlerts;
}
