import { findOneOrThrow } from '../../../platform/db/find-or-throw.js';
import { NOT_FOUND_MESSAGE } from '../connection.constants.js';
import type { FailureRecorder } from '../connection.helpers.js';
import { ConnectionModel } from '../connection.model.js';
import type { ConnectionService } from '../connection.types.js';
import type { ExchangeNetwork } from '@app/shared';
import type { RealMoneyAccess } from '../network/real-money-access.js';
import type { VerifyNewAccount } from './verify-new-account.js';

export interface CheckAccountDependencies {
  readonly verifyNewAccount: VerifyNewAccount;
  readonly failureRecorder: FailureRecorder;
  readonly realMoney: RealMoneyAccess;
}

/** Whether a key could become the bot's new account. Writes nothing; the same check the move itself goes through. */
export const createCheckAccount =
  ({
    verifyNewAccount,
    failureRecorder,
    realMoney,
  }: CheckAccountDependencies): ConnectionService['checkAccount'] =>
  async (id, input, userId, meta) => {
    // The owner check comes first: someone else's bot is a 404 before the key goes anywhere.
    const current = await findOneOrThrow(ConnectionModel, id, { userId }, NOT_FOUND_MESSAGE);
    const failure = failureRecorder(
      'connection.account_check',
      current,
      userId,
      meta,
      input.exchange,
    );
    // Asking about a key of the real market is for the owner only, and nothing is asked of the exchange before that is settled. It writes
    // nothing, so it takes no password: what puts a real key on a bot is the move, which does.
    realMoney.assertOwner({
      network: current.account.network as ExchangeNetwork,
      userId,
      refuse: failure,
    });
    await verifyNewAccount(current, input, failure);
  };
