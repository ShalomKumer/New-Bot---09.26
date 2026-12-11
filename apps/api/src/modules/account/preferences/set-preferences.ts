import type { UpdatePreferencesInput } from '@app/shared';
import { UnauthorizedError } from '../../../platform/http/errors.js';
import { toPublicUser, type PublicUser } from '../../auth/auth.service.js';
import { UserModel } from '../../users/user.model.js';

/**
 * Saves how the person wants the site to show their own account (today: the amounts of money hidden or not) and answers with the person as
 * the site shows them, the way a rename does. Matched on the account's id AND its being active, so a closed or closing account changes
 * nothing. A display choice only: no audit entry (the security log is for acts that change who can do what), no session is touched, and
 * nothing an exchange or a bot does reads it.
 */
export const setPreferences = async (
  userId: string,
  input: UpdatePreferencesInput,
): Promise<PublicUser> => {
  const user = await UserModel.findOneAndUpdate(
    { _id: userId, status: 'active' },
    { $set: { hideAmounts: input.hideAmounts } },
    { returnDocument: 'after', runValidators: true },
  );
  if (user === null) throw new UnauthorizedError();
  return toPublicUser(user);
};
