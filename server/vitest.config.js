import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    testTimeout: 30000,
    hookTimeout: 120000, // first run may download the mongod binary
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-only-jwt-secret-do-not-use-in-production',
      JWT_EXPIRES_IN: '7d',
      CORS_ORIGIN: 'http://localhost:5173',
    },
  },
});
