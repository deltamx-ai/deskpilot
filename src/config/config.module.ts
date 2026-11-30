import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './env.validation.js';

const nodeEnv = process.env.NODE_ENV ?? 'development';

/**
 * Single configuration boundary for the application.
 *
 * @nestjs/config loads `.env` (and `.env.local`) and stores the validated
 * values. Other modules must inject ConfigService instead of reading
 * `process.env` directly.
 */
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      expandVariables: true,
      envFilePath: [
        `.env.${nodeEnv}.local`,
        `.env.${nodeEnv}`,
        '.env.local',
        '.env',
      ],
      validate: validateEnv,
    }),
  ],
  exports: [ConfigModule],
})
export class AppConfigModule {}
