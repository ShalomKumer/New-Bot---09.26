import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { BotTradesClient } from '../api/botTradesClient.js';

const BotTradesClientContext = createContext<BotTradesClient | undefined>(undefined);

export interface BotTradesClientProviderProps {
  readonly client: BotTradesClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the list of a bot's trades. */
export const BotTradesClientProvider = ({ client, children }: BotTradesClientProviderProps) => (
  <BotTradesClientContext.Provider value={client}>{children}</BotTradesClientContext.Provider>
);

/** The bot trades client; only inside its provider. */
export const useBotTradesClient = (): BotTradesClient => {
  const context = useContext(BotTradesClientContext);
  if (context === undefined) {
    throw new Error('useBotTradesClient must be used within a BotTradesClientProvider');
  }
  return context;
};
