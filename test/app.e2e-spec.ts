import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp, setupSwagger } from './../src/app.setup.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    setupSwagger(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1 returns the welcome message', () => {
    return request(app.getHttpServer())
      .get('/api/v1')
      .expect(200)
      .expect('Hello World!');
  });

  it('POST /api/v1/echo validates and echoes a DTO', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/echo')
      .send({ message: 'hello', tag: 'smoke' })
      .expect(201);

    expect(response.body).toEqual({
      message: 'hello',
      tag: 'smoke',
    });
  });

  it('returns a unified error payload for invalid DTOs', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/echo')
      .send({ message: 123, extra: 'not-allowed' })
      .expect(400);

    expect(response.body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      path: '/api/v1/echo',
    });
    expect(Array.isArray(response.body.message)).toBe(true);
    expect(response.body.requestId).toBeTruthy();
    expect(response.headers['x-request-id']).toBe(response.body.requestId);
  });

  it('rejects a numeric message without implicit coercion', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/echo')
      .send({ message: 123 })
      .expect(400);
  });

  it('accepts an incoming request id for tracing', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('x-request-id', 'test-request-id-1')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('test-request-id-1');
  });

  it('serves Swagger UI under the global prefix', async () => {
    await request(app.getHttpServer()).get('/api/v1/docs').expect(200);
  });

  it('documents bearer authentication in OpenAPI', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/docs-json')
      .expect(200);

    expect(response.body.components.securitySchemes.bearer).toBeDefined();
    expect(response.body.paths['/api/v1/auth/me'].get.security).toBeDefined();
    expect(response.body.paths['/api/v1/workspaces']).toBeDefined();
    expect(
      response.body.paths[
        '/api/v1/workspaces/{workspaceId}/conversations/{conversationId}/messages'
      ],
    ).toBeDefined();
    expect(
      response.body.paths['/api/v1/workspaces/{workspaceId}/usage'],
    ).toBeDefined();
  });
});
