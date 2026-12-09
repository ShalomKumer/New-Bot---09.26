import { z } from 'zod';

/**
 * Every action the security log can hold. One list, used three ways: the API types the action of an entry
 * with it (an action that is not here does not compile), the operator's window accepts only these as a
 * filter, and the web app labels each in Hebrew over this exact list (a missing label does not compile).
 * Add the action here in the same change that starts writing it.
 */
export const AUDIT_ACTIONS = [
  'account.address_released',
  'account.data_export',
  'account.data_export_request',
  'account.delete',
  'account.delete_request',
  'account.email_change',
  'account.email_change_request',
  'account.email_change_undo',
  'account.end_device',
  'account.password_add',
  'account.password_change',
  'account.rename',
  'account.sign_out_others',
  'account.two_factor_backup_codes',
  'account.two_factor_disable',
  'account.two_factor_enable',
  'account.two_factor_setup',
  'admin.audit_list',
  'admin.bot_numbers',
  'admin.consents_report',
  'admin.message_handled',
  'admin.message_replied',
  'admin.message_view',
  'admin.messages_list',
  'admin.role_revoked',
  'admin.two_factor_reset',
  'admin.user_view',
  'admin.users_list',
  'auth.add_password_grant',
  'auth.address_claim',
  'auth.address_claim_request',
  'auth.email_corrected',
  'auth.email_verification_sent',
  'auth.email_verified',
  'auth.google_linked',
  'auth.google_login',
  'auth.google_register',
  'auth.login',
  'auth.logout',
  'auth.password_reset',
  'auth.password_reset_requested',
  'auth.refresh_reuse_detected',
  'auth.register',
  'auth.session_replaced',
  'auth.two_factor_challenge',
  'auth.two_factor_login',
  'bot.connections_paused',
  'bot.create',
  'bot.delete',
  'bot.rotate_secret',
  'bot.status_change',
  'bot.timeframes_saved',
  'bot.update',
  'connection.account_check',
  'connection.account_rename',
  'connection.account_switch',
  'connection.create',
  'connection.delete',
  'connection.key_rejected',
  'connection.key_replace',
  'connection.mode_change',
  'connection.order_failed',
  'connection.order_held',
  'connection.order_unconfirmed',
  'connection.status_change',
  'contact.message_sent',
  'contact.reply_sent',
  'guide.image_uploaded',
  'guide.saved',
  'legal.accept',
  'order.dismiss',
  'order.resume',
  'proposal.approve',
  'proposal.skip',
  'webhook.refused',
] as const;

/** The list above as a schema, to check an action that arrives as text (the operator's filter, in the API and the page). */
export const auditActionSchema = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof auditActionSchema>;

/** How an audited act ended: `success` or `failure`. */
export const AUDIT_OUTCOMES = ['success', 'failure'] as const;
/** `AUDIT_OUTCOMES` as a schema, to check an outcome that arrives as text (the operator's filter). */
export const auditOutcomeSchema = z.enum(AUDIT_OUTCOMES);
export type AuditOutcome = z.infer<typeof auditOutcomeSchema>;
