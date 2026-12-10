import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RequestHandler } from 'express';
import { describe, expect, it } from 'vitest';
import { createTestEnv } from '../../test/helpers.js';
import { createConnectionsRouter } from '../connections/connection.routes.js';

/**
 * A tripwire for the way the gate is built. A router is closed to an account that has not accepted
 * the documents only if someone mounts it with `requireProductAuth` (or, for the connections router,
 * marks each route): forgetting is silent. So every mount and every connections route is listed here
 * with what it is meant to be, and a new one fails until someone decides - the behaviour itself is
 * tested in `legal.routes.test.ts` and `connection.routes.test.ts`.
 */

const appSource = readFileSync(join(__dirname, '../../app.ts'), 'utf-8');

type Gate = 'closed' | 'open' | 'per-route';

/** What each router mounted in `app.ts` is meant to be for an account that has accepted nothing. */
const MOUNTS: Readonly<Record<string, Gate>> = {
  '/health': 'open',
  '/api/auth': 'open',
  '/api/auth/email-change-undo': 'open',
  '/api/auth/sign-out-others': 'open',
  '/api/auth/sessions': 'open',
  '/api/account': 'open',
  '/api/legal': 'open',
  '/api/contact': 'open',
  // The public key of the bot check, asked by the registration, reset and contact pages before anyone has an account: no session, nothing to accept.
  '/api/bot-check': 'open',
  // The person's conversations with the support: the answer must be readable while a new privacy policy waits to be accepted.
  '/api/contact/me/threads': 'open',
  // TradingView's server calls it: no account, no session, no cookie - there is nobody whose acceptance could be asked.
  '/api/webhooks': 'open',
  '/api/connections': 'per-route',
  // The numbers of a bot and the home's totals: read after the documents in force are accepted. Seeing a bot is open; its numbers are not (docs/engine.md, ADR-12).
  '/api/bot-numbers': 'closed',
  '/api/admin/bot-numbers': 'closed',
  // The list of a bot's trades is read after the documents in force are accepted, like its numbers.
  '/api/bot-trades': 'closed',
  // On which exchanges the real market is open: it only serves the page that starts a bot, which is closed until the documents are accepted.
  '/api/real-money': 'closed',
  // Seeing, approving and skipping what a manual bot is offered: an approved sell is the way out of a position, so it stays open (decided 2026-11-23).
  '/api/proposals': 'open',
  // Seeing, renewing and giving up an order that waits after its exchange did not answer: like a proposal, a waiting sell may be the way out
  // of a position (docs/engine.md, ADR-7).
  '/api/held-orders': 'open',
  // Which exchange of the person's own bots is not working: it is why those orders wait.
  '/api/exchange-status': 'open',
  '/api/admin/bots': 'closed',
  '/api/admin/users': 'closed',
  '/api/admin/audit': 'closed',
  '/api/admin/consents': 'closed',
  '/api/admin/messages': 'closed',
  '/api/bots': 'closed',
  '/api/guides': 'closed',
  '/api/admin/guides': 'closed',
  '/api/admin/timeframes': 'closed',
  '/api/guide-images': 'closed',
};

/** Each `app.use('<path>', ...)` of `app.ts` with the text of its call. */
const mountsInApp = (): Map<string, string> => {
  const mounts = new Map<string, string>();
  const chunks = appSource.split(/\bapp\.use\(/).slice(1);
  for (const chunk of chunks) {
    const path = /^\s*'(\/[^']*)'/.exec(chunk)?.[1];
    if (path !== undefined) mounts.set(path, chunk);
  }
  return mounts;
};

describe('the routers mounted in app.ts', () => {
  it('are all classified here - a new router must be decided on, open or closed', () => {
    expect([...mountsInApp().keys()].sort()).toEqual(Object.keys(MOUNTS).sort());
  });

  it.each(Object.entries(MOUNTS).filter(([, gate]) => gate === 'closed'))(
    '%s is mounted with the guard that closes it',
    (path) => {
      const call = mountsInApp().get(path) ?? '';
      expect(call).toContain('requireProductAuth');
      expect(call).not.toContain('requireVerifiedAuth');
    },
  );

  it.each(Object.entries(MOUNTS).filter(([, gate]) => gate === 'per-route'))(
    '%s hands the router the gate for the routes it closes itself',
    (path) => {
      expect(mountsInApp().get(path) ?? '').toContain('requireLegal: requireLegalConsent');
    },
  );

  it.each(Object.entries(MOUNTS).filter(([, gate]) => gate === 'open'))(
    '%s is not mounted with the guard that closes it - it is meant to stay open',
    (path) => {
      expect(mountsInApp().get(path) ?? '').not.toContain('requireProductAuth');
    },
  );
});

interface RouteLayer {
  readonly route?: {
    readonly path: string;
    readonly methods: Readonly<Record<string, boolean>>;
    readonly stack: readonly { readonly handle: unknown }[];
  };
}

/** What each route of the connections router is meant to be: what shows or stops a bot is open. */
const CONNECTION_ROUTES: Readonly<Record<string, 'open' | 'closed' | 'conditional'>> = {
  'POST /': 'closed',
  'GET /': 'open',
  'GET /:id': 'open',
  'PUT /:id/account/key': 'closed',
  'POST /:id/account/check': 'closed',
  'PUT /:id/account': 'closed',
  // Closed only when it turns a bot ON (resume) or to AUTOMATIC (the mode): pausing and going back to manual are always open.
  'PATCH /:id/status': 'conditional',
  'PUT /:id/mode': 'conditional',
  'DELETE /:id': 'open',
};

describe('the routes of the connections router', () => {
  const requireAuth: RequestHandler = (_req, _res, next) => next();
  const requireLegal: RequestHandler = (_req, _res, next) => next();
  const router = createConnectionsRouter({
    env: createTestEnv(),
    service: {} as never,
    requireAuth,
    requireLegal,
  });
  const routes = (router as unknown as { stack: RouteLayer[] }).stack.flatMap((layer) =>
    layer.route === undefined
      ? []
      : Object.keys(layer.route.methods).map((method) => ({
          key: `${method.toUpperCase()} ${layer.route!.path}`,
          handlers: layer.route!.stack.map((entry) => entry.handle),
        })),
  );

  it('are all classified here - a new route must be decided on, open or closed', () => {
    expect(routes.map((route) => route.key).sort()).toEqual(Object.keys(CONNECTION_ROUTES).sort());
  });

  it.each(Object.entries(CONNECTION_ROUTES))('%s is %s', (key, gate) => {
    const route = routes.find((candidate) => candidate.key === key);
    const closedHere = route?.handlers.includes(requireLegal) ?? false;
    expect(closedHere).toBe(gate === 'closed');
  });
});
