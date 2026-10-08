import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import type { InitialEntry } from 'react-router';
import type { AuthClient } from '../api/authClient.js';
import type { BotsClient } from '../api/botsClient.js';
import { AnnouncerProvider } from '../contexts/AnnouncerContext.js';
import { AuthProvider } from '../contexts/AuthContext.js';
import { BotsClientProvider } from '../contexts/BotsClientContext.js';
import { ThemeProvider } from '../contexts/ThemeContext.js';
import { createFakeAuthClient } from './fakeAuthClient.js';
import { createFakeBotsClient } from './fakeBotsClient.js';

export interface RenderAppOptions {
  readonly route?: InitialEntry;
  readonly client?: AuthClient;
  readonly botsClient?: BotsClient;
}

/** Renders with every provider a component may expect, at the given route. */
export const renderApp = (
  ui: ReactElement,
  {
    route = '/',
    client = createFakeAuthClient(),
    botsClient = createFakeBotsClient(),
  }: RenderAppOptions = {},
): RenderResult =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <ThemeProvider>
        <AuthProvider client={client}>
          <BotsClientProvider client={botsClient}>
            <AnnouncerProvider>{ui}</AnnouncerProvider>
          </BotsClientProvider>
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
