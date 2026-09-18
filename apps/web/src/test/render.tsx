import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import type { AuthClient } from '../api/authClient.js';
import { AuthProvider } from '../contexts/AuthContext.js';
import { ThemeProvider } from '../contexts/ThemeContext.js';
import { createFakeAuthClient } from './fakeAuthClient.js';

export interface RenderAppOptions {
  readonly route?: string;
  readonly client?: AuthClient;
}

/** Renders with every provider a component may expect, at the given route. */
export const renderApp = (
  ui: ReactElement,
  { route = '/', client = createFakeAuthClient() }: RenderAppOptions = {},
): RenderResult =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <ThemeProvider>
        <AuthProvider client={client}>{ui}</AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
