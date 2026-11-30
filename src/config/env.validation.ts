import { envSchema, type Env } from './env.schema.js';

/**
 * Validates the merged environment once during ConfigModule initialization.
 * Throwing here aborts application startup instead of failing on first use.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const path =
          issue.path.length > 0 ? issue.path.join('.') : 'environment';
        return `${path}: ${issue.message}`;
      })
      .join('; ');

    throw new Error(`Environment validation failed: ${details}`);
  }

  return result.data;
}
