import { Route, Routes } from 'react-router';
import type { AuthClient } from './api/authClient.js';
import type { BotsClient } from './api/botsClient.js';
import { RequireAdmin, RequireAuth, RequireGuest, RequireVerified } from './components/guards.js';
import { AuthProvider } from './contexts/AuthContext.js';
import { BotsClientProvider } from './contexts/BotsClientContext.js';
import { ThemeProvider } from './contexts/ThemeContext.js';
import { AdminBotCreatePage } from './pages/admin/bots/AdminBotCreatePage.js';
import { AdminBotDetailPage } from './pages/admin/bots/AdminBotDetailPage.js';
import { AdminBotsListPage } from './pages/admin/bots/AdminBotsListPage.js';
import { LoginPage } from './pages/auth/LoginPage.js';
import { RegisterPage } from './pages/auth/RegisterPage.js';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage.js';
import { BotDetailPage } from './pages/bots/BotDetailPage.js';
import { BotsCatalogPage } from './pages/bots/BotsCatalogPage.js';
import { ConnectionsPage } from './pages/connections/ConnectionsPage.js';
import { ExchangeAccountsPage } from './pages/exchange-accounts/ExchangeAccountsPage.js';
import { HomePage } from './pages/HomePage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';

export interface AppProps {
  readonly client: AuthClient;
  readonly botsClient: BotsClient;
}

export const App = ({ client, botsClient }: AppProps) => (
  <ThemeProvider>
    <AuthProvider client={client}>
      <BotsClientProvider client={botsClient}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route element={<RequireGuest />}>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Route>
          <Route element={<RequireAuth />}>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
          </Route>
          <Route element={<RequireVerified />}>
            <Route path="/bots" element={<BotsCatalogPage />} />
            <Route path="/bots/:id" element={<BotDetailPage />} />
            <Route path="/exchange-accounts" element={<ExchangeAccountsPage />} />
            <Route path="/connections" element={<ConnectionsPage />} />
          </Route>
          <Route element={<RequireAdmin />}>
            <Route path="/admin/bots" element={<AdminBotsListPage />} />
            <Route path="/admin/bots/new" element={<AdminBotCreatePage />} />
            <Route path="/admin/bots/:id" element={<AdminBotDetailPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BotsClientProvider>
    </AuthProvider>
  </ThemeProvider>
);
