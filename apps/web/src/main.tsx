import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { createAdminAuditClient } from './api/adminAuditClient.js';
import { createAdminConsentsClient } from './api/adminConsentsClient.js';
import { createAdminMessagesClient } from './api/adminMessagesClient.js';
import { createAdminUsersClient } from './api/adminUsersClient.js';
import { createAuthClient } from './api/authClient.js';
import { createBotsClient } from './api/botsClient.js';
import { createContactClient } from './api/contactClient.js';
import { createHttpClient } from './api/http.js';
import { App } from './App.js';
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

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <App
        client={client}
        botsClient={botsClient}
        adminUsersClient={adminUsersClient}
        adminAuditClient={adminAuditClient}
        adminConsentsClient={adminConsentsClient}
        adminMessagesClient={adminMessagesClient}
        contactClient={contactClient}
        sessionSync={createBroadcastSessionSync()}
      />
    </BrowserRouter>
  </StrictMode>,
);
