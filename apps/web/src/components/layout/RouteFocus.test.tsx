import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, type ReactNode } from 'react';
import { Link, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { PageShell } from '../../dna/shell/PageShell.js';
import { RouteFocus } from './RouteFocus.js';

/** A page in the frame of the site: the shell, and the heading in its `main` that the focus is moved to. */
const Layout = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <PageShell title={title}>
    <h1 tabIndex={-1}>{title}</h1>
    {children}
  </PageShell>
);

const renderRoutes = (route = '/') =>
  renderApp(
    <>
      <Routes>
        <Route
          path="/"
          element={
            <Layout title="דף ראשון">
              <Link to="/second">לדף השני</Link>
              <Link to="/field">לדף עם שדה</Link>
              <Link to="/second" state={{ focusThread: 'abc' }}>
                לדף השני, והמוקד שלו
              </Link>
            </Layout>
          }
        />
        <Route
          path="/second"
          element={
            <Layout title="דף שני">
              <Link to="/second?step=2">לשלב הבא</Link>
            </Layout>
          }
        />
        <Route
          path="/field"
          element={
            <Layout title="דף עם שדה">
              <Input label="שם" autoFocus />
            </Layout>
          }
        />
      </Routes>
      <RouteFocus />
    </>,
    { route },
  );

describe('RouteFocus', () => {
  it('leaves the focus alone on the first load: that is the browser’s page load', () => {
    renderRoutes();

    expect(document.body).toHaveFocus();
  });

  it('leaves the focus alone on the first load under StrictMode too, which runs effects twice', () => {
    renderApp(
      <StrictMode>
        <Routes>
          <Route path="/" element={<Layout title="דף ראשון">x</Layout>} />
        </Routes>
        <RouteFocus />
      </StrictMode>,
    );

    expect(document.body).toHaveFocus();
  });

  it('moves focus to the new page’s heading after a link is followed', async () => {
    renderRoutes();

    await userEvent.click(screen.getByRole('link', { name: 'לדף השני' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'דף שני' })).toHaveFocus();
  });

  it('leaves the focus to the next page when the navigation hands it over: the page puts it on its own row', async () => {
    renderRoutes();

    await userEvent.click(screen.getByRole('link', { name: 'לדף השני, והמוקד שלו' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'דף שני' })).not.toHaveFocus();
  });

  it('does the same for a keyboard user (Enter on the link)', async () => {
    renderRoutes();

    screen.getByRole('link', { name: 'לדף השני' }).focus();
    await userEvent.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { level: 1, name: 'דף שני' })).toHaveFocus();
  });

  it('leaves a page that put focus in its own content alone', async () => {
    renderRoutes();

    await userEvent.click(screen.getByRole('link', { name: 'לדף עם שדה' }));

    expect(await screen.findByLabelText('שם')).toHaveFocus();
  });

  it('ignores a change of the query string: that is a page’s own business', async () => {
    renderRoutes('/second');

    const link = screen.getByRole('link', { name: 'לשלב הבא' });
    await userEvent.click(link);

    expect(link).toHaveFocus();
  });
});
