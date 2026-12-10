import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  HOME_BAR_SECTIONS,
  HOME_FACTS,
  HOME_HEADINGS,
  HOME_LEAD,
  HOME_NOTICE,
  HOME_SECTION_IDS,
  HOME_STEPS,
} from '../../../home/content.js';
import { LEGAL_PATHS } from '../../../lib/legalPaths.js';
import { renderApp } from '../../../test/render.js';
import { expectServiceNotice } from '../../../test/serviceNotice.js';
import { PRICE_WORDS, PROMISES } from '../../../test/words.js';
import { VisitorHome } from './VisitorHome.js';

/** The pages a visitor may be sent to from the home page: every one of them is open to someone not signed in. */
const OPEN_TO_A_VISITOR = [
  '/register',
  '/login',
  '/forgot-password',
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

describe('VisitorHome (docs/design/home.md, "The opening of 2026-12-10")', () => {
  it('invites a visitor to register or sign in from the bar, with one orange button on the whole page', async () => {
    await renderVisitor();

    const bar = within(screen.getByRole('banner'));
    const register = bar.getByRole('link', { name: 'הרשמה' });
    expect(register).toHaveAttribute('href', '/register');
    expect(bar.getByRole('link', { name: 'התחברות' })).toHaveAttribute('href', '/login');
    // One filled button on the screen (rule 9 of docs/design.md): the bar's registration. The opening has none of its own.
    expect(register).toHaveClass('bg-cta');
    expect(document.querySelectorAll('.bg-cta')).toHaveLength(1);
    const main = within(screen.getByRole('main'));
    expect(main.queryByRole('link', { name: 'הרשמה' })).not.toBeInTheDocument();
    expect(main.queryByRole('link', { name: 'התחברות' })).not.toBeInTheDocument();
    // The title is set in an effect, a moment after the heading is in the page.
    await waitFor(() => expect(document.title).toBe('מסחר אוטומטי'));
  });

  it('puts the site’s name in the one h1, in the big size, with the sentence under it and no card round them', async () => {
    await renderVisitor();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const heading = screen.getByRole('heading', { level: 1, name: 'מסחר אוטומטי' });
    expect(heading).toHaveClass('font-display', 'text-hero-sm', 'min-[720px]:text-hero');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading.closest('[class*="rounded-card"]')).toBeNull();
    expect(heading.parentElement).toContainElement(lead());
  });

  it('has Or once, peeking over the help card at the foot of the page, and nowhere near the opening, the facts or the questions', async () => {
    await renderVisitor();

    const peeks = document.querySelectorAll('[data-or="peek"]');
    expect(peeks).toHaveLength(1);
    const help = screen.getByRole('region', { name: HOME_HEADINGS.help });
    expect(help).toContainElement(peeks[0] as HTMLElement);
    for (const heading of [HOME_HEADINGS.facts, HOME_HEADINGS.faq]) {
      expect(screen.getByRole('region', { name: heading })).not.toContainElement(
        peeks[0] as HTMLElement,
      );
    }
  });

  it('shows the service notice only while its switch holds a text, and then above the opening, the board and everything below it', async () => {
    await renderVisitor();

    expectServiceNotice(HOME_NOTICE, within(screen.getByRole('main')));
    if (HOME_NOTICE === null) return;

    // Above the lead: a visitor reads it before the page says what the site is. (The bar above it is the site's own, not the page's.)
    const notice = screen.getByText(HOME_NOTICE);
    for (const later of [lead(), screen.getByRole('region', { name: HOME_HEADINGS.how })]) {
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

  // The owner took the risk card off this page on 2026-12-10; the risk is still told here, in the facts, and in the footer's link.
  it('has no risk card, and the facts still say that trading carries a risk of loss', async () => {
    await renderVisitor();

    expect(screen.queryByRole('region', { name: 'הסיכון' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'לגילוי הסיכונים המלא' })).not.toBeInTheDocument();
    const facts = within(screen.getByRole('region', { name: HOME_HEADINGS.facts }));
    expect(facts.getByText(/כרוך בסיכון להפסד/)).toBeVisible();
  });

  it('draws the board of the signal between the opening and the steps', async () => {
    await renderVisitor();

    const figures = screen.getAllByRole('img', { name: /הדרך של איתות/ });
    expect(figures).toHaveLength(2);
    const how = screen.getByRole('region', { name: HOME_HEADINGS.how });
    for (const figure of figures) {
      expect(
        lead().compareDocumentPosition(figure) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(figure.compareDocumentPosition(how) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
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

  it('lists what a person should know in straight cards, all open: the money, stopping, advice and the lack of a promise', async () => {
    await renderVisitor();

    const facts = screen.getByRole('region', { name: HOME_HEADINGS.facts });
    const items = within(within(facts).getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(HOME_FACTS.length);
    for (const item of items) {
      // What speaks of money and loss is never tilted and never taped (docs/design.md, rule 1).
      expect(item.className).not.toMatch(/rotate|before:/);
      expect(item.querySelector('[class*="rotate"], [class*="before:"]')).toBeNull();
    }
    // Nothing of it is behind a click: whoever does not open a question must still read "no advice" and "no promise of a result".
    expect(facts.querySelector('button, [aria-expanded], [hidden]')).toBeNull();
    for (const fact of HOME_FACTS) {
      expect(within(facts).getByRole('heading', { level: 3, name: fact.title })).toBeVisible();
      expect(within(facts).getByText(fact.text)).toBeVisible();
    }
  });

  it('puts the questions and answers after the facts, and the help card last', async () => {
    await renderVisitor();

    const regions = HOME_BAR_SECTIONS.map((section) =>
      screen.getByRole('region', { name: HOME_HEADINGS[section] }),
    );
    const help = screen.getByRole('region', { name: HOME_HEADINGS.help });
    const ordered = [...regions, help];
    ordered.slice(1).forEach((region, index) => {
      const before = ordered[index] as HTMLElement;
      expect(
        before.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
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

  it('links only to pages a visitor can open, and not once to a page behind the sign-in, closed answers included', async () => {
    await renderVisitor();

    const hrefs = within(screen.getByRole('main'))
      .getAllByRole('link', { hidden: true })
      .map((link) => link.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(OPEN_TO_A_VISITOR, String(href)).toContain(href);
  });

  it('is reached from the bar: every section it links to is a heading of the page, a place the focus can land on', async () => {
    await renderVisitor();

    const bar = within(screen.getByRole('banner'));
    const sections = bar
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.startsWith('#'));
    expect(sections.map((link) => link.getAttribute('href'))).toEqual(
      HOME_BAR_SECTIONS.map((section) => `#${HOME_SECTION_IDS[section]}`),
    );
    for (const link of sections) {
      const target = document.getElementById(link.getAttribute('href')?.slice(1) ?? '');
      expect(target?.tagName).toBe('H2');
      expect(target).toHaveAttribute('tabindex', '-1');
      expect(screen.getByRole('main')).toContainElement(target);
      expect(target?.textContent).toBe(link.textContent);
    }
  });

  it('has one h1 and four h2 sections, each labelled by its heading, and every list says it is a list', async () => {
    await renderVisitor();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      HOME_HEADINGS.how,
      HOME_HEADINGS.facts,
      HOME_HEADINGS.faq,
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

    const text = `${screen.getByRole('banner').textContent} ${screen.getByRole('main').textContent}`;
    expect(text).not.toMatch(PROMISES);
    expect(text).not.toMatch(PRICE_WORDS);
  });

  it('names only the exchanges that are wired up, and no other company’s logo or mark is on the page', async () => {
    await renderVisitor();

    const main = screen.getByRole('main');
    expect(main.querySelectorAll('img, picture, canvas, video, iframe')).toHaveLength(0);
    expect(main.textContent).not.toMatch(
      /bybit|kraken|coinbase|kucoin|okx|bitget|interactive brokers/i,
    );
  });
});
