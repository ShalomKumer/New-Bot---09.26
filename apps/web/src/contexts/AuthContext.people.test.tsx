import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLayoutEffect, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '../api/authClient.js';
import type { AuthClient } from '../api/authClient.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../test/fakeAuthClient.js';
import { createSessionBus } from '../test/sessionBus.js';
import { AuthProvider, useAuth } from './AuthContext.js';
import type { AuthContextValue } from './AuthContext.js';
import type { SessionSync } from '../lib/sessionSync.js';

// Iron rule S9: when the person at the screen changes, nothing of the one who left stays - in this tab, in
// the others, or in a page the browser froze when it was left.

const dana = sampleUser({ id: 'user-dana', email: 'dana@example.com', displayName: 'דנה' });
const moshe = sampleUser({ id: 'user-moshe', email: 'moshe@example.com', displayName: 'משה' });

afterEach(() => {
  vi.useRealTimers();
  // The visibility tests override it on the document itself.
  Reflect.deleteProperty(document, 'visibilityState');
});

/** Reaches the context from the tests, to call what a page would call. */
let latest: AuthContextValue | undefined;
const auth = (): AuthContextValue => {
  if (latest === undefined) throw new Error('the page has not rendered yet');
  return latest;
};
const Capture = () => {
  const value = useAuth();
  useLayoutEffect(() => {
    latest = value;
  });
  return null;
};

/** Something a form would hold: it lives in the page, and must not outlive the person who typed it. */
const Draft = () => {
  const [text, setText] = useState('');
  return (
    <input aria-label="טיוטה" value={text} onChange={(event) => setText(event.target.value)} />
  );
};

const Who = () => {
  const { user, loading } = useAuth();
  return <output data-testid="who">{loading ? 'loading' : (user?.displayName ?? 'nobody')}</output>;
};

const Page = () => (
  <main>
    <h1 tabIndex={-1}>עמוד</h1>
    <Who />
    <Draft />
    <Capture />
  </main>
);

const tab = (client: AuthClient, sync?: SessionSync) =>
  render(
    <AuthProvider client={client} sync={sync}>
      <Page />
    </AuthProvider>,
  );

const who = () => screen.getByTestId('who');
const draft = () => screen.getByLabelText('טיוטה');

describe('when the person changes, the page below is built again', () => {
  it('after a sign-out: a half-written draft does not wait for the next person', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    await userEvent.type(draft(), 'סיסמה שרשמתי בטעות');

    await act(() => auth().logout());

    expect(who()).toHaveTextContent('nobody');
    expect(draft()).toHaveValue('');
    expect(document.body).not.toHaveTextContent('סיסמה שרשמתי בטעות');
  });

  it('after a takeover: another account is what the API answers, and nothing of the first is left', async () => {
    const client = createFakeAuthClient();
    const bus = createSessionBus();
    client.me.mockResolvedValue(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    await userEvent.type(draft(), 'שלי');
    client.me.mockResolvedValue(moshe);

    act(() => bus.tab().announce('signed-in'));

    await waitFor(() => expect(who()).toHaveTextContent('משה'));
    expect(draft()).toHaveValue('');
    expect(document.body).not.toHaveTextContent('דנה');
  });

  it('builds it again when the session is forgotten, unless the page that did it is about to say so itself', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    await userEvent.type(draft(), 'שלי');

    act(() => auth().forgetSession({ keepPage: true }));

    expect(who()).toHaveTextContent('nobody');
    expect(draft()).toHaveValue('שלי');

    cleanup();
    const other = createFakeAuthClient();
    other.me.mockResolvedValue(dana);
    tab(other);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    await userEvent.type(draft(), 'שלי');

    act(() => auth().forgetSession());

    expect(who()).toHaveTextContent('nobody');
    expect(draft()).toHaveValue('');
  });

  it('keeps the page when it is the same person who is asked about again', async () => {
    const client = createFakeAuthClient();
    const bus = createSessionBus();
    client.me.mockResolvedValue(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    await userEvent.type(draft(), 'שלי');
    client.me.mockClear();

    act(() => bus.tab().announce('signed-in'));

    await waitFor(() => expect(client.me).toHaveBeenCalledOnce());
    expect(draft()).toHaveValue('שלי');
  });

  it('does not rebuild it for the first answer (the page load), nor for a visitor who signs in', async () => {
    const client = createFakeAuthClient();
    let answer: (user: ReturnType<typeof sampleUser>) => void = () => undefined;
    client.me.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    tab(client);
    // The visitor started typing before the first answer came.
    await userEvent.type(draft(), 'לפני שנענה');

    await act(async () => answer(dana));
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    expect(draft()).toHaveValue('לפני שנענה');

    // And a visitor who signs in keeps the half-filled form: there was nobody to clear.
    const fresh = createFakeAuthClient();
    fresh.login.mockResolvedValue(moshe);
    cleanup();
    tab(fresh);
    await waitFor(() => expect(who()).toHaveTextContent('nobody'));
    await userEvent.type(draft(), 'חצי טופס');
    await act(() => auth().login({ email: 'moshe@example.com', password: 'pw' }));
    expect(who()).toHaveTextContent('משה');
    expect(draft()).toHaveValue('חצי טופס');
  });

  it('puts the keyboard user on the page heading: the control they pressed is gone', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    draft().focus();

    await act(() => auth().logout());

    await waitFor(() => expect(screen.getByRole('heading', { name: 'עמוד' })).toHaveFocus());
  });
});

describe('another tab of the same browser', () => {
  it('is signed out the moment this one signs out, without asking the API', async () => {
    const bus = createSessionBus();
    const mine = createFakeAuthClient();
    const theirs = createFakeAuthClient();
    mine.me.mockResolvedValue(dana);
    theirs.me.mockResolvedValue(dana);
    render(
      <>
        <AuthProvider client={mine} sync={bus.tab()}>
          <Page />
        </AuthProvider>
        <AuthProvider client={theirs} sync={bus.tab()}>
          <Who />
        </AuthProvider>
      </>,
    );
    await waitFor(() => expect(screen.getAllByTestId('who')[1]).toHaveTextContent('דנה'));
    theirs.me.mockClear();

    await act(() => auth().logout());

    expect(screen.getAllByTestId('who')[1]).toHaveTextContent('nobody');
    expect(theirs.me).not.toHaveBeenCalled();
    expect(bus.sent).toEqual(['signed-out']);
  });

  it('asks the API who signed in, and never takes the message for the answer', async () => {
    const bus = createSessionBus();
    const mine = createFakeAuthClient();
    const theirs = createFakeAuthClient();
    theirs.me.mockRejectedValue(unauthorized());
    render(
      <>
        <AuthProvider client={mine} sync={bus.tab()}>
          <Page />
        </AuthProvider>
        <AuthProvider client={theirs} sync={bus.tab()}>
          <Who />
        </AuthProvider>
      </>,
    );
    await waitFor(() => expect(screen.getAllByTestId('who')[1]).toHaveTextContent('nobody'));
    mine.login.mockResolvedValue(dana);
    theirs.me.mockResolvedValue(dana);

    await act(() => auth().login({ email: 'dana@example.com', password: 'pw' }));

    await waitFor(() => expect(screen.getAllByTestId('who')[1]).toHaveTextContent('דנה'));
    expect(bus.sent).toEqual(['signed-in']);
  });

  it('says nothing about who: only that the sign-in changed', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.login.mockResolvedValue(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('nobody'));

    await act(() => auth().login({ email: 'dana@example.com', password: 'pw' }));
    await act(() => auth().logout());

    expect(bus.sent).toEqual(['signed-in', 'signed-out']);
  });

  it('is told once when the account is gone, and not again when nobody is signed in', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));

    act(() => auth().forgetSession());
    act(() => auth().forgetSession());

    expect(bus.sent).toEqual(['signed-out']);
  });

  it('is not told about a sign-in that did not happen: a code still owed, a link still to be opened', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.login.mockResolvedValue({ twoFactorRequired: true });
    client.register.mockResolvedValue({ claimSent: true });
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('nobody'));

    await act(() => auth().login({ email: 'dana@example.com', password: 'pw' }));
    await act(() =>
      auth().register({
        email: 'dana@example.com',
        password: 'pw',
        displayName: 'דנה',
        legal: { terms: '2026-10-10', privacy: '2026-10-10' },
      }),
    );

    expect(bus.sent).toEqual([]);
  });

  it('is told about every way in: a code, a claimed address, a registration', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.verifyTwoFactor.mockResolvedValue(dana);
    client.claimAddress.mockResolvedValue(dana);
    client.register.mockResolvedValue(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('nobody'));

    await act(() => auth().verifyTwoFactor('123456'));
    await act(() =>
      auth().claimAddress({
        token: 't',
        displayName: 'דנה',
        password: 'pw',
        legal: { terms: '2026-10-10', privacy: '2026-10-10' },
      }),
    );
    await act(() =>
      auth().register({
        email: 'dana@example.com',
        password: 'pw',
        displayName: 'דנה',
        legal: { terms: '2026-10-10', privacy: '2026-10-10' },
      }),
    );

    expect(bus.sent).toEqual(['signed-in', 'signed-in', 'signed-in']);
  });
});

describe('a look at the session that is answered late', () => {
  it('does not bring back the person who has just signed out', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    // The other tab says "signed in"; this tab asks, and the answer is slow.
    let slowAnswer: (user: ReturnType<typeof sampleUser>) => void = () => undefined;
    client.me.mockReturnValueOnce(new Promise((resolve) => (slowAnswer = resolve)));
    act(() => bus.tab().announce('signed-in'));

    await act(() => auth().logout());
    await act(async () => slowAnswer(dana));

    expect(who()).toHaveTextContent('nobody');
  });

  it('leaves what is shown alone when the API cannot be reached', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    client.me.mockRejectedValue(new NetworkError());

    act(() => bus.tab().announce('signed-in'));

    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(2));
    expect(who()).toHaveTextContent('דנה');
  });

  it('signs the tab out when the API says there is no session', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    client.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));

    act(() => bus.tab().announce('signed-in'));

    await waitFor(() => expect(who()).toHaveTextContent('nobody'));
  });
});

describe('an answer that arrives after the person changed', () => {
  it('does not sign out the person who came since, when the slow 401 belongs to the one who left', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    client.login.mockResolvedValue(moshe);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    let refuse: (error: unknown) => void = () => undefined;
    client.account.mockReturnValue(new Promise((_resolve, reject) => (refuse = reject)));
    const asked = auth()
      .account()
      .catch(() => undefined);
    await act(() => auth().logout());
    await act(() => auth().login({ email: 'moshe@example.com', password: 'pw' }));
    expect(who()).toHaveTextContent('משה');

    await act(async () => {
      refuse(unauthorized());
      await asked;
    });

    expect(who()).toHaveTextContent('משה');
  });

  it('does not sign out the person a look has just found when the slow 401 is the previous one’s', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    let refuse: (error: unknown) => void = () => undefined;
    client.account.mockReturnValue(new Promise((_resolve, reject) => (refuse = reject)));
    const asked = auth()
      .account()
      .catch(() => undefined);
    // Dana left in another tab and Moshe came: this tab only hears "signed-in" and asks.
    client.me.mockResolvedValueOnce(moshe);
    act(() => bus.tab().announce('signed-in'));
    await waitFor(() => expect(who()).toHaveTextContent('משה'));

    await act(async () => {
      refuse(unauthorized());
      await asked;
    });

    expect(who()).toHaveTextContent('משה');
  });

  it('lets a look that was sent while the page was loading win over the slower first answer', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    let first: (user: ReturnType<typeof sampleUser>) => void = () => undefined;
    client.me.mockReturnValueOnce(new Promise((resolve) => (first = resolve)));
    tab(client, bus.tab());
    client.me.mockResolvedValueOnce(moshe);
    act(() => bus.tab().announce('signed-in'));
    // Still loading (the first answer has not come), so the page shows nobody yet: the look was answered.
    await waitFor(() => expect(client.me).toHaveBeenCalledTimes(2));

    await act(async () => first(dana));

    await waitFor(() => expect(who()).toHaveTextContent('משה'));
    expect(document.body).not.toHaveTextContent('דנה');
  });

  it('lets the newest look at the session win when an older one is answered after it', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    // The first look is slow and will say "nobody"; the second is quick and says Moshe.
    let slow: (error: unknown) => void = () => undefined;
    client.me.mockReturnValueOnce(new Promise((_resolve, reject) => (slow = reject)));
    act(() => bus.tab().announce('signed-in'));
    client.me.mockResolvedValueOnce(moshe);
    act(() => bus.tab().announce('signed-in'));
    await waitFor(() => expect(who()).toHaveTextContent('משה'));

    await act(async () => slow(unauthorized()));

    expect(who()).toHaveTextContent('משה');
  });
});

describe('a tab that comes back into view', () => {
  const show = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    fireEvent(document, new Event('visibilitychange'));
  };

  it('looks at the session again after a while: it may have ended in another tab or on another device', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    client.me.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'x'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
      show('visible');
    });

    await waitFor(() => expect(who()).toHaveTextContent('nobody'));
  });

  it('does not ask again within seconds, nor when it is hidden, nor for a visitor', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    client.me.mockClear();

    act(() => show('visible'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
      show('hidden');
    });
    expect(client.me).not.toHaveBeenCalled();

    const visitor = createFakeAuthClient();
    cleanup();
    tab(visitor);
    await waitFor(() => expect(who()).toHaveTextContent('nobody'));
    visitor.me.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
      show('visible');
    });
    expect(visitor.me).not.toHaveBeenCalled();
  });
});

describe('a page the browser froze and put back (the back button)', () => {
  const restored = () =>
    act(() => {
      const event = new Event('pageshow');
      Object.defineProperty(event, 'persisted', { value: true });
      window.dispatchEvent(event);
    });

  it('shows nobody until the API says who is signed in, and builds the page again', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    await userEvent.type(draft(), 'שלי');
    let answer: (user: ReturnType<typeof sampleUser>) => void = () => undefined;
    client.me.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

    restored();

    expect(who()).toHaveTextContent('loading');
    expect(document.body).not.toHaveTextContent('דנה');
    expect(draft()).toHaveValue('');
    await act(async () => answer(moshe));
    await waitFor(() => expect(who()).toHaveTextContent('משה'));
  });

  it('shows a visitor when the session ended while the page was frozen', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValueOnce(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    client.me.mockRejectedValue(unauthorized());

    restored();

    await waitFor(() => expect(who()).toHaveTextContent('nobody'));
  });

  it('ignores an ordinary page show: only a restored page is suspect', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    tab(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    await userEvent.type(draft(), 'שלי');

    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });

    expect(who()).toHaveTextContent('דנה');
    expect(draft()).toHaveValue('שלי');
    expect(client.me).toHaveBeenCalledOnce();
  });
});

describe('signedOut: a person who left on purpose', () => {
  const Flag = () => <output data-testid="flag">{String(useAuth().signedOut)}</output>;
  const flagged = (client: AuthClient, sync?: SessionSync) =>
    render(
      <AuthProvider client={client} sync={sync}>
        <Page />
        <Flag />
      </AuthProvider>,
    );

  it('is true after a sign-out here, and false again once someone signs in', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    client.login.mockResolvedValue(moshe);
    flagged(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    expect(screen.getByTestId('flag')).toHaveTextContent('false');

    await act(() => auth().logout());
    expect(screen.getByTestId('flag')).toHaveTextContent('true');

    await act(() => auth().login({ email: 'moshe@example.com', password: 'pw' }));
    expect(screen.getByTestId('flag')).toHaveTextContent('false');
  });

  it('is true when another tab signed out, but not for a visitor who only hears about it', async () => {
    const bus = createSessionBus();
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    flagged(client, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));
    act(() => bus.tab().announce('signed-out'));
    expect(screen.getByTestId('flag')).toHaveTextContent('true');

    cleanup();
    const visitor = createFakeAuthClient();
    flagged(visitor, bus.tab());
    await waitFor(() => expect(who()).toHaveTextContent('nobody'));
    act(() => bus.tab().announce('signed-out'));
    expect(screen.getByTestId('flag')).toHaveTextContent('false');
  });

  it('is not true when the session ended on its own: that person did not choose to leave', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(dana);
    client.account.mockRejectedValue(unauthorized());
    flagged(client);
    await waitFor(() => expect(who()).toHaveTextContent('דנה'));

    await act(() =>
      auth()
        .account()
        .catch(() => undefined),
    );

    expect(who()).toHaveTextContent('nobody');
    expect(screen.getByTestId('flag')).toHaveTextContent('false');
  });
});
