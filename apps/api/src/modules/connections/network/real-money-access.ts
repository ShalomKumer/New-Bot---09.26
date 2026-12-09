import type { ExchangeNetwork } from '@app/shared';
import { UnauthorizedError } from '../../../platform/http/errors.js';
import { proveCurrentPassword, type RefuseHook } from '../../auth/password/current-password.js';
import {
  auditingRefusal,
  type TwoFactorService,
} from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import {
  RealMoneyNotAllowedError,
  RealMoneyProofRequiredError,
  RealMoneyTwoFactorRequiredError,
} from './real-money.errors.js';
import type { RealMoneyGate } from './real-money-gate.js';

/** Called with the reason, just before a refusal is thrown: the audit entry of the action that was refused. */
export type RefuseWith = RefuseHook;

/** What a request carries to prove that the person at the keyboard is the account's owner: the password and a two-factor code. */
export interface RealMoneyProof {
  readonly currentPassword?: string | undefined;
  readonly twoFactorCode?: string | undefined;
}

export interface RealMoneyAccess {
  /**
   * For an action on the REAL market: the site must have it open (`REAL_MONEY_OPEN`), and while it is closed every request is refused with
   * `REAL_MONEY_NOT_ALLOWED`, whoever asks. A no-op for the testnet. It asks nothing of the exchange and nothing of the database: it is the
   * first thing a request meets.
   */
  assertOpen(args: { readonly network: ExchangeNetwork; readonly refuse: RefuseWith }): void;

  /**
   * `assertOpen`, and then the person's two-factor: it must be on (`REAL_MONEY_TWO_FACTOR_REQUIRED` otherwise). For an action that proves
   * nothing at the keyboard but turns a real bot on again - the proof was given when the key was. A no-op for the testnet.
   */
  assertOpenWithTwoFactor(args: {
    readonly network: ExchangeNetwork;
    readonly userId: { toString(): string };
    readonly refuse: RefuseWith;
  }): Promise<void>;

  /**
   * `assertOpen`, and then the proof that it is the account's owner at the keyboard and not a stolen session: two-factor must be on, and the
   * request carries the password and a code. The password is claimed on the login lock before it is looked at, and the code on its own lock,
   * exactly as the change of a bot to automatic does. A no-op for the testnet. It runs before the key goes anywhere near the exchange.
   */
  assertOpenWithProof(args: {
    readonly network: ExchangeNetwork;
    readonly userId: { toString(): string };
    readonly proof: RealMoneyProof;
    readonly refuse: RefuseWith;
  }): Promise<void>;
}

/**
 * The doors of the real exchange, built from the gate (is it open) and the two-factor service (the code, on the same lock as everywhere else).
 * Every action that puts a real key or a real account on a bot, or turns such a bot on, goes through one of them. Open to every person
 * (docs/engine.md, 2026-12-09), and a person who has not turned two-factor on cannot pass any of them.
 */
export const createRealMoneyAccess = ({
  gate,
  twoFactor,
}: {
  readonly gate: RealMoneyGate;
  readonly twoFactor: TwoFactorService;
}): RealMoneyAccess => {
  const assertOpen: RealMoneyAccess['assertOpen'] = ({ network, refuse }) => {
    if (network !== 'mainnet') return;
    if (!gate.isOpen()) {
      refuse('real_money_not_allowed');
      throw new RealMoneyNotAllowedError();
    }
  };

  return {
    assertOpen,

    assertOpenWithTwoFactor: async ({ network, userId, refuse }) => {
      if (network !== 'mainnet') return;
      assertOpen({ network, refuse });

      const user = await UserModel.findById(userId.toString()).select('status twoFactorEnabled');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      if (!user.twoFactorEnabled) {
        refuse('two_factor_required');
        throw new RealMoneyTwoFactorRequiredError();
      }
    },

    assertOpenWithProof: async ({ network, userId, proof, refuse }) => {
      if (network !== 'mainnet') return;
      assertOpen({ network, refuse });

      // The code is asked for first, like the change to automatic: a request that lacks it counts nothing against anybody.
      const { currentPassword, twoFactorCode } = proof;
      if (currentPassword === undefined || twoFactorCode === undefined) {
        refuse('proof_required');
        throw new RealMoneyProofRequiredError();
      }

      const user = await UserModel.findById(userId.toString()).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      if (!user.twoFactorEnabled) {
        refuse('two_factor_required');
        throw new RealMoneyTwoFactorRequiredError();
      }
      await proveCurrentPassword(user, currentPassword, refuse);
      await auditingRefusal(() => twoFactor.verifyCode(user._id, twoFactorCode), refuse);
    },
  };
};
