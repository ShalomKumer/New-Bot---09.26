import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { AdminBotNumbersClient } from '../api/adminBotNumbersClient.js';

const AdminBotNumbersClientContext = createContext<AdminBotNumbersClient | undefined>(undefined);

export interface AdminBotNumbersClientProviderProps {
  readonly client: AdminBotNumbersClient;
  readonly children: ReactNode;
}

/** Gives the operator's pages below it the client of a person's numbers. */
export const AdminBotNumbersClientProvider = ({
  client,
  children,
}: AdminBotNumbersClientProviderProps) => (
  <AdminBotNumbersClientContext.Provider value={client}>
    {children}
  </AdminBotNumbersClientContext.Provider>
);

/** The operator's bot numbers client; only inside its provider. */
export const useAdminBotNumbersClient = (): AdminBotNumbersClient => {
  const context = useContext(AdminBotNumbersClientContext);
  if (context === undefined) {
    throw new Error(
      'useAdminBotNumbersClient must be used within an AdminBotNumbersClientProvider',
    );
  }
  return context;
};
