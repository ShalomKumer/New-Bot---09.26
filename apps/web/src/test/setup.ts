import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Without `globals: true` Testing Library cannot register its own cleanup.
afterEach(cleanup);

// `findBy*` and `waitFor` give up after 1s by default, which is not enough while the api suite is
// running beside this one (see `testTimeout` in vite.config.ts).
configure({ asyncUtilTimeout: 4000 });
