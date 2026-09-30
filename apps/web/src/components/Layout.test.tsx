import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from '../test/render.js';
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

  it('titles the document after the page, so every route is distinguishable', () => {
    const { unmount } = renderApp(<Layout title="החיבורים שלי">x</Layout>);
    expect(document.title).toBe('החיבורים שלי · מסחר אוטומטי');
    unmount();

    const second = renderApp(<Layout title="חשבונות בורסה">x</Layout>);
    expect(document.title).toBe('חשבונות בורסה · מסחר אוטומטי');
    second.unmount();

    // The landing page is titled by the site name itself - no "מסחר אוטומטי · מסחר אוטומטי".
    renderApp(<Layout title="מסחר אוטומטי">x</Layout>);
    expect(document.title).toBe('מסחר אוטומטי');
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
