import { BOT_CHECK_ERROR_CODES } from '@app/shared';
import { AppError } from '../../http/errors.js';

/** The proof that the visitor is a person is missing, wrong, spent, or was made for another form: the visitor may try again. */
export class BotCheckFailedError extends AppError {
  constructor() {
    super('The check that you are not a bot did not pass', 403, BOT_CHECK_ERROR_CODES.failed);
  }
}

/** Cloudflare could not be asked, or the site's own key is wrong: nobody can pass the check now. Never says which. */
export class BotCheckUnavailableError extends AppError {
  constructor() {
    super(
      'The check that you are not a bot is not available right now',
      503,
      BOT_CHECK_ERROR_CODES.unavailable,
    );
  }
}
