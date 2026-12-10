import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  HOME_FACTS,
  HOME_HEADINGS,
  HOME_LEAD,
  HOME_NOTICE,
  HOME_STEPS,
} from '../../../home/content.js';
import { RISK } from '../../../legal/risk.js';
import { LEGAL_PATHS } from '../../../lib/legalPaths.js';
import { renderApp } from '../../../test/render.js';
import { expectServiceNotice } from '../../../test/serviceNotice.js';
import { PRICE_WORDS, PROMISES } from '../../../test/words.js';
import { VisitorHome } from './VisitorHome.js';

/** The pages a visitor may be sent to from the home page: every one of them is open to someone not signed in. */
const OPEN_TO_A_VISITOR = [
  '/register',
  '/login',
  '/help',
  '/contact',
  ...Object.values(LEGAL_PATHS),
];

const renderVisitor = async () => {
  const view = renderApp(<VisitorHome />);
  await screen.findByRole('heading', { level: 1, name: 'מסחר אוטומטי' });
  return view;
};

/** The lead sentence: one paragraph, though a word of it sits in a span of its own (see `LeadSentence`). */
const lead = () =>
  screen.getByText(
    (_content, element) => element?.tagName === 'P' && element.textContent === HOME_LEAD,
  );

describe('VisitorHome (docs/design/home.md, round 1: "שער" with the taped step cards)', () => {
  it('invites a visitor to register or sign in, with one orange button', async () => {
    await renderVisitor();

    const main = within(screen.getByRole('main'));
    const register = main.getByRole('link', { name: 'הרשמה' });
    expect(register).toHaveAttribute('href', '/register');
    expect(main.getByRole('link', { name: 'התחברות' })).toHaveAttribute('href', '/login');
    // One filled button on the screen (rule 9 of docs/design.md): the way in is the orange one, the other is an outline.
    expect(register).toHaveClass('bg-cta');
    expect(main.getByRole('link', { name: 'התחברות' })).not.toHaveClass('bg-cta');
    // The title is set in an effect, a moment after the heading is in the page.
    await waitFor(() => expect(document.title).toBe('מסחר אוטומטי'));
  });

  it('puts the site’s name in the one h1, in the card with Or over it', async () => {
    await renderVisitor();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const heading = screen.getByRole('heading', { level: 1, name: 'מסחר אוטומטי' });
    expect(heading).toHaveClass('font-display', 'text-display');
    expect(document.querySelectorAll('[data-or="peek"]')).toHaveLength(1);
    // The sentence and the way in are in the same card as the name.
    const card = heading.parentElement as HTMLElement;
    expect(within(card).getByRole('link', { name: 'הרשמה' })).toBeInTheDocument();
    expect(card.textContent).toContain(HOME_LEAD);
  });

  it('shows the service notice only while its switch holds a text, and then above everything that invites a visitor in', async () => {
    await renderVisitor();

    expectServiceNotice(HOME_NOTICE, within(screen.getByRole('main')));
    if (HOME_NOTICE === null) return;

    // Above the lead and the buttons: a visitor reads it before anything invites them in.
    const notice = screen.getByText(HOME_NOTICE);
    const register = screen.getByRole('link', { name: 'הרשמה' });
    for (const later of [lead(), register]) {
      expect(notice.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('keeps "בתת-החשבון" whole: it never breaks at its hyphen, and the words of the lead are the content’s own', async () => {
    await renderVisitor();

    const sentence = lead();
    const whole = within(sentence).getByText('בתת-החשבון');
    expect(whole).toHaveClass('whitespace-nowrap');
    expect(sentence.textContent).toBe(HOME_LEAD);
  });

  it('shows the risk disclosure’s own summary in a straight serious note, linked to the whole text, between the way in and the explanation', async () => {
    await renderVisitor();

    const risk = screen.getByRole('region', { name: HOME_HEADINGS.risk });
    expect(within(risk).getByText(RISK.summary)).toBeVisible();
    const link = within(risk).getByRole('link', { name: 'לגילוי הסיכונים המלא' });
    expect(link).toHaveAttribute('href', '/legal/risk');
    // The target is at least 44 px (rule 8 of docs/design.md).
    expect(link).toHaveClass('min-h-11');
    // The serious zone: a note with a warning icon and no character, no sticker, no tilt, no tape.
    const note = within(risk).getByRole('note');
    expect(note.className).not.toMatch(/rotate|before:/);

    // The order a reader meets it in: the buttons, then the risk, then how it works.
    const register = screen.getByRole('link', { name: 'הרשמה' });
    const how = screen.getByRole('heading', { level: 2, name: HOME_HEADINGS.how });
    expect(register.compareDocumentPosition(risk) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(risk.compareDocumentPosition(how) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('explains how it works in exactly three numbered steps, on taped cards that lean a little', async () => {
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
      // The one place on this page where the DNA allows a sticker (marketing and onboarding): it leans, at most 1.2 degrees (the
      // tape's own turn and the straightening on hover are other classes).
      const card = step.firstElementChild as HTMLElement;
      const leans = card.className
        .split(/\s+/)
        .filter((name) => /^-?rotate-\[[\d.]+deg\]$/.test(name));
      expect(leans).toHaveLength(1);
      expect(
        Math.abs(Number.parseFloat(leans[0]?.match(/[\d.]+/)?.[0] ?? 'NaN')),
      ).toBeLessThanOrEqual(1.2);
    });
  });

  it('lists what a person should know in straight cards: the money, stopping, advice and the lack of a promise', async () => {
    await renderVisitor();

    const facts = screen.getByRole('region', { name: HOME_HEADINGS.facts });
    const items = within(within(facts).getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(HOME_FACTS.length);
    for (const item of items) {
      // What speaks of money and loss is never tilted and never taped (docs/design.md, rule 1).
      expect(item.className).not.toMatch(/rotate|before:/);
      expect(item.querySelector('[class*="rotate"], [class*="before:"]')).toBeNull();
    }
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

  it('has one h1 and four h2 sections, each labelled by its heading, and every list says it is a list', async () => {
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
    for (const list of document.querySelectorAll('ul, ol')) {
      expect(list).toHaveAttribute('role', 'list');
    }
  });

  it('promises nothing and names no price anywhere on the page, wherever the words come from', async () => {
    await renderVisitor();

    const text = screen.getByRole('main').textContent;
    expect(text).not.toMatch(PROMISES);
    expect(text).not.toMatch(PRICE_WORDS);
  });
});
