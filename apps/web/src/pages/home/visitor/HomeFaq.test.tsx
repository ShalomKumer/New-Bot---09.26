import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HELP_ITEMS, HELP_SERIOUS_IDS } from '../../../help/content.js';
import { HOME_FAQ_IDS, HOME_HEADINGS, HOME_SECTION_IDS } from '../../../home/content.js';
import { LEGAL_PATHS } from '../../../lib/legalPaths.js';
import { renderApp } from '../../../test/render.js';
import { HomeFaq } from './HomeFaq.js';
import { homeFaqItems, visitorLinks } from './faqItems.js';

const renderFaq = () => renderApp(<HomeFaq />);

const helpItem = (id: string) => {
  const item = HELP_ITEMS.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`no help item ${id}`);
  return item;
};

/** The button of a question, by the words of the question. */
const question = (text: string) => screen.getByRole('button', { name: text });

describe('HomeFaq (docs/design/home.md, "The opening of 2026-12-10")', () => {
  it('is a region named by its heading, the heading a landing place for the bar’s link', () => {
    renderFaq();

    const region = screen.getByRole('region', { name: HOME_HEADINGS.faq });
    const heading = within(region).getByRole('heading', { level: 2 });
    expect(heading).toHaveAttribute('id', HOME_SECTION_IDS.faq);
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).toHaveClass('scroll-mt-28');
  });

  it('asks the help page’s own questions, in the order of the ids, with the help page’s own words', () => {
    renderFaq();

    const asked = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(asked).toEqual(HOME_FAQ_IDS.map((id) => helpItem(id).question));
    for (const id of HOME_FAQ_IDS) {
      const item = helpItem(id);
      for (const paragraph of item.answer) {
        expect(screen.getByText(paragraph, { selector: 'p' })).toBeInTheDocument();
      }
    }
  });

  it('has no question that wears the serious zone’s mark, none of the four facts, and no stop box: they stay open elsewhere', () => {
    for (const id of HOME_FAQ_IDS) expect(HELP_SERIOUS_IDS.has(id)).toBe(false);
    expect(HOME_FAQ_IDS).not.toContain('stop-now');
    expect(homeFaqItems()).toHaveLength(HOME_FAQ_IDS.length);
  });

  it('opens the first answer and keeps the others shut, each button saying which and what it controls', () => {
    renderFaq();
    const first = helpItem(HOME_FAQ_IDS[0]);
    const second = helpItem(HOME_FAQ_IDS[1]);

    expect(question(first.question)).toHaveAttribute('aria-expanded', 'true');
    expect(question(second.question)).toHaveAttribute('aria-expanded', 'false');
    const answer = document.getElementById(
      question(first.question).getAttribute('aria-controls') ?? '',
    );
    expect(answer).toHaveAttribute('role', 'region');
    expect(answer).toBeVisible();
    const closed = document.getElementById(
      question(second.question).getAttribute('aria-controls') ?? '',
    );
    expect(closed).not.toBeVisible();
    expect(closed).toHaveAttribute('aria-labelledby', question(second.question).id);
  });

  it('opens and shuts an answer with a click, and with the keyboard, without closing another', async () => {
    renderFaq();
    const first = helpItem(HOME_FAQ_IDS[0]);
    const second = helpItem(HOME_FAQ_IDS[1]);

    await userEvent.click(question(second.question));
    expect(question(second.question)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(second.answer[0] ?? '')).toBeVisible();
    expect(question(first.question)).toHaveAttribute('aria-expanded', 'true');

    question(second.question).focus();
    await userEvent.keyboard('{Enter}');
    expect(question(second.question)).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard(' ');
    expect(question(second.question)).toHaveAttribute('aria-expanded', 'true');
  });

  it('makes every question a target of 44 px and a whole row', () => {
    renderFaq();

    for (const id of HOME_FAQ_IDS) {
      expect(question(helpItem(id).question)).toHaveClass('min-h-14', 'w-full');
    }
  });

  it('keeps under an answer only the links a visitor can open: the forgotten password and the policy, not the pages behind the sign-in', () => {
    renderFaq();

    // "What does the site do" and "how do I connect a bot" send a person to the strategies, which is behind the sign-in.
    expect(visitorLinks(helpItem('what'))).toEqual([]);
    expect(visitorLinks(helpItem('connect'))).toEqual([]);
    expect(visitorLinks(helpItem('forgot')).map((link) => link.to)).toEqual(['/forgot-password']);
    // The data answer also points to the account page, which a visitor has not got.
    expect(visitorLinks(helpItem('data')).map((link) => link.to)).toEqual([LEGAL_PATHS.privacy]);
    for (const link of screen.getAllByRole('link', { hidden: true })) {
      expect(['/forgot-password', LEGAL_PATHS.privacy]).toContain(link.getAttribute('href'));
    }
  });

  it('fails loudly, not silently, for a question the help page no longer has', () => {
    // The ids are checked against the help page here, so a rename there fails this test and not the page for a visitor.
    for (const id of HOME_FAQ_IDS) expect(HELP_ITEMS.some((item) => item.id === id)).toBe(true);
  });
});
