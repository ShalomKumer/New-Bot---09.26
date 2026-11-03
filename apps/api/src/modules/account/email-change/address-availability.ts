import { UserModel } from '../../users/user.model.js';
import { isHeldForUndo } from './email-change-undo-token.model.js';

/** Why an address cannot be given to an account now: another account has it, or its owner's undo link holds it. */
export type AddressUnavailable = 'email_taken' | 'email_held_for_undo';

/**
 * Why nobody may claim this address right now, or `null` when it is free.
 *
 * For every path that gives an address to an account WITHOUT proving the inbox first - registering,
 * and correcting the address of an account that never verified one. (Moving a VERIFIED account to
 * an address goes through a link sent there, which proves it, so it only needs the taken check.)
 * A new rule about who may take an address belongs here, so no such path misses it.
 *
 * An address that was just taken off an account is held for its owner while their "this was not me"
 * link works: claiming costs no inbox, so a stranger could otherwise squat on it and block the undo.
 * Both answers are said the same way to the caller. Order matters: the link is written BEFORE the
 * address leaves its account, so an address that is free by the first look is already held by the second.
 *
 * One exception lives beside it, in `auth/address-claim/release-address.ts`: an address held by an account that never
 * verified it can be taken by whoever proves the inbox (`holderIsClaimable`). `register` asks for it after this says
 * "taken"; `correctEmail` does not - correcting an address proves no inbox - and stays on the plain answer.
 *
 * The unique index on `users.email` still has the last word - callers catch its duplicate-key error.
 *
 * THE ONE EDGE FROM `auth/` BACK INTO `account/`, on purpose: the undo hold (`email-change-undo-token.model.ts`) is the
 * account's own change, written before an address leaves its account, so the sign-in flows that give an address away
 * read it instead of keeping a second copy of the rule: `auth/use-cases/register.ts` and
 * `email-verification/use-cases/correct-email.ts` ask `whyAddressIsUnavailable` here, while `google/use-cases/sign-in.ts`
 * and the claim in `address-claim/release-address.ts` (which also erases a holder with `eraseAccountData`) read
 * `isHeldForUndo` from the model directly. Everything else the sign-in code needed from `account/` has moved out
 * (`users/user.errors.ts`, `auth/password/current-password.ts`).
 */
export const whyAddressIsUnavailable = async (
  email: string,
): Promise<AddressUnavailable | null> => {
  if ((await UserModel.exists({ email })) !== null) return 'email_taken';
  if (await isHeldForUndo(email)) return 'email_held_for_undo';
  return null;
};
