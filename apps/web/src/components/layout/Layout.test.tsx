import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render.js';
import { Layout } from './Layout.js';

describe('Layout', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('renders the navigation, the page title, the content and the footer', () => {
    renderApp(
      <Layout title="התחברות">
        <p>תוכן</p>
      </Layout>,
    );

    expect(screen.getByRole('navigation', { name: 'ראשי' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'מסחר אוטומטי' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('heading', { level: 1, name: 'התחברות' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('תוכן');
    expect(screen.getByRole('contentinfo')).toHaveTextContent(String(new Date().getFullYear()));
  });

  // The title goes to the browser's history list, which outlives a sign-out (iron rule S9).
  it('can keep a heading out of the document title: a greeting by name does not stay in the history', () => {
    renderApp(
      <Layout title="שלום, דנה" documentTitle="מסחר אוטומטי">
        x
      </Layout>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'שלום, דנה' })).toBeInTheDocument();
    expect(document.title).toBe('מסחר אוטומטי');
    expect(document.title).not.toContain('דנה');
  });

  it('titles the document after the page, so every route is distinguishable', () => {
    const { unmount } = renderApp(<Layout title="החיבורים שלי">x</Layout>);
    expect(document.title).toBe('החיבורים שלי · מסחר אוטומטי');
    unmount();

    const second = renderApp(<Layout title="בוטים">x</Layout>);
    expect(document.title).toBe('בוטים · מסחר אוטומטי');
    second.unmount();

    // The landing page is titled by the site name itself - no "מסחר אוטומטי · מסחר אוטומטי".
    renderApp(<Layout title="מסחר אוטומטי">x</Layout>);
    expect(document.title).toBe('מסחר אוטומטי');
  });

  it('offers a skip link first, which lands on the content without changing the address', async () => {
    const Where = () => {
      const { pathname, hash } = useLocation();
      return <p data-testid="where">{`${pathname}${hash}`}</p>;
    };
    renderApp(
      <>
        <Layout title="דף">
          <button type="button">בתוך הדף</button>
        </Layout>
        <Where />
      </>,
      { route: '/somewhere' },
    );

    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'דלג לתוכן' });
    expect(skip).toHaveFocus();

    await userEvent.keyboard('{Enter}');

    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByTestId('where')).toHaveTextContent('/somewhere');
    expect(screen.getByTestId('where')).not.toHaveTextContent('#');
    // The next Tab is the first thing in the page, not the navigation bar again.
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'בתוך הדף' })).toHaveFocus();
  });

  it('makes the skip link a target of 44 px when it shows (rule 6 of docs/design/legal.md): 12 px above and below the line', () => {
    renderApp(<Layout title="דף">x</Layout>);

    expect(screen.getByRole('link', { name: 'דלג לתוכן' })).toHaveClass('focus:py-3');
  });

  it('switches the theme from the navigation bar', async () => {
    renderApp(<Layout title="דף">x</Layout>);

    const toggle = screen.getByRole('button', { name: 'מצב כהה' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(toggle);

    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'מצב בהיר' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
