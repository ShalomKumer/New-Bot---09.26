import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { NetworkError } from '../../../api/authClient.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { renderApp } from '../../../test/render.js';
import { Navbar } from './Navbar.js';

const renderNavbarWithCleanup = (client = createFakeAuthClient()) =>
  renderApp(
    <Routes>
      <Route path="/settings" element={<Navbar />} />
    </Routes>,
    { route: '/settings', client },
  );

const renderNavbar = (client = createFakeAuthClient()) => {
  renderApp(
    <Routes>
      <Route path="/" element={<p>home page</p>} />
      <Route path="/settings" element={<Navbar />} />
    </Routes>,
    { route: '/settings', client },
  );
  return client;
};

describe('Navbar', () => {
  it('has no session controls for a visitor', async () => {
    const client = renderNavbar();

    await waitFor(() => expect(client.me).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'התנתקות' })).not.toBeInTheDocument();
  });

  it('names the signed-in user and signs them out to the home page', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה' }));
    renderNavbar(client);

    expect(await screen.findByText('דנה')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'התנתקות' }));

    expect(client.logout).toHaveBeenCalledOnce();
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  // Iron rule S9: a sign-out that did not happen is never shown as done.
  it('does not pretend to leave when the API cannot be reached: it stays, says so, and can try again', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה' }));
    client.logout.mockRejectedValueOnce(new NetworkError());
    renderNavbar(client);
    const button = await screen.findByRole('button', { name: 'התנתקות' });

    await userEvent.click(button);

    expect(await screen.findByRole('alert')).toHaveTextContent('לא הצלחנו להתנתק');
    expect(screen.getByRole('alert')).toHaveTextContent('עדיין פתוח');
    expect(screen.queryByText('home page')).not.toBeInTheDocument();
    expect(screen.getByText('דנה')).toBeInTheDocument();
    // Available again, and still where the keyboard user left it.
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(button).toHaveFocus();

    await userEvent.click(button);

    expect(await screen.findByText('home page')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(client.logout).toHaveBeenCalledTimes(2);
  });

  it('takes the warning away when the next try starts', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.logout.mockRejectedValueOnce(new NetworkError());
    renderNavbar(client);
    const button = await screen.findByRole('button', { name: 'התנתקות' });
    await userEvent.click(button);
    await screen.findByRole('alert');

    let finish: () => void = () => undefined;
    client.logout.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    await userEvent.click(button);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    finish();
    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('hides product links from a visitor and from an unverified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: false }));
    renderNavbar(client);

    await screen.findByText(sampleUser().displayName);
    expect(screen.queryByRole('link', { name: 'אסטרטגיות' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'בוטים' })).not.toBeInTheDocument();
  });

  it('shows product links to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderNavbar(client);

    expect(await screen.findByRole('link', { name: 'אסטרטגיות' })).toHaveAttribute(
      'href',
      '/strategies',
    );
    expect(screen.queryByRole('link', { name: 'חשבונות בורסה' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'בוטים' })).toHaveAttribute('href', '/bots');
  });

  it('gives an admin the same links - management lives on the strategy pages, not in a separate area', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));
    renderNavbar(client);

    expect(await screen.findByRole('link', { name: 'אסטרטגיות' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ניהול' })).not.toBeInTheDocument();
  });

  it('gives the people list to an admin who can act as one, and to nobody else', async () => {
    const admin = createFakeAuthClient();
    admin.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const { unmount } = renderNavbarWithCleanup(admin);
    expect(await screen.findByRole('link', { name: 'משתמשים' })).toHaveAttribute(
      'href',
      '/admin/users',
    );
    expect(screen.getByRole('link', { name: 'הסכמות' })).toHaveAttribute('href', '/admin/consents');
    expect(screen.getByRole('link', { name: 'פניות' })).toHaveAttribute('href', '/admin/messages');
    expect(screen.getByRole('link', { name: 'יומן אבטחה' })).toHaveAttribute(
      'href',
      '/admin/audit',
    );
    unmount();

    // An admin without two-factor is refused by the API, so the link is not offered.
    const noFactor = createFakeAuthClient();
    noFactor.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));
    const second = renderNavbarWithCleanup(noFactor);
    await screen.findByRole('link', { name: 'אסטרטגיות' });
    expect(screen.queryByRole('link', { name: 'משתמשים' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'הסכמות' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'פניות' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'יומן אבטחה' })).not.toBeInTheDocument();
    second.unmount();

    const user = createFakeAuthClient();
    user.me.mockResolvedValue(sampleUser({ emailVerified: true, twoFactorEnabled: true }));
    renderNavbarWithCleanup(user);
    await screen.findByRole('link', { name: 'אסטרטגיות' });
    expect(screen.queryByRole('link', { name: 'משתמשים' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'הסכמות' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'פניות' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'יומן אבטחה' })).not.toBeInTheDocument();
  });
  it('keeps the links of an admin in the menu below the large width - six links do not fit a tablet - and a regular user’s two in the bar from the small one', async () => {
    const admin = createFakeAuthClient();
    admin.me.mockResolvedValue(
      sampleUser({ role: 'admin', emailVerified: true, twoFactorEnabled: true }),
    );
    const { unmount } = renderNavbarWithCleanup(admin);
    const adminLink = await screen.findByRole('link', { name: 'פניות' });
    expect(adminLink).toHaveClass('lg:inline');
    expect(adminLink).not.toHaveClass('sm:inline');
    expect(screen.getByRole('button', { name: 'תפריט' })).toHaveClass('lg:hidden');
    unmount();

    const user = createFakeAuthClient();
    user.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderNavbarWithCleanup(user);
    const userLink = await screen.findByRole('link', { name: 'אסטרטגיות' });
    expect(userLink).toHaveClass('sm:inline');
    expect(screen.getByRole('button', { name: 'תפריט' })).toHaveClass('sm:hidden');
  });

  it('turns a verified user’s name into the way to their account', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה', emailVerified: true }));
    renderNavbar(client);

    const link = await screen.findByRole('link', { name: 'החשבון של דנה' });

    expect(link).toHaveAttribute('href', '/account');
    expect(link).toHaveTextContent('דנה');
  });

  it('leaves an unverified user’s name as text: the account page is not theirs yet', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה', emailVerified: false }));
    renderNavbar(client);

    expect(await screen.findByText('דנה')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /החשבון של/ })).not.toBeInTheDocument();
  });

  describe('mobile menu', () => {
    const renderVerified = async (role: 'user' | 'admin' = 'user') => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ role, emailVerified: true }));
      renderApp(
        <Routes>
          <Route path="/" element={<Navbar />} />
          <Route
            path="/strategies"
            element={
              <>
                <Navbar />
                <p>strategies page</p>
              </>
            }
          />
        </Routes>,
        { route: '/', client },
      );
      return screen.findByRole('button', { name: 'תפריט' });
    };

    it('is closed until asked for, and says so', async () => {
      const button = await renderVerified();

      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).toHaveAttribute('aria-controls', 'mobile-menu');
      expect(document.getElementById('mobile-menu')).toBeNull();
    });

    it('lists every product link when opened, including strategies and bots', async () => {
      const button = await renderVerified();
      await userEvent.click(button);

      expect(button).toHaveAttribute('aria-expanded', 'true');
      const menu = document.getElementById('mobile-menu');
      expect(menu).not.toBeNull();
      const hrefs = within(menu as HTMLElement)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'));
      expect(hrefs).toEqual(['/strategies', '/bots', '/account']);
    });

    it('offers an admin the same links, with no separate admin area', async () => {
      const button = await renderVerified('admin');
      await userEvent.click(button);

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      expect(within(menu).queryByRole('link', { name: 'ניהול' })).not.toBeInTheDocument();
      expect(within(menu).getAllByRole('link')).toHaveLength(3);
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
      const button = await renderVerified();
      await userEvent.click(button);
      const menu = document.getElementById('mobile-menu') as HTMLElement;

      await userEvent.click(within(menu).getByRole('link', { name: 'אסטרטגיות' }));

      expect(await screen.findByText('strategies page')).toBeInTheDocument();
      expect(document.getElementById('mobile-menu')).toBeNull();
    });

    it('is not offered to a visitor or an unverified user', async () => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ emailVerified: false }));
      renderNavbar(client);

      await screen.findByText(sampleUser().displayName);
      expect(screen.queryByRole('button', { name: 'תפריט' })).not.toBeInTheDocument();
    });

    describe('dismissal and orientation', () => {
      // One route serves /p/1 and /p/2, so the Navbar instance (and its state) survives between them.
      const Stage = () => {
        const navigate = useNavigate();
        return (
          <>
            <Navbar />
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
        const client = createFakeAuthClient();
        client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
        renderApp(
          <Routes>
            <Route path="/p/:id" element={<Stage />} />
          </Routes>,
          { route: '/p/1', client },
        );
        const button = await screen.findByRole('button', { name: 'תפריט' });
        await userEvent.click(button);
        expect(document.getElementById('mobile-menu')).not.toBeNull();
        return button;
      };

      it('stays closed when going Back to the page it was opened on', async () => {
        await renderStage();

        // Keyboard activation: a click outside the bar would close the menu by itself and
        // make this test pass without exercising the navigation path.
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

      it('closes on Escape without pulling focus out of a field the user moved to', async () => {
        await renderStage();
        const field = screen.getByLabelText('field');
        field.focus();

        await userEvent.keyboard('{Escape}');

        expect(document.getElementById('mobile-menu')).toBeNull();
        expect(field).toHaveFocus();
      });

      it('marks the current page in the menu', async () => {
        const client = createFakeAuthClient();
        client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
        renderApp(
          <Routes>
            <Route path="/strategies" element={<Navbar />} />
          </Routes>,
          { route: '/strategies', client },
        );
        await userEvent.click(await screen.findByRole('button', { name: 'תפריט' }));

        const menu = document.getElementById('mobile-menu') as HTMLElement;
        expect(within(menu).getByRole('link', { name: 'אסטרטגיות' })).toHaveAttribute(
          'aria-current',
          'page',
        );
        expect(within(menu).getByRole('link', { name: 'בוטים' })).not.toHaveAttribute(
          'aria-current',
        );
      });
    });
  });
});
