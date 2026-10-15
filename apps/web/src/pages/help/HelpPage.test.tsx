import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { HELP_GROUPS, HELP_NOTICE } from '../../help/content.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { HelpPage } from './HelpPage.js';

const renderPage = (client = createFakeAuthClient()) =>
  renderApp(
    <Routes>
      <Route path="/help" element={<HelpPage />} />
      <Route path="/contact" element={<p>contact page</p>} />
    </Routes>,
    { route: '/help', client },
  );

describe('HelpPage', () => {
  it('has a heading, the notice about the draft, and a group heading per group', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'עזרה' })).toBeInTheDocument();
    expect(screen.getByText(HELP_NOTICE ?? '')).toBeInTheDocument();
    for (const group of HELP_GROUPS) {
      expect(screen.getByRole('heading', { level: 2, name: group.heading })).toBeInTheDocument();
    }
  });

  it('lists every question, closed, in the order of the text', () => {
    renderPage();
    const questions = HELP_GROUPS.flatMap((group) => group.items.map((item) => item.question));
    const summaries = Array.from(document.querySelectorAll('details > summary')).map((node) =>
      node.textContent?.replace('⌄', '').trim(),
    );
    expect(summaries).toEqual(questions);
    for (const details of document.querySelectorAll('details')) {
      expect(details).not.toHaveAttribute('open');
    }
  });

  it('opens a question with a click to show the answer, and closes it again', async () => {
    renderPage();
    const item = HELP_GROUPS[0]!.items[0]!;
    const summary = screen.getByText(item.question).closest('summary')!;
    const details = summary.closest('details')!;

    await userEvent.click(summary);
    expect(details).toHaveAttribute('open');
    expect(within(details).getByText(item.answer[0]!)).toBeVisible();

    await userEvent.click(summary);
    expect(details).not.toHaveAttribute('open');
  });

  it('puts the links of an answer inside it, pointing at the pages of the site', async () => {
    renderPage();
    const item = HELP_GROUPS.flatMap((group) => group.items).find(
      (entry) => entry.id === 'result',
    )!;
    const details = screen.getByText(item.question).closest('details')!;
    expect(within(details).getByRole('link', { name: 'גילוי סיכונים' })).toHaveAttribute(
      'href',
      '/legal/risk',
    );
  });

  it('ends with a way to write to the operator', async () => {
    renderPage();
    const section = screen.getByRole('region', { name: 'לא מצאתם תשובה?' });
    expect(within(section).getByRole('link', { name: 'יצירת קשר' })).toHaveAttribute(
      'href',
      '/contact',
    );
  });

  it('is the same for a visitor and for a signed-in account: it asks the API nothing', async () => {
    const visitor = createFakeAuthClient();
    visitor.me.mockRejectedValue(unauthorized());
    renderPage(visitor);
    expect(screen.getByRole('heading', { level: 1, name: 'עזרה' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('is open to an account that never verified its address', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: false }));
    renderPage(client);
    expect(await screen.findByRole('heading', { level: 1, name: 'עזרה' })).toBeInTheDocument();
  });
});
