import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { ThemeProvider } from '../contexts/ThemeContext.js';

/** Renders with every provider a component may expect, at the given route. */
export const renderApp = (
  ui: ReactElement,
  { route = '/' }: { route?: string } = {},
): RenderResult =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <ThemeProvider>{ui}</ThemeProvider>
    </MemoryRouter>,
  );
