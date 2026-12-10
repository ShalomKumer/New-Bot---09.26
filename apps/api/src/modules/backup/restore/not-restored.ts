import mongoose from 'mongoose';

/**
 * The collections a restore does NOT load back, by model name, each with the reason (docs/database.md, "Restoring a copy"). They hold a
 * sign-in or a single-use link: loading the copy would bring back one that was ended or spent after the copy was made - a signed-out device
 * signed in again, a used "this was not me" link usable twice (iron rule S9). After a restore everyone signs in again and asks for a new link.
 * The copy itself still holds them, hashes only; the restore is where the decision is made. A test ties each name to a model that exists.
 */
export const NOT_RESTORED: Readonly<Record<string, string>> = {
  RefreshSession: 'a sign-in that was ended after the copy must not come back',
  TwoFactorChallenge: 'a single-use sign-in step that lasts minutes',
  AddPasswordGrant: 'a single-use proof that lasts minutes',
  EmailVerificationToken:
    'a single-use link: one that was spent after the copy must not be usable again',
  PasswordResetToken: 'a single-use link that takes over an account: never revived',
  EmailChangeToken: 'a single-use link: one that was spent after the copy must not be usable again',
  EmailChangeUndoToken:
    'a single-use link: one that was spent after the copy must not be usable again',
  DataExportToken: 'a single-use link to a person’s own data',
  DeleteAccountToken: 'a single-use link that erases an account: never revived',
  AddressClaim: 'a single-use link of an hour, to an address with no account',
};

/** The names of the collections the restore leaves out, read from the models so a renamed collection cannot slip through. */
export const notRestoredCollections = (): ReadonlySet<string> =>
  new Set(
    Object.keys(NOT_RESTORED).map((model) => {
      const registered = mongoose.models[model];
      if (registered === undefined) {
        throw new Error(`NOT_RESTORED names a model that does not exist: ${model}`);
      }
      return registered.collection.name;
    }),
  );
