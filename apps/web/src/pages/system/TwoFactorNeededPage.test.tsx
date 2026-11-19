import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render.js';
import { TwoFactorNeededPage } from './TwoFactorNeededPage.js';

const renderPage = () =>
  renderApp(
    <Routes>
      <Route path="*" element={<TwoFactorNeededPage />} />
    </Routes>,
    { route: '/admin/users' },
  );

const card = () => screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;

describe('TwoFactorNeededPage (docs/design/system-pages.md, round 2)', () => {
  it('is the card with one heading, the reason as a note with a shield, and one button to the account page', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'נדרש אימות דו-שלבי' })).toBeVisible();
    const inside = within(card());
    expect(inside.getByRole('status')).toHaveTextContent(
      'כדי לנהל אסטרטגיות ומדריכים יש להפעיל אימות דו-שלבי בחשבון.',
    );
    expect(inside.getByRole('status').querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(inside.getAllByRole('link')).toHaveLength(1);
    expect(inside.getByRole('link', { name: 'לעמוד החשבון' })).toHaveAttribute(
      'href',
      '/account?tab=security',
    );
    expect(inside.getByRole('link', { name: 'לעמוד החשבון' })).toHaveClass('bg-cta');
  });

  it('does not repeat the inline link of the notice: that would be a second way to the same place', () => {
    renderPage();

    expect(screen.queryByRole('link', { name: 'להפעלה בעמוד החשבון' })).toBeNull();
  });

  it('has no character: it is the operator’s area', () => {
    renderPage();

    expect(document.querySelector('[data-or="peek"]')).toBeNull();
  });

  it('is in the shell, with one main and one heading', () => {
    renderPage();

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.title).toMatch(/^נדרש אימות דו-שלבי/);
  });
});
