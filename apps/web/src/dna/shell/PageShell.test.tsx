import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render.js';
import { PageShell } from './PageShell.js';

beforeEach(() => {
  document.title = '';
});

const renderShell = (props: { documentTitle?: string } = {}) =>
  renderApp(
    <Routes>
      <Route
        path="/"
        element={
          <PageShell title="התחברות" {...props}>
            <h1 tabIndex={-1}>התחברות</h1>
            <p>the page</p>
          </PageShell>
        }
      />
    </Routes>,
  );

describe('PageShell', () => {
  it('is the scope of the DNA, with the bar, one main and the foot - one of each landmark', () => {
    const { container } = renderShell();

    expect(container.querySelector('[data-look="dna"]')).not.toBeNull();
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveTextContent('the page');
  });

  it('keeps the page’s own heading inside main, where the skip link and the route focus land', () => {
    renderShell();

    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }));
  });

  it('fills the screen, so the page background reaches the bottom of a short page', () => {
    const { container } = renderShell();

    expect(container.querySelector('[data-look="dna"]')).toHaveClass('min-h-dvh');
  });

  it('puts a skip link first, which moves focus to main instead of changing the route', async () => {
    renderShell();
    const skip = screen.getByRole('link', { name: 'דלג לתוכן' });

    await userEvent.tab();
    expect(skip).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.hash).toBe('');
  });

  it('sets the tab’s title from the heading, after the name of the site', () => {
    renderShell();

    expect(document.title).toBe('התחברות · מסחר אוטומטי');
  });

  it('sets a title of its own when the heading must not reach the history', () => {
    renderShell({ documentTitle: 'מסחר אוטומטי' });

    expect(document.title).toBe('מסחר אוטומטי');
  });
});
