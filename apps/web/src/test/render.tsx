import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { InitialEntry } from 'react-router';
import type { AdminAuditClient } from '../api/adminAuditClient.js';
import type { AdminBotNumbersClient } from '../api/adminBotNumbersClient.js';
import type { AdminConsentsClient } from '../api/adminConsentsClient.js';
import type { AdminMessagesClient } from '../api/adminMessagesClient.js';
import type { AdminUsersClient } from '../api/adminUsersClient.js';
import type { AuthClient } from '../api/authClient.js';
import type { BotNumbersClient } from '../api/botNumbersClient.js';
import type { StrategySignalsClient } from '../api/strategySignalsClient.js';
import type { BotTradesClient } from '../api/botTradesClient.js';
import type { BotsClient } from '../api/botsClient.js';
import type { BotCheckClient } from '../api/botCheckClient.js';
import type { ContactClient } from '../api/contactClient.js';
import type { ProposalsClient } from '../api/proposalsClient.js';
import type { HeldOrdersClient } from '../api/heldOrdersClient.js';
import type { ExchangeStatusClient } from '../api/exchangeStatusClient.js';
import type { ThreadsClient } from '../api/threadsClient.js';
import type { SessionSync } from '../lib/sessionSync.js';
import { AdminAuditClientProvider } from '../contexts/AdminAuditClientContext.js';
import { AdminBotNumbersClientProvider } from '../contexts/AdminBotNumbersClientContext.js';
import { AdminConsentsClientProvider } from '../contexts/AdminConsentsClientContext.js';
import { AdminMessagesClientProvider } from '../contexts/AdminMessagesClientContext.js';
import { AdminUsersClientProvider } from '../contexts/AdminUsersClientContext.js';
import { AmountsProvider } from '../contexts/amounts/AmountsContext.js';
import { AnnouncerProvider } from '../contexts/AnnouncerContext.js';
import { AuthProvider } from '../contexts/AuthContext.js';
import { BotNumbersClientProvider } from '../contexts/BotNumbersClientContext.js';
import { StrategySignalsClientProvider } from '../contexts/StrategySignalsClientContext.js';
import { BotTradesClientProvider } from '../contexts/BotTradesClientContext.js';
import { BotsClientProvider } from '../contexts/BotsClientContext.js';
import { BotCheckClientProvider } from '../contexts/BotCheckClientContext.js';
import { ContactClientProvider } from '../contexts/ContactClientContext.js';
import { ProposalsClientProvider } from '../contexts/ProposalsClientContext.js';
import { ThemeProvider } from '../contexts/ThemeContext.js';
import { ThreadsClientProvider } from '../contexts/ThreadsClientContext.js';
import { UnreadCountProvider } from '../contexts/UnreadCountContext.js';
import { WaitingDecisionsProvider } from '../contexts/WaitingDecisionsContext.js';
import { HeldOrdersClientProvider } from '../contexts/HeldOrdersClientContext.js';
import { ExchangeStatusClientProvider } from '../contexts/ExchangeStatusClientContext.js';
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

export interface RenderAppOptions {
  readonly route?: InitialEntry;
  readonly client?: AuthClient;
  readonly botsClient?: BotsClient;
  readonly adminUsersClient?: AdminUsersClient;
  readonly adminAuditClient?: AdminAuditClient;
  readonly adminConsentsClient?: AdminConsentsClient;
  readonly adminMessagesClient?: AdminMessagesClient;
  readonly contactClient?: ContactClient;
  readonly botCheckClient?: BotCheckClient;
  readonly threadsClient?: ThreadsClient;
  readonly proposalsClient?: ProposalsClient;
  readonly heldOrdersClient?: HeldOrdersClient;
  readonly exchangeStatusClient?: ExchangeStatusClient;
  readonly botNumbersClient?: BotNumbersClient;
  readonly adminBotNumbersClient?: AdminBotNumbersClient;
  readonly strategySignalsClient?: StrategySignalsClient;
  readonly botTradesClient?: BotTradesClient;
  /** The line to the other tabs; nobody by default. */
  readonly sessionSync?: SessionSync;
}

/** Renders with every provider a component may expect, on the router the app has in the browser, at the given route. */
export const renderApp = (
  ui: ReactElement,
  {
    route = '/',
    client = createFakeAuthClient(),
    botsClient = createFakeBotsClient(),
    adminUsersClient = createFakeAdminUsersClient(),
    adminAuditClient = createFakeAdminAuditClient(),
    adminConsentsClient = createFakeAdminConsentsClient(),
    adminMessagesClient = createFakeAdminMessagesClient(),
    contactClient = createFakeContactClient(),
    botCheckClient = createFakeBotCheckClient(),
    threadsClient = createFakeThreadsClient(),
    proposalsClient = createFakeProposalsClient(),
    heldOrdersClient = createFakeHeldOrdersClient(),
    exchangeStatusClient = createFakeExchangeStatusClient(),
    botNumbersClient = createFakeBotNumbersClient(),
    adminBotNumbersClient = createFakeAdminBotNumbersClient(),
    strategySignalsClient = createFakeStrategySignalsClient(),
    botTradesClient = createFakeBotTradesClient(),
    sessionSync,
  }: RenderAppOptions = {},
): RenderResult => {
  const providers = (
    <ThemeProvider>
      <AuthProvider client={client} sync={sessionSync}>
        <BotsClientProvider client={botsClient}>
          <AdminUsersClientProvider client={adminUsersClient}>
            <AdminAuditClientProvider client={adminAuditClient}>
              <AdminConsentsClientProvider client={adminConsentsClient}>
                <AdminMessagesClientProvider client={adminMessagesClient}>
                  <ContactClientProvider client={contactClient}>
                    <BotCheckClientProvider client={botCheckClient}>
                      <ThreadsClientProvider client={threadsClient}>
                        <ProposalsClientProvider client={proposalsClient}>
                          <HeldOrdersClientProvider client={heldOrdersClient}>
                            <ExchangeStatusClientProvider client={exchangeStatusClient}>
                              <BotNumbersClientProvider client={botNumbersClient}>
                                <AdminBotNumbersClientProvider client={adminBotNumbersClient}>
                                  <StrategySignalsClientProvider client={strategySignalsClient}>
                                    <BotTradesClientProvider client={botTradesClient}>
                                      <UnreadCountProvider>
                                        <WaitingDecisionsProvider>
                                          <AmountsProvider>
                                            <AnnouncerProvider>{ui}</AnnouncerProvider>
                                          </AmountsProvider>
                                        </WaitingDecisionsProvider>
                                      </UnreadCountProvider>
                                    </BotTradesClientProvider>
                                  </StrategySignalsClientProvider>
                                </AdminBotNumbersClientProvider>
                              </BotNumbersClientProvider>
                            </ExchangeStatusClientProvider>
                          </HeldOrdersClientProvider>
                        </ProposalsClientProvider>
                      </ThreadsClientProvider>
                    </BotCheckClientProvider>
                  </ContactClientProvider>
                </AdminMessagesClientProvider>
              </AdminConsentsClientProvider>
            </AdminAuditClientProvider>
          </AdminUsersClientProvider>
        </BotsClientProvider>
      </AuthProvider>
    </ThemeProvider>
  );
  // The router a visitor has: a data router, one catch-all route (`useBlocker` needs it; docs/design/foundations.md, ADR-2).
  const router = createMemoryRouter([{ path: '*', element: providers }], {
    initialEntries: [route],
  });
  return render(<RouterProvider router={router} />);
};
