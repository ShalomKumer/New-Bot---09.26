import { sesConfig, type Env } from '../env.js';
import type { Logger } from '../logger.js';
import { createConsoleMailer, type Mailer } from './mailer.js';
import { createSesMailer, type SesSender } from './ses-mailer.js';

/**
 * The mailer the app sends through: the one handed in (tests), else Amazon SES when the environment configures it, else the console
 * mailer, which writes to the log and refuses to exist in production - so a production boot without a provider fails loudly (the
 * environment's own rule says the same, earlier).
 */
export const resolveMailer = ({
  env,
  logger,
  injected,
  sesSender,
}: {
  readonly env: Env;
  readonly logger: Logger;
  readonly injected?: Mailer | undefined;
  /** Tests answer for SES; production builds the client itself. */
  readonly sesSender?: SesSender;
}): Mailer => {
  if (injected !== undefined) return injected;
  const ses = sesConfig(env);
  return ses !== null
    ? createSesMailer({
        config: ses,
        logger,
        ...(sesSender !== undefined ? { sender: sesSender } : {}),
      })
    : createConsoleMailer({ env, logger });
};
