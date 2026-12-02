import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import type { Database } from './../src/database/database.types.js';
import { users } from './../src/database/schema/users.schema.js';

const PASSWORD = 'correct horse battery staple';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let userEmail: string;
  let userId: string;
  let accessToken: string;
  let refreshCookie: string;

  function extractRefreshCookie(
    setCookieHeader: string | string[] | undefined,
  ): string {
    const header = Array.isArray(setCookieHeader)
      ? setCookieHeader.find((value) => value.startsWith('deskpilot_refresh='))
      : setCookieHeader;

    if (!header) {
      throw new Error('Refresh cookie was not set');
    }

    return header.split(';', 1)[0];
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get<Database>(DRIZZLE);
  });

  afterAll(async () => {
    if (userEmail) {
      await db.delete(users).where(eq(users.email, userEmail));
    }

    await app.close();
  });

  it('registers a user, normalizes email, and stores only an Argon2id hash', async () => {
    const rawEmail = `Auth-${randomUUID()}@Example.com`;
    userEmail = rawEmail.trim().toLowerCase();

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `  ${rawEmail}  `,
        password: PASSWORD,
        displayName: '  Auth User  ',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      email: userEmail,
      displayName: 'Auth User',
      status: 'active',
    });
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.body.id).toBeTruthy();
    userId = response.body.id;

    const [stored] = await db
      .select()
      .from(users)
      .where(eq(users.email, userEmail));

    expect(stored).toBeDefined();
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.passwordHash).not.toBe(PASSWORD);
  });

  it('returns a unified 409 conflict for a duplicate email', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: userEmail.toUpperCase(),
        password: PASSWORD,
        displayName: 'Duplicate User',
      })
      .expect(409);

    expect(response.body).toMatchObject({
      statusCode: 409,
      error: 'Conflict',
      message: 'Email is already registered',
      path: '/api/v1/auth/register',
    });
    expect(response.body.requestId).toBeTruthy();
  });

  it('rejects an invalid registration DTO through the global ValidationPipe', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'not-an-email',
        password: 'short',
        displayName: '',
      })
      .expect(400);
  });

  it('returns the same 401 for unknown accounts and wrong passwords', async () => {
    const unknownResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: `missing-${randomUUID()}@example.com`,
        password: PASSWORD,
      })
      .expect(401);

    const wrongPasswordResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: userEmail,
        password: 'wrong password',
      })
      .expect(401);

    expect(unknownResponse.body.message).toBe('Invalid email or password');
    expect(wrongPasswordResponse.body.message).toBe(
      'Invalid email or password',
    );
    expect(unknownResponse.body.message).toBe(
      wrongPasswordResponse.body.message,
    );
  });

  it('requires a bearer token for /auth/me', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });

  it('logs in with valid credentials and returns a safe user view', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: userEmail.toUpperCase(),
        password: PASSWORD,
      })
      .expect(200);

    expect(response.body).toMatchObject({
      tokenType: 'Bearer',
      user: {
        id: userId,
        email: userEmail,
        displayName: 'Auth User',
        status: 'active',
      },
    });
    expect(response.body.expiresIn).toEqual(expect.any(Number));
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringContaining('deskpilot_refresh='),
        expect.stringContaining('HttpOnly'),
      ]),
    );
    accessToken = response.body.accessToken;
    refreshCookie = extractRefreshCookie(response.headers['set-cookie']);
  });

  it('returns the current user for a valid access token', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body).toMatchObject({
      id: userId,
      email: userEmail,
    });
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('rotates the refresh token and rejects replay of the old token', async () => {
    const firstRefresh = refreshCookie;
    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstRefresh)
      .expect(200);

    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    const secondRefresh = extractRefreshCookie(refreshed.headers['set-cookie']);
    expect(secondRefresh).not.toBe(firstRefresh);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstRefresh)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', secondRefresh)
      .expect(401);
  });

  it('revokes the refresh session on logout', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: userEmail, password: PASSWORD })
      .expect(200);
    const logoutCookie = extractRefreshCookie(login.headers['set-cookie']);

    const logout = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', logoutCookie)
      .expect(204);

    expect(logout.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringContaining('deskpilot_refresh=')]),
    );

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', logoutCookie)
      .expect(401);
  });

  it('rejects a valid token when the user is disabled', async () => {
    await db
      .update(users)
      .set({ status: 'disabled' })
      .where(eq(users.id, userId));

    try {
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);
    } finally {
      await db
        .update(users)
        .set({ status: 'active' })
        .where(eq(users.id, userId));
    }
  });

  it('rejects a malformed access token', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not-a-jwt')
      .expect(401);
  });

  it('rejects an unsigned alg=none token', async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: userId,
        iss: 'deskpilot',
        aud: 'deskpilot-api',
        exp: Math.floor(Date.now() / 1000) + 60,
      }),
    ).toString('base64url');

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${header}.${payload}.`)
      .expect(401);
  });

  it('rejects a token with the wrong audience', async () => {
    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const wrongAudienceToken = await jwtService.signAsync(
      { sub: userId },
      {
        issuer: configService.getOrThrow<string>('JWT_ISSUER'),
        audience: 'wrong-audience',
        expiresIn: 60,
      },
    );

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${wrongAudienceToken}`)
      .expect(401);
  });

  it('rejects an expired access token', async () => {
    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const expiredToken = await jwtService.signAsync(
      { sub: userId },
      {
        issuer: configService.getOrThrow<string>('JWT_ISSUER'),
        audience: configService.getOrThrow<string>('JWT_AUDIENCE'),
        expiresIn: -1,
      },
    );

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);
  });
});
