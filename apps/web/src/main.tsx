import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { createAuthClient } from './api/authClient.js';
import { createBotsClient } from './api/botsClient.js';
import { createHttpClient } from './api/http.js';
import { App } from './App.js';
import './styles/globals.css';

const container = document.getElementById('root');
if (container === null) throw new Error('index.html is missing the #root element');

const baseUrl = import.meta.env.VITE_API_URL ?? '';
// One http layer shared by both clients, so a burst of requests across auth
// and bots/connections still rotates the refresh token exactly once.
const http = createHttpClient({ baseUrl });
const client = createAuthClient({ baseUrl, http });
const botsClient = createBotsClient({ http });

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <App client={client} botsClient={botsClient} />
    </BrowserRouter>
  </StrictMode>,
);
