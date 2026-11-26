import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ExchangeStatusClient } from '../api/exchangeStatusClient.js';

const ExchangeStatusClientContext = createContext<ExchangeStatusClient | undefined>(undefined);

export interface ExchangeStatusClientProviderProps {
  readonly client: ExchangeStatusClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the exchanges the person's bots stand on. */
export const ExchangeStatusClientProvider = ({
  client,
  children,
}: ExchangeStatusClientProviderProps) => (
  <ExchangeStatusClientContext.Provider value={client}>
    {children}
  </ExchangeStatusClientContext.Provider>
);

/** The exchange status client; only inside its provider. */
export const useExchangeStatusClient = (): ExchangeStatusClient => {
  const context = useContext(ExchangeStatusClientContext);
  if (context === undefined) {
    throw new Error('useExchangeStatusClient must be used within a ExchangeStatusClientProvider');
  }
  return context;
};
