import { AppError, ConflictError } from '../../platform/http/errors.js';

/** Starting or turning on a bot whose strategy an admin has switched off. */
export class BotNotActiveError extends AppError {
  constructor() {
    super('This bot is not active right now', 409, 'BOT_NOT_ACTIVE');
  }
}

/** Turning a bot on while the exchange has stopped accepting its account's key. */
export class ExchangeAccountNotUsableError extends AppError {
  constructor() {
    super('This exchange account is not usable right now', 422, 'EXCHANGE_ACCOUNT_NOT_USABLE');
  }
}

/** The strategy does not trade on the exchange the user picked. */
export class ExchangeNotSupportedByBotError extends AppError {
  constructor() {
    super('This bot does not support that exchange', 422, 'EXCHANGE_NOT_SUPPORTED_BY_BOT');
  }
}

/**
 * A new key must belong to the sub-account the bot already runs on. Deliberately says nothing
 * about the account it does belong to - least of all whether another bot runs on it.
 */
export class ExchangeAccountMismatchError extends AppError {
  constructor() {
    super('This key belongs to a different exchange sub-account', 422, 'EXCHANGE_ACCOUNT_MISMATCH');
  }
}

/**
 * The key belongs to the sub-account the bot already runs on: that is replacing a key, not moving
 * the bot. Said plainly, because it is the user's own account.
 */
export class SameExchangeAccountError extends AppError {
  constructor() {
    super(
      'This key belongs to the sub-account the bot already runs on',
      422,
      'SAME_EXCHANGE_ACCOUNT',
    );
  }
}

/** A signal is being executed for this bot right now; the move waits for it, never the other way. */
export class SignalInProgressError extends AppError {
  constructor() {
    super('A signal is being executed for this bot right now', 409, 'SIGNAL_IN_PROGRESS');
  }
}

/**
 * The change of a bot's mode could not be written in the security log first, so it was not made (`docs/engine.md`, "Manual mode"):
 * a change that cannot be recorded does not happen.
 */
export class ModeChangeNotRecordedError extends AppError {
  constructor() {
    super('The change could not be recorded, so it was not made', 503, 'MODE_CHANGE_NOT_RECORDED');
  }
}

/** The bot already trades in the mode that was asked for. */
export const modeUnchanged = () =>
  new ConflictError('This bot already trades in that mode', 'MODE_UNCHANGED');

/** The mode moved while the request was in flight: the owner is asked to look again. */
export const modeChangedConcurrently = () =>
  new ConflictError(
    "This bot's mode just changed - check it and try again",
    'MODE_CHANGED_CONCURRENTLY',
  );

/** The user already runs a bot on this strategy (the unique index on user and strategy says the same at the write). */
export const alreadyConnectedToBot = () =>
  new ConflictError('Already connected to this bot', 'ALREADY_CONNECTED_TO_BOT');

/** The sub-account already has a bot on it, this user's or anyone's. */
export const exchangeAccountTaken = () =>
  new ConflictError('This exchange sub-account is already connected', 'EXCHANGE_ACCOUNT_TAKEN');

/** The bot's account moved while a request was in flight: the user is asked to look again. */
export const accountChanged = () =>
  new ConflictError(
    "This bot's account just changed - check it and try again",
    'ACCOUNT_CHANGED_CONCURRENTLY',
  );
