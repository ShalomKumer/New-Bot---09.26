import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ACCESSIBILITY_PATH, LEGAL_PATHS } from '../../../lib/legalPaths.js';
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

    expect(container.querySelector('p')).toHaveTextContent(
      `© ${new Date().getFullYear()} מסחר אוטומטי`,
    );
    expect(container.querySelector('p .num')).toHaveTextContent(String(new Date().getFullYear()));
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
