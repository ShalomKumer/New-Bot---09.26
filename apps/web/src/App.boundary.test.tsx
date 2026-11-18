import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.js';
import { createFakeAdminAuditClient } from './test/fakeAdminAuditClient.js';
import { createFakeAdminConsentsClient } from './test/fakeAdminConsentsClient.js';
import { createFakeAdminMessagesClient } from './test/fakeAdminMessagesClient.js';
import { createFakeAdminUsersClient } from './test/fakeAdminUsersClient.js';
import { createFakeAuthClient } from './test/fakeAuthClient.js';
import { createFakeBotsClient } from './test/fakeBotsClient.js';
import { createFakeContactClient } from './test/fakeContactClient.js';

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
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <App
          client={createFakeAuthClient()}
          botsClient={createFakeBotsClient()}
          adminUsersClient={createFakeAdminUsersClient()}
          adminAuditClient={createFakeAdminAuditClient()}
          adminConsentsClient={createFakeAdminConsentsClient()}
          contactClient={createFakeContactClient()}
          adminMessagesClient={createFakeAdminMessagesClient()}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'משהו השתבש' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'טעינה מחדש' })).toBeVisible();
    expect(container).not.toHaveTextContent('Mongo');
    expect(container).not.toHaveTextContent('10.0.0.4');
  });
});
