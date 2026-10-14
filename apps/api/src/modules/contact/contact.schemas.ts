import { z } from 'zod';
import { contactMessageSchema, contactTopicSchema } from '@app/shared';
import { emailSchema } from '../auth/auth.schemas.js';

/** `POST /api/contact`: a visitor, who types the address the answer should go to. */
export const visitorMessageSchema = z
  .object({
    email: emailSchema,
    topic: contactTopicSchema,
    message: contactMessageSchema,
  })
  .strict();
export type VisitorMessageInput = z.infer<typeof visitorMessageSchema>;

/** `POST /api/contact/me`: a signed-in account. The address is the account's own, so none is accepted. */
export const accountMessageSchema = z
  .object({
    topic: contactTopicSchema,
    message: contactMessageSchema,
  })
  .strict();
export type AccountMessageInput = z.infer<typeof accountMessageSchema>;
