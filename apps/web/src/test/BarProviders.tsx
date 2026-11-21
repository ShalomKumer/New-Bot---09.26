import { useState } from 'react';
import type { ReactNode } from 'react';
import { AdminMessagesClientProvider } from '../contexts/AdminMessagesClientContext.js';
import { ThreadsClientProvider } from '../contexts/ThreadsClientContext.js';
import { UnreadCountProvider } from '../contexts/UnreadCountContext.js';
import { createFakeAdminMessagesClient } from './fakeAdminMessagesClient.js';
import { createFakeThreadsClient } from './fakeThreadsClient.js';

/**
 * What the bar at the top needs for its number, for a test that builds its own providers (inside `AuthProvider` and a router) and
 * renders a page with the bar. A test that goes through `renderApp` already has all of it. The fakes are made once, so a re-render
 * does not make the bar ask again.
 */
export const BarProviders = ({ children }: { readonly children: ReactNode }) => {
  const [adminMessages] = useState(() => createFakeAdminMessagesClient());
  const [threads] = useState(() => createFakeThreadsClient());
  return (
    <AdminMessagesClientProvider client={adminMessages}>
      <ThreadsClientProvider client={threads}>
        <UnreadCountProvider>{children}</UnreadCountProvider>
      </ThreadsClientProvider>
    </AdminMessagesClientProvider>
  );
};
