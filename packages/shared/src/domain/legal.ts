import { z } from 'zod';

/**
 * The three documents a person agrees to. Terms and privacy are accepted once per account (and again
 * whenever their version moves); the risk disclosure is accepted for each bot, at the moment it starts.
 */
export const legalDocumentSchema = z.enum(['terms', 'privacy', 'risk']);
export type LegalDocument = z.infer<typeof legalDocumentSchema>;

/** The documents every account accepts, in the order the site lists them. */
export const ACCOUNT_LEGAL_DOCUMENTS = ['terms', 'privacy'] as const;
export type AccountLegalDocument = (typeof ACCOUNT_LEGAL_DOCUMENTS)[number];

/** A version is the date its text took effect. Only its shape is checked here - `CURRENT_LEGAL_VERSIONS` decides. */
export const legalVersionSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date version');

/**
 * The version of each document that a person must have accepted today. The ONE place it is written:
 * the API refuses anything else, and the site shows the text of exactly this version. Changing a
 * document's text means moving its version here (the site's tests fail otherwise), and every account
 * is then asked again.
 */
export const CURRENT_LEGAL_VERSIONS: Readonly<Record<LegalDocument, string>> = {
  terms: '2026-10-10',
  privacy: '2026-12-12',
  risk: '2026-10-10',
};

/** What a person was shown and agreed to when they ticked the box: the versions on screen, not "the latest". */
export const legalAcceptanceSchema = z
  .object({ terms: legalVersionSchema, privacy: legalVersionSchema })
  .strict();
export type LegalAcceptance = z.infer<typeof legalAcceptanceSchema>;

/** Where a recorded consent came from. */
export const consentViaSchema = z.enum(['register', 'accept', 'bot_start']);
export type ConsentVia = z.infer<typeof consentViaSchema>;

/**
 * Where an account stands on the documents, as the operator asks about it: `pending` has a document to
 * accept (the product is closed to it), `current` has none. One list for the API's filter and the page's.
 */
export const legalStandingSchema = z.enum(['pending', 'current']);
export type LegalStanding = z.infer<typeof legalStandingSchema>;
