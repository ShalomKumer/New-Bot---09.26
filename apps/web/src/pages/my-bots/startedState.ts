/**
 * Lent: the start-a-bot form (`pages/strategies`) writes this state when it sends the person to "בוטים", and the
 * page of "בוטים" (`pages/my-bots`) reads it. The two pages share nothing else, so it stays with the reader.
 */
/**
 * What starting a bot leaves for "בוטים" in the router's state: which bot was just started, so the
 * page can say what comes next. Only an id - the page builds the words from the bot it loads, and a
 * bot that is gone by then simply has no note. Nothing secret ever travels here.
 */
export const startedState = (connectionId: string): { readonly startedConnectionId: string } => ({
  startedConnectionId: connectionId,
});

/** The started bot's id from a location's state, or null when the user did not just start one. */
export const startedConnectionIdOf = (state: unknown): string | null => {
  if (typeof state !== 'object' || state === null || !('startedConnectionId' in state)) return null;
  const { startedConnectionId } = state;
  return typeof startedConnectionId === 'string' && startedConnectionId !== ''
    ? startedConnectionId
    : null;
};
