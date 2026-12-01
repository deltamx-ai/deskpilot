import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

describe('HTTP security defaults (e2e)', () => {
  let app: INestApplication<App>;
  let previousCorsOrigins: string | undefined;

  beforeAll(async () => {
    previousCorsOrigins = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS = 'https://allowed.example';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (previousCorsOrigins === undefined) {
      delete process.env.CORS_ORIGINS;
    } else {
      process.env.CORS_ORIGINS = previousCorsOrigins;
    }

    await app.close();
  });

  it('sets Helmet security headers', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1')
      .expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('allows a whitelisted CORS origin and rejects an unknown origin', async () => {
    const allowed = await request(app.getHttpServer())
      .options('/api/v1/auth/login')
      .set('Origin', 'https://allowed.example')
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);

    expect(allowed.headers['access-control-allow-origin']).toBe(
      'https://allowed.example',
    );

    const denied = await request(app.getHttpServer())
      .options('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects request bodies above the configured limit', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/echo')
      .send({ message: 'a'.repeat(200_000) })
      .expect(413);
  });

  it('rate-limits login attempts after five failures', async () => {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'missing@example.com',
          password: 'correct horse battery staple',
        })
        .expect(401);
    }

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'missing@example.com',
        password: 'correct horse battery staple',
      })
      .expect(429);
  });

  it('skips throttling for health probes', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    }
  });
});
