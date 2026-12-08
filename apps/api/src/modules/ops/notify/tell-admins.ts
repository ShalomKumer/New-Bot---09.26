import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { UserModel } from '../../users/user.model.js';
import type { Tell } from '../watch/tell-problems.js';
import { problemEndedLetter, problemStartedLetter } from './problem-letters.js';

/**
 * Mails every active, verified admin about one problem, straight through the mailer and never through the engine's outbox: the worker
 * that empties the outbox may be the thing that is broken. It counts as told when at least one admin's mail left, so one bad address
 * does not mail the others again every minute. Logs counts and the name of an error, never an address.
 */
export const createTellAdmins =
  ({ mailer, logger }: { readonly mailer: LetterMailer; readonly logger: Logger }): Tell =>
  async (problem, moment, at) => {
    try {
      const admins = await UserModel.find({ role: 'admin', status: 'active', emailVerified: true })
        .select('email displayName')
        .lean();
      let left = 0;
      for (const admin of admins) {
        const letter = moment === 'started' ? problemStartedLetter : problemEndedLetter;
        try {
          await mailer.send(letter(admin, problem, at));
          left += 1;
        } catch (error) {
          logger.error(
            { kind: problem.kind, error: error instanceof Error ? error.name : 'unknown' },
            'A monitoring mail could not be sent',
          );
        }
      }
      if (left === 0) {
        logger.error(
          { kind: problem.kind, moment, admins: admins.length },
          'Nobody was told about a problem; it will be tried again',
        );
      }
      return left > 0;
    } catch (error) {
      logger.error(
        { kind: problem.kind, error: error instanceof Error ? error.name : 'unknown' },
        'The monitoring could not read who to tell',
      );
      return false;
    }
  };
