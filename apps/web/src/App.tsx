import { Route, Routes } from 'react-router';

const Placeholder = () => (
  <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
    <h1 className="text-4xl font-semibold tracking-tight">מסחר אוטומטי</h1>
    <p className="text-neutral-500 dark:text-neutral-400">בקרוב</p>
  </main>
);

export const App = () => (
  <Routes>
    <Route path="/" element={<Placeholder />} />
  </Routes>
);
