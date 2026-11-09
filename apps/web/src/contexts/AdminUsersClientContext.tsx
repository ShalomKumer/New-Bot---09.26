import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { AdminUsersClient } from '../api/adminUsersClient.js';

const AdminUsersClientContext = createContext<AdminUsersClient | undefined>(undefined);

export interface AdminUsersClientProviderProps {
  readonly client: AdminUsersClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the operator's list of people. */
export const AdminUsersClientProvider = ({ client, children }: AdminUsersClientProviderProps) => (
  <AdminUsersClientContext.Provider value={client}>{children}</AdminUsersClientContext.Provider>
);

/** The client of the operator's list of people; only inside its provider. */
export const useAdminUsersClient = (): AdminUsersClient => {
  const context = useContext(AdminUsersClientContext);
  if (context === undefined) {
    throw new Error('useAdminUsersClient must be used within an AdminUsersClientProvider');
  }
  return context;
};
