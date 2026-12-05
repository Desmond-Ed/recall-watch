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
  status: z.string(),
  city: z.string(),
  state: z.string(),
  country: z.string(),
  classification: z.string(),
  openfda: z.record(z.string(), z.unknown()),
  product_type: z.string(),
  event_id: z.string(),
  recalling_firm: z.string(),
  address_1: z.string(),
  address_2: z.string(),
  postal_code: z.string(),
  voluntary_mandated: z.string(),
  initial_firm_notification: z.string(),
  distribution_pattern: z.string(),
  recall_number: z.string(),
  product_description: z.string(),
  product_quantity: z.string(),
  reason_for_recall: z.string(),
  recall_initiation_date: z.string(),
  center_classification_date: z.string().optional(),
  termination_date: z.string().optional(),
  report_date: z.string(),
  code_info: z.string(),
  more_code_info: z.string().optional(),
});

export const openFdaResponseSchema = z.looseObject({
  meta: openFdaMetaSchema,
  results: z.array(openFdaRecallSchema),
});

export type OpenFdaMeta = z.infer<typeof openFdaMetaSchema>;
export type OpenFdaRecall = z.infer<typeof openFdaRecallSchema>;
export type OpenFdaResponse = z.infer<typeof openFdaResponseSchema>;
