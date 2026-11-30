import { validateEnv } from './env.validation.js';

const validEnvironment = {
  NODE_ENV: 'test',
  POSTGRES_PASSWORD: 'local-password',
  DATABASE_URL:
    'postgresql://deskpilot:local-password@127.0.0.1:5432/deskpilot_test',
};

describe('validateEnv', () => {
  it('parses strings, applies defaults and converts numeric ports', () => {
    const env = validateEnv(validEnvironment);

    expect(env.NODE_ENV).toBe('test');
    expect(env.PORT).toBe(3000);
    expect(env.POSTGRES_PORT).toBe(5432);
    expect(env.REDIS_HOST).toBe('127.0.0.1');
    expect(env.REDIS_PORT).toBe(6379);
    expect(env.SWAGGER_ENABLED).toBe(true);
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

  it('treats an empty Redis password as undefined', () => {
    const env = validateEnv({
      ...validEnvironment,
      REDIS_PASSWORD: '',
    });

    expect(env.REDIS_PASSWORD).toBeUndefined();
  });
});
