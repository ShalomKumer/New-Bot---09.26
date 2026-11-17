import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SomethingWentWrongPage } from './SomethingWentWrongPage.js';

const reloadPage = vi.hoisted(() => vi.fn());
vi.mock('../../lib/reloadPage.js', () => ({ reloadPage }));

beforeEach(() => reloadPage.mockClear());

// Rendered with the router and nothing else: no auth, no theme, no announcer. It is what is shown when a page could not be, so it must
// not need any part that may be what broke.
const renderPage = () =>
  render(
    <MemoryRouter>
      <SomethingWentWrongPage />
    </MemoryRouter>,
  );

const card = () => screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;

describe('SomethingWentWrongPage (docs/design/system-pages.md, round 2)', () => {
  it('stands on its own: a main and one heading, focused when it appears, and the tab says what happened', () => {
    renderPage();

    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'משהו השתבש' })).toHaveFocus();
    expect(document.title).toMatch(/^משהו השתבש/);
    expect(screen.queryByRole('banner')).toBeNull();
  });

  it('says what to do, in the words that were approved, and shows no code and no technical text', () => {
    renderPage();

    const inside = within(card());
    expect(inside.getByText('נסו לטעון את הדף מחדש. אם זה חוזר, כתבו לנו.')).toBeVisible();
    expect(card().querySelector('pre, code')).toBeNull();
    expect(card().textContent).not.toMatch(/\d{3}|error|stack|undefined/i);
  });

  it('has the orange "טעינה מחדש", which loads the page again from the start', () => {
    renderPage();

    const button = within(card()).getByRole('button', { name: 'טעינה מחדש' });
    expect(button).toHaveClass('bg-cta');
    expect(card().querySelectorAll('.bg-cta')).toHaveLength(1);
    fireEvent.click(button);
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it('has quiet links to the home page and to contact', () => {
    renderPage();

    const inside = within(card());
    expect(inside.getByRole('link', { name: 'לדף הבית' })).toHaveAttribute('href', '/');
    expect(inside.getByRole('link', { name: 'יצירת קשר' })).toHaveAttribute('href', '/contact');
    expect(inside.getByRole('link', { name: 'לדף הבית' })).not.toHaveClass('bg-cta');
  });

  it('has Or, sad and sinking a little', () => {
    renderPage();

    const or = document.querySelector('[data-or="peek"]') as HTMLElement;
    expect(card()).toContainElement(or);
    expect(or).toHaveAttribute('data-mood', 'sad');
    expect(or.querySelector('[data-reaction="droop"]')).not.toBeNull();
  });

  it('has no disabled control', () => {
    const { container } = renderPage();

    expect(container.querySelector('[disabled]')).toBeNull();
  });
});
