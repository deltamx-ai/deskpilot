import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { and, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import type { Database } from './../src/database/database.types.js';
import {
  organizationMembers,
  organizations,
} from './../src/database/schema/organizations.schema.js';
import { users } from './../src/database/schema/users.schema.js';

const PASSWORD = 'correct horse battery staple';

describe('Organizations (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let owner: { id: string; email: string; token: string };
  let other: { id: string; email: string; token: string };
  const organizationIds: string[] = [];
  const emails: string[] = [];

  async function registerAndLogin(prefix: string) {
    const email = `${prefix}-${randomUUID()}@example.com`;
    emails.push(email);

    const registration = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        displayName: `${prefix} user`,
      })
      .expect(201);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);

    return {
      id: registration.body.id as string,
      email,
      token: login.body.accessToken as string,
    };
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get<Database>(DRIZZLE);

    owner = await registerAndLogin('org-owner');
    other = await registerAndLogin('org-other');
  });

  afterAll(async () => {
    if (organizationIds.length > 0) {
      await db
        .delete(organizations)
        .where(inArray(organizations.id, organizationIds));
    }

    if (emails.length > 0) {
      await db.delete(users).where(inArray(users.email, emails));
    }

    await app.close();
  });

  it('requires authentication for organization endpoints', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .send({ name: 'No Auth', slug: `no-auth-${randomUUID()}` })
      .expect(401);
  });

  it('creates an organization and makes the caller owner', async () => {
    const slug = `acme-${randomUUID()}`;
    const response = await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: '  Acme Knowledge  ',
        slug: `  ${slug.toUpperCase()}  `,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      name: 'Acme Knowledge',
      slug,
      status: 'active',
      role: 'owner',
    });
    organizationIds.push(response.body.id);

    const [membership] = await db
      .select()
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, response.body.id),
          eq(organizationMembers.userId, owner.id),
        ),
      );

    expect(membership).toMatchObject({ role: 'owner', status: 'active' });
  });

  it('lists only organizations the current user belongs to', async () => {
    const ownerList = await request(app.getHttpServer())
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);

    expect(ownerList.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: organizationIds[0], role: 'owner' }),
      ]),
    );

    const otherList = await request(app.getHttpServer())
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${other.token}`)
      .expect(200);

    expect(otherList.body).toEqual([]);
  });

  it('hides an organization from a non-member with 404', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ name: 'Hijacked' })
      .expect(404);
  });

  it('allows an owner to update the organization', async () => {
    const newSlug = `acme-updated-${randomUUID()}`;
    const response = await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Acme Updated', slug: newSlug })
      .expect(200);

    expect(response.body).toMatchObject({
      id: organizationIds[0],
      name: 'Acme Updated',
      slug: newSlug,
      role: 'owner',
    });
  });

  it('rejects a duplicate slug with 409', async () => {
    const current = await request(app.getHttpServer())
      .get(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${other.token}`)
      .send({
        name: 'Duplicate Slug',
        slug: current.body.slug,
      })
      .expect(409);
  });

  it('allows an active member to read but not update, and an admin to update', async () => {
    await db.insert(organizationMembers).values({
      organizationId: organizationIds[0],
      userId: other.id,
      role: 'member',
      status: 'active',
    });

    await request(app.getHttpServer())
      .get(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ name: 'Member Cannot Update' })
      .expect(403);

    await db
      .update(organizationMembers)
      .set({ role: 'admin' })
      .where(
        and(
          eq(organizationMembers.organizationId, organizationIds[0]),
          eq(organizationMembers.userId, other.id),
        ),
      );

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ name: 'Admin Updated' })
      .expect(200);
  });

  it('validates organization id and create payload', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/organizations/not-a-uuid')
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: '', slug: 'Not A Slug' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${organizationIds[0]}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: '   ' })
      .expect(400);
  });
});
