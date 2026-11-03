import { Types } from 'mongoose';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import { ConflictError } from '../../../platform/http/errors.js';
import { whyAddressIsUnavailable } from '../../account/email-change/address-availability.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { LegalService } from '../../legal/legal.service.js';
import { UserModel } from '../../users/user.model.js';
import { AddressClaimableError, holderIsClaimable } from '../address-claim/release-address.js';
import type { RegisterInput } from '../auth.schemas.js';
import type { AuthResult, RequestMeta, SessionIssuer } from '../auth.types.js';
import { toPublicUser } from '../public-user.js';
import { hashPassword } from '../password/password.js';

export interface RegisterDependencies {
  readonly audit: AuditService;
  readonly legal: LegalService;
  readonly issueSession: SessionIssuer['issueSession'];
}

/**
 * Makes an account from the registration form and signs it in: the consent evidence is written first, the account is
 * created with its flags in one write, and the unique index on the address has the last word.
 */
export const createRegister =
  ({ audit, legal, issueSession }: RegisterDependencies) =>
  async (input: RegisterInput, meta: RequestMeta): Promise<AuthResult> => {
    const refuseTaken = (reason: string): never => {
      audit.record({
        action: 'auth.register',
        outcome: 'failure',
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason },
      });
      throw new ConflictError('An account with this email already exists', 'EMAIL_TAKEN');
    };

    // Before anything is looked up or made: a page that shows old texts creates no account.
    legal.assertCurrent(input.legal);

    const unavailable = await whyAddressIsUnavailable(input.email);
    if (unavailable !== null) {
      // An address held by an account that never verified it is not "taken" for good: whoever controls
      // the inbox can claim it (`address-claim`). Nothing is created here - the route mails the link.
      if (unavailable === 'email_taken' && (await holderIsClaimable(input.email))) {
        audit.record({
          action: 'auth.register',
          outcome: 'failure',
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'address_claimable' },
        });
        throw new AddressClaimableError();
      }
      return refuseTaken(unavailable);
    }

    // (`address-claim.service.ts` makes an account the same way, verified: keep the two in step.)
    // The evidence goes first, under the id the account is about to get, and the account is created
    // WITH its flags in one write: it is never open without proof, and a failure to write the proof
    // creates no account (the person simply sends the form again). The cost is a row for an account
    // that was never made, when the unique index below then loses a race for the address.
    const _id = new Types.ObjectId();
    const passwordHash = await hashPassword(input.password);
    await legal.recordAccountConsents(_id, input.legal, 'register', meta);

    // The unique index has the last word: another registration - or a correction
    // (`EmailVerificationService.correctEmail`) - may take the address between the look above and here.
    let user;
    try {
      user = await UserModel.create({
        _id,
        email: input.email,
        displayName: input.displayName,
        passwordHash,
        termsVersion: input.legal.terms,
        privacyVersion: input.legal.privacy,
      });
    } catch (error) {
      if (isDuplicateKeyOn(error, 'email')) return refuseTaken('email_taken_meanwhile');
      throw error;
    }
    audit.record({
      action: 'auth.register',
      actorUserId: user._id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    const tokens = await issueSession(user, meta);
    return { user: toPublicUser(user), tokens };
  };
