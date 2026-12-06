import { z } from 'zod';
import { blankToUndefined } from '../lib/zodHelpers.js';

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
    seenThrough: z.preprocess(blankToUndefined, z.iso.datetime({ offset: true }).optional()),
  })
  .default({});

export type MarkSeenBody = z.infer<typeof markSeenBodySchema>;
