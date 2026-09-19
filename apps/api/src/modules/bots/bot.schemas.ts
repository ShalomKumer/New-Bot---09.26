import { z } from 'zod';
import {
  botKeySchema,
  botStatusSchema,
  botSymbolSchema,
  botTimeframeSchema,
  exchangeIdSchema,
} from '@app/shared';

const nameSchema = z.string().trim().min(2).max(120);
const shortDescriptionSchema = z.string().trim().max(200);
const descriptionSchema = z.string().trim().max(5000);
/** http(s) only - never `javascript:`/`data:`, whatever eventually renders this. */
const imageUrlSchema = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((value) => /^https:\/\//i.test(value) || /^http:\/\//i.test(value), {
    message: 'must be an http(s) URL',
  });
const supportedExchangesSchema = z.array(exchangeIdSchema).min(1);

export const createBotSchema = z
  .object({
    key: botKeySchema,
    name: nameSchema,
    shortDescription: shortDescriptionSchema.optional(),
    description: descriptionSchema.optional(),
    imageUrl: imageUrlSchema.optional(),
    symbol: botSymbolSchema,
    timeframe: botTimeframeSchema,
    supportedExchanges: supportedExchangesSchema.optional(),
  })
  .strict();
export type CreateBotInput = z.infer<typeof createBotSchema>;

export const updateBotSchema = z
  .object({
    name: nameSchema.optional(),
    shortDescription: shortDescriptionSchema.optional(),
    description: descriptionSchema.optional(),
    imageUrl: imageUrlSchema.optional(),
    symbol: botSymbolSchema.optional(),
    timeframe: botTimeframeSchema.optional(),
    supportedExchanges: supportedExchangesSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export type UpdateBotInput = z.infer<typeof updateBotSchema>;

export const changeBotStatusSchema = z.object({ status: botStatusSchema }).strict();
export type ChangeBotStatusInput = z.infer<typeof changeBotStatusSchema>;

/** Rotating the secret takes no data, but still requires a JSON body (CSRF defence). */
export const rotateBotSecretSchema = z.object({}).strict();
