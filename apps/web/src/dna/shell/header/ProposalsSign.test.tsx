import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createFakeAuthClient, sampleUser } from '../../../test/fakeAuthClient.js';
import { createFakeProposalsClient, sampleProposal } from '../../../test/fakeProposalsClient.js';
import { createFakeThreadsClient } from '../../../test/fakeThreadsClient.js';
import { renderApp } from '../../../test/render.js';
import { SiteHeader } from './SiteHeader.js';

// The number of proposals that wait, on the link "בוטים" (docs/design/data-pages.md, rule 27 and 23): the number alone and words for a
// screen reader, a badge on the menu button on a narrow screen that adds it to the conversations' number, never a live region.

const renderBar = ({
  waiting = 0,
  newAnswers = 0,
  user = sampleUser({ emailVerified: true }),
}: {
  waiting?: number;
  newAnswers?: number;
  user?: ReturnType<typeof sampleUser>;
} = {}) => {
  const client = createFakeAuthClient();
  client.me.mockResolvedValue(user);
  const proposalsClient = createFakeProposalsClient();
  proposalsClient.listWaiting.mockResolvedValue(
    Array.from({ length: waiting }, (_, index) =>
      sampleProposal({ id: `p${String(index)}`, connectionId: `c${String(index)}` }),
    ),
  );
  const threadsClient = createFakeThreadsClient({ newCount: () => Promise.resolve(newAnswers) });
  renderApp(
    <Routes>
      <Route path="/" element={<SiteHeader />} />
    </Routes>,
    { client, proposalsClient, threadsClient },
  );
  return proposalsClient;
};

describe('the number of proposals on "בוטים"', () => {
  it('is the number alone, with words for a screen reader and the digit hidden from it, so it is said once', async () => {
    renderBar({ waiting: 1 });

    const link = await screen.findByRole('link', { name: 'בוטים הצעה אחת ממתינה לאישורכם' });
    expect(link).toHaveAttribute('href', '/bots');
    const digit = within(link).getByText('1');
    expect(digit.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(within(link).getByText('הצעה אחת ממתינה לאישורכם')).toHaveClass('sr-only');
    expect(link.querySelector('svg')).toBeNull();
  });

  it('says how many when there are several', async () => {
    renderBar({ waiting: 3 });

    expect(
      await screen.findByRole('link', { name: 'בוטים 3 הצעות ממתינות לאישורכם' }),
    ).toBeInTheDocument();
  });

  it('shows nothing when nothing waits: the link is only its name', async () => {
    const proposalsClient = renderBar();

    const link = await screen.findByRole('link', { name: 'בוטים' });
    await waitFor(() => expect(proposalsClient.listWaiting).toHaveBeenCalled());
    expect(link).toHaveTextContent(/^בוטים$/);
  });

  it('is not on the conversations’ link, and theirs is not on this one', async () => {
    renderBar({ waiting: 2, newAnswers: 1 });

    expect(
      await screen.findByRole('link', { name: 'בוטים 2 הצעות ממתינות לאישורכם' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'הפניות שלי פנייה אחת עם תשובה חדשה' }),
    ).toBeInTheDocument();
  });

  it('is on the operator’s bar too, beside the number of the conversations that wait for the support', async () => {
    renderBar({
      waiting: 1,
      user: sampleUser({ emailVerified: true, role: 'admin', twoFactorEnabled: true }),
    });

    expect(
      await screen.findByRole('link', { name: 'בוטים הצעה אחת ממתינה לאישורכם' }),
    ).toBeInTheDocument();
  });

  it('is not a live region: it is read when a page loads and never announced', async () => {
    renderBar({ waiting: 2 });

    const link = await screen.findByRole('link', { name: /2 הצעות ממתינות לאישורכם/ });
    const bar = link.closest('nav') as HTMLElement;
    expect(bar.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });

  it('is not shown to an account that has not verified its address: it has no "בוטים"', async () => {
    renderBar({ waiting: 2, user: sampleUser({ emailVerified: false }) });

    await screen.findByRole('link', { name: 'הפניות שלי' });
    expect(screen.queryByRole('link', { name: /בוטים/ })).not.toBeInTheDocument();
  });

  describe('on the button of the menu of a narrow screen', () => {
    it('adds to the number of the conversations, and the name of the button says both in words', async () => {
      renderBar({ waiting: 2, newAnswers: 1 });

      const button = await screen.findByRole('button', {
        name: 'תפריט, פנייה אחת עם תשובה חדשה, 2 הצעות ממתינות לאישורכם',
      });
      expect(within(button).getByText('3')).toBeInTheDocument();
    });

    it('says the proposals alone when no conversation has a new answer', async () => {
      renderBar({ waiting: 1 });

      const button = await screen.findByRole('button', {
        name: 'תפריט, הצעה אחת ממתינה לאישורכם',
      });
      expect(within(button).getByText('1')).toBeInTheDocument();
    });

    it('has no number and the plain name when nothing waits', async () => {
      const proposalsClient = renderBar();

      const button = await screen.findByRole('button', { name: 'תפריט' });
      await waitFor(() => expect(proposalsClient.listWaiting).toHaveBeenCalled());
      expect(button).toHaveTextContent('');
    });

    it('carries the sign on the "בוטים" row of the open menu too', async () => {
      renderBar({ waiting: 1 });
      await userEvent.click(await screen.findByRole('button', { name: /^תפריט/ }));

      const menu = document.getElementById('mobile-menu') as HTMLElement;
      expect(
        within(menu).getByRole('link', { name: 'בוטים הצעה אחת ממתינה לאישורכם' }),
      ).toBeInTheDocument();
    });
  });
});
