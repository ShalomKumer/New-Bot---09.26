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
    // One argon2 check (64 MiB, 3 passes) takes ~90 ms on an idle machine, ~300 ms on average
    // while four workers hash at once, and over a second at the worst. The lock tests check 7-12
    // passwords one after another, so vitest's default 5 s was a few times their idle cost and
    // they timed out under load. A test that times out cannot be stopped: its requests go on into
    // the next test, which is how one timeout became a second, unrelated failure.
    testTimeout: 20_000,
  },
});
