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

/** What a text must look like to be taken for an address: no space, one `@`, a dot after it. */
const EMAIL_SHAPE = '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$';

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

/**
 * The security log is kept when an account is deleted, but a readable address is not - the fingerprint on
 * `ClosedAccount` is what connects a claim to it. The free-form `metadata` of an entry is where one can hide (the
 * old and the new address of an address change, of its undo and of a correction), and a test cannot say what a
 * future entry will put there: so every top-level text in the person's entries that is shaped like an address is
 * removed, whatever the action. (The exchange sub-account ids of a `connection.account_switch` stay on purpose: they
 * settle which sub-account a bot traded on. That is a question for the lawyer, `docs/legal.md`.) An address nested
 * deeper inside `metadata` is not looked for - an entry must not put one there.
 */
const scrubLog = async (userId: Types.ObjectId): Promise<void> => {
  await AuditLogModel.updateMany(
    { actorUserId: userId, metadata: { $type: 'object' } },
    [
      {
        $set: {
          metadata: {
            $arrayToObject: {
              $filter: {
                input: { $objectToArray: '$metadata' },
                cond: {
                  $not: [
                    {
                      $and: [
                        { $eq: [{ $type: '$$this.v' }, 'string'] },
                        { $regexMatch: { input: '$$this.v', regex: EMAIL_SHAPE } },
                      ],
                    },
                  ],
                },
              },
            },
          },
        },
      },
    ],
    { updatePipeline: true },
  );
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
  // The address sweep runs BEFORE the account goes and again after: once the account is gone
  // `finishClosingAccounts` no longer finds it (it looks for `closing` accounts), so a step that failed after it
  // could not be retried. Both are idempotent.
  await erasePreAccountRows(email);
  await eraseAccountData(userId);
  await erasePreAccountRows(email);
};

/**
 * What is kept about an ADDRESS and points at no account: the claim link of an address that an unverified account
 * held, for the hour it lives (the `pre-account` kind of the map), and the messages a visitor wrote with that
 * address (a `person` collection with an `addressField`). An account that verified meanwhile and is now deleted must
 * not leave its address behind in them.
 */
const erasePreAccountRows = async (email: string): Promise<void> => {
  for (const [name, rule] of Object.entries(PERSONAL_DATA_MAP)) {
    const addressField =
      rule.kind === 'pre-account'
        ? rule.addressField
        : rule.kind === 'person'
          ? rule.addressField
          : undefined;
    if (addressField === undefined) continue;
    const model = mongoose.models[name] as Model<never> | undefined;
    if (model === undefined)
      throw new Error(`The map names ${name}, which is not a registered model`);
    if (model.schema.path(addressField) === undefined) {
      throw new Error(`${name} has no field ${addressField}: refusing to erase by it`);
    }
    await model.deleteMany({ [addressField]: email.trim().toLowerCase() } as never);
  }
};

/**
 * Finishes every deletion that was claimed and not erased (`admin:finish-deletions`): each `closing` account
 * goes through the same steps again. One that fails does not stop the others - it is reported, and the rest go on.
 */
export const finishClosingAccounts = async (
  encryptionKey: Buffer,
  now: Date,
): Promise<{
  readonly finished: Types.ObjectId[];
  readonly failed: { readonly userId: Types.ObjectId; readonly error: unknown }[];
}> => {
  const finished: Types.ObjectId[] = [];
  const failed: { userId: Types.ObjectId; error: unknown }[] = [];
  const closing = await UserModel.find({ status: 'closing' }).select('email emailVerified');
  for (const user of closing) {
    try {
      // An unverified account cannot ask for its own deletion (the product is closed to it), so one that is
      // `closing` is a holder released for the owner of its address (`auth/address-claim`): erased like any
      // account, but with no fingerprint - the address was never the holder's.
      if (!user.emailVerified) await eraseAccountData(user._id);
      else await closeAccount({ userId: user._id, email: user.email, encryptionKey, now });
      finished.push(user._id);
    } catch (error) {
      failed.push({ userId: user._id, error });
    }
  }
  return { finished, failed };
};
