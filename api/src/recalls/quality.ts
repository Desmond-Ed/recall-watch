export interface NameFieldAudit {
  records: number;
  missingOpenfda: number;
  brandNamesMissing: number;
  brandNamesEmpty: number;
  brandNamesPresent: number;
  genericNamesMissing: number;
  genericNamesEmpty: number;
  genericNamesPresent: number;
}

type FieldState = 'missing' | 'empty' | 'present';

function classifyNameField(value: unknown): FieldState {
  if (!Array.isArray(value)) {
    return 'missing';
  }
  return value.some((item) => typeof item === 'string' && item.trim() !== '') ? 'present' : 'empty';
}

function readOpenfda(record: unknown): Record<string, unknown> | null {
  if (record === null || typeof record !== 'object') {
    return null;
  }
  const openfda = (record as { openfda?: unknown }).openfda;
  if (openfda === null || typeof openfda !== 'object' || Array.isArray(openfda)) {
    return null;
  }
  return openfda as Record<string, unknown>;
}

export function auditNameFields(records: readonly unknown[]): NameFieldAudit {
  const audit: NameFieldAudit = {
    records: records.length,
    missingOpenfda: 0,
    brandNamesMissing: 0,
    brandNamesEmpty: 0,
    brandNamesPresent: 0,
    genericNamesMissing: 0,
    genericNamesEmpty: 0,
    genericNamesPresent: 0,
  };

  for (const record of records) {
    const openfda = readOpenfda(record);
    if (!openfda) {
      audit.missingOpenfda += 1;
      audit.brandNamesMissing += 1;
      audit.genericNamesMissing += 1;
      continue;
    }

    const brandState = classifyNameField(openfda.brand_name);
    if (brandState === 'missing') {
      audit.brandNamesMissing += 1;
    } else if (brandState === 'empty') {
      audit.brandNamesEmpty += 1;
    } else {
      audit.brandNamesPresent += 1;
    }

    const genericState = classifyNameField(openfda.generic_name);
    if (genericState === 'missing') {
      audit.genericNamesMissing += 1;
    } else if (genericState === 'empty') {
      audit.genericNamesEmpty += 1;
    } else {
      audit.genericNamesPresent += 1;
    }
  }

  return audit;
}
