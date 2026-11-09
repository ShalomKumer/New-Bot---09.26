import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { BotsClient } from '../api/botsClient.js';

const BotsClientContext = createContext<BotsClient | undefined>(undefined);

export interface BotsClientProviderProps {
  readonly client: BotsClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the strategies, the guides and the person's own bots. */
export const BotsClientProvider = ({ client, children }: BotsClientProviderProps) => (
  <BotsClientContext.Provider value={client}>{children}</BotsClientContext.Provider>
);

/** The bots client; only inside its provider. */
export const useBotsClient = (): BotsClient => {
  const context = useContext(BotsClientContext);
  if (context === undefined) {
    throw new Error('useBotsClient must be used within a BotsClientProvider');
  }
  return context;
};
