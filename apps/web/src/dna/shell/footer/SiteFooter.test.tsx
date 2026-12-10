import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ACCESSIBILITY_PATH, LEGAL_PATHS } from '../../../lib/legalPaths.js';
import { RISK_LINE } from '../../../lib/riskLine.js';
import { renderApp } from '../../../test/render.js';
import { SiteFooter } from './SiteFooter.js';

describe('SiteFooter', () => {
  it('has the help links in one row and the legal documents in another, each a named navigation', () => {
    renderApp(<SiteFooter />);

    const help = screen.getByRole('navigation', { name: 'עזרה' });
    expect(
      within(help)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['עזרה', '/help'],
      ['יצירת קשר', '/contact'],
    ]);
    const legal = screen.getByRole('navigation', { name: 'מסמכים משפטיים' });
    expect(
      within(legal)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['תנאי שימוש', LEGAL_PATHS.terms],
      ['מדיניות פרטיות', LEGAL_PATHS.privacy],
      ['גילוי סיכונים', LEGAL_PATHS.risk],
      ['הצהרת נגישות', ACCESSIBILITY_PATH],
    ]);
  });

  it('is a footer, with its lists marked as lists (rule 7 of docs/design.md)', () => {
    const { container } = renderApp(<SiteFooter />);

    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    const lists = [...container.querySelectorAll('ul')];
    expect(lists).toHaveLength(2);
    for (const list of lists) expect(list).toHaveAttribute('role', 'list');
  });

  it('makes every link 44 px high, so it can be pressed and its neighbours do not overlap (rule 8)', () => {
    renderApp(<SiteFooter />);

    for (const link of screen.getAllByRole('link')) expect(link).toHaveClass('min-h-11', 'px-3');
  });

  it('ends with the year, as a number inside the Hebrew text, and the name of the site', () => {
    const { container } = renderApp(<SiteFooter />);

    const year = screen.getByText(
      (_, element) => element?.tagName === 'P' && /©/.test(element.textContent ?? ''),
    );
    expect(year).toHaveTextContent(`© ${new Date().getFullYear()} מסחר אוטומטי`);
    expect(container.querySelector('p .num')).toHaveTextContent(String(new Date().getFullYear()));
  });

  it('says the risk in the one sentence the home says, next to the name of the site', () => {
    renderApp(<SiteFooter />);

    expect(screen.getByText(RISK_LINE)).toBeInTheDocument();
    expect(screen.getAllByText('מסחר אוטומטי', { exact: false }).length).toBeGreaterThan(0);
  });

  it('has no character and no mark near the risk, and no placeholder in place of the operator\x27s details (iron rule L11 is still a gap)', () => {
    const { container } = renderApp(<SiteFooter />);

    expect(container.querySelector('[data-or]')).toBeNull();
    expect(container.querySelector('svg, img')).toBeNull();
    expect(container.textContent).not.toMatch(/[[]]/);
  });

  it('is a band with the tokens of the site and nothing mixed in: the page shade and a line in the light theme, the dark green and the paper in the dark one', () => {
    renderApp(<SiteFooter />);

    const foot = screen.getByRole('contentinfo');
    expect(foot).toHaveClass('border-t', 'border-line', 'bg-bg', 'text-ink');
    expect(foot).toHaveClass('dark:bg-fixed-ink', 'dark:text-paper');
    expect(foot.className).not.toMatch(/#|rgb|color-mix|(^|s)bg-(?:neutral|gray|green|slate)/);
  });

  it('adds no heading to a page: its columns are named by their navigation', () => {
    renderApp(<SiteFooter />);

    expect(screen.queryAllByRole('heading')).toHaveLength(0);
  });

  it('links to the accessibility statement in the row of the documents: its page exists (iron rule A6)', () => {
    renderApp(<SiteFooter />);

    const legal = screen.getByRole('navigation', { name: 'מסמכים משפטיים' });
    expect(within(legal).getByRole('link', { name: 'הצהרת נגישות' })).toHaveAttribute(
      'href',
      '/accessibility',
    );
  });
});
