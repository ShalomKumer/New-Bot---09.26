/**
 * What `pnpm dev` starts, each as the arguments of one `pnpm` call: the API, the worker (its own process, docs/engine.md ADR-3) and the
 * web app. One list, so a test can say that the worker is part of it.
 */
export const DEV_PROCESSES = [
  { name: 'api', args: ['--filter', '@app/api', 'dev'] },
  { name: 'worker', args: ['--filter', '@app/api', 'dev:worker'] },
  { name: 'web', args: ['--filter', '@app/web', 'dev'] },
];
