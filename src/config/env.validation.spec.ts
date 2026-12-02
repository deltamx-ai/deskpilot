import { validateEnv } from './env.validation.js';

const validEnvironment = {
  NODE_ENV: 'test',
  POSTGRES_PASSWORD: 'local-password',
  DATABASE_URL:
    'postgresql://deskpilot:local-password@127.0.0.1:5432/deskpilot_test',
  JWT_ACCESS_SECRET: 'test-access-secret-with-at-least-32-chars',
  REFRESH_TOKEN_PEPPER: 'test-refresh-pepper-with-at-least-32-chars',
  INVITATION_TOKEN_PEPPER: 'test-invitation-pepper-at-least-32-chars',
};

describe('validateEnv', () => {
  it('parses strings, applies defaults and converts numeric ports', () => {
    const env = validateEnv(validEnvironment);

    expect(env.NODE_ENV).toBe('test');
    expect(env.PORT).toBe(3000);
    expect(env.POSTGRES_PORT).toBe(5432);
    expect(env.REDIS_HOST).toBe('127.0.0.1');
    expect(env.REDIS_PORT).toBe(6379);
    expect(env.HEALTH_CHECK_TIMEOUT_MS).toBe(3000);
    expect(env.HEALTH_DB_TIMEOUT_MS).toBe(1500);
    expect(env.HEALTH_REDIS_TIMEOUT_MS).toBe(1000);
    expect(env.JWT_ISSUER).toBe('deskpilot');
    expect(env.JWT_AUDIENCE).toBe('deskpilot-api');
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(env.REFRESH_SESSION_TTL_SECONDS).toBe(2_592_000);
    expect(env.REFRESH_COOKIE_NAME).toBe('deskpilot_refresh');
    expect(env.REFRESH_COOKIE_SECURE).toBeUndefined();
    expect(env.REFRESH_COOKIE_SAME_SITE).toBe('lax');
    expect(env.INVITATION_URL_BASE).toBe('http://localhost:3000/invite');
    expect(env.STORAGE_ROOT).toBe('var/storage');
    expect(env.MAX_UPLOAD_BYTES).toBe(20 * 1024 * 1024);
    expect(env.EMBEDDING_PROVIDER).toBe('openai');
    expect(env.EMBEDDING_DIMENSIONS).toBe(1536);
    expect(env.RETRIEVAL_TOP_K).toBe(6);
    expect(env.RETRIEVAL_MIN_SCORE).toBe(0.2);
    expect(env.LLM_PROVIDER).toBe('openai');
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.CORS_ORIGINS).toBe('');
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.BODY_LIMIT).toBe('100kb');
    expect(env.THROTTLE_LIMIT).toBe(100);
  });

  it('fails with a clear error when DATABASE_URL is missing', () => {
    const { DATABASE_URL: _ignored, ...withoutDatabaseUrl } = validEnvironment;

    expect(() => validateEnv(withoutDatabaseUrl)).toThrow(/DATABASE_URL/);
  });

  it('rejects an invalid port', () => {
    expect(() =>
      validateEnv({ ...validEnvironment, PORT: 'not-a-port' }),
    ).toThrow(/PORT/);
  });

  it('rejects Swagger in production', () => {
    expect(() =>
      validateEnv({
        ...validEnvironment,
        NODE_ENV: 'production',
        SWAGGER_ENABLED: 'true',
      }),
    ).toThrow(/SWAGGER_ENABLED/);
  });

  it('rejects a DB probe budget that is not smaller than the readiness budget', () => {
    expect(() =>
      validateEnv({
        ...validEnvironment,
        HEALTH_CHECK_TIMEOUT_MS: '3000',
        HEALTH_DB_TIMEOUT_MS: '3000',
      }),
    ).toThrow(/HEALTH_DB_TIMEOUT_MS/);
  });

  it('rejects a Redis probe budget that is not smaller than the readiness budget', () => {
    expect(() =>
      validateEnv({
        ...validEnvironment,
        HEALTH_CHECK_TIMEOUT_MS: '1000',
        HEALTH_REDIS_TIMEOUT_MS: '1000',
      }),
    ).toThrow(/HEALTH_REDIS_TIMEOUT_MS/);
  });

  it('treats an empty Redis password as undefined', () => {
    const env = validateEnv({
      ...validEnvironment,
      REDIS_PASSWORD: '',
    });

    expect(env.REDIS_PASSWORD).toBeUndefined();
  });
});
