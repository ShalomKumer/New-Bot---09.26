import { legalAcceptanceSchema } from '@app/shared';

/** Accepting the documents of the account: the versions the person was shown, nothing else. */
export const acceptLegalSchema = legalAcceptanceSchema;
export type { LegalAcceptance as AcceptLegalInput } from '@app/shared';
