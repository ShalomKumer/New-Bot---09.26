import { createHmac } from 'node:crypto';
import mongoose, { type Model, type Types } from 'mongoose';
import '../../../platform/db/models.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../../users/user.model.js';
import { PERSONAL_DATA_MAP } from '../data-export/personal-data-map.js';
import { ClosedAccountModel } from './closed-account.model.js';

/**
 * The address of a deleted account, as it is kept beside the evidence: an HMAC under a key derived from
 * `ENCRYPTION_KEY`. From an address one can compute it and find the account id (to connect a later claim to
 * the consents and the log); from the row the address cannot be read back. The `v1:` prefix names the
 * construction, so a rotated key or a changed scheme can be told from an old row instead of silently not matching.
 */
export const emailFingerprint = (encryptionKey: Buffer, email: string): string => {
  const key = createHmac('sha256', encryptionKey).update('closed-account:email').digest();
  return `v1:${createHmac('sha256', key).update(email.trim().toLowerCase()).digest('hex')}`;
};

/**
 * The entries of the security log that keep an address of the person in their free-form `metadata`: the old
 * and the new address of a change. The log is kept when an account is deleted, but a readable address is
 * not - the fingerprint on `ClosedAccount` is what connects a claim to it - so these keys are removed from
 * the person's entries. (The exchange sub-account ids of a `connection.account_switch` are kept on purpose: they
 * are what settles which sub-account a bot traded on. That is a question for the lawyer, `docs/legal.md`.)
 * A new audit entry that records an address must be added here.
 */
export const ADDRESSES_IN_THE_LOG: readonly {
  readonly action: string;
  readonly keys: readonly string[];
}[] = [
  { action: 'account.email_change', keys: ['from', 'to'] },
  { action: 'account.email_change_undo', keys: ['from', 'to'] },
  { action: 'auth.email_corrected', keys: ['from', 'to'] },
];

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
  for (const { name, ownedBy, model } of targets()) {
    // A filter on a path the schema does not know is dropped by Mongoose when `strictQuery` is on (it is, in
    // production): it would then match - and delete - EVERY row of the collection.
    if (model.schema.path(ownedBy) === undefined) {
      throw new Error(`${name} has no field ${ownedBy}: refusing to erase by it`);
    }
    await model.deleteMany({ [ownedBy]: userId } as never);
  }
};

const scrubLog = async (userId: Types.ObjectId): Promise<void> => {
  for (const { action, keys } of ADDRESSES_IN_THE_LOG) {
    await AuditLogModel.updateMany(
      { actorUserId: userId, action },
      { $unset: Object.fromEntries(keys.map((key) => [`metadata.${key}`, ''])) },
    );
  }
};

/** Only an account that was claimed (`closing`) - or is already gone - may be erased: never an active one. */
const assertClosing = async (userId: Types.ObjectId): Promise<void> => {
  const owner = await UserModel.findById(userId).select('status');
  if (owner !== null && owner.status !== 'closing') {
    throw new Error(`Account ${userId.toString()} is not closing: refusing to erase it`);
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
  await assertClosing(userId);
  await sweep(userId);
  await scrubLog(userId);
  const { deletedCount } = await UserModel.deleteOne({ _id: userId, status: 'closing' });
  if (deletedCount === 0 && (await UserModel.exists({ _id: userId })) !== null) {
    // Still there and not deleted: it must not be reported as done.
    throw new Error(`Account ${userId.toString()} could not be deleted`);
  }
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
  await assertClosing(userId);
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

/**
 * Finishes every deletion that was claimed and not erased (`admin:finish-deletions`): each `closing` account
 * goes through the same steps again. Returns how many it finished.
 */
export const finishClosingAccounts = async (
  encryptionKey: Buffer,
  now: Date,
  onFinished: (userId: Types.ObjectId) => void = () => {},
): Promise<number> => {
  const closing = await UserModel.find({ status: 'closing' }).select('email');
  for (const user of closing) {
    await closeAccount({ userId: user._id, email: user.email, encryptionKey, now });
    onFinished(user._id);
  }
  return closing.length;
};
