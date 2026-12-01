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

    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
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
  });

export type Env = z.infer<typeof envSchema>;
