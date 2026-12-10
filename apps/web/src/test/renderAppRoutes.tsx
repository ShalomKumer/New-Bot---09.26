import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { InitialEntry } from 'react-router';
import { appRoutes } from '../appRouter.js';
import type { AppProps } from '../App.js';
import { createFakeAdminAuditClient } from './fakeAdminAuditClient.js';
import { createFakeAdminConsentsClient } from './fakeAdminConsentsClient.js';
import { createFakeAdminMessagesClient } from './fakeAdminMessagesClient.js';
import { createFakeAdminUsersClient } from './fakeAdminUsersClient.js';
import { createFakeAuthClient } from './fakeAuthClient.js';
import {
  createFakeAdminBotNumbersClient,
  createFakeBotNumbersClient,
} from './fakeBotNumbersClient.js';
import { createFakeStrategySignalsClient } from './fakeStrategySignalsClient.js';
import { createFakeBotTradesClient } from './fakeBotTradesClient.js';
import { createFakeBotsClient } from './fakeBotsClient.js';
import { createFakeBotCheckClient } from './fakeBotCheckClient.js';
import { createFakeContactClient } from './fakeContactClient.js';
import { createFakeProposalsClient } from './fakeProposalsClient.js';
import { createFakeHeldOrdersClient } from './fakeHeldOrdersClient.js';
import { createFakeExchangeStatusClient } from './fakeExchangeStatusClient.js';
import { createFakeThreadsClient } from './fakeThreadsClient.js';

/** The app's own props with a fake of every client; what a test names is used instead. */
export const fakeAppProps = (overrides: Partial<AppProps> = {}): AppProps => ({
  client: createFakeAuthClient(),
  botsClient: createFakeBotsClient(),
  adminUsersClient: createFakeAdminUsersClient(),
  adminAuditClient: createFakeAdminAuditClient(),
  adminConsentsClient: createFakeAdminConsentsClient(),
  adminMessagesClient: createFakeAdminMessagesClient(),
  contactClient: createFakeContactClient(),
  botCheckClient: createFakeBotCheckClient(),
  threadsClient: createFakeThreadsClient(),
  proposalsClient: createFakeProposalsClient(),
  heldOrdersClient: createFakeHeldOrdersClient(),
  exchangeStatusClient: createFakeExchangeStatusClient(),
  botNumbersClient: createFakeBotNumbersClient(),
  adminBotNumbersClient: createFakeAdminBotNumbersClient(),
  strategySignalsClient: createFakeStrategySignalsClient(),
  botTradesClient: createFakeBotTradesClient(),
  ...overrides,
});

/**
 * Renders the whole app on the router it has in the browser (the same route table, in memory), at one address. The tests that go through
 * `App` use this and not a `MemoryRouter`, so that `useBlocker` and the error element are the ones a visitor meets.
 */
export const renderAppRoutes = (
  route: InitialEntry,
  overrides: Partial<AppProps> = {},
): RenderResult => {
  const router = createMemoryRouter(appRoutes(fakeAppProps(overrides)), {
    initialEntries: [route],
  });
  return render(<RouterProvider router={router} />);
};
