import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HELP_GROUPS, HELP_ITEMS, HELP_NOTICE, HELP_STOP } from '../../help/content.js';
import { HELP_END, HELP_INDEX_LABEL } from '../../help/pageContent.js';
import { createFakeAuthClient, sampleUser, unauthorized } from '../../test/fakeAuthClient.js';
import { crossing, FakeObserver } from '../../test/fakeObserver.js';
import { renderApp } from '../../test/render.js';
import { expectServiceNotice } from '../../test/serviceNotice.js';
import { HelpPage } from './HelpPage.js';

const renderPage = (client = createFakeAuthClient()) =>
  renderApp(
    <Routes>
      <Route path="/help" element={<HelpPage />} />
      <Route path="/contact" element={<p>contact page</p>} />
    </Routes>,
    { route: '/help', client },
  );

const index = () => screen.getByRole('navigation', { name: HELP_INDEX_LABEL });
const stopBox = () => screen.getByRole('region', { name: HELP_STOP.question });
const endCard = () => screen.getByRole('region', { name: HELP_END.heading });
/** The article of a question: its heading's parent. */
const articleOf = (question: string): HTMLElement =>
  screen.getByRole('heading', { level: 3, name: question }).closest('article') as HTMLElement;

afterEach(() => {
  vi.unstubAllGlobals();
  FakeObserver.all = [];
});

describe('HelpPage: the head and the stop box (docs/design/help-contact.md, round 1)', () => {
  it('has one heading of the first level, the title, and the service notice while its switch is on', () => {
    renderPage();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'עזרה' })).toBeInTheDocument();
    expectServiceNotice(HELP_NOTICE);
  });

  it('puts the answer for when everything goes wrong first, in a region named by its question, with its words whole', () => {
    renderPage();

    const box = stopBox();
    expect(within(box).getByRole('heading', { level: 2 })).toHaveTextContent(HELP_STOP.question);
    for (const paragraph of HELP_STOP.answer)
      expect(within(box).getByText(paragraph)).toBeVisible();
    // It comes before the index and before every group: a person in trouble reads it without scrolling or choosing.
    const follows = (node: Node) =>
      Boolean(box.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(index())).toBe(true);
    expect(follows(document.getElementById('section-1') as HTMLElement)).toBe(true);
  });

  it('wears the serious zone’s mark: a 2 px edge in ink and a warning icon, and no character beside it', () => {
    renderPage();

    const box = stopBox();
    expect(box.className).toContain('border-2');
    expect(box.className).toContain('border-ink');
    expect(box.querySelector('svg')).not.toBeNull();
    expect(box.querySelector('[data-or]')).toBeNull();
  });

  it('says the answer once: it is not repeated in the group it came from', () => {
    renderPage();

    for (const paragraph of HELP_STOP.answer)
      expect(screen.getAllByText(paragraph)).toHaveLength(1);
    expect(screen.getAllByText(HELP_STOP.question)).toHaveLength(1);
  });
});

describe('HelpPage: the text, every answer open', () => {
  it('has a group card per group: a heading with the id the index follows, and a place to land on', () => {
    renderPage();

    HELP_GROUPS.forEach((group, at) => {
      const heading = screen.getByRole('heading', { level: 2, name: group.heading });
      expect(heading).toHaveAttribute('id', `section-${at + 1}-heading`);
      expect(heading).toHaveAttribute('tabindex', '-1');
      expect(heading.closest('section')).toHaveAttribute('id', `section-${at + 1}`);
    });
  });

  it('shows every question as a heading of the third level and every paragraph of every answer, none behind a click', () => {
    renderPage();

    expect(document.querySelectorAll('details')).toHaveLength(0);
    const groupItems = HELP_GROUPS.flatMap((group) => group.items);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(groupItems.length);
    for (const item of groupItems) {
      const article = articleOf(item.question);
      for (const paragraph of item.answer)
        expect(within(article).getByText(paragraph)).toBeVisible();
    }
    expect(HELP_ITEMS).toHaveLength(groupItems.length + 1);
  });

  it('keeps the headings in order, one level at a time: the title, then the second level, then the third', () => {
    renderPage();

    const levels = screen
      .getAllByRole('heading')
      .map((heading) => Number(heading.tagName.slice(1)));
    expect(levels[0]).toBe(1);
    levels.forEach((level, at) => {
      if (at > 0) expect(level - (levels[at - 1] as number)).toBeLessThanOrEqual(1);
    });
  });

  it('puts the links of an answer inside it, pointing at the pages of the site', () => {
    renderPage();

    expect(
      within(articleOf('האם אפשר להרוויח?')).getByRole('link', { name: 'גילוי סיכונים' }),
    ).toHaveAttribute('href', '/legal/risk');
    expect(
      within(articleOf('שכחתי סיסמה')).getByRole('link', { name: 'איפוס סיסמה' }),
    ).toHaveAttribute('href', '/forgot-password');
  });

  it('gives the answer about risk the serious mark - a warning icon and a thicker edge in line-strong - and no other answer', () => {
    renderPage();

    const risk = articleOf('האם אפשר להרוויח?');
    expect(risk.className).toContain('border-line-strong');
    expect(risk.querySelector('h3 svg')).not.toBeNull();

    for (const item of HELP_GROUPS.flatMap((group) => group.items)) {
      if (item.id === 'result') continue;
      const article = articleOf(item.question);
      expect(article.className, item.id).not.toContain('border-line-strong');
      expect(article.querySelector('h3 svg'), item.id).toBeNull();
    }
  });

  it('has no tape, tilt or character on an answer: only the end card has Or', () => {
    renderPage();

    expect(document.querySelectorAll('[data-or="peek"]')).toHaveLength(1);
    expect(endCard().querySelector('[data-or="peek"]')).not.toBeNull();
    for (const article of document.querySelectorAll('article')) {
      expect(article.className).not.toMatch(/rotate|tape|sticker/);
    }
  });
});

describe('HelpPage: the index of the groups', () => {
  it('is one navigation with a link to each group, named by the group and the number of its questions', () => {
    renderPage();

    expect(screen.getAllByRole('navigation', { name: HELP_INDEX_LABEL })).toHaveLength(1);
    const names = [
      'איך זה עובד (4 שאלות)',
      'בוטים ומפתחות (3 שאלות)',
      'החשבון וההתחברות (6 שאלות)',
      'פרטיות (שאלה אחת)',
    ];
    names.forEach((name, at) => {
      expect(within(index()).getByRole('link', { name })).toHaveAttribute(
        'href',
        `#section-${at + 1}`,
      );
    });
  });

  it('says "קבוצה 1 מתוך 4" and the name of the group in the bar of a phone, with a space between them', () => {
    renderPage();

    expect(
      within(index()).getByRole('button', { name: 'קבוצה 1 מתוך 4 איך זה עובד' }),
    ).toHaveAttribute('aria-expanded', 'false');
  });

  it('marks the first group at the start, and the one being read as the reader moves', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    renderPage();

    const links = within(index()).getAllByRole('link');
    expect(links[0]).toHaveAttribute('aria-current', 'true');

    crossing('section-3', true);
    expect(within(index()).getByRole('link', { name: /החשבון וההתחברות/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(links[0]).not.toHaveAttribute('aria-current');
    expect(
      within(index()).getByRole('button', { name: 'קבוצה 3 מתוך 4 החשבון וההתחברות' }),
    ).toBeInTheDocument();
  });

  it('moves focus to the heading of the group that was chosen, and marks it', async () => {
    renderPage();

    await userEvent.click(within(index()).getByRole('link', { name: /בוטים ומפתחות/ }));

    expect(document.activeElement).toBe(document.getElementById('section-2-heading'));
    expect(within(index()).getByRole('link', { name: /בוטים ומפתחות/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('opens its bar by keyboard, and Escape closes it and gives the focus back to the bar', async () => {
    renderPage();
    const bar = within(index()).getByRole('button', { name: /קבוצה 1 מתוך 4/ });

    bar.focus();
    await userEvent.keyboard('{Enter}');
    expect(bar).toHaveAttribute('aria-expanded', 'true');

    within(index()).getAllByRole('link')[1]?.focus();
    await userEvent.keyboard('{Escape}');
    expect(bar).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(bar);
  });

  it('works without an observer: the links stay, and the first group stays marked', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    renderPage();

    expect(within(index()).getAllByRole('link')).toHaveLength(HELP_GROUPS.length);
    expect(within(index()).getAllByRole('link')[0]).toHaveAttribute('aria-current', 'true');
  });
});

describe('HelpPage: the end, and who sees it', () => {
  it('ends with a way to write to the operator, in a card named by its question, with Or over it', () => {
    renderPage();

    const card = endCard();
    expect(
      within(card).getByRole('heading', { level: 2, name: HELP_END.heading }),
    ).toBeInTheDocument();
    expect(within(card).getByText(HELP_END.text)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: HELP_END.button })).toHaveAttribute(
      'href',
      '/contact',
    );
    expect(card.querySelector('[data-or="peek"]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('has no region but the stop box and the end card: a heading and no landmark per group', () => {
    renderPage();

    expect(
      screen.getAllByRole('region').map((region) => region.getAttribute('aria-labelledby')),
    ).toEqual(['help-stop', 'help-end']);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('is the same for a visitor and for a signed-in account: it asks the API nothing', () => {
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
