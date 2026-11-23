import { spawn } from 'node:child_process';
import { DEV_PROCESSES } from './dev-processes.mjs';

/**
 * `pnpm dev`: starts the API, the worker and the web app side by side, each with its own watcher. If one stops with an error the others are
 * stopped too, so a half-running system is never left behind. (pnpm's own `-r --parallel` runs only one script name per package, and the
 * worker is a second script of the API's package.)
 */
const children = DEV_PROCESSES.map(({ name, args }) => {
  const child = spawn('pnpm', args, { stdio: 'inherit', shell: true });
  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[dev] ${name} stopped with code ${String(code)}; stopping the rest.`);
      process.exitCode = code;
      stopAll();
    }
  });
  return child;
});

function stopAll() {
  for (const child of children) child.kill();
}

process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
