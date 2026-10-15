import type { RequestHandler } from 'express';

/**
 * Nothing this server answers is kept by a browser's HTTP cache or by a cache in between. Almost every
 * answer is about one signed-in person; if the browser kept them, the next person to use the device
 * could be shown the last one's account from the back button or the disk (iron rule S9).
 *
 * It runs before the routes, so it covers an error and a 404 as well, and a route that has a reason
 * to differ sets its own header after it (`res.set` replaces): the guide screenshots, which carry
 * nothing personal, are cached for five minutes. (This server answers the API and the probes only; the
 * web app's own files are served elsewhere and hold nothing of a person.)
 */
export const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};
