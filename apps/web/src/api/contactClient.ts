import type { ContactTopic } from '@app/shared';
import { botCheckHeaders } from './botCheckHeader.js';
import type { HttpClient } from './http.js';

/** What a visitor sends: the address the answer should go to, the topic and the text. */
export interface VisitorMessage {
  readonly email: string;
  readonly topic: ContactTopic;
  readonly message: string;
}

/** What a signed-in account sends: no address, the operator reads it from the account itself. */
export interface AccountMessage {
  readonly topic: ContactTopic;
  readonly message: string;
}

/** Writing to the operator. Nothing here reads anything back: a message goes out and that is all. */
export interface ContactClient {
  /** `proof` is the bot check's token when the check is on (docs/bot-check.md); an account's message needs none. */
  sendAsVisitor(message: VisitorMessage, proof?: string): Promise<void>;
  sendAsAccount(message: AccountMessage): Promise<void>;
}

export interface ContactClientOptions {
  readonly http: HttpClient;
}

/** Builds the client of the contact form: each method is one call of the API. */
export const createContactClient = ({ http }: ContactClientOptions): ContactClient => ({
  sendAsVisitor: async (message, proof) => {
    await http.request<{ sent: true }>('/api/contact', {
      method: 'POST',
      body: message,
      // Nobody is signed in here: a 401 is not an expired session to renew.
      refreshOnUnauthorized: false,
      headers: botCheckHeaders(proof),
    });
  },
  sendAsAccount: async (message) => {
    await http.request<{ sent: true }>('/api/contact/me', { method: 'POST', body: message });
  },
});
