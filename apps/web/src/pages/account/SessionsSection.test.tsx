import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../../api/authClient.js';
import type { Device } from '../../api/authClient.js';
import { expectAvailable, expectUnavailable } from '../../test/availability.js';
import { createFakeAuthClient, sampleDevice, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { AccountPage } from './AccountPage.js';

const announcement = () => document.querySelector('.sr-only[aria-live]');
const section = () => screen.getByRole('region', { name: 'מכשירים מחוברים' });
const inSection = () => within(section());
const signOutAll = () => inSection().getByRole('button', { name: 'ניתוק מכל המכשירים האחרים' });

/** A moment `minutes` ago, a second over so that it rounds down to exactly that. */
const minutesAgo = (minutes: number) =>
  new Date(Date.now() - (minutes * 60 + 1) * 1000).toISOString();

const THIS = sampleDevice({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  current: true,
  browser: 'Firefox',
  os: 'Linux',
  ip: '198.51.100.2',
  lastActiveAt: minutesAgo(0),
});
const PHONE = sampleDevice({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  browser: 'Safari',
  os: 'iOS',
  ip: '203.0.113.9',
  lastActiveAt: minutesAgo(5),
});
const LAPTOP = sampleDevice({
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  browser: 'Chrome',
  os: 'Windows',
  ip: '203.0.113.7',
  lastActiveAt: minutesAgo(180),
});

const renderPage = (
  devices: readonly Device[] = [THIS, PHONE, LAPTOP],
  configure: (client: ReturnType<typeof createFakeAuthClient>) => void = () => {},
) => {
  const client = createFakeAuthClient();
  const user = sampleUser({ emailVerified: true });
  client.me.mockResolvedValue(user);
  client.account.mockResolvedValue({
    user,
    signIn: { password: true, google: false },
    backupCodesLeft: null,
    pendingEmail: null,
  });
  client.listDevices.mockResolvedValue(devices);
  configure(client);
  renderApp(
    <Routes>
      <Route path="/account" element={<AccountPage />} />
    </Routes>,
    { route: '/account?tab=security', client },
  );
  return client;
};

/** The page with its list on screen. */
const ready = async (...args: Parameters<typeof renderPage>) => {
  const client = renderPage(...args);
  const region = await screen.findByRole('region', { name: 'מכשירים מחוברים' });
  await within(region).findByRole('list');
  return client;
};

const rowOf = (name: RegExp | string) =>
  inSection()
    .getAllByRole('listitem')
    .find((item) =>
      typeof name === 'string'
        ? item.textContent?.includes(name)
        : name.test(item.textContent ?? ''),
    )!;

describe('a change made elsewhere on the page that ends every other sign-in', () => {
  const field = (label: string) => screen.getByLabelText(label);
  const paste = async (label: string, text: string) => {
    await userEvent.click(field(label));
    await userEvent.paste(text);
  };

  it('takes the other devices off the list at once and asks for it again - this browser has a new sign-in', async () => {
    let arrive: ((devices: readonly Device[]) => void) | undefined;
    const client = await ready(undefined, (c) => {
      c.listDevices.mockResolvedValueOnce([THIS, PHONE, LAPTOP]).mockReturnValueOnce(
        new Promise<readonly Device[]>((resolve) => {
          arrive = resolve;
        }),
      );
    });

    // The password is on the first tab; the list stays in the page, hidden, while it is changed.
    await userEvent.click(screen.getByRole('tab', { name: 'פרטים וסיסמה' }));
    await paste('סיסמה נוכחית', 'correct horse battery staple');
    await paste('סיסמה חדשה', 'a brand new passphrase 42');
    await paste('אימות סיסמה חדשה', 'a brand new passphrase 42');
    await userEvent.click(screen.getByRole('button', { name: 'שינוי סיסמה' }));

    await waitFor(() => expect(client.changePassword).toHaveBeenCalledOnce());
    await waitFor(() => expect(client.listDevices).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('tab', { name: 'אבטחה' }));
    // The second answer has not come: the phone and the laptop are already over, and nobody is offered a button for them.
    expect(inSection().getAllByRole('listitem')).toHaveLength(1);
    expect(inSection().queryByRole('button', { name: /^ניתוק (?!מכל)/ })).not.toBeInTheDocument();

    arrive?.([{ ...THIS, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }]);
    await waitFor(() =>
      expect(inSection().getByText('אין מכשירים אחרים מחוברים.')).toBeInTheDocument(),
    );
  });
});

describe('the devices signed in to the account', () => {
  it('lists this browser first, marked, and every other one with a way to end it', async () => {
    await ready();

    const rows = inSection().getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Firefox ב-Linux');
    expect(rows[0]).toHaveTextContent('המכשיר הזה');
    expect(rows[0]).toHaveTextContent('מחובר עכשיו');
    expect(rows[0]).toHaveTextContent('198.51.100.2');
    expect(within(rows[0]!).queryByRole('button')).not.toBeInTheDocument();

    expect(rows[1]).toHaveTextContent('Safari ב-iOS');
    expect(rows[1]).toHaveTextContent('203.0.113.9');
    expect(rows[1]).toHaveTextContent('פעילות אחרונה: לפני 5 דקות');
    expect(rows[2]).toHaveTextContent('Chrome ב-Windows');
    expect(rows[2]).toHaveTextContent('לפני 3 שעות');
    expect(inSection().getAllByRole('button', { name: /^ניתוק (?!מכל)/ })).toHaveLength(2);
  });

  it('puts the time in a <time> element and the address on its own left-to-right', async () => {
    await ready();

    const time = within(rowOf('Safari')).getByText('לפני 5 דקות');
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('datetime', PHONE.lastActiveAt);
    expect(within(rowOf('Safari')).getByText('203.0.113.9').closest('bdi')).toHaveAttribute(
      'dir',
      'ltr',
    );
  });

  it('names a device by what is known of it, and says so when nothing is', async () => {
    await ready([
      THIS,
      sampleDevice({ id: 'd1', browser: null, os: null, ip: null }),
      sampleDevice({ id: 'd2', browser: null, os: 'Android', ip: null }),
      sampleDevice({ id: 'd3', browser: 'Opera', os: null, ip: null }),
    ]);

    const rows = inSection().getAllByRole('listitem');
    expect(rows[1]).toHaveTextContent('מכשיר לא מזוהה');
    expect(rows[2]).toHaveTextContent('Android');
    expect(rows[3]).toHaveTextContent('Opera');
    expect(rows[3]).not.toHaveTextContent('·');
  });

  it('tells two devices of the same name apart, for a screen reader', async () => {
    await ready([
      THIS,
      sampleDevice({ id: 'e1', browser: 'Chrome', os: 'Windows', ip: '203.0.113.1' }),
      sampleDevice({ id: 'e2', browser: 'Chrome', os: 'Windows', ip: '203.0.113.2' }),
    ]);

    expect(inSection().getAllByRole('button', { name: /^ניתוק Chrome/ })).toHaveLength(2);
    expect(
      inSection().getByRole('button', { name: /ניתוק Chrome ב-Windows 203\.0\.113\.1/ }),
    ).toBeInTheDocument();
    expect(
      inSection().getByRole('button', { name: /ניתוק Chrome ב-Windows 203\.0\.113\.2/ }),
    ).toBeInTheDocument();
  });

  it('lets a long address and the badge behave on a narrow screen (jsdom has no layout: the guards are pinned)', async () => {
    await ready([THIS, sampleDevice({ id: 'v6', ip: '2001:0db8:85a3:0000:0000:8a2e:0370:7334' })]);

    // An IPv6 address has no place to break: it must be allowed to, or it runs under the button.
    expect(
      within(rowOf('2001:0db8')).getByText('2001:0db8:85a3:0000:0000:8a2e:0370:7334').closest('p'),
    ).toHaveClass('[overflow-wrap:anywhere]');
    // The badge is never split over two lines.
    expect(within(rowOf('המכשיר הזה')).getByText('המכשיר הזה')).toHaveClass('whitespace-nowrap');
  });

  it('says an ending takes hold at once, and promises no grace period', async () => {
    await ready();

    expect(inSection().getByText(/ניתוק נכנס לתוקף מיד/)).toBeInTheDocument();
    expect(inSection().queryByText(/15 דקות/)).not.toBeInTheDocument();
  });

  describe('ending one', () => {
    const endButton = (name: RegExp | string) => inSection().getByRole('button', { name });

    it('ends it, takes it off the list, announces it, and keeps the focus in the list', async () => {
      const client = await ready();

      await userEvent.click(endButton(/ניתוק Safari ב-iOS/));

      expect(client.endDevice).toHaveBeenCalledExactlyOnceWith(PHONE.id);
      await waitFor(() => expect(inSection().queryByText('Safari ב-iOS')).not.toBeInTheDocument());
      expect(inSection().getAllByRole('listitem')).toHaveLength(2);
      expect(inSection().getByText('Chrome ב-Windows')).toBeInTheDocument();
      // Said as it is: the device's access token names it, so it stops at its next request.
      expect(announcement()).toHaveTextContent('המכשיר נותק. הגישה שלו לחשבון נסגרה מיד');
      expect(inSection().getByRole('list')).toHaveFocus();
      expect(client.signOutOthers).not.toHaveBeenCalled();
    });

    it('holds every button while it works, so a second press does nothing', async () => {
      let finish: (() => void) | undefined;
      const client = await ready(undefined, (c) => {
        c.endDevice.mockReturnValue(
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
        );
      });

      await userEvent.click(endButton(/ניתוק Safari ב-iOS/));
      // While it works the button says so, and its name follows.
      expect(endButton(/Safari ב-iOS/)).toHaveTextContent('מנתק…');
      await userEvent.click(endButton(/Safari ב-iOS/));
      await userEvent.click(endButton(/ניתוק Chrome ב-Windows/));
      await userEvent.click(signOutAll());

      expect(client.endDevice).toHaveBeenCalledOnce();
      expect(client.signOutOthers).not.toHaveBeenCalled();
      expectUnavailable(endButton(/ניתוק Chrome ב-Windows/));
      expectUnavailable(endButton(/Safari ב-iOS/));

      finish?.();
      await waitFor(() => expectAvailable(endButton(/ניתוק Chrome ב-Windows/)));
    });

    it('says what went wrong, keeps the device on the list, and allows another try', async () => {
      const client = await ready(undefined, (c) => {
        c.endDevice.mockRejectedValueOnce(new NetworkError());
      });

      await userEvent.click(endButton(/ניתוק Safari ב-iOS/));

      expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
      expect(inSection().getAllByRole('listitem')).toHaveLength(3);
      expect(announcement()).not.toHaveTextContent('המכשיר נותק');

      await userEvent.click(endButton(/ניתוק Safari ב-iOS/));

      await waitFor(() => expect(inSection().getAllByRole('listitem')).toHaveLength(2));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(client.endDevice).toHaveBeenCalledTimes(2);
    });

    it('explains the refusal to end the device in use', async () => {
      await ready(undefined, (c) => {
        c.endDevice.mockRejectedValueOnce(new ApiError(409, 'CURRENT_DEVICE', 'x'));
      });

      await userEvent.click(endButton(/ניתוק Safari ב-iOS/));

      expect(await screen.findByRole('alert')).toHaveTextContent(/זה המכשיר שמחובר עכשיו/);
    });
  });

  describe('when the list cannot be had', () => {
    it('says so, and tries again on request', async () => {
      const client = renderPage(undefined, (c) => {
        c.listDevices.mockRejectedValueOnce(new NetworkError());
      });
      const region = await screen.findByRole('region', { name: 'מכשירים מחוברים' });

      expect(await within(region).findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
      // The button to end them all does not depend on the list.
      expectAvailable(signOutAll());

      await userEvent.click(within(region).getByRole('button', { name: 'נסו שוב' }));

      expect(await within(region).findByRole('list')).toBeInTheDocument();
      expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
      expect(client.listDevices).toHaveBeenCalledTimes(2);
    });

    it('shows a spinner of its own while the list is on its way, without holding the rest of the page', async () => {
      let arrive: ((devices: readonly Device[]) => void) | undefined;
      renderPage(undefined, (c) => {
        c.listDevices.mockReturnValue(
          new Promise<readonly Device[]>((resolve) => {
            arrive = resolve;
          }),
        );
      });
      const region = await screen.findByRole('region', { name: 'מכשירים מחוברים' });

      expect(
        await within(region).findByText('טוען', { selector: '[role="status"]' }),
      ).toBeInTheDocument();
      expectAvailable(signOutAll());

      arrive?.([THIS]);
      await within(region).findByRole('list');
      expect(within(region).queryByRole('status')).not.toBeInTheDocument();
    });
  });

  it('says that nobody else is signed in, and still offers to end them all', async () => {
    await ready([THIS]);

    expect(inSection().getByText('אין מכשירים אחרים מחוברים.')).toBeInTheDocument();
    expectAvailable(signOutAll());
  });

  describe('after "sign out all others"', () => {
    it('lists the devices again: the others are gone, and this browser has a new id', async () => {
      const renewed = { ...THIS, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' };
      const client = await ready(undefined, (c) => {
        c.listDevices.mockResolvedValueOnce([THIS, PHONE, LAPTOP]).mockResolvedValueOnce([renewed]);
      });

      await userEvent.click(signOutAll());

      expect(client.signOutOthers).toHaveBeenCalledOnce();
      await waitFor(() => expect(inSection().getAllByRole('listitem')).toHaveLength(1));
      expect(client.listDevices).toHaveBeenCalledTimes(2);
      expect(inSection().getByText('אין מכשירים אחרים מחוברים.')).toBeInTheDocument();
      expect(inSection().getByText(/כל המכשירים האחרים נותקו/)).toBeInTheDocument();
    });

    it('takes the others off the screen at once, before the new list has arrived', async () => {
      let arrive: ((devices: readonly Device[]) => void) | undefined;
      const client = await ready(undefined, (c) => {
        c.listDevices.mockResolvedValueOnce([THIS, PHONE, LAPTOP]).mockReturnValueOnce(
          new Promise<readonly Device[]>((resolve) => {
            arrive = resolve;
          }),
        );
      });

      await userEvent.click(signOutAll());

      await waitFor(() => expect(client.listDevices).toHaveBeenCalledTimes(2));
      // The second answer has not come: nobody is offered a button for a device that is already gone.
      expect(inSection().getAllByRole('listitem')).toHaveLength(1);
      expect(inSection().queryByRole('button', { name: /^ניתוק (?!מכל)/ })).not.toBeInTheDocument();

      arrive?.([{ ...THIS, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }]);
      await waitFor(() => expect(inSection().getAllByRole('listitem')).toHaveLength(1));
    });

    it('ignores a slow answer that arrives after a newer one', async () => {
      // The first fetch is slow; "sign out all others" starts a second, which comes back first. The first
      // one - a list with devices that no longer exist - must not overwrite it.
      let late: ((devices: readonly Device[]) => void) | undefined;
      const client = renderPage(undefined, (c) => {
        c.listDevices
          .mockReturnValueOnce(
            new Promise<readonly Device[]>((resolve) => {
              late = resolve;
            }),
          )
          .mockResolvedValueOnce([THIS]);
      });
      const region = await screen.findByRole('region', { name: 'מכשירים מחוברים' });

      await userEvent.click(
        within(region).getByRole('button', { name: 'ניתוק מכל המכשירים האחרים' }),
      );
      await within(region).findByText('אין מכשירים אחרים מחוברים.');
      expect(client.listDevices).toHaveBeenCalledTimes(2);

      late?.([THIS, PHONE, LAPTOP]);
      // Let the late answer be handled, then look.
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(within(region).getAllByRole('listitem')).toHaveLength(1);
      expect(within(region).queryByText('Safari ב-iOS')).not.toBeInTheDocument();
    });

    it('shows a load error no longer, once the sign-ins change: the question is asked again', async () => {
      let arrive: ((devices: readonly Device[]) => void) | undefined;
      const client = renderPage(undefined, (c) => {
        c.listDevices.mockRejectedValueOnce(new NetworkError()).mockReturnValueOnce(
          new Promise<readonly Device[]>((resolve) => {
            arrive = resolve;
          }),
        );
      });
      const region = await screen.findByRole('region', { name: 'מכשירים מחוברים' });
      expect(await within(region).findByRole('alert')).toHaveTextContent('אין חיבור לשרת');

      await userEvent.click(
        within(region).getByRole('button', { name: 'ניתוק מכל המכשירים האחרים' }),
      );

      // While the new answer is on its way, the old failure is not shown as if it were the answer.
      await waitFor(() => expect(client.listDevices).toHaveBeenCalledTimes(2));
      expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
      expect(within(region).queryByRole('button', { name: 'נסו שוב' })).not.toBeInTheDocument();
      expect(
        await within(region).findByText('טוען', { selector: '[role="status"]' }),
      ).toBeInTheDocument();

      arrive?.([THIS]);
      await within(region).findByRole('list');
    });

    it('does not ask for the list again when ending them failed', async () => {
      const client = await ready(undefined, (c) => {
        c.signOutOthers.mockRejectedValueOnce(new NetworkError());
      });

      await userEvent.click(signOutAll());

      expect(await screen.findByRole('alert')).toHaveTextContent('אין חיבור לשרת');
      expect(client.listDevices).toHaveBeenCalledOnce();
      expect(inSection().getAllByRole('listitem')).toHaveLength(3);
    });
  });
});
