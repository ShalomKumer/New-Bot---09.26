import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Every test file that calls useMemoryMongo() spins up its own real
    // mongod via mongodb-memory-server. Running all of them at once (the
    // default, one worker per file) starves the machine under load and
    // makes fire-and-forget audit-log writes intermittently lose the race
    // against the test's own immediate read - flaky, not a code bug, but
    // real enough to see in CI. Capping parallelism removes the contention
    // instead of chasing the symptom in each test file.
    minWorkers: 1,
    maxWorkers: 4,
  },
});
