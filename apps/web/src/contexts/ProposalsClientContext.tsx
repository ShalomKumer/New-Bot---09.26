import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ProposalsClient } from '../api/proposalsClient.js';

const ProposalsClientContext = createContext<ProposalsClient | undefined>(undefined);

export interface ProposalsClientProviderProps {
  readonly client: ProposalsClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the proposals of the person's manual bots. */
export const ProposalsClientProvider = ({ client, children }: ProposalsClientProviderProps) => (
  <ProposalsClientContext.Provider value={client}>{children}</ProposalsClientContext.Provider>
);

/** The proposals client; only inside its provider. */
export const useProposalsClient = (): ProposalsClient => {
  const context = useContext(ProposalsClientContext);
  if (context === undefined) {
    throw new Error('useProposalsClient must be used within a ProposalsClientProvider');
  }
  return context;
};
