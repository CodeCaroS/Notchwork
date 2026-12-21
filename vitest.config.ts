import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // API tests start the real server and talk to Postgres; give them room.
    testTimeout: 20_000,
    hookTimeout: 90_000,
    fileParallelism: false,
  },
});
