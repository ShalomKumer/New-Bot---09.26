import { Types } from 'mongoose';
import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import type { Env } from '../../../platform/env.js';
import { AppError, ConflictError, ValidationError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import { createLegalService } from '../../legal/legal.service.js';
import { UserModel } from '../../users/user.model.js';
import {
  toPublicUser,
  type AuthResult,
  type RequestMeta,
  type SessionIssuer,
} from '../auth.service.js';
import type { ClaimAddressInput } from './address-claim.schemas.js';
import { hashPassword, passwordContainsEmail } from '../password/password.js';
import { addressClaimEmail } from './address-claim-email.js';
import { AddressClaimModel } from './address-claim.model.js';
import { releaseUnverifiedAddress } from './release-address.js';

/** Short on purpose, like the reset link: a link that gives an address to whoever opens it is worth stealing. */
export const ADDRESS_CLAIM_TTL_MINUTES = 60;
/** Minimum gap between two claim mails to the same address. */
export const ADDRESS_CLAIM_COOLDOWN_SECONDS = 60;

/**
 * One error for every kind of bad link - unknown, expired, already used, or for an address somebody
 * properly holds by now. Telling them apart would let a caller probe which tokens exist.
 */
export class InvalidAddressClaimTokenError extends AppError {
  constructor() {
    super('This link is invalid, expired, or already used', 400, 'INVALID_ADDRESS_CLAIM_TOKEN');
  }
}

/** The mailer refused the email: nothing was kept, and the person can simply ask again. */
export class AddressClaimNotSentError extends AppError {
  constructor() {
    super('The email could not be sent. Try again', 503, 'EMAIL_NOT_SENT');
  }
}

export interface AddressClaimService {
  /**
   * Mails the owner of the inbox a link to take the address over from the account that never verified it.
   * Nothing is created or changed here. A link that went a moment ago is not sent again (the answer is the
   * same: "a link is on its way"). Rejects only when the mailer does.
   */
  request(email: string, meta: RequestMeta): Promise<void>;
  /**
   * Redeems the link: the unverified account that holds the address is erased, and a new one is made on it
   * - verified, with the name and password the person chooses NOW (never ones sent earlier, which a
   * stranger could have chosen) - and signed in.
   */
  confirm(input: ClaimAddressInput, meta: RequestMeta): Promise<AuthResult>;
}

export interface AddressClaimDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly sessions: SessionIssuer;
}

/** Builds the service that lets whoever proves the inbox take an address held by an account that never verified it. */
export const createAddressClaimService = ({
  env,
  logger,
  mailer,
  sessions,
}: AddressClaimDependencies): AddressClaimService => {
  const audit = createAuditService(logger);
  const legal = createLegalService({ logger });

  /** Always our own web app - never a host taken from the request. */
  const claimUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/claim-address#token=${encodeURIComponent(token)}`;

  return {
    async request(email, meta) {
      const fail = (reason: string): void => {
        audit.record({
          action: 'auth.address_claim_request',
          outcome: 'failure',
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
      };

      const now = new Date();
      const token = randomUrlSafeToken(32);
      const tokenHash = sha256Hex(token);
      // One moment for the row and the mail, so the time the mail shows is the one the link dies at.
      const expiresAt = new Date(now.getTime() + ADDRESS_CLAIM_TTL_MINUTES * 60 * 1000);

      // One atomic write is both the cooldown and the new link: it matches only a row mailed a minute ago or
      // more, and when it matches nothing it tries to INSERT the address - which the unique index refuses
      // while a younger row exists. So two requests at the same moment cannot both send.
      try {
        await AddressClaimModel.findOneAndUpdate(
          {
            email,
            sentAt: { $lte: new Date(now.getTime() - ADDRESS_CLAIM_COOLDOWN_SECONDS * 1000) },
          },
          {
            $set: {
              tokenHash,
              sentAt: now,
              expiresAt,
            },
            $unset: { usedAt: 1 },
          },
          { upsert: true },
        );
      } catch (error) {
        if (isDuplicateKeyOn(error, 'email')) {
          fail('cooldown');
          return;
        }
        throw error;
      }

      try {
        await mailer.send(
          addressClaimEmail(email, claimUrl(token), ADDRESS_CLAIM_TTL_MINUTES, expiresAt),
        );
      } catch (error) {
        // A link nobody received is worth nothing, and the person should be able to ask again at once.
        logger.error({ err: error }, 'Failed to send the address-claim link');
        await AddressClaimModel.deleteOne({ tokenHash }).catch((undoError: unknown) => {
          logger.error({ err: undoError }, 'Failed to undo an address-claim request');
        });
        fail('mail_failed');
        throw new AddressClaimNotSentError();
      }

      audit.record({
        action: 'auth.address_claim_request',
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    },

    async confirm(input, meta) {
      const fail = (reason: string): never => {
        audit.record({
          action: 'auth.address_claim',
          outcome: 'failure',
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
        throw new InvalidAddressClaimTokenError();
      };

      // Before the link is looked up: a page that shows old texts creates no account.
      legal.assertCurrent(input.legal);

      const now = new Date();
      const stored = await AddressClaimModel.findOne({ tokenHash: sha256Hex(input.token) });
      if (stored === null) return fail('unknown');
      if (stored.usedAt instanceof Date) return fail('used');
      if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired');
      const { email } = stored;

      // Checked before the link is spent, so a refused password costs the person nothing.
      if (passwordContainsEmail(input.password, email)) {
        throw new ValidationError([
          { path: 'password', message: 'must not contain your email address' },
        ]);
      }
      const passwordHash = await hashPassword(input.password);

      // Atomic: two concurrent redemptions of one link cannot both succeed.
      // (It matches the hash that was looked up: a link replaced by a newer request since is no longer the one.)
      const consumed = await AddressClaimModel.findOneAndUpdate(
        { _id: stored._id, tokenHash: stored.tokenHash, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
      );
      if (consumed === null) return fail('used');

      // The same steps as a registration (`use-cases/register.ts`) - the evidence before the account, the
      // account with its flags in one write, the unique index having the last word - except that the address is
      // verified. A change to one is a change to the other.
      const makeAccount = async () => {
        const released = await releaseUnverifiedAddress(email);
        if (released.kind === 'blocked') return fail('address_unavailable');
        if (released.kind === 'released') {
          // Under the erased account's id: the log is kept, and shows why the account is gone.
          audit.record({
            action: 'account.address_released',
            actorUserId: released.releasedUserId,
            ip: meta.ip,
            userAgent: meta.userAgent,
          });
        }

        // The evidence goes first, under the id the account is about to get, and the account is made WITH its
        // flags in one write - the same order as a registration (`use-cases/register.ts`).
        const _id = new Types.ObjectId();
        await legal.recordAccountConsents(_id, input.legal, 'register', meta);
        let user;
        try {
          user = await UserModel.create({
            _id,
            email,
            displayName: input.displayName,
            passwordHash,
            // The link went to this inbox and was opened: that is what verifying is.
            emailVerified: true,
            termsVersion: input.legal.terms,
            privacyVersion: input.legal.privacy,
          });
        } catch (error) {
          // The unique index has the last word: someone registered the address between the release and here.
          if (isDuplicateKeyOn(error, 'email')) {
            audit.record({
              action: 'auth.address_claim',
              outcome: 'failure',
              ip: meta.ip,
              userAgent: meta.userAgent,
              metadata: { reason: 'taken_meanwhile' },
            });
            throw new ConflictError('An account with this email already exists', 'EMAIL_TAKEN');
          }
          throw error;
        }

        audit.record({
          action: 'auth.address_claim',
          actorUserId: user._id,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { released: released.kind === 'released' },
        });
        return user;
      };

      // A refusal is final (the link is spent on purpose); anything else - a database error - happened before the
      // person got an account, and they are told to try again: the link must not stay spent.
      const created = await makeAccount().catch(async (error: unknown) => {
        if (!(error instanceof AppError)) {
          await AddressClaimModel.updateOne({ _id: stored._id }, { $unset: { usedAt: 1 } }).catch(
            (undoError: unknown) => {
              logger.error({ err: undoError }, 'Failed to un-spend an address-claim link');
            },
          );
        }
        throw error;
      });

      // The account exists from here on: a failure to start its session is not a reason to hand the link back
      // (it would find the address held by the account just made) - the person signs in with the password chosen.
      return { user: toPublicUser(created), tokens: await sessions.issueSession(created, meta) };
    },
  };
};
