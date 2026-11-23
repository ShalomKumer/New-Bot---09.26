import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../api/authClient.js';
import { createFakeAdminMessagesClient } from '../../../test/fakeAdminMessagesClient.js';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { createFakeThreadsClient } from '../../../test/fakeThreadsClient.js';
import { renderApp } from '../../../test/render.js';
import { SiteHeader } from './SiteHeader.js';

// The number in the bar (docs/design/support-thread.md, rule 23): the number alone, with no icon (the user, 2026-11-23), hidden from a
// screen reader and the words read in its place, a badge on the menu button on a narrow screen, read when a page loads and never announced.

const clientOf = (overrides: Parameters<typeof sampleUser>[0]) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(sampleUser(overrides));
  return client;
};

const GoElsewhere = () => {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate('/elsewhere')}>
      go
    </button>
  );
};

const renderBar = (options: Parameters<typeof renderApp>[1] & { readonly route?: string }) =>
  renderApp(
    <Routes>
      <Route
        path="/"
        element={
          <>
            <SiteHeader />
            <GoElsewhere />
          </>
        }
      />
      <Route path="/elsewhere" element={<SiteHeader />} />
    </Routes>,
    { route: '/', ...options },
  );

const verified = (overrides: Parameters<typeof sampleUser>[0] = {}) =>
  clientOf({ emailVerified: true, ...overrides });

describe('the number in the bar', () => {
  describe('is the number alone, with no bell or any other icon', () => {
    it('on the link of a person: "הפניות שלי"', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(1) }),
      });

      const link = await screen.findByRole('link', { name: 'הפניות שלי פנייה אחת עם תשובה חדשה' });

      expect(within(link).getByText('1')).toBeInTheDocument();
      expect(link.querySelector('svg')).toBeNull();
    });

    it('on the link of the operator: "פניות"', async () => {
      renderBar({
        client: verified({ role: 'admin', twoFactorEnabled: true }),
        adminMessagesClient: createFakeAdminMessagesClient({
          waitingCount: () => Promise.resolve(1),
        }),
      });

      const link = await screen.findByRole('link', {
        name: 'פניות פנייה אחת ממתינה לתשובה שלכם',
      });

      expect(within(link).getByText('1')).toBeInTheDocument();
      expect(link.querySelector('svg')).toBeNull();
    });
  });

  describe('for a person', () => {
    it('says one conversation in words and hides the digit from a screen reader, so it is said once', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(1) }),
      });

      const link = await screen.findByRole('link', { name: 'הפניות שלי פנייה אחת עם תשובה חדשה' });
      expect(link).toHaveAttribute('href', '/messages');
      const digit = within(link).getByText('1');
      expect(digit.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(within(link).getByText('פנייה אחת עם תשובה חדשה')).toHaveClass('sr-only');
    });

    it('says how many when there are several', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(3) }),
      });

      expect(
        await screen.findByRole('link', { name: 'הפניות שלי 3 פניות עם תשובה חדשה' }),
      ).toBeInTheDocument();
    });

    it('shows nothing when nothing is new: the link is only its name', async () => {
      const threadsClient = createFakeThreadsClient();
      renderBar({ client: verified(), threadsClient });

      const link = await screen.findByRole('link', { name: 'הפניות שלי' });
      await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalled());
      expect(link.querySelector('svg')).toBeNull();
      expect(link).toHaveTextContent(/^הפניות שלי$/);
    });

    it('shows "99+" for a large number, and says the real one in the words', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(140) }),
      });

      const link = await screen.findByRole('link', {
        name: 'הפניות שלי 140 פניות עם תשובה חדשה',
      });
      expect(within(link).getByText('99+')).toBeInTheDocument();
      expect(within(link).queryByText('140', { selector: 'bdi' })).not.toBeInTheDocument();
    });

    it('is not a live region: a number that changes is never announced', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(2) }),
      });

      const link = await screen.findByRole('link', { name: /2 פניות עם תשובה חדשה/ });
      const bar = link.closest('nav') as HTMLElement;
      expect(bar.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    });

    it('asks for the person’s own count, and never for the operator’s', async () => {
      const threadsClient = createFakeThreadsClient();
      const adminMessagesClient = createFakeAdminMessagesClient();
      renderBar({ client: verified(), threadsClient, adminMessagesClient });

      await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalled());
      expect(adminMessagesClient.waitingCount).not.toHaveBeenCalled();
    });

    it('also asks for an account that has not verified its address: its conversations are open to it', async () => {
      const threadsClient = createFakeThreadsClient({ newCount: () => Promise.resolve(1) });
      renderBar({ client: clientOf({ emailVerified: false }), threadsClient });

      expect(
        await screen.findByRole('link', { name: 'הפניות שלי פנייה אחת עם תשובה חדשה' }),
      ).toBeInTheDocument();
    });

    it('asks again for every page that loads', async () => {
      const threadsClient = createFakeThreadsClient();
      renderBar({ client: verified(), threadsClient });
      await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalledTimes(1));

      await userEvent.click(screen.getByRole('button', { name: 'go' }));

      await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalledTimes(2));
    });

    it('hides the sign and says nothing when the count cannot be read', async () => {
      const threadsClient = createFakeThreadsClient({
        newCount: () => Promise.reject(new ApiError(429, 'TOO_MANY_REQUESTS', 'x')),
      });
      renderBar({ client: verified(), threadsClient });

      const link = await screen.findByRole('link', { name: 'הפניות שלי' });
      await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalled());
      expect(link).toHaveTextContent(/^הפניות שלי$/);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not take a number that is not a count for one', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(-1) }),
      });

      const link = await screen.findByRole('link', { name: 'הפניות שלי' });
      expect(link).toHaveTextContent(/^הפניות שלי$/);
    });
  });

  describe('for the operator', () => {
    const admin = () => verified({ role: 'admin', twoFactorEnabled: true });

    it('is on the inbox’s link, and says the conversations wait for the support', async () => {
      renderBar({
        client: admin(),
        adminMessagesClient: createFakeAdminMessagesClient({
          waitingCount: () => Promise.resolve(2),
        }),
      });

      const link = await screen.findByRole('link', {
        name: 'פניות 2 פניות ממתינות לתשובה שלכם',
      });
      expect(link).toHaveAttribute('href', '/admin/messages');
      expect(within(link).getByText('2').closest('[aria-hidden="true"]')).not.toBeNull();
    });

    it('says one in words', async () => {
      renderBar({
        client: admin(),
        adminMessagesClient: createFakeAdminMessagesClient({
          waitingCount: () => Promise.resolve(1),
        }),
      });

      expect(
        await screen.findByRole('link', { name: 'פניות פנייה אחת ממתינה לתשובה שלכם' }),
      ).toBeInTheDocument();
    });

    it('asks for the waiting count, never the person’s own', async () => {
      const threadsClient = createFakeThreadsClient();
      const adminMessagesClient = createFakeAdminMessagesClient();
      renderBar({ client: admin(), threadsClient, adminMessagesClient });

      await waitFor(() => expect(adminMessagesClient.waitingCount).toHaveBeenCalled());
      expect(threadsClient.newCount).not.toHaveBeenCalled();
    });

    it('asks for the person’s own count when the admin has no two-factor: the operator’s routes are closed to them', async () => {
      const threadsClient = createFakeThreadsClient();
      const adminMessagesClient = createFakeAdminMessagesClient();
      renderBar({ client: verified({ role: 'admin' }), threadsClient, adminMessagesClient });

      await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalled());
      expect(adminMessagesClient.waitingCount).not.toHaveBeenCalled();
    });
  });

  describe('for a visitor', () => {
    it('asks nothing', async () => {
      const threadsClient = createFakeThreadsClient();
      const adminMessagesClient = createFakeAdminMessagesClient();
      const client = createFakeAuthClient();
      renderBar({ client, threadsClient, adminMessagesClient });

      await waitFor(() => expect(client.me).toHaveBeenCalled());
      await screen.findByRole('button', { name: 'מצב כהה' });
      expect(threadsClient.newCount).not.toHaveBeenCalled();
      expect(adminMessagesClient.waitingCount).not.toHaveBeenCalled();
    });
  });

  describe('on the menu button of a narrow screen', () => {
    it('is a badge for the eye, and the button’s own name carries the words, so it is read once', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(2) }),
      });

      const button = await screen.findByRole('button', {
        name: 'תפריט, 2 פניות עם תשובה חדשה',
      });
      const badge = button.querySelector('[aria-hidden="true"]:not(svg)') as HTMLElement;
      expect(badge).toHaveTextContent('2');
      expect(button).toHaveClass('relative');
    });

    it('is only "תפריט" when nothing is new', async () => {
      const threadsClient = createFakeThreadsClient();
      renderBar({ client: verified(), threadsClient });

      const button = await screen.findByRole('button', { name: 'תפריט' });
      await waitFor(() => expect(threadsClient.newCount).toHaveBeenCalled());
      expect(button.querySelector('[aria-hidden="true"]:not(svg)')).toBeNull();
    });

    it('carries the words again on the row of the open menu', async () => {
      renderBar({
        client: verified(),
        threadsClient: createFakeThreadsClient({ newCount: () => Promise.resolve(1) }),
      });

      await userEvent.click(
        await screen.findByRole('button', { name: 'תפריט, פנייה אחת עם תשובה חדשה' }),
      );

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      expect(
        within(menu).getByRole('link', { name: 'הפניות שלי פנייה אחת עם תשובה חדשה' }),
      ).toBeInTheDocument();
    });
  });
});
