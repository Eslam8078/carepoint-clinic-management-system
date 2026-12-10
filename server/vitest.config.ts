import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'carepoint-test-secret-with-at-least-thirty-two-characters',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/unused',
      CRON_SECRET: 'carepoint-test-cron-secret-0123456789',
    },
    // Integration tests start their own MongoDB replica set (mongodb-memory-server); keep them serial and generous.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
