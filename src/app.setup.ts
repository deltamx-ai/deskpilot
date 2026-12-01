import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard } from '@nestjs/throttler';
import helmet from 'helmet';
import { AccessTokenGuard } from './auth/guards/access-token.guard.js';
import { configureAuthThrottlePolicy } from './auth/auth-throttle.policy.js';
import { JsonLogger } from './common/logger/json.logger.js';

/**
 * Shared runtime configuration used by both main.ts and the E2E tests, so the
 * tested HTTP stack matches the production one.
 */
export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const bodyLimit = configService.get<string>('BODY_LIMIT') ?? '100kb';

  configureAuthThrottlePolicy({
    limit: configService.get<number>('AUTH_THROTTLE_LIMIT') ?? 5,
    ttl: configService.get<number>('AUTH_THROTTLE_TTL_MS') ?? 60_000,
  });
  const corsOrigins = (configService.get<string>('CORS_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  app.useLogger(app.get(JsonLogger));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
        },
      },
    }),
  );

  if (corsOrigins.length > 0) {
    app.enableCors({
      origin: corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    });
  }

  const httpInstance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
    set?: (setting: string, value: unknown) => void;
  };
  httpInstance.disable?.('x-powered-by');

  if (configService.get<boolean>('TRUST_PROXY')) {
    httpInstance.set?.('trust proxy', 1);
  }

  const expressApp = app as NestExpressApplication;
  expressApp.useBodyParser('json', { limit: bodyLimit });
  expressApp.useBodyParser('urlencoded', { extended: true, limit: bodyLimit });

  // Explicit order: rate-limit first (including unauthenticated requests),
  // then authenticate. Module-level APP_GUARD ordering is not relied upon.
  app.useGlobalGuards(app.get(ThrottlerGuard), app.get(AccessTokenGuard));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
}

export function setupSwagger(app: INestApplication): void {
  const configService = app.get(ConfigService);

  if (!configService.get<boolean>('SWAGGER_ENABLED')) {
    return;
  }

  const swaggerConfig = new DocumentBuilder()
    .setTitle('DeskPilot API')
    .setDescription(
      'DeskPilot AI Knowledge Assistant backend. Authentication and infrastructure endpoints.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, { useGlobalPrefix: true });
}
