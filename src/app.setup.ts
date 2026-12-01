import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { JsonLogger } from './common/logger/json.logger.js';

/**
 * Shared runtime configuration used by both main.ts and the E2E tests, so the
 * tested HTTP stack matches the production one.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  app.useLogger(app.get(JsonLogger));

  const httpInstance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
  };
  httpInstance.disable?.('x-powered-by');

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

  if (configService.get<boolean>('SWAGGER_ENABLED') === false) {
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
