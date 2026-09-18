import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';
import { createFakeAuthClient } from './test/fakeAuthClient.js';

describe('App', () => {
  it('renders the home route', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App client={createFakeAuthClient()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'מסחר אוטומטי' })).toBeInTheDocument();
  });
});
