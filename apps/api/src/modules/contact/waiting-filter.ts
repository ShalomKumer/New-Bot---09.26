/**
 * Which messages of the inbox are waiting for the support: open ones whose last word is not the support's - an account's turn-taking
 * and a visitor's message alike. One definition for the count the operator's bar shows (`admin-thread.service.ts`) and for the mail that
 * tells an admin something waits (`mail-outbox/build-outbox-letter.ts`), so the two can never disagree about what "waiting" is.
 */
export const WAITING_FILTER = { state: 'open', lastReplyBy: { $ne: 'support' } } as const;
