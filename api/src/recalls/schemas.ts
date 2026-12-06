import { z } from 'zod';
import { isValidIsoDate } from '../lib/dates.js';
import { blankToUndefined } from '../lib/zodHelpers.js';

function optionalText(maxLength: number) {
  return z.preprocess(blankToUndefined, z.string().trim().min(1).max(maxLength).optional());
}

function optionalInteger(min: number, max: number, fallback: number) {
  return z.preprocess(
    blankToUndefined,
    z.coerce.number().int().min(min).max(max).default(fallback),
  );
}

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, 'must be a real calendar date in YYYY-MM-DD format');

export const recallListQuerySchema = z.object({
  drug: optionalText(200),
  classification: optionalText(100),
  status: optionalText(100),
  since: z.preprocess(blankToUndefined, isoDateSchema.optional()),
  page: optionalInteger(1, 100000, 1),
  pageSize: optionalInteger(1, 100, 20),
});

export type RecallListQuery = z.infer<typeof recallListQuerySchema>;

export const recallNumberParamsSchema = z.object({
  recallNumber: z.string().trim().min(1).max(200),
});

export type RecallNumberParams = z.infer<typeof recallNumberParamsSchema>;

export const drugNameParamsSchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export type DrugNameParams = z.infer<typeof drugNameParamsSchema>;
