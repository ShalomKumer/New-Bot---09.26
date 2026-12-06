import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { StrategySignalsClient } from '../api/strategySignalsClient.js';

const StrategySignalsClientContext = createContext<StrategySignalsClient | undefined>(undefined);

export interface StrategySignalsClientProviderProps {
  readonly client: StrategySignalsClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of a strategy's history of signals. */
export const StrategySignalsClientProvider = ({
  client,
  children,
}: StrategySignalsClientProviderProps) => (
  <StrategySignalsClientContext.Provider value={client}>
    {children}
  </StrategySignalsClientContext.Provider>
);

/** The strategy signals client; only inside its provider. */
export const useStrategySignalsClient = (): StrategySignalsClient => {
  const context = useContext(StrategySignalsClientContext);
  if (context === undefined) {
    throw new Error('useStrategySignalsClient must be used within a StrategySignalsClientProvider');
  }
  return context;
};
