import { exchangeIdSchema } from '@app/shared';
import type { ExchangeId } from '@app/shared';

/**
 * The editor of an exchange's guide is a page of its own (docs/design/trading.md, round 4): the flow of a strategy cannot hold an
 * editor, and the guide is one per exchange, so it does not belong to a strategy. The operator goes there from the guide and comes back to
 * the very screen they left, which is carried in the address as `?return=`. With a step's id the page is that one step alone (`&step=`, the
 * editor's own query; the flow's `step` is inside `return=`, encoded, and is not this one).
 */
export const guideEditPath = (exchange: ExchangeId, returnTo: string, stepId?: string): string =>
  `/guides/${exchange}/edit?return=${encodeURIComponent(returnTo)}${
    stepId === undefined ? '' : `&step=${encodeURIComponent(stepId)}`
  }`;

/** The screens an operator can come back from the editor to: the path that starts a bot and the path that moves one. Nothing else is followed. */
const RETURN_PATH = /^\/(strategies|bots)\/[A-Za-z0-9_-]+\/(start|switch-account)$/;

/**
 * Where the editor sends the operator back: the path that was in `?return=`, with its query (the exchange and the step), but only when it
 * is one of the two flow screens of this app - never an absolute address, a protocol-relative one, a backslash trick or any other page of
 * the app. Anything else is `null`, and the editor goes to the strategies.
 */
export const safeGuideReturn = (raw: string | null): string | null => {
  if (raw === null || raw.length > 300) return null;
  const queryAt = raw.indexOf('?');
  const path = queryAt === -1 ? raw : raw.slice(0, queryAt);
  const query = queryAt === -1 ? '' : raw.slice(queryAt);
  if (!RETURN_PATH.test(path)) return null;
  // The query is only what the flow itself writes: the exchange and the step, in plain characters.
  if (query !== '' && !/^\?[A-Za-z0-9=&_-]*$/.test(query)) return null;
  return `${path}${query}`;
};

/** The exchange named by the editor's address, or `null` when it names none the site knows. */
export const exchangeOfEditPath = (raw: string | undefined): ExchangeId | null => {
  const parsed = exchangeIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};
