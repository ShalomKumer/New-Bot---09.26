import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { BotsClient } from '../api/botsClient.js';

const BotsClientContext = createContext<BotsClient | undefined>(undefined);

export interface BotsClientProviderProps {
  readonly client: BotsClient;
  readonly children: ReactNode;
}

export const BotsClientProvider = ({ client, children }: BotsClientProviderProps) => (
  <BotsClientContext.Provider value={client}>{children}</BotsClientContext.Provider>
);

export const useBotsClient = (): BotsClient => {
  const context = useContext(BotsClientContext);
  if (context === undefined) {
    throw new Error('useBotsClient must be used within a BotsClientProvider');
  }
  return context;
};
