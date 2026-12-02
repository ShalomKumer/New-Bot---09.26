import type { Types } from 'mongoose';
import type { ExchangeNetwork } from '@app/shared';
import { ConnectionModel } from '../../../platform/db/models.js';
import type { Logger } from '../../../platform/logger.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { KeyRefusal } from '../../connections/key-judgement.js';

/** Our own words for why a key was refused (never the exchange's): what the security log keeps. */
export type KeyRejection =
  'invalid_credentials' | 'permission_denied' | KeyRefusal | 'other_account';

/** Where the refusal was met: an order the exchange turned down, or the hourly check of the account monitor. */
export type KeyRejectionSource = 'order' | 'monitor';

/**
 * Tells the owner that their bot was stopped because the exchange refused its key. It NEVER rejects: the pause is already written, and a mail
 * that cannot go (the provider is down, the owner has no address left) must not undo it or stop the worker's step. It is started, not awaited.
 */
export type KeyRejectedNotice = (connectionId: Types.ObjectId) => Promise<void>;

/** The bot's account as the refusal was met on it. A refusal is written only to the account it was met on. */
export interface RejectedKeyTarget {
  readonly connectionId: Types.ObjectId;
  readonly network: ExchangeNetwork;
  readonly exchangeUid: string;
  /**
   * Which key was refused (`KeyedCredentials.keyIv`). When given, the write lands only while the bot still holds that very key, so a key the
   * owner has just replaced is never paused for the old one's refusal - the replacement is refused while the worker holds the bot, but a
   * step that runs past its lock must not stop a bot for a key it no longer has. A caller that has no key to name leaves it out.
   */
  readonly keyIv?: string;
}

/**
 * What a refusal did to the bot:
 * - `paused`: the bot was running, and now it is `paused` with the reason `key_rejected` and its account unusable - it stays stopped when the
 *   key is replaced, and only its owner turns it on (docs/engine.md, "The account monitor");
 * - `marked`: the bot was not running (its owner had paused it, or the system had disabled it), so only its account was marked unusable;
 * - `unchanged`: nothing matched - the key was replaced, the bot moved to another account, or it is gone.
 */
export type PauseOutcome = 'paused' | 'marked' | 'unchanged';

/**
 * The ONE way a refused key stops a bot, for both places that meet one: an order the exchange turned down for its key, and the account
 * monitor's check. Two writes, each conditioned on what was read - never on a guess - so that whoever wins a race writes, and only that one
 * audits and mails:
 *
 * 1. the bot is `active`: it is paused for `key_rejected`, its account marked unusable, the stop audited and its owner told - together,
 *    in this order, the mail last and never able to undo the rest;
 * 2. otherwise, only the account is marked unusable (what the order path always did), and that is audited.
 *
 * Open orders and proposals of a paused bot are closed by the stages that already close them; this writes neither.
 */
export const pauseForRejectedKey = async ({
  target,
  reason,
  source,
  orderId,
  audit,
  logger,
  now,
  notify,
}: {
  target: RejectedKeyTarget;
  reason: KeyRejection;
  source: KeyRejectionSource;
  /** The order whose refusal this is, when it came from an order. */
  orderId?: Types.ObjectId;
  audit: AuditService;
  logger: Logger;
  now: () => Date;
  notify: KeyRejectedNotice;
}): Promise<PauseOutcome> => {
  const account = {
    _id: target.connectionId,
    'account.network': target.network,
    'account.exchangeUid': target.exchangeUid,
    ...(target.keyIv !== undefined ? { 'account.apiKeyEncrypted.iv': target.keyIv } : {}),
  };
  const at = now();

  // Two writes, in rounds: a bot its owner turns on between the two (they may, while the account is still usable) is caught by the second round
  // and stopped, instead of being left `active` with an account that never trades.
  let wasRunning = false;
  let matched = false;
  for (let round = 0; round < 2 && !matched; round += 1) {
    const paused = await ConnectionModel.updateOne(
      { ...account, status: 'active' },
      {
        $set: {
          status: 'paused',
          pauseReason: 'key_rejected',
          'account.isUsable': false,
          'account.lastErrorAt': at,
        },
      },
    );
    if (paused.modifiedCount === 1) {
      wasRunning = true;
      matched = true;
      break;
    }
    // Not running: only the account is marked, and never a bot that turned `active` since the first write (the next round stops that one).
    const marked = await ConnectionModel.updateOne(
      { ...account, status: { $ne: 'active' } },
      { $set: { 'account.isUsable': false, 'account.lastErrorAt': at } },
    );
    matched = marked.matchedCount === 1;
  }
  if (!matched) return 'unchanged';

  audit.record({
    action: 'connection.key_rejected',
    outcome: 'failure',
    targetType: 'connection',
    targetId: target.connectionId.toString(),
    metadata: {
      source,
      reason,
      paused: wasRunning,
      ...(orderId !== undefined ? { orderId: orderId.toString() } : {}),
    },
  });
  if (!wasRunning) return 'marked';

  // The stop is written and on the record. The owner is told in the background and never waited for: a slow mail provider must not hold the
  // step that called this (an order's refusal runs under the bot's lock, one bot after another), and a mail that fails does not undo the stop.
  const tell = async (): Promise<void> => {
    try {
      await notify(target.connectionId);
    } catch (error) {
      logger.error(
        {
          connectionId: target.connectionId.toString(),
          error: error instanceof Error ? error.name : 'unknown',
        },
        'The notice of a bot stopped for its key threw',
      );
    }
  };
  void tell();
  return 'paused';
};
