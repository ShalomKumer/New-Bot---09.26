import { ApiError } from '../../api/authClient.js';

/**
 * The top-level fields the API's VALIDATION_ERROR pointed at. The server's
 * English issue text is never shown; each page has its own Hebrew line per field.
 */
export const invalidFieldsOf = (error: unknown): ReadonlySet<string> => {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return new Set();
  return new Set(error.details.map((issue) => issue.path.split('.')[0] ?? issue.path));
};
