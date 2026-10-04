import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // Same origin in the browser: auth cookies are first-party and CORS never
    // enters the picture during development.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // `pnpm verify` runs the web and api suites at once and jsdom is slow under that load: a test
    // that takes 5s there takes 1s alone. The timeout is for the machine, not for the test.
    testTimeout: 15_000,
  },
});
