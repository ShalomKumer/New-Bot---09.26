import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { BotNumbersClient } from '../api/botNumbersClient.js';

const BotNumbersClientContext = createContext<BotNumbersClient | undefined>(undefined);

export interface BotNumbersClientProviderProps {
  readonly client: BotNumbersClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the numbers of the person's own bots. */
export const BotNumbersClientProvider = ({ client, children }: BotNumbersClientProviderProps) => (
  <BotNumbersClientContext.Provider value={client}>{children}</BotNumbersClientContext.Provider>
);

/** The bot numbers client; only inside its provider. */
export const useBotNumbersClient = (): BotNumbersClient => {
  const context = useContext(BotNumbersClientContext);
  if (context === undefined) {
    throw new Error('useBotNumbersClient must be used within a BotNumbersClientProvider');
  }
  return context;
};
