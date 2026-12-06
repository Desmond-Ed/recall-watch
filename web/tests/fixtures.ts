import type {
  DrugSummary,
  RecallDetail,
  RecallListItem,
  RecallPage,
  WatchlistAlerts,
  WatchlistItem,
} from '../src/api/types';

export function makeRecall(overrides: Partial<RecallListItem> = {}): RecallListItem {
  return {
    recallNumber: 'D-0001-2026',
    eventId: '12345',
    status: 'Ongoing',
    classification: 'Class II',
    productType: 'Drugs',
    recallingFirm: 'Example Pharma',
    productDescription: 'Semaglutide injection 1 mg',
    reasonForRecall: 'Subpotent drug',
    distributionPattern: 'Nationwide',
    brandNames: ['Ozempic'],
    genericNames: ['semaglutide'],
    city: 'Example City',
    state: 'NY',
    country: 'United States',
    recallInitiationDate: '2026-01-02',
    centerClassificationDate: '2026-01-05',
    terminationDate: null,
    reportDate: '2026-01-10',
    updatedAt: '2026-01-11T00:00:00.000Z',
    ...overrides,
  };
}

export function makeRecallDetail(overrides: Partial<RecallDetail> = {}): RecallDetail {
  return {
    ...makeRecall(),
    productQuantity: '10 vials',
    codeInfo: 'LOT 1',
    moreCodeInfo: null,
    initialFirmNotification: 'Letter',
    voluntaryMandated: 'Voluntary',
    openfda: null,
    createdAt: '2026-01-11T00:00:00.000Z',
    ...overrides,
  };
}

export interface RecallPageOverrides {
  recalls?: RecallListItem[];
  page?: number;
  pageSize?: number;
  total?: number;
  totalPages?: number;
}

export function makeRecallPage(overrides: RecallPageOverrides = {}): RecallPage {
  const recalls = overrides.recalls ?? [makeRecall()];
  const pageSize = overrides.pageSize ?? 20;
  const total = overrides.total ?? recalls.length;
  const totalPages = overrides.totalPages ?? Math.max(Math.ceil(total / pageSize), 1);
  return {
    recalls,
    pagination: { page: overrides.page ?? 1, pageSize, total, totalPages },
  };
}

export function makeDrugSummary(overrides: Partial<DrugSummary> = {}): DrugSummary {
  return {
    drug: 'semaglutide',
    total: 2,
    earliestReportDate: '2020-01-01',
    latestReportDate: '2026-01-10',
    byClassification: [{ classification: 'Class II', count: 2 }],
    byStatus: [{ status: 'Ongoing', count: 2 }],
    recentRecalls: [makeRecall()],
    ...overrides,
  };
}

export function makeWatchlistItem(overrides: Partial<WatchlistItem> = {}): WatchlistItem {
  return {
    drugTerm: 'semaglutide',
    createdAt: '2026-01-01T00:00:00.000Z',
    lastSeenAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function makeWatchlistAlerts(overrides: Partial<WatchlistAlerts> = {}): WatchlistAlerts {
  return {
    newRecalls: [],
    updatedRecalls: [],
    ...overrides,
  };
}
