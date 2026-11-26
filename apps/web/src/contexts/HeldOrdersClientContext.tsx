import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { HeldOrdersClient } from '../api/heldOrdersClient.js';

const HeldOrdersClientContext = createContext<HeldOrdersClient | undefined>(undefined);

export interface HeldOrdersClientProviderProps {
  readonly client: HeldOrdersClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the person's orders that wait for their decision. */
export const HeldOrdersClientProvider = ({ client, children }: HeldOrdersClientProviderProps) => (
  <HeldOrdersClientContext.Provider value={client}>{children}</HeldOrdersClientContext.Provider>
);

/** The held orders client; only inside its provider. */
export const useHeldOrdersClient = (): HeldOrdersClient => {
  const context = useContext(HeldOrdersClientContext);
  if (context === undefined) {
    throw new Error('useHeldOrdersClient must be used within a HeldOrdersClientProvider');
  }
  return context;
};
