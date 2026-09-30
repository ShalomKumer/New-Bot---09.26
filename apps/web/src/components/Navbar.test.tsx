import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { NetworkError } from '../api/authClient.js';
import { createFakeAuthClient, sampleUser } from '../test/fakeAuthClient.js';
import { renderApp } from '../test/render.js';
import { Navbar } from './Navbar.js';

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

  it('still leaves when the API cannot be reached', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser());
    client.logout.mockRejectedValue(new NetworkError());
    renderNavbar(client);

    await userEvent.click(await screen.findByRole('button', { name: 'התנתקות' }));

    expect(await screen.findByText('home page')).toBeInTheDocument();
  });

  it('hides product links from a visitor and from an unverified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: false }));
    renderNavbar(client);

    await screen.findByText(sampleUser().displayName);
    expect(screen.queryByRole('link', { name: 'חשבונות בורסה' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'החיבורים שלי' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'בוטים' })).not.toBeInTheDocument();
  });

  it('shows product links to a verified user', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));
    renderNavbar(client);

    expect(await screen.findByRole('link', { name: 'חשבונות בורסה' })).toHaveAttribute(
      'href',
      '/exchange-accounts',
    );
    expect(screen.getByRole('link', { name: 'החיבורים שלי' })).toHaveAttribute(
      'href',
      '/connections',
    );
    expect(screen.getByRole('link', { name: 'בוטים' })).toHaveAttribute('href', '/bots');
    expect(screen.queryByRole('link', { name: 'ניהול' })).not.toBeInTheDocument();
  });

  it('shows the admin link only to a verified admin', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ role: 'admin', emailVerified: true }));
    renderNavbar(client);

    expect(await screen.findByRole('link', { name: 'ניהול' })).toHaveAttribute(
      'href',
      '/admin/bots',
    );
  });
  describe('mobile menu', () => {
    const renderVerified = async (role: 'user' | 'admin' = 'user') => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ role, emailVerified: true }));
      renderApp(
        <Routes>
          <Route path="/" element={<Navbar />} />
          <Route
            path="/connections"
            element={
              <>
                <Navbar />
                <p>connections page</p>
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

    it('lists every product link when opened, including the connections page', async () => {
      const button = await renderVerified();
      await userEvent.click(button);

      expect(button).toHaveAttribute('aria-expanded', 'true');
      const menu = document.getElementById('mobile-menu');
      expect(menu).not.toBeNull();
      const hrefs = within(menu as HTMLElement)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'));
      expect(hrefs).toEqual(['/bots', '/connections', '/exchange-accounts']);
    });

    it('adds the admin area only for an admin', async () => {
      const button = await renderVerified('admin');
      await userEvent.click(button);

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      expect(within(menu).getByRole('link', { name: 'ניהול' })).toHaveAttribute(
        'href',
        '/admin/bots',
      );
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

      await userEvent.click(within(menu).getByRole('link', { name: 'החיבורים שלי' }));

      expect(await screen.findByText('connections page')).toBeInTheDocument();
      expect(document.getElementById('mobile-menu')).toBeNull();
    });

    it('is not offered to a visitor or an unverified user', async () => {
      const client = createFakeAuthClient();
      client.me.mockResolvedValue(sampleUser({ emailVerified: false }));
      renderNavbar(client);

      await screen.findByText(sampleUser().displayName);
      expect(screen.queryByRole('button', { name: 'תפריט' })).not.toBeInTheDocument();
    });
  });
});
