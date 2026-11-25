import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Vite writes an asset under 4 kB into the page as a `data:` address by default. The page runs under a content security policy
    // that allows images and fonts from the site only, so every asset stays a file (`src/theme-script.test.ts` reads this line).
    assetsInlineLimit: 0,
  },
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
    // jsdom is slow under load: a test that takes 5s in a busy run takes 1s alone. The root `test:run` now runs
    // shared, api and web one after the other (docs/roadmap.md, "Open items"), but a machine busy with
    // other work is still slow. The timeout is for the machine, not for the test.
    testTimeout: 15_000,
  },
});
