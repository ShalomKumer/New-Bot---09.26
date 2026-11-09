import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ContactClient } from '../api/contactClient.js';

const ContactClientContext = createContext<ContactClient | undefined>(undefined);

export interface ContactClientProviderProps {
  readonly client: ContactClient;
  readonly children: ReactNode;
}

/** Gives the contact page the client of the contact form. */
export const ContactClientProvider = ({ client, children }: ContactClientProviderProps) => (
  <ContactClientContext.Provider value={client}>{children}</ContactClientContext.Provider>
);

/** The contact client; only inside its provider. */
export const useContactClient = (): ContactClient => {
  const context = useContext(ContactClientContext);
  if (context === undefined) {
    throw new Error('useContactClient must be used within a ContactClientProvider');
  }
  return context;
};
