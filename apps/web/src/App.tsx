import { Route, Routes } from 'react-router';
import type { AuthClient } from './api/authClient.js';
import { Layout } from './components/Layout.js';
import { AuthProvider } from './contexts/AuthContext.js';
import { ThemeProvider } from './contexts/ThemeContext.js';
import { LoginPage } from './pages/auth/LoginPage.js';
import { RegisterPage } from './pages/auth/RegisterPage.js';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage.js';

export interface AppProps {
  readonly client: AuthClient;
}

const Placeholder = () => (
  <Layout title="מסחר אוטומטי">
    <p className="text-neutral-500 dark:text-neutral-400">בקרוב</p>
  </Layout>
);

export const App = ({ client }: AppProps) => (
  <ThemeProvider>
    <AuthProvider client={client}>
      <Routes>
        <Route path="/" element={<Placeholder />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Routes>
    </AuthProvider>
  </ThemeProvider>
);
