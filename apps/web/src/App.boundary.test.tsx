import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderAppRoutes } from './test/renderAppRoutes.js';

// A page that crashes while it renders, in place of the home page: the router's `Routes` sit inside the error boundary of the app.
vi.mock('./pages/home/HomePage.js', () => ({
  HomePage: () => {
    throw new Error('MongoServerError: connection <10.0.0.4> refused');
  },
}));

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('the app’s error boundary (docs/design/system-pages.md)', () => {
  it('shows "something went wrong" instead of a white screen when a page crashes, and none of what crashed', async () => {
    const { container } = renderAppRoutes('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'משהו השתבש' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'טעינה מחדש' })).toBeVisible();
    expect(container).not.toHaveTextContent('Mongo');
    expect(container).not.toHaveTextContent('10.0.0.4');
  });
});
