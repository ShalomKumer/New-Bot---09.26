import { Route, Routes } from 'react-router';
import type { AuthClient } from './api/authClient.js';
import { RequireAuth, RequireGuest } from './components/guards.js';
import { AuthProvider } from './contexts/AuthContext.js';
import { ThemeProvider } from './contexts/ThemeContext.js';
import { LoginPage } from './pages/auth/LoginPage.js';
import { RegisterPage } from './pages/auth/RegisterPage.js';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage.js';
import { HomePage } from './pages/HomePage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';

export interface AppProps {
  readonly client: AuthClient;
}

export const App = ({ client }: AppProps) => (
  <ThemeProvider>
    <AuthProvider client={client}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route element={<RequireGuest />}>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AuthProvider>
  </ThemeProvider>
);
