import { execFileSync } from 'node:child_process';
import { Redis } from 'ioredis';
import { Client } from 'pg';
import {
  testDatabaseName,
  testDatabaseUrl,
  testRedisDb,
  testRedisHost,
  testRedisPort,
} from './test-environment.js';

async function ensureTestDatabase(): Promise<void> {
  const adminUrl = new URL(testDatabaseUrl);
  adminUrl.pathname = '/postgres';

  const admin = new Client({ connectionString: adminUrl.toString() });

  try {
    await admin.connect();
    const existing = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [testDatabaseName],
    );

    if (existing.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${testDatabaseName}"`);
    }
  } finally {
    await admin.end();
  }
}

async function resetTestDatabase(): Promise<void> {
  const client = new Client({ connectionString: testDatabaseUrl });

  try {
    await client.connect();
    await client.query(
      'TRUNCATE TABLE users, workspaces, audit_logs RESTART IDENTITY CASCADE',
    );
  } finally {
    await client.end();
  }
}

async function flushTestRedis(): Promise<void> {
  const redis = new Redis({
    host: testRedisHost,
    port: testRedisPort,
    db: testRedisDb,
    lazyConnect: true,
  });

  try {
    await redis.connect();
    await redis.flushdb();
  } finally {
    await redis.quit();
  }
}

export default async function setup(): Promise<() => Promise<void>> {
  await ensureTestDatabase();

  execFileSync('pnpm', ['db:migrate'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  });

  await resetTestDatabase();
  await flushTestRedis();

  return async () => {
    await flushTestRedis();
  };
}
