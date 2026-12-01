import { testDatabaseName } from './test-environment.js';

const configuredUrl = process.env.DATABASE_URL;

if (!configuredUrl) {
  throw new Error('DATABASE_URL is required for E2E tests');
}

const configuredName = decodeURIComponent(
  new URL(configuredUrl).pathname.replace(/^\//, ''),
);

if (configuredName !== testDatabaseName || !configuredName.endsWith('_test')) {
  throw new Error(
    `E2E test process is pointed at "${configuredName}", expected "${testDatabaseName}"`,
  );
}

if (process.env.REDIS_DB !== process.env.REDIS_DB_TEST) {
  // REDIS_DB_TEST may be absent in local development; the test config still
  // forces the test Redis DB. Fail only when an explicit mismatch is present.
  if (
    process.env.REDIS_DB_TEST !== undefined &&
    process.env.REDIS_DB !== process.env.REDIS_DB_TEST
  ) {
    throw new Error(
      `E2E test Redis DB mismatch: ${process.env.REDIS_DB} vs ${process.env.REDIS_DB_TEST}`,
    );
  }
}
