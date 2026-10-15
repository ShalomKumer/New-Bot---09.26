import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBroadcastSessionSync, noSessionSync, type SessionChange } from './sessionSync.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

// A real `BroadcastChannel` delivers on a later turn of the event loop, so these never wait a fixed time:
// what must arrive is waited for, and what must NOT arrive is shown by a message sent after it that did.

describe('createBroadcastSessionSync (iron rule S9: no open tab keeps showing the previous person)', () => {
  it('tells the other tabs what happened, and never the tab that said it', async () => {
    const thisTab = createBroadcastSessionSync();
    const otherTab = createBroadcastSessionSync();
    const heardHere: SessionChange[] = [];
    const heardThere: SessionChange[] = [];
    const stopHere = thisTab.subscribe((change) => heardHere.push(change));
    const stopThere = otherTab.subscribe((change) => heardThere.push(change));

    thisTab.announce('signed-out');
    thisTab.announce('signed-in');
    await vi.waitFor(() => expect(heardThere).toEqual(['signed-out', 'signed-in']));
    // The other tab answers, and this one hears that - and only that.
    otherTab.announce('signed-in');
    await vi.waitFor(() => expect(heardHere).toEqual(['signed-in']));

    expect(heardThere).toEqual(['signed-out', 'signed-in']);
    stopHere();
    stopThere();
  });

  it('stops hearing once it is told to', async () => {
    const thisTab = createBroadcastSessionSync();
    const otherTab = createBroadcastSessionSync();
    const heard: SessionChange[] = [];
    const stop = otherTab.subscribe((change) => heard.push(change));
    const probe: SessionChange[] = [];
    const stopProbe = otherTab.subscribe((change) => probe.push(change));

    stop();
    thisTab.announce('signed-out');
    // The probe sits on the same channel: when it has heard, the one that stopped has had its chance.
    await vi.waitFor(() => expect(probe).toEqual(['signed-out']));

    expect(heard).toEqual([]);
    stopProbe();
  });

  it('drops anything but the two words: a page or an extension cannot make a tab do more than look again', async () => {
    const received = createBroadcastSessionSync();
    const heard: SessionChange[] = [];
    const stop = received.subscribe((change) => heard.push(change));
    const stranger = new BroadcastChannel('session-change');

    stranger.postMessage({ type: 'signed-in', user: { id: 'u1' } });
    stranger.postMessage('SIGNED-OUT');
    stranger.postMessage(null);
    stranger.postMessage('signed-in');
    await vi.waitFor(() => expect(heard).toContain('signed-in'));

    // Messages of one channel arrive in order, so the last one arriving shows the others were seen.
    expect(heard).toEqual(['signed-in']);
    stranger.close();
    stop();
  });

  it('carries no account data: the only words that can go down the line are the two', () => {
    const posted: unknown[] = [];
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage(data: unknown) {
          posted.push(data);
        }
        addEventListener() {}
        removeEventListener() {}
      },
    );

    const sync = createBroadcastSessionSync();
    sync.announce('signed-in');
    sync.announce('signed-out');

    expect(posted).toEqual(['signed-in', 'signed-out']);
  });

  it('is a no-op where the browser has no BroadcastChannel', () => {
    vi.stubGlobal('BroadcastChannel', undefined);

    const sync = createBroadcastSessionSync();

    expect(sync).toBe(noSessionSync);
    expect(() => sync.announce('signed-out')).not.toThrow();
    expect(() => sync.subscribe(() => undefined)()).not.toThrow();
  });

  it('is a no-op, not a crash of the whole app, where the browser refuses to make one', () => {
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        constructor() {
          throw new DOMException('opaque origin', 'SecurityError');
        }
      },
    );

    expect(createBroadcastSessionSync()).toBe(noSessionSync);
  });
});
