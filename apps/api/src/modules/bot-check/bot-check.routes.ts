import { Router } from 'express';
import type { BotCheckConfig } from '@app/shared';
import type { BotCheck } from '../../platform/security/bot-check/bot-check.js';

export interface BotCheckRouterDependencies {
  readonly botCheck: BotCheck;
}

/**
 * Mounted at `/api/bot-check`. The one thing a page needs before it can show a public form: the site's public key for Cloudflare's
 * widget, or null when the check is off. It is open to a visitor (a form is for a person who is not signed in) and says nothing
 * else - never the secret key, never which keys are set, never whether Cloudflare answers.
 */
export const createBotCheckRouter = ({ botCheck }: BotCheckRouterDependencies): Router => {
  const router = Router();

  router.get('/', (_req, res) => {
    const body: BotCheckConfig = { siteKey: botCheck.siteKey };
    res.json(body);
  });

  return router;
};
