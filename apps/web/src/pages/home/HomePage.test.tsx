import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { HOME_NOTICE, HOME_PENDING_NOTICE } from '../../home/content.js';
import { HOME_EMPTY_LINE } from '../../home/panelContent.js';
import { botOf, realMoney } from '../../test/everyBot.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { createFakeBotsClient } from '../../test/fakeBotsClient.js';
import { renderApp } from '../../test/render.js';
import { expectServiceNotice } from '../../test/serviceNotice.js';
import { HomePage } from './HomePage.js';

// Which page a person gets. The visitor's page is tested in `visitor/VisitorHome.test.tsx` and the control panel in
// `panel/ControlPanel.test.tsx`; here only the choice between them, and the screens on the way.

describe('HomePage - a visitor', () => {
  it('shows a visitor the welcome: the site’s name, the way in (in the bar) and the notice', async () => {
    renderApp(<HomePage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'מסחר אוטומטי' })).toBeVisible();
    // The way in is in the visitor's own bar, which floats at the top of the page (docs/design/home.md, "The opening of 2026-12-10").
    const bar = within(screen.getByRole('banner'));
    expect(bar.getByRole('link', { name: 'הרשמה' })).toHaveAttribute('href', '/register');
    expect(bar.getByRole('link', { name: 'התחברות' })).toHaveAttribute('href', '/login');
    expectServiceNotice(HOME_NOTICE, within(screen.getByRole('main')));
    // The title is set in an effect, a moment after the heading is in the page.
    await waitFor(() => expect(document.title).toBe('מסחר אוטומטי'));
  });
});

describe('HomePage - a signed-in person', () => {
  it('shows the same loading screen as the guards while it is still asking who is signed in, and the page only after', async () => {
    const client = createFakeAuthClient();
    client.me.mockReturnValue(new Promise(() => undefined));

    renderApp(<HomePage />, { client });

    // The status region is there at once; its card, with the word, comes after 400 ms so that a quick check shows no screen.
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText('טוען', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });

  it('sends a signed-in but unverified user to finish verification', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה', emailVerified: false }));

    renderApp(
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/verify-email" element={<p>verify email page</p>} />
      </Routes>,
      { client },
    );

    expect(await screen.findByText('verify email page')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'שלום, דנה' })).not.toBeInTheDocument();
  });

  it('shows a verified user the control panel with their own bots, and not the visitor’s explanation', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ displayName: 'דנה', emailVerified: true }));
    const botsClient = createFakeBotsClient();
    botsClient.listConnections.mockResolvedValue(realMoney([botOf('active', 'active', true)]));

    renderApp(<HomePage />, { client, botsClient });

    expect(await screen.findByRole('heading', { level: 1, name: 'שלום, דנה' })).toBeVisible();
    const main = within(screen.getByRole('main'));
    expect(
      await main.findByRole('heading', { level: 3, name: 'BTC 1D · אסטרטגיה 1' }),
    ).toBeVisible();
    expectServiceNotice(HOME_NOTICE, main);
    expect(main.queryByRole('link', { name: 'הרשמה' })).not.toBeInTheDocument();
    expect(main.queryByRole('heading', { name: 'איך זה עובד' })).not.toBeInTheDocument();
    expect(botsClient.listConnections).toHaveBeenCalledTimes(1);
  });

  it('asks a person whose documents changed to accept them, and leaves the bots open but not the strategies', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['terms'] }));

    renderApp(<HomePage />, { client });

    const main = within(await screen.findByRole('main'));
    expect(await main.findByText(HOME_PENDING_NOTICE)).toBeVisible();
    expect(main.getByRole('link', { name: 'לאישור המסמכים' })).toHaveAttribute(
      'href',
      '/legal/accept',
    );
    expect(await main.findByText(HOME_EMPTY_LINE)).toBeVisible();
    expect(main.queryByRole('link', { name: 'התחברות לאסטרטגיה' })).not.toBeInTheDocument();
  });
});
