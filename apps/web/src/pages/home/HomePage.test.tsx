import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import {
  HOME_FACTS,
  HOME_HEADINGS,
  HOME_LEAD,
  HOME_NOTICE,
  HOME_PENDING_NOTICE,
  HOME_STEPS,
} from '../../home/content.js';
import { LEGAL_PATHS } from '../../lib/legalPaths.js';
import { RISK } from '../../legal/risk.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { PRICE_WORDS, PROMISES } from '../../test/words.js';
import { HomePage } from './HomePage.js';

/** The pages a visitor may be sent to from the home page: every one of them is open to someone not signed in. */
const OPEN_TO_A_VISITOR = [
  '/register',
  '/login',
  '/help',
  '/contact',
  ...Object.values(LEGAL_PATHS),
];

const renderVisitor = async () => {
  const view = renderApp(<HomePage />);
  await screen.findByRole('heading', { level: 1, name: 'מסחר אוטומטי' });
  return view;
};

describe('HomePage - a visitor', () => {
  it('invites a visitor to register or sign in', async () => {
    await renderVisitor();

    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'הרשמה' })).toHaveAttribute('href', '/register');
    expect(main.getByRole('link', { name: 'התחברות' })).toHaveAttribute('href', '/login');
    // The title is set in an effect, a moment after the heading is in the page.
    await waitFor(() => expect(document.title).toBe('מסחר אוטומטי'));
  });

  it('says the service is being built, before anything else is promised', async () => {
    await renderVisitor();

    expect(HOME_NOTICE).not.toBeNull();
    const notice = within(screen.getByRole('main')).getByText(HOME_NOTICE ?? '');
    expect(notice).toBeVisible();

    // Above the lead, the buttons and the risk: a visitor reads it before anything invites them in.
    const lead = screen.getByText(HOME_LEAD);
    const register = screen.getByRole('link', { name: 'הרשמה' });
    const risk = screen.getByRole('region', { name: HOME_HEADINGS.risk });
    for (const later of [lead, register, risk]) {
      expect(notice.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('shows the risk disclosure’s own summary, linked to the whole text, between the way in and the explanation', async () => {
    await renderVisitor();

    const risk = screen.getByRole('region', { name: HOME_HEADINGS.risk });
    expect(within(risk).getByText(RISK.summary)).toBeVisible();
    expect(within(risk).getByRole('link', { name: 'לגילוי הסיכונים המלא' })).toHaveAttribute(
      'href',
      '/legal/risk',
    );

    // The order a reader meets it in: the buttons, then the risk, then how it works.
    const register = screen.getByRole('link', { name: 'הרשמה' });
    const how = screen.getByRole('heading', { level: 2, name: HOME_HEADINGS.how });
    expect(register.compareDocumentPosition(risk) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(risk.compareDocumentPosition(how) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('explains how it works in exactly three numbered steps', async () => {
    await renderVisitor();

    const how = screen.getByRole('region', { name: HOME_HEADINGS.how });
    const steps = within(within(how).getByRole('list')).getAllByRole('listitem');
    expect(steps).toHaveLength(3);
    HOME_STEPS.forEach((source, index) => {
      const step = steps[index];
      if (step === undefined) throw new Error(`no step ${index + 1}`);
      expect(within(step).getByText(String(index + 1))).toBeVisible();
      expect(within(step).getByRole('heading', { level: 3, name: source.title })).toBeVisible();
      expect(within(step).getByText(source.text)).toBeVisible();
    });
  });

  it('lists what a person should know: the money, stopping, advice and the lack of a promise', async () => {
    await renderVisitor();

    const facts = screen.getByRole('region', { name: HOME_HEADINGS.facts });
    const items = within(within(facts).getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(HOME_FACTS.length);
    for (const fact of HOME_FACTS) {
      expect(within(facts).getByRole('heading', { level: 3, name: fact.title })).toBeVisible();
      expect(within(facts).getByText(fact.text)).toBeVisible();
    }
  });

  it('points whoever cannot get in, or has a question, to the help page and to writing to the operator', async () => {
    await renderVisitor();

    const help = screen.getByRole('region', { name: HOME_HEADINGS.help });
    expect(within(help).getByRole('link', { name: 'לשאלות ותשובות' })).toHaveAttribute(
      'href',
      '/help',
    );
    expect(within(help).getByRole('link', { name: 'לכתוב לנו' })).toHaveAttribute(
      'href',
      '/contact',
    );
  });

  it('links only to pages a visitor can open, and not once to a page behind the sign-in', async () => {
    await renderVisitor();

    const hrefs = within(screen.getByRole('main'))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(OPEN_TO_A_VISITOR, String(href)).toContain(href);
  });

  it('has one h1 and four h2 sections, each labelled by its heading', async () => {
    await renderVisitor();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      HOME_HEADINGS.risk,
      HOME_HEADINGS.how,
      HOME_HEADINGS.facts,
      HOME_HEADINGS.help,
    ]);
    for (const name of headings) {
      expect(screen.getByRole('region', { name: name ?? '' })).toBeInTheDocument();
    }
  });

  it('promises nothing and names no price anywhere on the page, wherever the words come from', async () => {
    await renderVisitor();

    const text = screen.getByRole('main').textContent;
    expect(text).not.toMatch(PROMISES);
    expect(text).not.toMatch(PRICE_WORDS);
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

  it('shows a verified user that the account is ready, with working links and the same notice', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true }));

    renderApp(<HomePage />, { client });

    expect(await screen.findByText(/החשבון מוכן/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'לאימות' })).not.toBeInTheDocument();

    const main = within(screen.getByRole('main'));
    expect(main.getByText(HOME_NOTICE ?? '')).toBeVisible();
    expect(main.getByRole('link', { name: 'לאסטרטגיות' })).toHaveAttribute('href', '/strategies');
    expect(main.getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute('href', '/bots');
    expect(main.queryByRole('link', { name: 'חשבונות בורסה' })).not.toBeInTheDocument();
    // The visitor's explanation is not repeated to someone who is already in.
    expect(main.queryByText(RISK.summary)).not.toBeInTheDocument();
    expect(main.queryByRole('link', { name: 'הרשמה' })).not.toBeInTheDocument();
  });

  it('asks a person whose documents changed to accept them, and leaves the bots open but not the strategies', async () => {
    const client = createFakeAuthClient();
    client.me.mockResolvedValue(sampleUser({ emailVerified: true, legalPending: ['terms'] }));

    renderApp(<HomePage />, { client });

    const main = within(await screen.findByRole('main'));
    expect(main.getByText(HOME_NOTICE ?? '')).toBeVisible();
    expect(main.getByText(HOME_PENDING_NOTICE)).toBeVisible();
    expect(await main.findByRole('link', { name: 'לאישור המסמכים' })).toHaveAttribute(
      'href',
      '/legal/accept',
    );
    expect(main.getByRole('link', { name: 'הבוטים שלי' })).toHaveAttribute('href', '/bots');
    expect(main.queryByRole('link', { name: 'לאסטרטגיות' })).not.toBeInTheDocument();
    expect(main.queryByText(/החשבון מוכן/)).not.toBeInTheDocument();
  });
});
