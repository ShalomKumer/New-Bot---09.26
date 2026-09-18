import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { createAuthClient } from './api/authClient.js';
import { App } from './App.js';
import './styles/globals.css';

const container = document.getElementById('root');
if (container === null) throw new Error('index.html is missing the #root element');

const client = createAuthClient({ baseUrl: import.meta.env.VITE_API_URL ?? '' });

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <App client={client} />
    </BrowserRouter>
  </StrictMode>,
);
