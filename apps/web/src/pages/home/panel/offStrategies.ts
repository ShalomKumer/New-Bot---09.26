import type { Connection } from '../../../api/botsClient.js';
import { UNKNOWN_STRATEGY_NAME } from '../../../lib/bots/botWords.js';

/** From how many bots whose strategy was switched off the control panel says it once and not once for each (decided 2026-11-22). */
export const GROUPED_FROM = 2;

/** How many strategies the one note names; the bots of the others are counted ("and 2 more bots"). */
export const MAX_NAMED = 3;

/** What the one note says about the bots whose strategy was switched off. */
export interface OffStrategies {
  /** Every bot of the person whose strategy is off. */
  readonly bots: number;
  /** The names of their strategies, each once, in the order the bots came, at most `MAX_NAMED`. */
  readonly named: readonly string[];
  /** The bots that none of the named strategies covers. It is above 0 only when `MAX_NAMED` names are shown. */
  readonly more: number;
}

/**
 * Sorts the bots whose strategy is off for the one note of the control panel. A strategy is named once however many of the person's
 * bots are on it, and a strategy that is gone from the catalog takes the one name they share, so a name is never said twice. Every bot
 * is counted: it is either under a named strategy or one of "more".
 */
export const summarizeOffStrategies = (switchedOff: readonly Connection[]): OffStrategies => {
  const perName = new Map<string, number>();
  for (const connection of switchedOff) {
    const name = connection.bot?.name ?? UNKNOWN_STRATEGY_NAME;
    perName.set(name, (perName.get(name) ?? 0) + 1);
  }

  const named = [...perName.keys()].slice(0, MAX_NAMED);
  const covered = named.reduce((sum, name) => sum + (perName.get(name) ?? 0), 0);

  return { bots: switchedOff.length, named, more: switchedOff.length - covered };
};
