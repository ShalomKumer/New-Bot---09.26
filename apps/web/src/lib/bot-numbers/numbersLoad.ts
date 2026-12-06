import { ApiError } from '../../api/http.js';

/**
 * Where a read of numbers stands, for every page that shows them (the bot's, the home's, the operator's): still on the way, there, closed
 * because the documents in force are not accepted (the API answers `LEGAL_CONSENT_REQUIRED`, and the page says so in its own words), or not
 * read - whatever the failure was, which the card of the error turns into words by its code.
 */
export type NumbersLoad<Numbers> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly numbers: Numbers }
  | { readonly status: 'needs-documents' }
  | { readonly status: 'failed'; readonly error: unknown };

/** What a read that failed becomes: the one answer that has words of its own (the documents), or a failure for the card of the error. */
export const failureOf = (error: unknown): NumbersLoad<never> =>
  error instanceof ApiError && error.code === 'LEGAL_CONSENT_REQUIRED'
    ? { status: 'needs-documents' }
    : { status: 'failed', error };
