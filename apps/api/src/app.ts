import cookieParser from 'cookie-parser';
import express, { type Express, type RequestHandler } from 'express';
import { pinoHttp } from 'pino-http';
import { googleOAuthConfig, type Env } from './platform/env.js';
import type { Logger } from './platform/logger.js';
import { createLetterMailer } from './platform/mail/letter/letter-mailer.js';
import type { Mailer } from './platform/mail/mailer.js';
import { resolveMailer } from './platform/mail/resolve-mailer.js';
import { createErrorHandler, notFoundHandler } from './platform/http/error-handler.js';
import { noStore } from './platform/http/no-store.js';
import { requestForLog } from './platform/http/request-log.js';
import {
  createCorsMiddleware,
  createGlobalRateLimit,
  createSecurityHeaders,
} from './platform/security/middleware.js';
import { createBotCheckRouter } from './modules/bot-check/bot-check.routes.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { createBotCheck, type BotCheck } from './platform/security/bot-check/bot-check.js';
import {
  createAccountRouter,
  createSignOutOthersRouter,
} from './modules/account/account.routes.js';
import { createAccountService } from './modules/account/account.service.js';
import { createAddPasswordService } from './modules/account/add-password/add-password.service.js';
import { createDataExportService } from './modules/account/data-export/data-export.service.js';
import { createDeleteAccountService } from './modules/account/delete-account/delete-account.service.js';
import { createDevicesRouter } from './modules/account/devices/devices.routes.js';
import { createDevicesService } from './modules/account/devices/devices.service.js';
import { createEmailChangeUndoRouter } from './modules/account/email-change/email-change-undo.routes.js';
import { createEmailChangeUndoService } from './modules/account/email-change/email-change-undo.service.js';
import { createEmailChangeService } from './modules/account/email-change/email-change.service.js';
import { createTwoFactorSettingsService } from './modules/account/two-factor-settings/two-factor-settings.service.js';
import { createTwoFactorService } from './modules/auth/two-factor/two-factor.service.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import {
  createRequireAuth,
  requireVerifiedEmail,
} from './modules/auth/middleware/auth.middleware.js';
import { requireLegalConsent } from './modules/legal/legal.middleware.js';
import { createLegalRouter } from './modules/legal/legal.routes.js';
import { createLegalService } from './modules/legal/legal.service.js';
import {
  createGoogleOAuthClient,
  type GoogleOAuthClient,
} from './modules/auth/google/google-client.js';
import { createAdminLookLimit } from './modules/admin-looks/look-limit.js';
import { createAdminAuditRouter } from './modules/admin-audit/admin-audit.routes.js';
import { createAdminAuditService } from './modules/admin-audit/admin-audit.service.js';
import { createAdminConsentsRouter } from './modules/admin-consents/admin-consents.routes.js';
import { createAdminConsentsService } from './modules/admin-consents/admin-consents.service.js';
import { createAdminMessagesRouter } from './modules/admin-messages/admin-messages.routes.js';
import { createAdminMessagesService } from './modules/admin-messages/admin-messages.service.js';
import { createAdminThreadService } from './modules/admin-messages/admin-thread.service.js';
import { createContactRouter } from './modules/contact/contact.routes.js';
import { createContactService } from './modules/contact/contact.service.js';
import { createSupportNotifier } from './modules/contact/notify/support-notifier.js';
import { createThreadsRouter } from './modules/contact/threads/threads.routes.js';
import { createThreadsService } from './modules/contact/threads/threads.service.js';
import { createAdminBotNumbersRouter } from './modules/admin-bot-numbers/admin-bot-numbers.routes.js';
import { createAdminBotNumbersService } from './modules/admin-bot-numbers/admin-bot-numbers.service.js';
import { createAdminUsersRouter } from './modules/admin-users/admin-users.routes.js';
import { createAdminUsersService } from './modules/admin-users/admin-users.service.js';
import { createAdminBotsRouter, createBotsCatalogRouter } from './modules/bots/bot.routes.js';
import {
  createAdminStrategySignalsRouter,
  createStrategySignalsRouter,
} from './modules/strategy-signals/strategy-signals.routes.js';
import { createStrategySignalsService } from './modules/strategy-signals/strategy-signals.service.js';
import { createBotNotifier } from './modules/bots/bot-notifier.js';
import { createBotService } from './modules/bots/bot.service.js';
import type { SymbolMarket } from './modules/bots/symbol-check/symbol-check.js';
import { createExchangeAdapterRegistry, type ExchangeKeyVerifier } from './exchanges/adapter.js';
import { createBotNumbersRouter } from './modules/bot-numbers/bot-numbers.routes.js';
import { createBotNumbersService } from './modules/bot-numbers/bot-numbers.service.js';
import { createBotTradesRouter } from './modules/bot-trades/bot-trades.routes.js';
import { createBotTradesService } from './modules/bot-trades/bot-trades.service.js';
import { createConnectionsRouter } from './modules/connections/connection.routes.js';
import { createRealMoneyGate } from './modules/connections/network/real-money-gate.js';
import { realMoneyExchanges } from './modules/connections/network/real-money-status.js';
import { createRealMoneyStatusRouter } from './modules/connections/network/real-money-status.routes.js';
import { createConnectionService } from './modules/connections/connection.service.js';
import { createProposalsRouter } from './modules/proposals/proposal.routes.js';
import { createProposalService } from './modules/proposals/proposal.service.js';
import { createHeldOrdersRouter } from './modules/orders/held/held.routes.js';
import { createHeldOrderService } from './modules/orders/held/held.service.js';
import { createExchangeStatusRouter } from './modules/exchange-health/exchange-status.routes.js';
import { createListOwnOutages } from './modules/exchange-health/use-cases/list-own-outages.js';
import {
  createAdminGuidesRouter,
  createGuideImagesRouter,
  createGuidesRouter,
} from './modules/guides/guide.routes.js';
import { createGuideService } from './modules/guides/guide.service.js';
import { createAdminTimeframesRouter } from './modules/timeframes/timeframe.routes.js';
import { createTimeframeService } from './modules/timeframes/timeframe.service.js';
import { createAuditService } from './modules/audit/audit.service.js';
import { createRefusalNotifier } from './modules/webhooks/refusal-notifier.js';
import { createWebhookRouter } from './modules/webhooks/webhook.routes.js';
import { createWebhookService } from './modules/webhooks/webhook.service.js';

export interface AppDependencies {
  readonly env: Env;
  readonly logger: Logger;
  /** Reports database health for the readiness probe. */
  readonly isDatabaseConnected: () => boolean;
  /** Tests inject a fake; production builds the real client from the env. */
  readonly googleClient?: GoogleOAuthClient;
  /** Tests inject a recording mailer; otherwise one is built from the env. */
  readonly mailer?: Mailer;
  /** Tests inject a fake check (never the real Cloudflare); otherwise it is built from the env, and is off when no key is set. */
  readonly botCheck?: BotCheck;
  /** The adapters switched on for this deployment; empty means every key answers 503 and no strategy can be created or published. */
  readonly exchangeAdapters?: readonly (ExchangeKeyVerifier & SymbolMarket)[];
}

/** The Google sign-in client: the one handed in (tests), else one built from the environment, else none. */
const resolveGoogleClient = (
  env: Env,
  injected: GoogleOAuthClient | undefined,
): GoogleOAuthClient | undefined => {
  if (injected !== undefined) return injected;
  const config = googleOAuthConfig(env);
  return config === null ? undefined : createGoogleOAuthClient({ config });
};

/**
 * Builds the HTTP application. Everything it needs is injected, so tests can
 * construct an app with their own config and logger without touching process.env.
 *
 * Middleware order matters: identify and rate-limit before parsing a body, so a
 * flood of oversized requests is rejected before we spend work on it.
 */
export const createApp = ({
  env,
  logger,
  isDatabaseConnected,
  googleClient,
  mailer,
  botCheck: injectedBotCheck,
  exchangeAdapters = [],
}: AppDependencies): Express => {
  const app = express();

  // Never advertise the framework.
  app.disable('x-powered-by');
  // The proxies in front of the API (the environment says how many; production refuses to start without it), so the caller's address is
  // right for the limits and for the webhook's address check. One hop when nothing says, as in development.
  app.set('trust proxy', env.TRUST_PROXY_HOPS ?? 1);

  app.use(pinoHttp({ logger, serializers: { req: requestForLog } }));
  app.use(createSecurityHeaders(env));
  // Before the limiter and the parsers, so a 429 and a malformed body are covered too (iron rule S9).
  app.use(noStore);
  app.use(createCorsMiddleware(env));

  const appMailer = resolveMailer({ env, logger, injected: mailer });
  // Every mail is content; this puts it in the letter (docs/design/emails.md) with the site's own address in its links.
  const letters = createLetterMailer({ mailer: appMailer, webAppUrl: env.WEB_APP_URL });

  // The webhook TradingView calls. Mounted BEFORE the global limiter and parser on purpose: it has its own limits (per strategy,
  // not per address - TradingView's four addresses carry every strategy) and its own parser (docs/engine.md, "The alert contract").
  const refusalNotifier = createRefusalNotifier({ logger });
  app.use(
    '/api/webhooks',
    createWebhookRouter({
      env,
      logger,
      service: createWebhookService({ env, logger }),
      audit: createAuditService(logger),
      // Fire and forget: the operators are told by mail, and the answer to TradingView does not wait for it.
      onRefused: (refusal) => void refusalNotifier.refused(refusal),
    }),
  );

  app.use(createGlobalRateLimit(env));

  // A trading API never receives large payloads; cap the body hard.
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const requireAuth = createRequireAuth(env);
  // Every product route (strategies, connections, guides, ...) additionally
  // requires a verified email - the site has no unverified-but-functional tier.
  // `/api/auth/*` is deliberately exempt (see auth.routes.ts) so an unverified
  // user can still resend the link, check `/me`, or log out.
  const requireVerifiedAuth: RequestHandler = (req, res, next) => {
    requireAuth(req, res, (err?: unknown) => {
      if (err !== undefined) {
        next(err);
        return;
      }
      requireVerifiedEmail(req, res, next);
    });
  };

  // The product routes (bots, connections, guides, admin) also need the terms and the privacy policy
  // accepted in their current versions. The account routes do not: whoever has not accepted can still
  // manage the account, read the documents, accept them, and sign out.
  const requireProductAuth: RequestHandler = (req, res, next) => {
    requireVerifiedAuth(req, res, (err?: unknown) => {
      if (err !== undefined) {
        next(err);
        return;
      }
      requireLegalConsent(req, res, next);
    });
  };

  app.use(
    '/api/legal',
    createLegalRouter({ service: createLegalService({ logger }), requireAuth }),
  );

  app.use('/health', createHealthRouter({ isDatabaseConnected }));
  // The bot check (docs/bot-check.md): the public key a form's page asks for, and the gate in front of the three public forms.
  const botCheck = injectedBotCheck ?? createBotCheck({ env, logger });
  app.use('/api/bot-check', createBotCheckRouter({ botCheck }));
  app.use(
    '/api/auth',
    createAuthRouter({
      env,
      logger,
      mailer: letters,
      googleClient: resolveGoogleClient(env, googleClient),
      botCheck,
    }),
  );

  // Managing one's own account: name, password, other devices. Verified accounts only, like the
  // rest of the product - the sign-in itself lives under `/api/auth`.
  const sessions = createAuthService({ env, logger });
  const twoFactor = createTwoFactorService({ env, logger, mailer: letters });
  const accountService = createAccountService({
    logger,
    mailer: letters,
    sessions,
    twoFactor,
  });
  app.use(
    '/api/account',
    createAccountRouter({
      env,
      service: accountService,
      addPassword: createAddPasswordService({ logger, mailer: letters, sessions }),
      emailChange: createEmailChangeService({
        env,
        logger,
        mailer: letters,
        sessions,
        twoFactor,
      }),
      dataExport: createDataExportService({ env, logger, mailer: letters, twoFactor }),
      deleteAccount: createDeleteAccountService({ env, logger, mailer: letters, twoFactor }),
      twoFactor: createTwoFactorSettingsService({
        logger,
        mailer: letters,
        sessions,
        twoFactor,
      }),
      requireAuth: requireVerifiedAuth,
    }),
  );
  // The "this was not me" link from the old address's mail. Public (whoever lost the account
  // cannot sign in), so it lives under `/api/auth` with the other links that need no session.
  app.use(
    '/api/auth/email-change-undo',
    createEmailChangeUndoRouter({
      env,
      service: createEmailChangeUndoService({ logger, mailer: letters, twoFactor }),
    }),
  );
  // Under `/api/auth` on purpose: the refresh cookie is only sent there, and this needs it.
  app.use(
    '/api/auth/sign-out-others',
    createSignOutOthersRouter({ env, service: accountService, requireAuth: requireVerifiedAuth }),
  );
  // The devices signed in to this account, one by one - under `/api/auth` for the same reason.
  app.use(
    '/api/auth/sessions',
    createDevicesRouter({
      env,
      service: createDevicesService({ logger }),
      requireAuth: requireVerifiedAuth,
    }),
  );

  // Writing to the operator. Open to a visitor too (the people who need it most cannot sign in); the signed-in
  // route needs only a session - not a verified address, not the documents.
  // The person's own conversations with the support: like writing, only a session - so the support's answer can be read before the
  // address is verified and while documents wait to be accepted (a new version of the privacy policy asks everyone again).
  const supportNotifier = createSupportNotifier({ logger });
  app.use(
    '/api/contact/me/threads',
    createThreadsRouter({
      env,
      service: createThreadsService({ logger, notifier: supportNotifier }),
      requireAuth,
    }),
  );
  app.use(
    '/api/contact',
    createContactRouter({
      env,
      service: createContactService({ logger, notifier: supportNotifier }),
      requireAuth,
      botCheck,
    }),
  );

  // One budget for every look of the operator at people (iron rule S3): made once, so the list, a person, the numbers, the log and the
  // inbox spend the same count, kept per admin account.
  const adminLookLimit = createAdminLookLimit(env);
  // The operator's window on the people who have an account. Admin with two-factor only, read only.
  app.use(
    '/api/admin/users',
    createAdminUsersRouter({
      service: createAdminUsersService({ logger }),
      requireAuth: requireProductAuth,
      lookLimit: adminLookLimit,
    }),
  );
  // The numbers of a person's bots, read by the operator. The same gate, read only, every look recorded before it is answered.
  app.use(
    '/api/admin/bot-numbers',
    createAdminBotNumbersRouter({
      env,
      service: createAdminBotNumbersService({ logger }),
      requireAuth: requireProductAuth,
      lookLimit: adminLookLimit,
    }),
  );
  // The security log, read by the operator. The same gate, read only.
  app.use(
    '/api/admin/audit',
    createAdminAuditRouter({
      service: createAdminAuditService({ logger }),
      requireAuth: requireProductAuth,
      lookLimit: adminLookLimit,
    }),
  );
  // How many accepted the documents in force, and who has not. The same gate, read only, counts only.
  app.use(
    '/api/admin/consents',
    createAdminConsentsRouter({
      service: createAdminConsentsService({ logger }),
      requireAuth: requireProductAuth,
      lookLimit: adminLookLimit,
    }),
  );

  // The inbox of what people wrote to the operator. The same gate; the two writes are the support's reply in a conversation
  // and marking a message handled.
  app.use(
    '/api/admin/messages',
    createAdminMessagesRouter({
      service: createAdminMessagesService({ logger }),
      threads: createAdminThreadService({ logger }),
      requireAuth: requireProductAuth,
      lookLimit: adminLookLimit,
    }),
  );

  const botService = createBotService({
    env,
    logger,
    notifier: createBotNotifier({ logger }),
    markets: exchangeAdapters,
  });
  app.use(
    '/api/admin/bots',
    createAdminBotsRouter({ service: botService, requireAuth: requireProductAuth }),
  );
  app.use(
    '/api/bots',
    createBotsCatalogRouter({ service: botService, requireAuth: requireProductAuth }),
  );

  // The history of a strategy's signals: facts only, read only. The person's route sees the catalog's strategies and nothing else.
  const strategySignals = createStrategySignalsService();
  app.use(
    '/api/admin/bots',
    createAdminStrategySignalsRouter({
      env,
      service: strategySignals,
      requireAuth: requireProductAuth,
    }),
  );
  app.use(
    '/api/bots',
    createStrategySignalsRouter({ env, service: strategySignals, requireAuth: requireProductAuth }),
  );

  // A bot carries its own exchange sub-account: starting one verifies the key through these.
  const connectionService = createConnectionService({
    env,
    logger,
    adapters: createExchangeAdapterRegistry(exchangeAdapters),
    twoFactor,
  });
  app.use(
    '/api/connections',
    createConnectionsRouter({
      env,
      service: connectionService,
      // Seeing, pausing and deleting a bot stay open without the documents; the router
      // closes what starts a bot or changes where it trades.
      requireAuth: requireVerifiedAuth,
      requireLegal: requireLegalConsent,
    }),
  );

  // On which exchanges the real market is open right now: what the page that starts a bot needs to decide whether to offer real money.
  // A read of the server's own switch, the same for everyone. Closed to an account that has not accepted the newest documents, like every
  // route of the product: the page it serves is the start of a bot, which is closed to such an account anyway.
  const exchangeRegistry = createExchangeAdapterRegistry(exchangeAdapters);
  const realMoneyGate = createRealMoneyGate({ open: env.REAL_MONEY_OPEN });
  app.use(
    '/api/real-money',
    createRealMoneyStatusRouter({
      openExchanges: () => realMoneyExchanges({ gate: realMoneyGate, adapters: exchangeRegistry }),
      requireAuth: requireProductAuth,
    }),
  );

  // The numbers of a bot, and the home's totals: read only. Closed to an account that has not accepted the newest documents
  // (`requireProductAuth`): seeing a bot stays open, but its numbers are read after accepting.
  app.use(
    '/api/bot-numbers',
    createBotNumbersRouter({
      env,
      service: createBotNumbersService(),
      requireAuth: requireProductAuth,
    }),
  );

  // The list of a bot's trades, a row for each order: read only, the person's own bots only, closed like the numbers until the documents
  // in force are accepted.
  app.use(
    '/api/bot-trades',
    createBotTradesRouter({
      env,
      service: createBotTradesService(),
      requireAuth: requireProductAuth,
    }),
  );

  // What a manual bot is offered for a signal, and the owner's answer. Open to an account that has not accepted the newest documents:
  // an approved sell is the way out of a position (`proposal.routes.ts`).
  app.use(
    '/api/proposals',
    createProposalsRouter({
      env,
      service: createProposalService({ logger, audit: createAuditService(logger) }),
      requireAuth: requireVerifiedAuth,
    }),
  );

  // What waits for its owner after its exchange did not answer, and the owner's answer. Open like the proposals: a waiting sell may be the way
  // out of a position (`held.routes.ts`).
  app.use(
    '/api/held-orders',
    createHeldOrdersRouter({
      env,
      service: createHeldOrderService({ audit: createAuditService(logger) }),
      requireAuth: requireVerifiedAuth,
    }),
  );

  // Which exchange of the person's own bots is not working. A read, open like the orders that wait (`exchange-status.routes.ts`).
  app.use(
    '/api/exchange-status',
    createExchangeStatusRouter({
      listOwnOutages: createListOwnOutages(),
      requireAuth: requireVerifiedAuth,
    }),
  );

  const guideService = createGuideService({ logger });
  app.use(
    '/api/guides',
    createGuidesRouter({ service: guideService, requireAuth: requireProductAuth }),
  );
  app.use(
    '/api/admin/guides',
    createAdminGuidesRouter({ service: guideService, requireAuth: requireProductAuth }),
  );
  app.use(
    '/api/guide-images',
    createGuideImagesRouter({ service: guideService, requireAuth: requireProductAuth }),
  );

  // The list of time frames the operator's select offers. Admin with two-factor only.
  app.use(
    '/api/admin/timeframes',
    createAdminTimeframesRouter({
      service: createTimeframeService({ logger }),
      requireAuth: requireProductAuth,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
};
