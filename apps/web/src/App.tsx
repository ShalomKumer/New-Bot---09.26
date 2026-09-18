import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout.js';
import { ThemeProvider } from './contexts/ThemeContext.js';

const Placeholder = () => (
  <Layout title="מסחר אוטומטי">
    <p className="text-neutral-500 dark:text-neutral-400">בקרוב</p>
  </Layout>
);

export const App = () => (
  <ThemeProvider>
    <Routes>
      <Route path="/" element={<Placeholder />} />
    </Routes>
  </ThemeProvider>
);
