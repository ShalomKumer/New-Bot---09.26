import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { createAdminAuditClient } from './api/adminAuditClient.js';
import { createAdminBotNumbersClient } from './api/adminBotNumbersClient.js';
import { createAdminConsentsClient } from './api/adminConsentsClient.js';
import { createAdminMessagesClient } from './api/adminMessagesClient.js';
import { createAdminUsersClient } from './api/adminUsersClient.js';
import { createAuthClient } from './api/authClient.js';
import { createBotNumbersClient } from './api/botNumbersClient.js';
import { createStrategySignalsClient } from './api/strategySignalsClient.js';
import { createBotTradesClient } from './api/botTradesClient.js';
import { createBotsClient } from './api/botsClient.js';
import { createBotCheckClient } from './api/botCheckClient.js';
import { createContactClient } from './api/contactClient.js';
import { createHttpClient } from './api/http.js';
import { createProposalsClient } from './api/proposalsClient.js';
import { createHeldOrdersClient } from './api/heldOrdersClient.js';
import { createExchangeStatusClient } from './api/exchangeStatusClient.js';
import { createThreadsClient } from './api/threadsClient.js';
import { createAppRouter } from './appRouter.js';
import { createBroadcastSessionSync } from './lib/sessionSync.js';
import './styles/globals.css';

const container = document.getElementById('root');
if (container === null) throw new Error('index.html is missing the #root element');

// One http layer shared by every client, so a burst of requests across auth,
// bots/connections and the operator's pages still rotates the refresh token exactly once.
const http = createHttpClient({ baseUrl: import.meta.env.VITE_API_URL ?? '' });
const client = createAuthClient({ http });
const botsClient = createBotsClient({ http });
const adminUsersClient = createAdminUsersClient({ http });
const adminAuditClient = createAdminAuditClient({ http });
const adminConsentsClient = createAdminConsentsClient({ http });
const adminMessagesClient = createAdminMessagesClient({ http });
const contactClient = createContactClient({ http });
const botCheckClient = createBotCheckClient({ http });
const threadsClient = createThreadsClient({ http });
const proposalsClient = createProposalsClient({ http });
const heldOrdersClient = createHeldOrdersClient({ http });
const exchangeStatusClient = createExchangeStatusClient({ http });
const botNumbersClient = createBotNumbersClient({ http });
const adminBotNumbersClient = createAdminBotNumbersClient({ http });
const strategySignalsClient = createStrategySignalsClient({ http });
const botTradesClient = createBotTradesClient({ http });

// A data router, for `useBlocker` only (docs/design/foundations.md, ADR-2): the app is one catch-all route.
const router = createAppRouter({
  client,
  botsClient,
  adminUsersClient,
  adminAuditClient,
  adminConsentsClient,
  adminMessagesClient,
  contactClient,
  botCheckClient,
  threadsClient,
  proposalsClient,
  heldOrdersClient,
  exchangeStatusClient,
  botNumbersClient,
  adminBotNumbersClient,
  strategySignalsClient,
  botTradesClient,
  sessionSync: createBroadcastSessionSync(),
});

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
