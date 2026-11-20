/**
 * The ONLY fields that leave the database for the person's own conversations - the first layer of two (the mapper in
 * `threads.service.ts` is the second). Never `handledBy` or `operatorId`: the person sees "התמיכה", never which operator answered
 * (`docs/design/support-thread.md`, decision 5). Never `email`: a conversation is an account's, and an account's message has none.
 * Add a field only after reading `docs/admin.md`, "The conversation".
 */
export const PERSON_THREAD_PROJECTION =
  'topic message state activityAt lastReplyBy readAt createdAt';

/** The ONLY fields of a reply that leave for the person: who wrote it in words, what, and when. */
export const PERSON_REPLY_PROJECTION = 'author text createdAt';
