import { Types } from 'mongoose';
import {
  ACCOUNT_LEGAL_DOCUMENTS,
  CURRENT_LEGAL_VERSIONS,
  type ConsentVia,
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

export interface LegalService {
  /**
   * Throws unless every version given is the one in force. Nothing is written, so a caller can run it
   * before anything else (before an account is made, before a key leaves for the exchange).
   */
  assertCurrent(shown: Partial<Record<LegalDocument, string>>): void;
  /**
   * Records that the account accepted the terms and the privacy policy, in the versions it was shown.
   * The evidence is written first and the account's flags after it, so an account is never open
   * without a row to show for it; a failure in between leaves the account closed, which is safe.
   * Idempotent. Returns the account as it is now.
   */
  acceptAccountDocuments(
    userId: Types.ObjectId | string,
    shown: LegalAcceptance,
    via: Extract<ConsentVia, 'register' | 'accept'>,
    meta: RequestMeta,
  ): Promise<UserLike>;
  /** Records the risk disclosure accepted for one bot. Throws if it cannot be recorded. */
  recordRisk(
    userId: Types.ObjectId | string,
    botId: Types.ObjectId,
    version: string,
    meta: RequestMeta,
  ): Promise<void>;
}

const IP_MAX = 64;
const USER_AGENT_MAX = 400;

export const createLegalService = (logger: Logger): LegalService => {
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

  const insertConsent = async (
    userId: Types.ObjectId,
    document: LegalDocument,
    version: string,
    via: ConsentVia,
    meta: RequestMeta,
    botId?: Types.ObjectId,
  ): Promise<void> => {
    const ip = clip(meta.ip, IP_MAX);
    const userAgent = clip(meta.userAgent, USER_AGENT_MAX);
    try {
      await ConsentModel.create({
        userId,
        document,
        version,
        via,
        ...(botId !== undefined ? { botId } : {}),
        ...(ip !== undefined ? { ip } : {}),
        ...(userAgent !== undefined ? { userAgent } : {}),
      });
    } catch (error) {
      // The same acceptance twice is one acceptance: the row that is there is the proof.
      if (!isDuplicateKeyError(error)) throw error;
    }
  };

  return {
    assertCurrent,

    async acceptAccountDocuments(userId, shown, via, meta) {
      assertCurrent(shown);
      const id = new Types.ObjectId(userId);
      for (const document of ACCOUNT_LEGAL_DOCUMENTS) {
        await insertConsent(id, document, shown[document], via, meta);
      }
      const user = await UserModel.findOneAndUpdate(
        { _id: id },
        { $set: { termsVersion: shown.terms, privacyVersion: shown.privacy } },
        { returnDocument: 'after' },
      );
      if (user === null) throw new Error('Account not found while recording its consent');
      audit.record({
        action: 'legal.accept',
        actorUserId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { via, terms: shown.terms, privacy: shown.privacy },
      });
      return user;
    },

    async recordRisk(userId, botId, version, meta) {
      assertCurrent({ risk: version });
      await insertConsent(new Types.ObjectId(userId), 'risk', version, 'bot_start', meta, botId);
    },
  };
};
