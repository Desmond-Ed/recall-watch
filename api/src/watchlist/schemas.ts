import { z } from 'zod';

function blankToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

const drugTermSchema = z.string().trim().min(1).max(200);

export const addWatchlistBodySchema = z.object({
  drugTerm: drugTermSchema,
});

export type AddWatchlistBody = z.infer<typeof addWatchlistBodySchema>;

export const watchlistTermParamsSchema = z.object({
  drugTerm: drugTermSchema,
});

export type WatchlistTermParams = z.infer<typeof watchlistTermParamsSchema>;

export const markSeenBodySchema = z
  .object({
    drugTerm: z.preprocess(blankToUndefined, drugTermSchema.optional()),
  })
  .default({});

export type MarkSeenBody = z.infer<typeof markSeenBodySchema>;
