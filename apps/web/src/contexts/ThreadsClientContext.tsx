import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ThreadsClient } from '../api/threadsClient.js';

const ThreadsClientContext = createContext<ThreadsClient | undefined>(undefined);

export interface ThreadsClientProviderProps {
  readonly client: ThreadsClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the person's conversations with the support. */
export const ThreadsClientProvider = ({ client, children }: ThreadsClientProviderProps) => (
  <ThreadsClientContext.Provider value={client}>{children}</ThreadsClientContext.Provider>
);

/** The client of the person's conversations; only inside its provider. */
export const useThreadsClient = (): ThreadsClient => {
  const context = useContext(ThreadsClientContext);
  if (context === undefined) {
    throw new Error('useThreadsClient must be used within a ThreadsClientProvider');
  }
  return context;
};
