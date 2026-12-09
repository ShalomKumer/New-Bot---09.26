import { BOT_CHECK_ERROR_CODES } from '@app/shared';
import { ApiError } from './http.js';

/**
 * The check could not be run in this browser: Cloudflare's script did not load, or the widget gave up (a blocker, a network that
 * refuses the host, a browser too old). Nothing was sent to the API. The page tells the person in words of its own.
 */
export class BotCheckUnreachableError extends Error {
  constructor() {
    super('The bot check could not be run in this browser');
    this.name = 'BotCheckUnreachableError';
  }
}

/** Whether an error is the bot check's: the check could not run here, or the API said the proof did not pass or could not be asked about. */
export const isBotCheckError = (error: unknown): boolean =>
  error instanceof BotCheckUnreachableError ||
  (error instanceof ApiError &&
    (error.code === BOT_CHECK_ERROR_CODES.failed ||
      error.code === BOT_CHECK_ERROR_CODES.unavailable));
