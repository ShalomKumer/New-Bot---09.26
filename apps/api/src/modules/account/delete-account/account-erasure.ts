import { createHmac } from 'node:crypto';
import mongoose, { type Model, type Types } from 'mongoose';
import '../../../platform/db/models.js';
import { UserModel } from '../../users/user.model.js';
import { PERSONAL_DATA_MAP } from '../data-export/personal-data-map.js';
import { ClosedAccountModel } from './closed-account.model.js';

/**
 * The address of a deleted account, as it is kept beside the evidence: an HMAC under a key derived from
 * `ENCRYPTION_KEY`. From an address one can compute it and find the account id (to connect a later claim to
 * the consents and the log); from the row the address cannot be read back.
 */
export const emailFingerprint = (encryptionKey: Buffer, email: string): string => {
  const key = createHmac('sha256', encryptionKey).update('closed-account:email').digest();
  return createHmac('sha256', key).update(email.trim().toLowerCase()).digest('hex');
};

interface Target {
  readonly name: string;
  readonly ownedBy: string;
  readonly model: Model<never>;
}

/**
 * What deleting an account erases, read from `PERSONAL_DATA_MAP` and nothing else: every collection of the
 * person that says `erase`, and their short-lived security state. A new collection cannot be missed - the
 * map's test makes it say what becomes of it. The bots go first (nothing may trade for an account that is
 * being deleted); the account itself is not in this list, it goes last.
 */
const targets = (): Target[] => {
  const found: Target[] = [];
  for (const [name, rule] of Object.entries(PERSONAL_DATA_MAP)) {
    if (name === 'User') continue;
    const erased =
      rule.kind === 'security-state' || (rule.kind === 'person' && rule.onDelete.erase);
    if (!erased) continue;
    const model = mongoose.models[name] as Model<never> | undefined;
    if (model === undefined)
      throw new Error(`The map names ${name}, which is not a registered model`);
    found.push({ name, ownedBy: rule.ownedBy, model });
  }
  return found.sort((a, b) => Number(b.name === 'Connection') - Number(a.name === 'Connection'));
};

const sweep = async (userId: Types.ObjectId): Promise<void> => {
  for (const { ownedBy, model } of targets()) {
    await model.deleteMany({ [ownedBy]: userId } as never);
  }
};

/**
 * Erases an account that is `closing`: first the bots and their keys, then everything else the map says to
 * erase, then the account, then the same sweep again.
 *
 * There are no transactions here, so every step is safe to run twice and a run that is cut off is finished
 * by running it again (`admin:finish-deletions`). The account is deleted only while it is `closing` - never an
 * active one. The second sweep is for a write that was in flight while the first ran (a bot being started
 * from a page that was open); `connection.service.ts` checks the owner after its own write for the same
 * reason.
 */
export const eraseAccountData = async (userId: Types.ObjectId): Promise<void> => {
  await sweep(userId);
  await UserModel.deleteOne({ _id: userId, status: 'closing' });
  await sweep(userId);
};

/**
 * The whole closing of an account that has been claimed (`status: 'closing'`): the evidence first, then the
 * erasure. The fingerprint is written before anything is erased, so a run that is cut off still has it - and
 * writing it twice changes nothing.
 */
export const closeAccount = async (params: {
  readonly userId: Types.ObjectId;
  readonly email: string;
  readonly encryptionKey: Buffer;
  readonly now: Date;
}): Promise<void> => {
  const { userId, email, encryptionKey, now } = params;
  await ClosedAccountModel.updateOne(
    { userId },
    {
      $setOnInsert: {
        userId,
        emailFingerprint: emailFingerprint(encryptionKey, email),
        closedAt: now,
      },
    },
    { upsert: true },
  );
  await eraseAccountData(userId);
};
