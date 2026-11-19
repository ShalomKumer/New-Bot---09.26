import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { installDialogStandIn } from './dialogStandIn.js';

// A modal `<dialog>` is a browser's own; jsdom has none, so the parts a test can see are stood in for (see the file).
installDialogStandIn();

// Without `globals: true` Testing Library cannot register its own cleanup.
afterEach(cleanup);

// `findBy*` and `waitFor` give up after 1s by default, which is not enough while the api suite is
// running beside this one (see `testTimeout` in vite.config.ts).
configure({ asyncUtilTimeout: 4000 });
