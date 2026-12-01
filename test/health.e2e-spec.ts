import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import { HealthDatabaseProbe } from './../src/health/health-database.probe.js';
import { RedisService } from './../src/infrastructure/redis/redis.service.js';

describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('resolves the Drizzle provider through Nest DI', () => {
    expect(app.get(DRIZZLE)).toBeDefined();
  });

  it('GET /api/v1/health/live does not depend on PostgreSQL or Redis', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    expect(response.body).toMatchObject({ status: 'ok' });
    expect(typeof response.body.uptimeSeconds).toBe('number');
  });

  it('GET /api/v1/health/ready reports PostgreSQL and Redis as up', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'ok',
      checks: {
        database: { status: 'up' },
        redis: { status: 'up' },
      },
    });
  });

  it('GET /api/v1/health/ready returns 503 when dependencies are down', async () => {
    const failingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(HealthDatabaseProbe)
      .useValue({ ping: vi.fn().mockRejectedValue(new Error('down')) })
      .overrideProvider(RedisService)
      .useValue({ ping: vi.fn().mockRejectedValue(new Error('down')) })
      .compile();

    const failingApp = failingModule.createNestApplication({
      bodyParser: false,
    });
    configureApp(failingApp);
    await failingApp.init();

    try {
      const response = await request(failingApp.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(503);

      expect(response.body).toMatchObject({
        status: 'error',
        checks: {
          database: { status: 'down' },
          redis: { status: 'down' },
        },
      });
    } finally {
      await failingApp.close();
    }
  });
});
