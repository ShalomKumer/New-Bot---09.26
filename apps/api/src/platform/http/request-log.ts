import type { SerializedRequest } from 'pino';

/**
 * Paths whose last segment is something a person TYPED (the id of a page they asked for). Written
 * down, a typed address would live in the log for as long as the log does.
 */
const MASKED_PATHS: readonly (readonly [RegExp, string])[] = [
  // `i`: the router matches paths without regard to case, so `/API/Admin/Users/<typed>` is the same page.
  [/^\/api\/admin\/users\/[^/]+/i, '/api/admin/users/:id'],
];

/**
 * A URL as it may be written to a log: the path only. A query string is whatever the client chose to
 * send - an address that was searched for, a one-time code on a redirect back from Google - and none
 * of it is needed to read an access log.
 */
export const loggableUrl = (url: string | undefined): string | undefined => {
  if (url === undefined) return undefined;
  const path = (url.split('?', 1)[0] ?? '')
    // A request target may be written in absolute form (`GET http://host/path`), which the router accepts
    // as the path; and a doubled slash is the same path to a reader. Both before the paths are matched.
    .replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '')
    .replace(/\/{2,}/g, '/');
  for (const [pattern, mask] of MASKED_PATHS) {
    if (pattern.test(path)) return path.replace(pattern, mask);
  }
  return path;
};

/**
 * The request as the access log records it (`pino-http`'s `req` serializer): what was asked for
 * (method, path), by whom (address, port) and with which headers (`authorization` and cookies are
 * redacted by the logger) - and not the query string or the params, which hold what was typed.
 */
export const requestForLog = (req: SerializedRequest) => ({
  id: req.id,
  method: req.method,
  url: loggableUrl(req.url),
  headers: req.headers,
  remoteAddress: req.remoteAddress,
  remotePort: req.remotePort,
});
