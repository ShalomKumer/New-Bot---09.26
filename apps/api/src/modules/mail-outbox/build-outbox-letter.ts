import type { Types } from 'mongoose';
import { webhookRefusalReasonSchema } from '@app/shared';
import {
  BotModel,
  ConnectionModel,
  ContactMessageModel,
  OrderModel,
  UserModel,
} from '../../platform/db/models.js';
import type { Letter } from '../../platform/mail/letter/letter.types.js';
import { contactWaitingEmail } from '../contact/notify/contact-waiting-letter.js';
import { WAITING_FILTER } from '../contact/waiting-filter.js';
import { keyRejectedEmail } from '../engine/account-monitor/key-rejected-letter.js';
import { strategyDeactivatedEmail, strategyReactivatedEmail } from '../bots/bot-notifier-emails.js';
import { alertRefusedEmail, isMailedReason } from '../webhooks/alert-refused-email.js';
import type { ClaimedMail } from './claim-due-mail.js';
import { buyFailedNoFundsEmail, orderHeldEmail, orderUnconfirmedEmail } from './order-letters.js';
import {
  ORDER_HELD_REASONS,
  ORDER_UNCONFIRMED_REASONS,
  type OrderHeldReason,
  type OrderUnconfirmedReason,
} from './outbox-kinds.js';

/** The person a mail is for, as the account is NOW. */
interface Recipient {
  readonly email: string;
  readonly displayName: string;
}

const isHeldReason = (reason: string | null | undefined): reason is OrderHeldReason =>
  typeof reason === 'string' && (ORDER_HELD_REASONS as readonly string[]).includes(reason);

const isUnconfirmedReason = (reason: string | null | undefined): reason is OrderUnconfirmedReason =>
  typeof reason === 'string' && (ORDER_UNCONFIRMED_REASONS as readonly string[]).includes(reason);

/** The name of a strategy that is still in the catalog, or null. */
const strategyName = async (strategyId: Types.ObjectId): Promise<string | null> =>
  (await BotModel.findById(strategyId).select('name').lean())?.name ?? null;

/**
 * The letter of a queued mail, built from the account, the bot, the strategy and the order as they are when it is SENT - the address, the name and
 * the owner's words are never stored in the outbox - but printing the moment of the EVENT (`occurredAt`), so a mail that goes hours late still says when
 * it happened (docs/engine.md, ADR-8). Null when there is nothing to send any more: the person's account is gone, closing or suspended, an operator is
 * no longer an active verified admin, or what the mail is about no longer exists or is no longer theirs. The caller deletes such a row at once.
 */
export const buildOutboxLetter = async (
  row: ClaimedMail,
  { webAppUrl }: { readonly webAppUrl: string },
): Promise<Letter | null> => {
  const base = webAppUrl.replace(/\/+$/, '');
  const user = await UserModel.findOne({ _id: row.userId, status: 'active' })
    .select('email displayName role emailVerified')
    .lean();
  if (user === null) return null;
  const recipient: Recipient = { email: user.email, displayName: user.displayName };
  const at = row.occurredAt;

  switch (row.kind) {
    case 'key_rejected': {
      const bot = await ConnectionModel.findOne({ _id: row.subjectId, userId: row.userId })
        .select('botId account.label')
        .lean();
      if (bot === null) return null;
      const name = await strategyName(bot.botId);
      return name === null
        ? null
        : keyRejectedEmail(recipient, name, bot.account.label, `${base}/bots`, at);
    }
    case 'strategy_deactivated':
    case 'strategy_reactivated': {
      const name = row.strategyName;
      if (name === undefined || name === null) return null;
      return row.kind === 'strategy_deactivated'
        ? strategyDeactivatedEmail(recipient, name, `${base}/bots`, at)
        : strategyReactivatedEmail(recipient, name, `${base}/bots`, at);
    }
    case 'alert_refused': {
      if (user.role !== 'admin' || !user.emailVerified) return null;
      const reason = webhookRefusalReasonSchema.safeParse(row.reason);
      if (!reason.success || !isMailedReason(reason.data)) return null;
      const name = row.strategyName;
      return name === undefined || name === null
        ? null
        : alertRefusedEmail(recipient, name, reason.data, `${base}/admin/audit`, at);
    }
    case 'contact_waiting': {
      if (user.role !== 'admin' || !user.emailVerified) return null;
      // Nothing waits any more (answered or handled while the mail was in the queue, or the sender's account went): nothing to tell.
      if ((await ContactMessageModel.exists(WAITING_FILTER)) === null) return null;
      return contactWaitingEmail(recipient, `${base}/admin/messages`, at);
    }
    case 'buy_failed_no_funds':
    case 'order_held':
    case 'order_unconfirmed': {
      const order = await OrderModel.findOne({ _id: row.subjectId, userId: row.userId })
        .select('connectionId strategyId accountLabel symbol side status')
        .lean();
      if (order === null) return null;
      // An order that was renewed, closed by a newer alert or sent meanwhile no longer waits: the mail would tell its owner to decide about nothing.
      if (row.kind === 'order_held' && order.status !== 'held') return null;
      // An order is final once it ended unconfirmed; one that is anything else (or was erased) is not what the mail would say.
      if (row.kind === 'order_unconfirmed' && order.status !== 'unconfirmed') return null;
      const name = await strategyName(order.strategyId);
      if (name === null) return null;
      const facts = {
        strategyName: name,
        accountLabel: order.accountLabel,
        symbol: order.symbol,
        side: order.side,
      };
      const botUrl = `${base}/bots/${order.connectionId.toString()}`;
      if (row.kind === 'buy_failed_no_funds')
        return buyFailedNoFundsEmail(recipient, facts, botUrl, at);
      if (row.kind === 'order_unconfirmed') {
        return isUnconfirmedReason(row.reason)
          ? orderUnconfirmedEmail(recipient, facts, row.reason, botUrl, at)
          : null;
      }
      return isHeldReason(row.reason)
        ? orderHeldEmail(recipient, facts, row.reason, botUrl, at)
        : null;
    }
  }
};
