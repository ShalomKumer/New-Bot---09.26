import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteErrorBoundary } from './RouteErrorBoundary.js';

const SECRET = 'TypeError: cannot read properties of undefined at /srv/app/secret.ts:9';

const rendered = vi.fn();

const Bomb = () => {
  rendered();
  throw new Error(SECRET);
};

// React prints a render error to the console even when a boundary catches it; the tests keep it quiet.
beforeEach(() => {
  rendered.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const renderRoutes = (route: string, beside?: ReactNode) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <RouteErrorBoundary>
        {beside}
        <Routes>
          <Route
            path="/"
            element={
              <>
                <Link to="/bomb">to the bomb</Link>
                <Link to="/fine">to a page that works</Link>
              </>
            }
          />
          <Route path="/fine" element={<p>a page that works</p>} />
          <Route path="/bomb" element={<Bomb />} />
        </Routes>
      </RouteErrorBoundary>
    </MemoryRouter>,
  );

describe('RouteErrorBoundary (docs/design/system-pages.md, "What this branch leaves for later")', () => {
  it('leaves a page that works exactly as it was', () => {
    renderRoutes('/fine');

    expect(screen.getByText('a page that works')).toBeVisible();
    expect(screen.queryByText('משהו השתבש')).toBeNull();
  });

  it('puts "something went wrong" in place of a page that crashes while it renders', () => {
    renderRoutes('/bomb');

    expect(screen.getByRole('heading', { level: 1, name: 'משהו השתבש' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'טעינה מחדש' })).toBeVisible();
  });

  it('shows nothing of the error: no message, no stack, no name, nowhere on the page (iron rule S4)', () => {
    const { container } = renderRoutes('/bomb');

    expect(container).not.toHaveTextContent('TypeError');
    expect(container).not.toHaveTextContent('secret.ts');
    expect(container).not.toHaveTextContent('undefined');
    expect(document.body.textContent).not.toContain('secret');
  });

  it('crashes on the way from one page to another too, and shows the same page', async () => {
    renderRoutes('/');

    await userEvent.click(screen.getByRole('link', { name: 'to the bomb' }));

    expect(screen.getByRole('heading', { level: 1, name: 'משהו השתבש' })).toBeVisible();
  });

  it('tries again when the person goes somewhere else, through the way home it offers', async () => {
    renderRoutes('/bomb');

    await userEvent.click(screen.getByRole('link', { name: 'לדף הבית' }));

    expect(screen.queryByText('משהו השתבש')).toBeNull();
    expect(screen.getByRole('link', { name: 'to the bomb' })).toBeVisible();
  });

  it('stays on the failed page until the person goes somewhere: a new render of the same address does not try the page again', async () => {
    const Outer = () => {
      const [count, setCount] = useState(0);
      return (
        <MemoryRouter initialEntries={['/bomb']}>
          <button type="button" onClick={() => setCount(count + 1)}>
            again {count}
          </button>
          <RouteErrorBoundary>
            <Routes>
              <Route path="/bomb" element={<Bomb />} />
            </Routes>
          </RouteErrorBoundary>
        </MemoryRouter>
      );
    };
    render(<Outer />);
    const before = rendered.mock.calls.length;

    await userEvent.click(screen.getByRole('button', { name: 'again 0' }));

    expect(screen.getByRole('heading', { level: 1, name: 'משהו השתבש' })).toBeVisible();
    expect(rendered.mock.calls.length).toBe(before);
  });

  it('does not rebuild what is inside it at a navigation between two pages that work', async () => {
    const mounted = vi.fn();
    const Probe = () => {
      useEffect(() => {
        mounted();
      }, []);
      return <p>probe</p>;
    };
    renderRoutes('/', <Probe />);

    await userEvent.click(screen.getByRole('link', { name: 'to a page that works' }));

    expect(screen.getByText('a page that works')).toBeVisible();
    expect(mounted).toHaveBeenCalledTimes(1);
  });
});
