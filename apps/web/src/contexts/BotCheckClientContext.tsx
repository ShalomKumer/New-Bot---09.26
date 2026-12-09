import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { BotCheckClient } from '../api/botCheckClient.js';

const BotCheckClientContext = createContext<BotCheckClient | undefined>(undefined);

export interface BotCheckClientProviderProps {
  readonly client: BotCheckClient;
  readonly children: ReactNode;
}

/** Gives the pages of the public forms the client that asks for the check's public key. */
export const BotCheckClientProvider = ({ client, children }: BotCheckClientProviderProps) => (
  <BotCheckClientContext.Provider value={client}>{children}</BotCheckClientContext.Provider>
);

/** The bot check client; only inside its provider. */
export const useBotCheckClient = (): BotCheckClient => {
  const context = useContext(BotCheckClientContext);
  if (context === undefined) {
    throw new Error('useBotCheckClient must be used within a BotCheckClientProvider');
  }
  return context;
};
