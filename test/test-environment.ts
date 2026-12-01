import 'dotenv/config';

function getDatabaseName(databaseUrl: string): string {
  return decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ''));
}

function buildTestDatabaseUrl(): string {
  const explicitUrl = process.env.DATABASE_URL_TEST?.trim();
  const baseUrl = explicitUrl ?? process.env.DATABASE_URL?.trim();

  if (!baseUrl) {
    throw new Error(
      'DATABASE_URL_TEST (or DATABASE_URL) is required for E2E tests',
    );
  }

  const url = new URL(baseUrl);
  let databaseName = getDatabaseName(baseUrl);

  if (!databaseName.endsWith('_test')) {
    if (explicitUrl) {
      throw new Error(
        `E2E database must end with "_test"; received "${databaseName}"`,
      );
    }

    databaseName = `${databaseName.replace(/_dev$/, '')}_test`;
    url.pathname = `/${databaseName}`;
  }

  if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
    throw new Error(`Unsafe E2E database name: ${databaseName}`);
  }

  return url.toString();
}

export const testDatabaseUrl = buildTestDatabaseUrl();
export const testDatabaseName = getDatabaseName(testDatabaseUrl);

export const testRedisHost = process.env.REDIS_HOST ?? '127.0.0.1';
export const testRedisPort = Number(process.env.REDIS_PORT ?? 6379);
export const testRedisDb = Number(process.env.REDIS_DB_TEST ?? 1);

if (!testDatabaseName.endsWith('_test')) {
  throw new Error(
    `Refusing to run E2E tests against non-test database "${testDatabaseName}"`,
  );
}

if (!Number.isInteger(testRedisDb) || testRedisDb < 0 || testRedisDb > 15) {
  throw new Error(`Invalid REDIS_DB_TEST: ${process.env.REDIS_DB_TEST}`);
}
