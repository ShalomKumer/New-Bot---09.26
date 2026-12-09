/**
 * Importing this module registers every Mongoose model.
 *
 * Models must be registered before `syncIndexes()` runs and before any query
 * populates a `ref`, so both entry points and the test harness import this once.
 */
export { UserModel, type User } from '../../modules/users/user.model.js';
export { BotModel, type Bot } from '../../modules/bots/bot.model.js';
export { ConnectionModel, type Connection } from '../../modules/connections/connection.model.js';
export { GuideModel, type Guide } from '../../modules/guides/guide.model.js';
export { GuideImageModel, type GuideImage } from '../../modules/guides/guide-image.model.js';
export {
  TimeframeListModel,
  type TimeframeList,
} from '../../modules/timeframes/timeframe-list.model.js';
export { SignalModel, type Signal } from '../../modules/signals/signal.model.js';
export { OrderModel, type Order } from '../../modules/orders/order.model.js';
export { ProposalModel, type Proposal } from '../../modules/proposals/proposal.model.js';
export {
  ExchangeHealthModel,
  type ExchangeHealth,
} from '../../modules/exchange-health/exchange-health.model.js';
export { AuditLogModel, type AuditLog } from '../../modules/audit/audit-log.model.js';
export {
  RefreshSessionModel,
  type RefreshSession,
} from '../../modules/auth/session/refresh-session.model.js';
export {
  EmailVerificationTokenModel,
  type EmailVerificationToken,
} from '../../modules/auth/email-verification/email-verification-token.model.js';
export {
  PasswordResetTokenModel,
  type PasswordResetToken,
} from '../../modules/auth/password-reset/password-reset-token.model.js';
export {
  EmailChangeTokenModel,
  type EmailChangeToken,
} from '../../modules/account/email-change/email-change-token.model.js';
export {
  EmailChangeUndoTokenModel,
  type EmailChangeUndoToken,
} from '../../modules/account/email-change/email-change-undo-token.model.js';
export {
  DataExportTokenModel,
  type DataExportToken,
} from '../../modules/account/data-export/data-export-token.model.js';
export {
  DeleteAccountTokenModel,
  type DeleteAccountToken,
} from '../../modules/account/delete-account/delete-account-token.model.js';
export {
  ClosedAccountModel,
  type ClosedAccount,
} from '../../modules/account/delete-account/closed-account.model.js';
export {
  AddressClaimModel,
  type AddressClaim,
} from '../../modules/auth/address-claim/address-claim.model.js';
export {
  AddPasswordGrantModel,
  type AddPasswordGrant,
} from '../../modules/auth/add-password/grant.model.js';
export {
  TwoFactorChallengeModel,
  type TwoFactorChallenge,
} from '../../modules/auth/two-factor/challenge.model.js';
export { ConsentModel, type Consent } from '../../modules/legal/consent.model.js';
export {
  ContactMessageModel,
  type ContactMessage,
} from '../../modules/contact/contact-message.model.js';
export { ContactReplyModel, type ContactReply } from '../../modules/contact/contact-reply.model.js';
export { MailOutboxModel, type MailOutbox } from '../../modules/mail-outbox/outbox.model.js';
export {
  OpsHeartbeatModel,
  type OpsHeartbeat,
} from '../../modules/ops/heartbeat/heartbeat.model.js';
export { OpsProblemModel, type OpsProblem } from '../../modules/ops/watch/problem.model.js';
