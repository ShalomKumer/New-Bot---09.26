import { AppError } from '../../platform/http/errors.js';

/**
 * The support's reply could not be written in the security log first, so it was not stored and not sent (`docs/design/support-thread.md`,
 * round 2): the page keeps the text in the box and says so in words. A code of its own, because "not sent, try again" is the truth here,
 * and a generic server error would not say it.
 */
export class ReplyNotRecordedError extends AppError {
  constructor() {
    super('The reply could not be recorded, so it was not sent', 503, 'REPLY_NOT_RECORDED');
  }
}

/** A handled conversation takes no reply from the support: the person's next message opens it again (decision 6). */
export class ThreadClosedError extends AppError {
  constructor() {
    super('The conversation is handled; it takes no reply', 409, 'CONTACT_THREAD_CLOSED');
  }
}

/** A visitor's message has no conversation (the answer goes by email), and neither has one whose account is gone. */
export class NoThreadError extends AppError {
  constructor() {
    super('This message has no conversation to reply in', 409, 'CONTACT_NO_THREAD');
  }
}
