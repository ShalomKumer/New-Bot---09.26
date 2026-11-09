import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { AdminAuditClient } from '../api/adminAuditClient.js';

const AdminAuditClientContext = createContext<AdminAuditClient | undefined>(undefined);

export interface AdminAuditClientProviderProps {
  readonly client: AdminAuditClient;
  readonly children: ReactNode;
}

/** Gives the pages below it the client of the security log. */
export const AdminAuditClientProvider = ({ client, children }: AdminAuditClientProviderProps) => (
  <AdminAuditClientContext.Provider value={client}>{children}</AdminAuditClientContext.Provider>
);

/** The client of the security log; only inside its provider. */
export const useAdminAuditClient = (): AdminAuditClient => {
  const context = useContext(AdminAuditClientContext);
  if (context === undefined) {
    throw new Error('useAdminAuditClient must be used within an AdminAuditClientProvider');
  }
  return context;
};
