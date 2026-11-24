import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'must be a valid id');

/** The only filter of the list: one bot's proposals. Anything else (an operator object, a repeated parameter, an unknown name) is refused. */
export const listProposalsQuerySchema = z
  .object({ connectionId: objectIdSchema.optional() })
  .strict();
export type ListProposalsQuery = z.infer<typeof listProposalsQuerySchema>;

/** The one bot whose last decision is asked for: required, because the answer is about a bot. Anything else is refused. */
export const lastProposalQuerySchema = z.object({ connectionId: objectIdSchema }).strict();
export type LastProposalQuery = z.infer<typeof lastProposalQuerySchema>;
