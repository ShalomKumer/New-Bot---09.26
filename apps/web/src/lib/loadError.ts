import { ApiError, NetworkError } from '../api/http.js';
import { describeError, GENERIC_ERROR_MESSAGE } from '../api/messages.js';

/**
 * Why a page did not load, in the words of docs/design/system-pages.md: no connection, the service is down, too many requests, the
 * account is locked, something the site did not foresee - and `refused`, an answer the server chose on purpose (a suspended account,
 * a link that has expired), which a second try cannot change.
 */
export type LoadErrorKind =
  'network' | 'unavailable' | 'rate-limited' | 'locked' | 'refused' | 'generic';

/** Whether a second try can succeed. Never after a rate limit or a lock: a try that comes at once counts, and lengthens the wait (rule 4). */
const RETRYABLE: ReadonlySet<LoadErrorKind> = new Set(['network', 'unavailable', 'generic']);

/** Sorts whatever the API client threw into the kind of failure it is, by its code and its status and never by its text. */
export const loadErrorKind = (error: unknown): LoadErrorKind => {
  if (error instanceof NetworkError) return 'network';
  if (!(error instanceof ApiError)) return 'generic';
  if (error.code === 'ACCOUNT_LOCKED') return 'locked';
  if (error.code === 'TOO_MANY_REQUESTS' || error.status === 429) return 'rate-limited';
  if (error.code === 'SERVICE_UNAVAILABLE' || error.status === 503) return 'unavailable';
  if (error.status >= 500 || describeError(error) === GENERIC_ERROR_MESSAGE) return 'generic';
  return 'refused';
};

/** What a page that did not load shows: the sentence, chosen by the error's code, and whether to offer "נסו שוב". */
export interface LoadErrorView {
  readonly kind: LoadErrorKind;
  readonly message: string;
  readonly canRetry: boolean;
}

/** The words and the choice of a retry for a failed load. The server's own text is never in it (iron rule S4), and no code is shown. */
export const loadErrorView = (error: unknown): LoadErrorView => {
  const kind = loadErrorKind(error);
  return { kind, message: describeError(error), canRetry: RETRYABLE.has(kind) };
};
