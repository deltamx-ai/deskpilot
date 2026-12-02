import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65535);

const optionalRedisPassword = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
);

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: portSchema.default(3000),

    POSTGRES_DB: z.string().min(1).default('deskpilot'),
    POSTGRES_USER: z.string().min(1).default('deskpilot'),
    POSTGRES_PASSWORD: z.string().min(1),
    POSTGRES_PORT: portSchema.default(5432),
    DATABASE_URL: z.string().url(),

    REDIS_HOST: z.string().min(1).default('127.0.0.1'),
    REDIS_PORT: portSchema.default(6379),
    REDIS_PASSWORD: optionalRedisPassword,
    REDIS_DB: z.coerce.number().int().min(0).max(15).default(0),

    HEALTH_CHECK_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60_000)
      .default(3_000),
    HEALTH_DB_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60_000)
      .default(1_500),
    HEALTH_REDIS_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60_000)
      .default(1_000),

    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_ISSUER: z.string().min(1).default('deskpilot'),
    JWT_AUDIENCE: z.string().min(1).default('deskpilot-api'),
    JWT_ACCESS_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(86_400)
      .default(900),

    REFRESH_TOKEN_PEPPER: z.string().min(32),
    REFRESH_SESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(300)
      .max(31_536_000)
      .default(2_592_000),
    REFRESH_COOKIE_NAME: z.string().min(1).default('deskpilot_refresh'),
    REFRESH_COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) =>
        value === undefined ? undefined : value === 'true',
      ),
    REFRESH_COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    REFRESH_COOKIE_DOMAIN: z
      .string()
      .optional()
      .transform((value) => (value === '' ? undefined : value)),

    INVITATION_TOKEN_PEPPER: z.string().min(32),

    STORAGE_ROOT: z.string().min(1).default('var/storage'),
    MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .min(1_024)
      .max(100 * 1024 * 1024)
      .default(20 * 1024 * 1024),

    EMBEDDING_PROVIDER: z.enum(['openai', 'local']).default('openai'),
    OPENAI_API_KEY: z.string().min(1).optional(),
    OPENAI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
    EMBEDDING_MODEL: z.string().min(1).default('text-embedding-3-small'),
    EMBEDDING_DIMENSIONS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3072)
      .default(1536),
    EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(256).default(32),

    RETRIEVAL_TOP_K: z.coerce.number().int().min(1).max(50).default(6),
    RETRIEVAL_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.2),

    LLM_PROVIDER: z.enum(['openai', 'local']).default('openai'),
    OPENAI_LLM_MODEL: z.string().min(1).default('gpt-4.1-mini'),
    INVITATION_URL_BASE: z
      .string()
      .url()
      .default('http://localhost:3000/invite'),

    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    CORS_ORIGINS: z.string().default(''),
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    BODY_LIMIT: z.string().min(1).default('100kb'),
    THROTTLE_TTL_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(3_600_000)
      .default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().min(1).max(100_000).default(100),
    AUTH_THROTTLE_TTL_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(3_600_000)
      .default(60_000),
    AUTH_THROTTLE_LIMIT: z.coerce.number().int().min(1).max(1_000).default(5),
  })
  .refine((env) => env.HEALTH_DB_TIMEOUT_MS < env.HEALTH_CHECK_TIMEOUT_MS, {
    message:
      'HEALTH_DB_TIMEOUT_MS must be smaller than HEALTH_CHECK_TIMEOUT_MS',
    path: ['HEALTH_DB_TIMEOUT_MS'],
  })
  .refine((env) => env.HEALTH_REDIS_TIMEOUT_MS < env.HEALTH_CHECK_TIMEOUT_MS, {
    message:
      'HEALTH_REDIS_TIMEOUT_MS must be smaller than HEALTH_CHECK_TIMEOUT_MS',
    path: ['HEALTH_REDIS_TIMEOUT_MS'],
  })
  .refine((env) => !(env.NODE_ENV === 'production' && env.SWAGGER_ENABLED), {
    message: 'SWAGGER_ENABLED must be false when NODE_ENV=production',
    path: ['SWAGGER_ENABLED'],
  });

export type Env = z.infer<typeof envSchema>;
