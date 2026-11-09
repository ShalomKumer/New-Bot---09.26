import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { AdminMessagesClient } from '../api/adminMessagesClient.js';

const AdminMessagesClientContext = createContext<AdminMessagesClient | undefined>(undefined);

export interface AdminMessagesClientProviderProps {
  readonly client: AdminMessagesClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the operator's inbox. */
export const AdminMessagesClientProvider = ({
  client,
  children,
}: AdminMessagesClientProviderProps) => (
  <AdminMessagesClientContext.Provider value={client}>
    {children}
  </AdminMessagesClientContext.Provider>
);

/** The client of the operator's inbox; only inside its provider. */
export const useAdminMessagesClient = (): AdminMessagesClient => {
  const context = useContext(AdminMessagesClientContext);
  if (context === undefined) {
    throw new Error('useAdminMessagesClient must be used within an AdminMessagesClientProvider');
  }
  return context;
};
