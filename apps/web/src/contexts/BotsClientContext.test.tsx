import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createFakeBotsClient } from '../test/fakeBotsClient.js';
import { BotsClientProvider, useBotsClient } from './BotsClientContext.js';

const Probe = () => {
  const client = useBotsClient();
  return <p>{typeof client.listBots}</p>;
};

describe('useBotsClient', () => {
  it('throws outside a BotsClientProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow(
      'useBotsClient must be used within a BotsClientProvider',
    );
    spy.mockRestore();
  });

  it('hands the client down from the provider', () => {
    const client = createFakeBotsClient();
    render(
      <BotsClientProvider client={client}>
        <Probe />
      </BotsClientProvider>,
    );
    expect(screen.getByText('function')).toBeInTheDocument();
  });
});
