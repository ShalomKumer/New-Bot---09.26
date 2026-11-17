import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../api/http.js';
import { GENERIC_ERROR_MESSAGE, NETWORK_ERROR_MESSAGE } from '../api/messages.js';
import { loadErrorKind, loadErrorView } from './loadError.js';

const api = (status: number, code: string, message = 'text from the server') =>
  new ApiError(status, code, message);

describe('loadErrorKind', () => {
  it('sorts the failures of the system pages by their code and their status', () => {
    expect(loadErrorKind(new NetworkError())).toBe('network');
    expect(loadErrorKind(api(503, 'SERVICE_UNAVAILABLE'))).toBe('unavailable');
    expect(loadErrorKind(api(429, 'TOO_MANY_REQUESTS'))).toBe('rate-limited');
    expect(loadErrorKind(api(429, 'ACCOUNT_LOCKED'))).toBe('locked');
  });

  it('takes a lock for a lock and not for a rate limit, though both answer 429', () => {
    expect(loadErrorKind(api(429, 'ACCOUNT_LOCKED'))).toBe('locked');
    expect(loadErrorKind(api(429, 'SOMETHING_ELSE'))).toBe('rate-limited');
  });

  it('takes a server failure, a code the site has no words for and anything that is not an API error for "something went wrong"', () => {
    expect(loadErrorKind(api(500, 'INTERNAL_ERROR'))).toBe('generic');
    expect(loadErrorKind(api(400, 'A_CODE_NOBODY_WROTE_WORDS_FOR'))).toBe('generic');
    expect(loadErrorKind(new Error('boom'))).toBe('generic');
    expect(loadErrorKind(undefined)).toBe('generic');
  });

  it('takes an answer the server chose on purpose for a refusal', () => {
    expect(loadErrorKind(api(403, 'ACCOUNT_SUSPENDED'))).toBe('refused');
    expect(loadErrorKind(api(401, 'UNAUTHORIZED'))).toBe('refused');
    expect(loadErrorKind(api(404, 'NOT_FOUND'))).toBe('refused');
  });
});

describe('loadErrorView', () => {
  it('offers a second try where it can succeed: no connection, the service down, something unforeseen', () => {
    expect(loadErrorView(new NetworkError()).canRetry).toBe(true);
    expect(loadErrorView(api(503, 'SERVICE_UNAVAILABLE')).canRetry).toBe(true);
    expect(loadErrorView(api(500, 'INTERNAL_ERROR')).canRetry).toBe(true);
    expect(loadErrorView(new Error('boom')).canRetry).toBe(true);
  });

  it('never offers it on too many requests or on a lock: a try that comes at once counts and lengthens the wait', () => {
    expect(loadErrorView(api(429, 'TOO_MANY_REQUESTS')).canRetry).toBe(false);
    expect(loadErrorView(api(429, 'ACCOUNT_LOCKED')).canRetry).toBe(false);
    expect(loadErrorView(api(429, 'NO_CODE_AT_ALL')).canRetry).toBe(false);
  });

  it('does not offer it on an answer that was chosen on purpose either', () => {
    expect(loadErrorView(api(403, 'ACCOUNT_SUSPENDED')).canRetry).toBe(false);
    expect(loadErrorView(api(401, 'UNAUTHORIZED')).canRetry).toBe(false);
  });

  it('chooses the words by the error and never takes the server text (iron rule S4)', () => {
    const secret = 'MongoServerError: E11000 duplicate key at /srv/app/db.js:41';

    expect(loadErrorView(api(500, 'INTERNAL_ERROR', secret)).message).toBe(GENERIC_ERROR_MESSAGE);
    expect(loadErrorView(api(503, 'SERVICE_UNAVAILABLE', secret)).message).not.toContain('Mongo');
    expect(loadErrorView(api(429, 'TOO_MANY_REQUESTS', secret)).message).not.toContain(secret);
    expect(loadErrorView(new NetworkError()).message).toBe(NETWORK_ERROR_MESSAGE);
    expect(loadErrorView(new Error(secret)).message).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('shows a different sentence for a lock, a rate limit, a service that is down and no connection', () => {
    const sentences = [
      loadErrorView(api(429, 'ACCOUNT_LOCKED')).message,
      loadErrorView(api(429, 'TOO_MANY_REQUESTS')).message,
      loadErrorView(api(503, 'SERVICE_UNAVAILABLE')).message,
      loadErrorView(new NetworkError()).message,
    ];

    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it('shows no code and no status in a sentence', () => {
    for (const error of [
      api(429, 'ACCOUNT_LOCKED'),
      api(503, 'SERVICE_UNAVAILABLE'),
      api(500, 'X'),
    ]) {
      const { message } = loadErrorView(error);
      expect(message).not.toMatch(/ACCOUNT_LOCKED|SERVICE_UNAVAILABLE|\b(?:429|503|500)\b/);
    }
  });
});
