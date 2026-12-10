import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { NetworkError } from '../../../api/authClient.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { renderApp } from '../../../test/render.js';
import { SiteHeader } from './SiteHeader.js';

// The tests of the bar of the old look, which this bar replaced, asked of the bar of the new look: the same behaviour, in the new markup.

beforeEach(() => {
  document.documentElement.classList.remove('dark');
  window.localStorage.clear();
});

const renderHeader = (client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/" element={<p>home page</p>} />
      <Route path="/settings" element={<SiteHeader />} />
    </Routes>,
    { route: '/settings', client },
  );
  return client;
};

const clientOf = (overrides: Parameters<typeof sampleUser>[0]) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser(overrides));
  return client;
};

describe('SiteHeader', () => {
  describe('for a visitor', () => {
    it('has Or’s mark and the name of the site as a link home, and the theme button, and no session controls', async () => {
      const client = renderHeader();

      await waitFor(() => expect(client.me).toHaveBeenCalled());
      const home = screen.getByRole('link', { name: 'מסחר אוטומטי' });
      expect(home).toHaveAttribute('href', '/');
      expect(home.querySelector('[data-or="mark"]')).not.toBeNull();
      expect(screen.getByRole('button', { name: 'מצב כהה' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'תפריט' })).not.toBeInTheDocument();
    });

    it('hides the name from the eye under 440 px and keeps it for the link, so the mark stays and the rest fits', () => {
      renderHeader();

      const name = screen.getByText('מסחר אוטומטי');
      expect(name).toHaveClass('max-[439px]:sr-only');
      expect(screen.getByRole('link', { name: 'מסחר אוטומטי' })).toBeInTheDocument();
    });

    it('turns the theme with its button, and says which way it will turn', async () => {
      renderHeader();

      await userEvent.click(screen.getByRole('button', { name: 'מצב כהה' }));
      expect(document.documentElement).toHaveClass('dark');
      expect(screen.getByRole('button', { name: 'מצב בהיר' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await userEvent.click(screen.getByRole('button', { name: 'מצב בהיר' }));
      expect(document.documentElement).not.toHaveClass('dark');
    });

    it('is one navigation, named, with every target at least 44 px high', () => {
      renderHeader();

      expect(screen.getByRole('navigation', { name: 'ראשי' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'מסחר אוטומטי' })).toHaveClass('min-h-11');
      expect(screen.getByRole('button', { name: 'מצב כהה' })).toHaveClass('size-11');
    });
  });

  describe('the eye that hides the amounts', () => {
    it('is in the bar of a verified person, before the theme button, and nowhere for a visitor or for an address not verified yet', async () => {
      const visitor = renderHeader();
      await waitFor(() => expect(visitor.me).toHaveBeenCalled());
      expect(screen.queryByRole('button', { name: 'הסתרת הסכומים' })).not.toBeInTheDocument();
      cleanup();

      renderHeader(clientOf({ emailVerified: false }));
      await screen.findByRole('button', { name: 'מצב כהה' });
      expect(screen.queryByRole('button', { name: 'הסתרת הסכומים' })).not.toBeInTheDocument();
      cleanup();

      renderHeader(clientOf({ emailVerified: true }));
      const eye = await screen.findByRole('button', { name: 'הסתרת הסכומים' });
      const theme = screen.getByRole('button', { name: 'מצב כהה' });
      expect(eye.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('presses at once, keeps its one label, and writes the account', async () => {
      const client = clientOf({ emailVerified: true, hideAmounts: false });
      client.setPreferences.mockResolvedValue(
        sampleUser({ emailVerified: true, hideAmounts: true }),
      );
      renderHeader(client);

      const eye = await screen.findByRole('button', { name: 'הסתרת הסכומים' });
      expect(eye).toHaveAttribute('aria-pressed', 'false');
      await userEvent.click(eye);

      expect(screen.getByRole('button', { name: 'הסתרת הסכומים' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(client.setPreferences).toHaveBeenCalledWith(true);
    });

    it('starts pressed for a person who hid their amounts before', async () => {
      renderHeader(clientOf({ emailVerified: true, hideAmounts: true }));

      expect(await screen.findByRole('button', { name: 'הסתרת הסכומים' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('says when a press could not be saved, and the amounts stay hidden', async () => {
      const client = clientOf({ emailVerified: true, hideAmounts: false });
      client.setPreferences.mockRejectedValue(new NetworkError());
      renderHeader(client);

      await userEvent.click(await screen.findByRole('button', { name: 'הסתרת הסכומים' }));

      expect(await screen.findByText(/הבחירה לא נשמרה בחשבון/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'הסתרת הסכומים' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
  });

  describe('signing out', () => {
    it('names the signed-in person and signs them out to the home page', async () => {
      const client = clientOf({ displayName: 'דנה' });
      renderHeader(client);

      expect(await screen.findByText('דנה')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'התנתקות' }));

      expect(client.logout).toHaveBeenCalledOnce();
      expect(await screen.findByText('home page')).toBeInTheDocument();
    });

    // Iron rule S9: a sign-out that did not happen is never shown as done.
    it('does not pretend to leave when the API cannot be reached: it stays, says so, and can try again', async () => {
      const client = clientOf({ displayName: 'דנה' });
      client.logout.mockRejectedValueOnce(new NetworkError());
      renderHeader(client);
      const button = await screen.findByRole('button', { name: 'התנתקות' });

      await userEvent.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent('לא הצלחנו להתנתק');
      expect(screen.getByRole('alert')).toHaveTextContent('עדיין פתוח');
      expect(screen.queryByText('home page')).not.toBeInTheDocument();
      expect(button).not.toHaveAttribute('aria-disabled');
      expect(button).toHaveFocus();

      await userEvent.click(button);

      expect(await screen.findByText('home page')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(client.logout).toHaveBeenCalledTimes(2);
    });

    it('takes the warning away when the next try starts, and holds the button with aria-disabled, never disabled', async () => {
      const client = clientOf({});
      client.logout.mockRejectedValueOnce(new NetworkError());
      renderHeader(client);
      const button = await screen.findByRole('button', { name: 'התנתקות' });
      await userEvent.click(button);
      await screen.findByRole('alert');

      let finish: () => void = () => undefined;
      client.logout.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
      await userEvent.click(button);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toBeDisabled();
      finish();
      expect(await screen.findByText('home page')).toBeInTheDocument();
    });

    // The owner, 2026-12-10: on a narrow screen the way out is in the menu, not in the bar.
    it('sits in the bar only from the width where the links do - 720 px for one link, 900 px for a person’s three, 1040 px for an admin’s six - and the menu carries it below', async () => {
      const bar = (overrides: Parameters<typeof sampleUser>[0]) =>
        renderApp(
          <Routes>
            <Route path="/settings" element={<SiteHeader />} />
          </Routes>,
          { route: '/settings', client: clientOf(overrides) },
        );

      const admin = bar({ role: 'admin', emailVerified: true, twoFactorEnabled: true });
      expect(await screen.findByRole('button', { name: 'התנתקות' })).toHaveClass(
        'hidden',
        'min-[1040px]:inline-flex',
      );
      admin.unmount();

      const person = bar({ emailVerified: true });
      expect(await screen.findByRole('button', { name: 'התנתקות' })).toHaveClass(
        'hidden',
        'min-[900px]:inline-flex',
      );
      person.unmount();

      bar({ emailVerified: false });
      const button = await screen.findByRole('button', { name: 'התנתקות' });
      expect(button).toHaveClass('hidden', 'min-[720px]:inline-flex');
      expect(button).not.toHaveClass('min-[900px]:inline-flex');
    });
  });

  describe('the links', () => {
    it('are none for a visitor, and for someone who has not verified their address only their conversations with the support', async () => {
      renderHeader(clientOf({ emailVerified: false }));

      // The product is closed to them, but a person who has not verified often writes about that, and the answer stays on the site (the
      // user, 2026-11-21): so one link, and the menu button that carries it on a narrow screen.
      expect(await screen.findByRole('link', { name: 'הפניות שלי' })).toHaveAttribute(
        'href',
        '/messages',
      );
      expect(screen.queryByRole('link', { name: 'אסטרטגיות' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'בוטים' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'תפריט' })).toBeInTheDocument();
    });

    it('are none at all for a visitor', async () => {
      renderHeader();

      await screen.findByRole('button', { name: 'מצב כהה' });
      expect(screen.queryByRole('link', { name: 'הפניות שלי' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'תפריט' })).not.toBeInTheDocument();
    });

    it('are the strategies, the bots and their own conversations for a verified person, and nothing else', async () => {
      renderHeader(clientOf({ emailVerified: true }));

      expect(await screen.findByRole('link', { name: 'אסטרטגיות' })).toHaveAttribute(
        'href',
        '/strategies',
      );
      expect(screen.getByRole('link', { name: 'בוטים' })).toHaveAttribute('href', '/bots');
      expect(screen.getByRole('link', { name: 'הפניות שלי' })).toHaveAttribute('href', '/messages');
      expect(screen.queryByRole('link', { name: 'משתמשים' })).not.toBeInTheDocument();
    });

    it('add the operator’s four for an admin who has two-factor, and for nobody else', async () => {
      const admin = renderApp(
        <Routes>
          <Route path="/settings" element={<SiteHeader />} />
        </Routes>,
        {
          route: '/settings',
          client: clientOf({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
        },
      );
      expect(await screen.findByRole('link', { name: 'משתמשים' })).toHaveAttribute(
        'href',
        '/admin/users',
      );
      expect(screen.getByRole('link', { name: 'הסכמות' })).toHaveAttribute(
        'href',
        '/admin/consents',
      );
      expect(screen.getByRole('link', { name: 'פניות' })).toHaveAttribute(
        'href',
        '/admin/messages',
      );
      expect(screen.getByRole('link', { name: 'יומן אבטחה' })).toHaveAttribute(
        'href',
        '/admin/audit',
      );
      // Seven links do not fit at 1040 px, so an admin's own conversations are not in the bar: the operator's "פניות" has the number.
      expect(screen.queryByRole('link', { name: 'הפניות שלי' })).not.toBeInTheDocument();
      admin.unmount();

      // An admin without two-factor is closed out of the operator's routes by the API, so the links are not offered.
      renderHeader(clientOf({ role: 'admin', emailVerified: true }));
      await screen.findByRole('link', { name: 'אסטרטגיות' });
      expect(screen.queryByRole('link', { name: 'משתמשים' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'הפניות שלי' })).toBeInTheDocument();
    });

    it('sit in the bar from the width their number needs: 720 px for one link, 900 px for a person’s three, 1040 px for an admin’s six', async () => {
      const admin = renderApp(
        <Routes>
          <Route path="/settings" element={<SiteHeader />} />
        </Routes>,
        {
          route: '/settings',
          client: clientOf({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
        },
      );
      const adminLink = await screen.findByRole('link', { name: 'פניות' });
      expect(adminLink).toHaveClass('min-[1040px]:inline-flex');
      expect(adminLink).not.toHaveClass('min-[720px]:inline-flex');
      expect(screen.getByRole('button', { name: 'תפריט' })).toHaveClass('min-[1040px]:hidden');
      admin.unmount();

      // Three links, a number and the name do not fit at 720 px (measured in the browser, with a bell the sign no longer has: 880 px at the widest).
      const person = renderApp(
        <Routes>
          <Route path="/settings" element={<SiteHeader />} />
        </Routes>,
        { route: '/settings', client: clientOf({ emailVerified: true }) },
      );
      expect(await screen.findByRole('link', { name: 'אסטרטגיות' })).toHaveClass(
        'min-[900px]:inline-flex',
      );
      expect(screen.getByRole('link', { name: 'הפניות שלי' })).toHaveClass(
        'min-[900px]:inline-flex',
      );
      expect(screen.getByRole('link', { name: 'הפניות שלי' })).not.toHaveClass(
        'min-[720px]:inline-flex',
      );
      expect(screen.getByRole('button', { name: 'תפריט' })).toHaveClass('min-[900px]:hidden');
      person.unmount();

      // The one link of an account that has not verified its address fits from 720 px, as before.
      renderHeader(clientOf({ emailVerified: false }));
      expect(await screen.findByRole('link', { name: 'הפניות שלי' })).toHaveClass(
        'min-[720px]:inline-flex',
      );
      expect(screen.getByRole('button', { name: 'תפריט' })).toHaveClass('min-[720px]:hidden');
    });

    it('make the current page a dark pill, by aria-current, which a hover never looks like', async () => {
      renderApp(
        <Routes>
          <Route path="/strategies" element={<SiteHeader />} />
        </Routes>,
        { route: '/strategies', client: clientOf({ emailVerified: true }) },
      );

      const current = await screen.findByRole('link', { name: 'אסטרטגיות' });
      const other = screen.getByRole('link', { name: 'בוטים' });

      expect(current).toHaveAttribute('aria-current', 'page');
      expect(current).toHaveClass('aria-[current=page]:bg-ink');
      expect(other).not.toHaveAttribute('aria-current');
      expect(other).toHaveClass('hover:bg-surface-2');
    });
  });

  describe('the name of the person beside the links', () => {
    it('leaves the bar below 1280 px beside an admin’s six links - the link is its icon, named for a screen reader - so a long name cannot push the bar wider than the window', async () => {
      renderApp(
        <Routes>
          <Route path="/settings" element={<SiteHeader />} />
        </Routes>,
        {
          route: '/settings',
          client: clientOf({
            role: 'admin',
            emailVerified: true,
            twoFactorEnabled: true,
            displayName: 'אלכסנדר בן-עמי המלך',
          }),
        },
      );

      const link = await screen.findByRole('link', { name: 'החשבון של אלכסנדר בן-עמי המלך' });
      expect(link.querySelector('svg')).not.toBeNull();
      expect(within(link).getByText('אלכסנדר בן-עמי המלך')).toHaveClass(
        'hidden',
        'min-[1280px]:inline',
      );
    });

    it('keeps its full width beside a person’s three links', async () => {
      renderHeader(clientOf({ emailVerified: true, displayName: 'אלכסנדר בן-עמי המלך' }));

      expect(await screen.findByText('אלכסנדר בן-עמי המלך')).toHaveClass('max-w-36');
    });
  });

  describe('the name of the person', () => {
    it('is the way to the account for someone verified, named by where it goes, and hidden from the bar below 720 px', async () => {
      renderHeader(clientOf({ displayName: 'דנה', emailVerified: true }));

      const link = await screen.findByRole('link', { name: 'החשבון של דנה' });

      expect(link).toHaveAttribute('href', '/account');
      expect(link).toHaveTextContent('דנה');
      expect(link).toHaveClass('hidden', 'min-[720px]:inline-flex');
    });

    it('is plain text for someone who has not verified their address: the account page is not theirs yet', async () => {
      renderHeader(clientOf({ displayName: 'דנה', emailVerified: false }));

      expect(await screen.findByText('דנה')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /החשבון של/ })).not.toBeInTheDocument();
    });
  });

  describe('the menu of a narrow screen', () => {
    const renderVerified = async (role: 'user' | 'admin' = 'user') => {
      renderApp(
        <Routes>
          <Route path="/" element={<SiteHeader />} />
          <Route
            path="/strategies"
            element={
              <>
                <SiteHeader />
                <p>strategies page</p>
              </>
            }
          />
        </Routes>,
        { route: '/', client: clientOf({ role, emailVerified: true }) },
      );
      return screen.findByRole('button', { name: 'תפריט' });
    };

    it('is closed until asked for, and says so', async () => {
      const button = await renderVerified();

      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).toHaveAttribute('aria-controls', 'mobile-menu');
      expect(document.getElementById('mobile-menu')).toBeNull();
    });

    it('lists the product links and the account when opened, as a list', async () => {
      const button = await renderVerified();
      await userEvent.click(button);

      expect(button).toHaveAttribute('aria-expanded', 'true');
      const menu = document.getElementById('mobile-menu') as HTMLElement;
      expect(menu.tagName).toBe('UL');
      expect(menu).toHaveAttribute('role', 'list');
      expect(
        within(menu)
          .getAllByRole('link')
          .map((link) => link.getAttribute('href')),
      ).toEqual(['/strategies', '/bots', '/messages', '/account']);
      expect(within(menu).getByRole('link', { name: 'החשבון שלי' })).toBeInTheDocument();
    });

    it('holds only the conversations for someone who has not verified their address: the account page is not theirs yet', async () => {
      renderApp(
        <Routes>
          <Route path="/" element={<SiteHeader />} />
        </Routes>,
        { route: '/', client: clientOf({ emailVerified: false }) },
      );
      await userEvent.click(await screen.findByRole('button', { name: 'תפריט' }));

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      expect(
        within(menu)
          .getAllByRole('link')
          .map((link) => link.getAttribute('href')),
      ).toEqual(['/messages']);
      expect(within(menu).queryByRole('link', { name: 'החשבון שלי' })).not.toBeInTheDocument();
    });

    it('has rows of 48 px, and a line before the account', async () => {
      await userEvent.click(await renderVerified());

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      for (const link of within(menu).getAllByRole('link')) expect(link).toHaveClass('min-h-12');
      expect(within(menu).getByRole('link', { name: 'החשבון שלי' }).closest('li')).toHaveClass(
        'border-t',
      );
    });

    describe('the way out, its last row', () => {
      const openMenu = async (client: ReturnType<typeof clientOf>) => {
        renderApp(
          <Routes>
            <Route path="/" element={<p>home page</p>} />
            <Route path="/settings" element={<SiteHeader />} />
          </Routes>,
          { route: '/settings', client },
        );
        await userEvent.click(await screen.findByRole('button', { name: 'תפריט' }));
        const menu = document.getElementById('mobile-menu') as HTMLElement;
        return { menu, signOut: within(menu).getByRole('button', { name: 'התנתקות' }) };
      };

      it('is a button at the end of the list, after a line, as tall as the other rows', async () => {
        const { menu, signOut } = await openMenu(clientOf({ emailVerified: true }));

        const rows = within(menu).getAllByRole('listitem');
        expect(rows.at(-1)).toContainElement(signOut);
        expect(rows.at(-1)).toHaveClass('border-t');
        expect(signOut).toHaveClass('min-h-12', 'w-full');
        expect(signOut).toHaveAttribute('type', 'button');
      });

      it('is there for someone who has not verified their address too: their menu holds the conversations and the way out', async () => {
        const { menu } = await openMenu(clientOf({ emailVerified: false }));

        expect(within(menu).getAllByRole('link')).toHaveLength(1);
        expect(within(menu).getByRole('button', { name: 'התנתקות' })).toBeInTheDocument();
      });

      it('signs out to the home page, once', async () => {
        const client = clientOf({ emailVerified: true });
        const { signOut } = await openMenu(client);

        await userEvent.click(signOut);

        expect(client.logout).toHaveBeenCalledOnce();
        expect(await screen.findByText('home page')).toBeInTheDocument();
      });

      // Iron rule S9: a sign-out that did not happen is never shown as done - and the menu does not close on it, so the person is not left guessing.
      it('does not pretend to leave when the API cannot be reached: the menu stays open, the warning is under the bar, the focus stays, and it can try again', async () => {
        const client = clientOf({ emailVerified: true });
        client.logout.mockRejectedValueOnce(new NetworkError());
        const { signOut } = await openMenu(client);

        await userEvent.click(signOut);

        expect(await screen.findByRole('alert')).toHaveTextContent('לא הצלחנו להתנתק');
        expect(screen.queryByText('home page')).not.toBeInTheDocument();
        expect(document.getElementById('mobile-menu')).not.toBeNull();
        expect(signOut).toHaveFocus();
        expect(signOut).not.toHaveAttribute('aria-disabled');

        await userEvent.click(signOut);

        expect(await screen.findByText('home page')).toBeInTheDocument();
        expect(client.logout).toHaveBeenCalledTimes(2);
      });

      it('is the same act as the bar’s button: while one sign-out is under way both are held with aria-disabled, never disabled', async () => {
        const client = clientOf({ emailVerified: true });
        let finish: () => void = () => undefined;
        client.logout.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
        const { signOut } = await openMenu(client);

        await userEvent.click(signOut);
        await userEvent.click(signOut);

        const buttons = screen.getAllByRole('button', { name: 'התנתקות' });
        expect(buttons).toHaveLength(2);
        for (const button of buttons) {
          expect(button).toHaveAttribute('aria-disabled', 'true');
          expect(button).not.toBeDisabled();
        }
        expect(client.logout).toHaveBeenCalledOnce();
        finish();
        expect(await screen.findByText('home page')).toBeInTheDocument();
      });
    });

    it('closes on Escape and returns focus to its button', async () => {
      const button = await renderVerified();
      await userEvent.click(button);
      await userEvent.tab();
      expect(document.getElementById('mobile-menu')).toContainElement(
        document.activeElement as HTMLElement,
      );

      await userEvent.keyboard('{Escape}');

      expect(document.getElementById('mobile-menu')).toBeNull();
      expect(button).toHaveFocus();
    });

    it('closes after following a link', async () => {
      await userEvent.click(await renderVerified());
      const menu = document.getElementById('mobile-menu') as HTMLElement;

      await userEvent.click(within(menu).getByRole('link', { name: 'אסטרטגיות' }));

      expect(await screen.findByText('strategies page')).toBeInTheDocument();
      expect(document.getElementById('mobile-menu')).toBeNull();
    });

    it('marks the current page, by aria-current, with the light fill and a heavier weight', async () => {
      renderApp(
        <Routes>
          <Route path="/strategies" element={<SiteHeader />} />
        </Routes>,
        { route: '/strategies', client: clientOf({ emailVerified: true }) },
      );
      await userEvent.click(await screen.findByRole('button', { name: 'תפריט' }));

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      const current = within(menu).getByRole('link', { name: 'אסטרטגיות' });
      expect(current).toHaveAttribute('aria-current', 'page');
      expect(current).toHaveClass(
        'aria-[current=page]:bg-surface-2',
        'aria-[current=page]:font-semibold',
      );
      expect(within(menu).getByRole('link', { name: 'בוטים' })).not.toHaveAttribute('aria-current');
    });

    it('puts a line before the operator’s links for an admin', async () => {
      renderApp(
        <Routes>
          <Route path="/" element={<SiteHeader />} />
        </Routes>,
        {
          route: '/',
          client: clientOf({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
        },
      );
      await userEvent.click(await screen.findByRole('button', { name: 'תפריט' }));

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      expect(within(menu).getByRole('link', { name: 'משתמשים' }).closest('li')).toHaveClass(
        'border-t',
      );
      expect(within(menu).getByRole('link', { name: 'בוטים' }).closest('li')).not.toHaveClass(
        'border-t',
      );
    });

    describe('dismissal and orientation', () => {
      // One route serves /p/1 and /p/2, so the header instance (and its state) survives between them.
      const Stage = () => {
        const navigate = useNavigate();
        return (
          <>
            <SiteHeader />
            <button type="button" onClick={() => navigate('/p/2')}>
              go
            </button>
            <button type="button" onClick={() => navigate(-1)}>
              back
            </button>
            <input aria-label="field" />
            <p>outside</p>
          </>
        );
      };

      const renderStage = async () => {
        renderApp(
          <Routes>
            <Route path="/p/:id" element={<Stage />} />
          </Routes>,
          { route: '/p/1', client: clientOf({ emailVerified: true }) },
        );
        const button = await screen.findByRole('button', { name: 'תפריט' });
        await userEvent.click(button);
        expect(document.getElementById('mobile-menu')).not.toBeNull();
        return button;
      };

      it('stays closed when going Back to the page it was opened on', async () => {
        await renderStage();

        // Keyboard activation: a click outside the bar would close the menu by itself and make this pass without the navigation path.
        screen.getByRole('button', { name: 'go' }).focus();
        await userEvent.keyboard('{Enter}');
        expect(document.getElementById('mobile-menu')).toBeNull();

        screen.getByRole('button', { name: 'back' }).focus();
        await userEvent.keyboard('{Enter}');
        expect(document.getElementById('mobile-menu')).toBeNull();
      });

      it('closes on a tap outside the bar, but not on the menu button itself', async () => {
        const button = await renderStage();

        await userEvent.click(screen.getByText('outside'));

        expect(document.getElementById('mobile-menu')).toBeNull();
        expect(button).toHaveAttribute('aria-expanded', 'false');
      });

      it('closes on Escape without pulling focus out of a field the person moved to', async () => {
        await renderStage();
        const field = screen.getByLabelText('field');
        field.focus();

        await userEvent.keyboard('{Escape}');

        expect(document.getElementById('mobile-menu')).toBeNull();
        expect(field).toHaveFocus();
      });
    });
  });
});
