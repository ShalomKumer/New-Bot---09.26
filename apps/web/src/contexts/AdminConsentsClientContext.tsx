import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { AdminConsentsClient } from '../api/adminConsentsClient.js';

const AdminConsentsClientContext = createContext<AdminConsentsClient | undefined>(undefined);

export interface AdminConsentsClientProviderProps {
  readonly client: AdminConsentsClient;
  readonly children: ReactNode;
}

export const AdminConsentsClientProvider = ({
  client,
  children,
}: AdminConsentsClientProviderProps) => (
  <AdminConsentsClientContext.Provider value={client}>
    {children}
  </AdminConsentsClientContext.Provider>
);

export const useAdminConsentsClient = (): AdminConsentsClient => {
  const context = useContext(AdminConsentsClientContext);
  if (context === undefined) {
    throw new Error('useAdminConsentsClient must be used within an AdminConsentsClientProvider');
  }
  return context;
};
