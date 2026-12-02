import { defineConfig } from 'vitest/config';

// Integration tests need a real Redis: REDIS_URL=redis://localhost:6379 npm run test:integration
export default defineConfig({
  test: {
    include:     ['tests/integration/**/*.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
