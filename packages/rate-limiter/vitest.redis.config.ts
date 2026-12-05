import { defineConfig } from 'vitest/config';

// Needs a real Redis: REDIS_URL=redis://localhost:6379 npm run test:integration
export default defineConfig({
  test: { globals: true, environment: 'node', include: ['tests/redis/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 20_000 },
});
