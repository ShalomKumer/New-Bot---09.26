import { Types } from 'mongoose';
import {
  ACCOUNT_LEGAL_DOCUMENTS,
  CURRENT_LEGAL_VERSIONS,
  type ConsentVia,
  type ExchangeId,
  type LegalAcceptance,
  type LegalDocument,
} from '@app/shared';
import { isDuplicateKeyError } from '../../platform/db/mongo-errors.js';
import { ConflictError } from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta, UserLike } from '../auth/auth.service.js';
import { UserModel } from '../users/user.model.js';
import { ConsentModel } from './consent.model.js';

/** What the person saw is not what is in force now: the text moved while their page was open. */
export class LegalVersionOutdatedError extends ConflictError {
  constructor() {
    super('The terms were updated. Reload the page and read them again', 'LEGAL_VERSION_OUTDATED');
  }
}

/** The bot a risk disclosure was accepted for: the connection, the strategy it runs and the exchange. */
export interface RiskSubject {
  readonly connectionId: Types.ObjectId;
  readonly strategyId: Types.ObjectId;
  readonly exchange: ExchangeId;
}

export interface LegalService {
  /**
   * Throws unless every version given is the one in force. Nothing is written, so a caller can run it
   * before anything else (before an account is made, before a key leaves for the exchange).
   */
  assertCurrent(shown: Partial<Record<LegalDocument, string>>): void;
  /**
   * Writes the evidence that this account accepted the terms and the privacy policy in the versions it
   * was shown - and only that: the account (or its flags) is the caller's to write AFTERWARDS, so an
   * account is never open without a row to show for it. Idempotent. Audited when a row was written.
   */
  recordAccountConsents(
    userId: Types.ObjectId | string,
    shown: LegalAcceptance,
    via: Extract<ConsentVia, 'register' | 'accept'>,
    meta: RequestMeta,
  ): Promise<void>;
  /**
   * For an account that exists: the evidence first, then its flags. A failure in between leaves the
   * account closed, which is safe. Idempotent. Returns the account as it is now.
   */
  acceptAccountDocuments(
    userId: Types.ObjectId | string,
    shown: LegalAcceptance,
    meta: RequestMeta,
  ): Promise<UserLike>;
  /** Records the risk disclosure accepted for one bot. Throws if it cannot be recorded. */
  recordRisk(
    userId: Types.ObjectId | string,
    subject: RiskSubject,
    version: string,
    meta: RequestMeta,
  ): Promise<void>;
}

const IP_MAX = 64;
const USER_AGENT_MAX = 400;

/** Builds the legal service: checks that the versions a person saw are the ones in force, and writes the consent evidence. */
export const createLegalService = ({ logger }: { logger: Logger }): LegalService => {
  const audit = createAuditService(logger);

  const assertCurrent: LegalService['assertCurrent'] = (shown) => {
    const entries = Object.entries(shown) as [LegalDocument, string][];
    // Nothing to compare would pass for anything: a caller that names no document has a bug.
    if (entries.length === 0) throw new Error('assertCurrent needs at least one document');
    for (const [document, version] of entries) {
      if (version !== CURRENT_LEGAL_VERSIONS[document]) throw new LegalVersionOutdatedError();
    }
  };

  /** A header longer than the column must never be the reason an acceptance is not recorded. */
  const clip = (value: string | undefined, max: number) => value?.slice(0, max);

  /** True when a row was written; false when the same acceptance was already on record. */
  const insertConsent = async (
    userId: Types.ObjectId,
    document: LegalDocument,
    version: string,
    via: ConsentVia,
    meta: RequestMeta,
    subject?: RiskSubject,
  ): Promise<boolean> => {
    const ip = clip(meta.ip, IP_MAX);
    const userAgent = clip(meta.userAgent, USER_AGENT_MAX);
    try {
      await ConsentModel.create({
        userId,
        document,
        version,
        via,
        ...(subject !== undefined
          ? {
              connectionId: subject.connectionId,
              strategyId: subject.strategyId,
              exchange: subject.exchange,
            }
          : {}),
        ...(ip !== undefined ? { ip } : {}),
        ...(userAgent !== undefined ? { userAgent } : {}),
      });
      return true;
    } catch (error) {
      // The same acceptance twice is one acceptance: the row that is there is the proof.
      if (!isDuplicateKeyError(error)) throw error;
      return false;
    }
  };

  const recordAccountConsents: LegalService['recordAccountConsents'] = async (
    userId,
    shown,
    via,
    meta,
  ) => {
    assertCurrent(shown);
    const id = new Types.ObjectId(userId);
    const written = await Promise.all(
      ACCOUNT_LEGAL_DOCUMENTS.map((document) =>
        insertConsent(id, document, shown[document], via, meta),
      ),
    );
    // A replay of what is already on record is not an event: the log says what happened, not what was asked.
    if (written.some(Boolean)) {
      audit.record({
        action: 'legal.accept',
        actorUserId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { via, terms: shown.terms, privacy: shown.privacy },
      });
    }
  };

  return {
    assertCurrent,
    recordAccountConsents,

    /** Accepting the terms and the privacy policy: the evidence is written BEFORE the account's flags. */
    async acceptAccountDocuments(userId, shown, meta) {
      await recordAccountConsents(userId, shown, 'accept', meta);
      const user = await UserModel.findOneAndUpdate(
        { _id: new Types.ObjectId(userId) },
        { $set: { termsVersion: shown.terms, privacyVersion: shown.privacy } },
        { returnDocument: 'after' },
      );
      if (user === null) throw new Error('Account not found while recording its consent');
      return user;
    },

    /** The risk disclosure accepted for one bot: only the version in force is accepted, and the row names the bot and the exchange. */
    async recordRisk(userId, subject, version, meta) {
      assertCurrent({ risk: version });
      await insertConsent(new Types.ObjectId(userId), 'risk', version, 'bot_start', meta, subject);
    },
  };
};
