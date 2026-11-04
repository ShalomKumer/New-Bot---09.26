/** Short on purpose, like the reset link: a link that moves the account's address is worth stealing. */
export const EMAIL_CHANGE_TTL_MINUTES = 60;
/**
 * How long the "this was not me" link in the old address's mail works. Long on purpose, unlike the
 * links above: the person it is for may not read that inbox for days, and the change it undoes is
 * the one that locked them out. (The change form, `EmailRow.tsx`, says "7 days": keep them in step.)
 */
export const EMAIL_CHANGE_UNDO_TTL_DAYS = 7;
/** Minimum gap between two email-change mails for the same account. */
export const EMAIL_CHANGE_COOLDOWN_SECONDS = 60;
