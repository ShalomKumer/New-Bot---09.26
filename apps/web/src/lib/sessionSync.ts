/**
 * What one open tab tells the others of the same browser about who is signed in, so that none of them keeps
 * showing the person who just left (iron rule S9). The sign-in is shared - the cookies are the browser's, not
 * the tab's - so a sign-out in one tab is a sign-out in all of them.
 *
 * The message is the bare fact and never who: a tab that hears "signed-in" asks the API who it is. Nothing
 * is written to the disk; a `BroadcastChannel` is a live line between tabs that are open right now and keeps
 * no copy of what went down it.
 */
export type SessionChange = 'signed-in' | 'signed-out';

export interface SessionSync {
  /** Tell every other tab. */
  announce(change: SessionChange): void;
  /** Hear the other tabs. Returns the function that stops listening. */
  subscribe(listener: (change: SessionChange) => void): () => void;
}

/** For where there is nobody to tell: the tests, and a browser without `BroadcastChannel`. */
export const noSessionSync: SessionSync = {
  announce: () => undefined,
  subscribe: () => () => undefined,
};

const CHANNEL_NAME = 'session-change';

/** Whether a message from another tab is one of the two words this channel carries. */
const isSessionChange = (data: unknown): data is SessionChange =>
  data === 'signed-in' || data === 'signed-out';

/**
 * One per tab. A channel does not deliver to the object that posted, only to the others of the same name,
 * so a tab never hears itself. Anything that is not exactly one of the two words is dropped.
 */
export const createBroadcastSessionSync = (): SessionSync => {
  if (typeof BroadcastChannel === 'undefined') return noSessionSync;
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    // A sandboxed or opaque origin refuses it. The tabs then learn the old way, when they come back into view.
    return noSessionSync;
  }

  return {
    announce: (change) => channel.postMessage(change),
    subscribe: (listener) => {
      const onMessage = (event: MessageEvent<unknown>) => {
        if (isSessionChange(event.data)) listener(event.data);
      };
      channel.addEventListener('message', onMessage);
      return () => channel.removeEventListener('message', onMessage);
    },
  };
};
