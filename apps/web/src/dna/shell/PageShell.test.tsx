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
  it('is the frame of a page, with the bar, one main and the foot - one of each landmark', () => {
    renderShell();

    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveTextContent('the page');
  });

  it('wears the shell’s bar unless the page brings its own, and then the page’s bar is the one banner', () => {
    renderApp(
      <Routes>
        <Route
          path="/"
          element={
            <PageShell title="בית" bar={<header>הסרגל של הדף</header>}>
              <h1 tabIndex={-1}>בית</h1>
            </PageShell>
          }
        />
      </Routes>,
    );

    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getByRole('banner')).toHaveTextContent('הסרגל של הדף');
    // The shell's own bar is not drawn beside it: no theme button of the usual bar, no second brand link.
    expect(screen.queryByRole('link', { name: 'מסחר אוטומטי' })).not.toBeInTheDocument();
  });

  it('keeps the page’s own heading inside main, where the skip link and the route focus land', () => {
    renderShell();

    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }));
  });

  it('fills the screen, so the page background reaches the bottom of a short page', () => {
    const { container } = renderShell();

    expect(container.firstElementChild).toHaveClass('min-h-dvh');
  });

  // The owner's decision of 2026-12-11 (frame "א" of the design canvas): the foot begins under the first screen on every page, however short. The bar is
  // `sticky`, so the minimum is on `main` and the bar, `main` and the foot are siblings: a box around the first two would let the bar go where it ends.
  it('keeps the foot under the first screen: main is at least a screen tall, less the bar, and the bar, main and foot are siblings', () => {
    renderShell();

    const main = screen.getByRole('main');
    expect(main).toHaveClass('min-h-[calc(100lvh-4.1rem)]');
    expect(screen.getByRole('banner').parentElement).toBe(main.parentElement);
    expect(screen.getByRole('contentinfo').parentElement).toBe(main.parentElement);
  });

  // Rule 6 of docs/design/legal.md: the link is a target of 44 px when it shows - the line (21 px) and 12 px above and below it. The classes are the
  // contract here, as jsdom has no layout.
  it('makes the skip link a target of 44 px when it shows', () => {
    renderShell();

    expect(screen.getByRole('link', { name: 'דלג לתוכן' })).toHaveClass(
      'focus:py-3',
      'focus:text-label',
    );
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
