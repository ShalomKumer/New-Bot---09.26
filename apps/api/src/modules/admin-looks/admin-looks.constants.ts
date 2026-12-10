import type { AuditAction } from '@app/shared';

/**
 * The limits on the operator's looks at people (iron rule S3, `docs/admin.md`, "A stolen admin session"). Two numbers apart:
 * the budget (the most one admin account may ask for in a window, so a stolen session is slowed) and the alarm (how many looks in an
 * hour is more than the site expects, so the other admins are told within a minute).
 */

/** The most requests one admin account may make to the operator's windows on people, in one window. */
export const ADMIN_LOOK_BUDGET = 100;
export const ADMIN_LOOK_WINDOW_MINUTES = 15;

/**
 * The looks the alarm counts: the entries of the security log that say an admin read what people or strangers wrote. The consents report
 * is a look too and is under the budget, but it holds counts and names nobody, so it is not counted here. Marking a message handled and
 * the support's reply are writes of the inbox, not looks.
 */
export const COUNTED_LOOK_ACTIONS = [
  'admin.users_list',
  'admin.user_view',
  'admin.bot_numbers',
  'admin.audit_list',
  'admin.messages_list',
  'admin.message_view',
] as const satisfies readonly AuditAction[];

/** More looks than this by one admin account in the last hour is a problem the other admins are mailed about. */
export const HEAVY_LOOKS_PER_HOUR = 60;

/** The hour the alarm counts over. */
export const HEAVY_LOOKS_WINDOW_MS = 60 * 60_000;
