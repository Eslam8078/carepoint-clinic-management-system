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
      // Fake, test-only values. No call is ever made to Paymob from the automated tests.
      PAYMOB_SECRET_KEY: 'test_secret_key_not_real',
      PAYMOB_PUBLIC_KEY: 'test_public_key_not_real',
      PAYMOB_INTEGRATION_ID: '12345',
      PAYMOB_HMAC_SECRET: 'carepoint-test-hmac-secret-0123456789abcdef',
      PAYMOB_NOTIFICATION_URL: 'https://api.test.invalid/api/v1/webhooks/paymob',
      PAYMOB_REDIRECTION_URL: 'https://app.test.invalid/payment/result',
    },
    // Integration tests start their own MongoDB replica set (mongodb-memory-server); keep them serial and generous.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
