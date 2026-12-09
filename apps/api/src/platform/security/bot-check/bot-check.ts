import type { RequestHandler } from 'express';
import { BOT_CHECK_HEADER, BOT_CHECK_TOKEN_MAX_LENGTH, type BotCheckAction } from '@app/shared';
import type { Env } from '../../env.js';
import { botCheckSettings } from '../../env/bot-check.js';
import type { Logger } from '../../logger.js';
import { BotCheckFailedError, BotCheckUnavailableError } from './bot-check.errors.js';
import {
  ACTION_MISMATCH,
  HOSTNAME_MISMATCH,
  createTurnstileVerifier,
  type BotCheckVerifier,
} from './turnstile-verifier.js';

/** The bot check as the routes see it: the public key for the page, and the gate in front of one form. */
export interface BotCheck {
  /** The key the page shows, or null when the check is off. */
  readonly siteKey: string | null;
  /** The middleware that lets a request through only when it carries a good proof for this form (a pass-through when the check is off). */
  gate(action: BotCheckAction): RequestHandler;
}

/** The check switched off: a development machine and the tests, which have no Cloudflare account. Production refuses to boot in this state. */
export const disabledBotCheck: BotCheck = {
  siteKey: null,
  gate: () => (_req, _res, next) => {
    next();
  },
};

export interface BotCheckDependencies {
  readonly siteKey: string;
  readonly verifier: BotCheckVerifier;
  readonly logger: Logger;
}

/**
 * The check built from a verifier. A request with no proof, or one longer than Turnstile ever makes, is refused before anything is
 * asked of Cloudflare, so a flood of empty requests costs Cloudflare nothing. Every refusal says only that the check did not pass:
 * never which part, and never anything of the secret key.
 */
export const createBotCheckFromVerifier = ({
  siteKey,
  verifier,
  logger,
}: BotCheckDependencies): BotCheck => ({
  siteKey,
  gate: (action) => async (req, _res, next) => {
    const token = req.get(BOT_CHECK_HEADER);
    if (token === undefined || token.length === 0 || token.length > BOT_CHECK_TOKEN_MAX_LENGTH) {
      next(new BotCheckFailedError());
      return;
    }

    const { outcome, codes } = await verifier.verify({ token, action });
    if (outcome === 'passed') {
      next();
      return;
    }
    if (outcome === 'refused') {
      // A bot with a bad proof is the check doing its work and is not logged. A GOOD proof made on another host name or for another
      // form is the operator's to fix (the widget's host name list, `WEB_APP_URL`), and would otherwise refuse every visitor in silence.
      if (codes.includes(HOSTNAME_MISMATCH) || codes.includes(ACTION_MISMATCH)) {
        logger.warn(
          { codes },
          'A bot check proof was made for another host name or form: check the Turnstile widget and WEB_APP_URL',
        );
      }
      next(new BotCheckFailedError());
      return;
    }
    if (outcome === 'misconfigured') {
      // Our own key: the operator must hear of it, and the visitor must never be told they failed.
      logger.error(
        { codes },
        'Cloudflare refused the Turnstile secret key: check TURNSTILE_SECRET_KEY',
      );
    } else {
      logger.warn({ codes }, 'Cloudflare could not be asked about a bot check');
    }
    next(new BotCheckUnavailableError());
  },
});

export interface BotCheckFromEnvDependencies {
  readonly env: Env;
  readonly logger: Logger;
  /** Injected so tests can fake Cloudflare. */
  readonly fetchImpl?: typeof fetch;
}

/** The check the environment describes: Cloudflare's Turnstile when both keys are set, the disabled check otherwise. */
export const createBotCheck = ({
  env,
  logger,
  fetchImpl,
}: BotCheckFromEnvDependencies): BotCheck => {
  const settings = botCheckSettings(env);
  if (settings === null) return disabledBotCheck;
  return createBotCheckFromVerifier({
    siteKey: settings.siteKey,
    verifier: createTurnstileVerifier({
      settings,
      ...(fetchImpl === undefined ? {} : { fetchImpl }),
    }),
    logger,
  });
};
