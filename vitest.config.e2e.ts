import 'dotenv/config';
import { defineConfig } from 'vitest/config';
import { testDatabaseUrl, testRedisDb } from './test/test-environment.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    fileParallelism: false,
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD ?? 'test-password',
      JWT_ACCESS_SECRET:
        process.env.JWT_ACCESS_SECRET ??
        'test-jwt-access-secret-at-least-32-characters',
      REFRESH_TOKEN_PEPPER:
        process.env.REFRESH_TOKEN_PEPPER ??
        'test-refresh-pepper-at-least-32-characters',
      INVITATION_TOKEN_PEPPER:
        process.env.INVITATION_TOKEN_PEPPER ??
        'test-invitation-pepper-at-least-32-characters',
      STORAGE_ROOT: 'var/storage-test',
      MAX_UPLOAD_BYTES: String(20 * 1024 * 1024),
      EMBEDDING_PROVIDER: 'local',
      EMBEDDING_DIMENSIONS: '1536',
      RETRIEVAL_TOP_K: '6',
      RETRIEVAL_MIN_SCORE: '0.2',
      LLM_PROVIDER: 'local',
      REDIS_DB: String(testRedisDb),
      SWAGGER_ENABLED: 'true',
      CORS_ORIGINS: 'https://allowed.example',
      BODY_LIMIT: '100kb',
      TRUST_PROXY: 'false',
      AUTH_THROTTLE_LIMIT: '5',
      AUTH_THROTTLE_TTL_MS: '60000',
    },
  },
});
