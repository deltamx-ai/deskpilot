import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65535);

const optionalRedisPassword = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
);

export const envSchema = z.object({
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

  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
});

export type Env = z.infer<typeof envSchema>;
