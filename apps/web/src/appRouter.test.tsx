import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Link, RouterProvider, createMemoryRouter, useBlocker } from 'react-router';
import { appRoutes } from './appRouter.js';
import { fakeAppProps } from './test/renderAppRoutes.js';

const SECRET = 'MongoServerError: connection <10.0.0.4> refused';

const Bomb = () => {
  throw new Error(SECRET);
};

/** The route of the app with another page in its place: the router's own settings (the error element) stay as they are. */
const routesWith = (page: ReactElement) => {
  const [route] = appRoutes(fakeAppProps());
  if (route === undefined) throw new Error('the route table is empty');
  return [{ ...route, element: page }];
};

// React and React Router print a render error to the console even when something catches it; the tests keep it quiet.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('the app’s router (docs/design/foundations.md, ADR-2)', () => {
  it('is one catch-all route that holds the app, so that the app’s own routes still choose the page', () => {
    const routes = appRoutes(fakeAppProps());

    expect(routes).toHaveLength(1);
    expect(routes[0]?.path).toBe('*');
  });

  it('puts "something went wrong" in place of React Router’s own error screen, and none of what failed', () => {
    const router = createMemoryRouter(routesWith(<Bomb />), { initialEntries: ['/'] });
    const { container } = render(<RouterProvider router={router} />);

    expect(screen.getByRole('heading', { level: 1, name: 'משהו השתבש' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'טעינה מחדש' })).toBeVisible();
    expect(container).not.toHaveTextContent('Mongo');
    expect(container).not.toHaveTextContent('10.0.0.4');
    expect(container).not.toHaveTextContent('Unexpected Application Error');
  });

  it('lets a page ask before the person leaves it: the reason the app is on a data router', async () => {
    const Page = () => {
      const blocker = useBlocker(true);
      return (
        <>
          <Link to="/elsewhere">to another page</Link>
          <p>{blocker.state === 'blocked' ? 'the leaving was held' : 'free to go'}</p>
        </>
      );
    };
    const router = createMemoryRouter(routesWith(<Page />), { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);

    expect(screen.getByText('free to go')).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'to another page' }));

    expect(await screen.findByText('the leaving was held')).toBeVisible();
    expect(router.state.location.pathname).toBe('/');
  });
});
