import { z } from 'zod';

export const openFdaMetaSchema = z.looseObject({
  disclaimer: z.string(),
  terms: z.string(),
  license: z.string(),
  last_updated: z.string(),
  results: z.looseObject({
    skip: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
  }),
});

export const openFdaRecallSchema = z.looseObject({
  status: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  country: z.string().nullish(),
  classification: z.string().nullish(),
  openfda: z.record(z.string(), z.unknown()).nullish(),
  product_type: z.string().nullish(),
  event_id: z.string().nullish(),
  recalling_firm: z.string().nullish(),
  address_1: z.string().nullish(),
  address_2: z.string().nullish(),
  postal_code: z.string().nullish(),
  voluntary_mandated: z.string().nullish(),
  initial_firm_notification: z.string().nullish(),
  distribution_pattern: z.string().nullish(),
  recall_number: z.string(),
  product_description: z.string().nullish(),
  product_quantity: z.string().nullish(),
  reason_for_recall: z.string().nullish(),
  recall_initiation_date: z.string().nullish(),
  center_classification_date: z.string().nullish(),
  termination_date: z.string().nullish(),
  report_date: z.string().nullish(),
  code_info: z.string().nullish(),
  more_code_info: z.string().nullish(),
});

export const openFdaResponseSchema = z.looseObject({
  meta: openFdaMetaSchema,
  results: z.array(z.unknown()),
});

export type OpenFdaMeta = z.infer<typeof openFdaMetaSchema>;
export type OpenFdaRecall = z.infer<typeof openFdaRecallSchema>;
export type OpenFdaResponse = z.infer<typeof openFdaResponseSchema>;
