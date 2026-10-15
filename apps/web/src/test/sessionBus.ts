import type { SessionChange, SessionSync } from '../lib/sessionSync.js';

/**
 * Two (or more) tabs of one browser, joined by a line that delivers synchronously: what one `announce`s the
 * others hear at once, and never itself - like a `BroadcastChannel`, without the timing.
 */
export const createSessionBus = (): { tab: () => SessionSync; sent: SessionChange[] } => {
  const listeners = new Set<{ owner: object; listener: (change: SessionChange) => void }>();
  const sent: SessionChange[] = [];

  return {
    sent,
    tab: () => {
      const owner = {};
      return {
        announce: (change) => {
          sent.push(change);
          for (const entry of [...listeners]) {
            if (entry.owner !== owner) entry.listener(change);
          }
        },
        subscribe: (listener) => {
          const entry = { owner, listener };
          listeners.add(entry);
          return () => listeners.delete(entry);
        },
      };
    },
  };
};
