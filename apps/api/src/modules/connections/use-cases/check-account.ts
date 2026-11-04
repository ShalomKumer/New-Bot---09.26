import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import type { FailureRecorder } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { ConnectionService } from '../connection.types.js';
import type { VerifyNewAccount } from './verify-new-account.js';

export interface CheckAccountDependencies {
  readonly verifyNewAccount: VerifyNewAccount;
  readonly failureRecorder: FailureRecorder;
}

/** Whether a key could become the bot's new account. Writes nothing; the same check the move itself goes through. */
export const createCheckAccount =
  ({
    verifyNewAccount,
    failureRecorder,
  }: CheckAccountDependencies): ConnectionService['checkAccount'] =>
  async (id, input, userId, meta) => {
    // The owner check comes first: someone else's bot is a 404 before the key goes anywhere.
    const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
    await verifyNewAccount(
      current,
      input,
      failureRecorder('connection.account_check', current, userId, meta, input.exchange),
    );
  };
