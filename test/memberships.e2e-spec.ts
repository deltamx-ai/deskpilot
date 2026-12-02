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
  workspaceMembers,
  workspaces,
} from './../src/database/schema/workspaces.schema.js';
import { users } from './../src/database/schema/users.schema.js';

const PASSWORD = 'correct horse battery staple';

interface TestUser {
  id: string;
  email: string;
  token: string;
}

describe('Workspace memberships (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let owner: TestUser;
  let member: TestUser;
  let admin: TestUser;
  let outsider: TestUser;
  const workspaceIds: string[] = [];
  const emails: string[] = [];

  async function createUser(prefix: string): Promise<TestUser> {
    const email = `${prefix}-${randomUUID()}@example.com`;
    emails.push(email);

    const registration = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, displayName: `${prefix} user` })
      .expect(201);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);

    return {
      id: registration.body.id,
      email,
      token: login.body.accessToken,
    };
  }

  async function createWorkspace(name: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name,
        slug: `${name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}-${randomUUID()}`,
      })
      .expect(201);

    workspaceIds.push(response.body.id);
    return response.body.id;
  }

  async function addMember(
    workspaceId: string,
    userId: string,
    role: 'admin' | 'knowledge_manager' | 'member',
  ): Promise<string> {
    const [row] = await db
      .insert(workspaceMembers)
      .values({ workspaceId, userId, role, status: 'active' })
      .returning();

    if (!row) {
      throw new Error('Membership insert returned no row');
    }

    return row.id;
  }

  async function membershipId(
    workspaceId: string,
    userId: string,
  ): Promise<string> {
    const [row] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
        ),
      );
    expect(row).toBeDefined();
    return row!.id;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get<Database>(DRIZZLE);

    owner = await createUser('member-owner');
    member = await createUser('member-user');
    admin = await createUser('member-admin');
    outsider = await createUser('member-outsider');
  });

  afterAll(async () => {
    if (workspaceIds.length > 0) {
      await db.delete(workspaces).where(inArray(workspaces.id, workspaceIds));
    }

    if (emails.length > 0) {
      await db.delete(users).where(inArray(users.email, emails));
    }

    await app.close();
  });

  it('lists active members with user data and API role values', async () => {
    const workspaceId = await createWorkspace('Members List');
    await addMember(workspaceId, member.id, 'member');
    await addMember(workspaceId, admin.id, 'admin');

    const response = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(200);

    expect(response.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: owner.id,
          email: owner.email,
          role: 'OWNER',
          status: 'ACTIVE',
        }),
        expect.objectContaining({
          userId: member.id,
          role: 'MEMBER',
        }),
        expect.objectContaining({
          userId: admin.id,
          role: 'ADMIN',
        }),
      ]),
    );
  });

  it('rejects non-members and ordinary members from managing roles', async () => {
    const workspaceId = await createWorkspace('Role Guard');
    const memberMembershipId = await addMember(
      workspaceId,
      member.id,
      'member',
    );
    const adminMembershipId = await addMember(workspaceId, admin.id, 'admin');

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${adminMembershipId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ role: 'ADMIN' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${memberMembershipId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ role: 'ADMIN' })
      .expect(403);
  });

  it('lets an admin manage ordinary members but not owners or owner role', async () => {
    const workspaceId = await createWorkspace('Admin Boundaries');
    const memberMembershipId = await addMember(
      workspaceId,
      member.id,
      'member',
    );
    await addMember(workspaceId, admin.id, 'admin');
    const ownerMembershipId = await membershipId(workspaceId, owner.id);

    const promoted = await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${memberMembershipId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'KNOWLEDGE_MANAGER' })
      .expect(200);

    expect(promoted.body.role).toBe('KNOWLEDGE_MANAGER');

    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${memberMembershipId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'OWNER' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${ownerMembershipId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'SUSPENDED' })
      .expect(403);
  });

  it('protects the last active owner from demotion and leaving', async () => {
    const workspaceId = await createWorkspace('Last Owner');
    const ownerMembershipId = await membershipId(workspaceId, owner.id);

    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${ownerMembershipId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'MEMBER' })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/leave`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(409);
  });

  it('supports owner transfer, member removal, suspension, and leave', async () => {
    const workspaceId = await createWorkspace('Ownership Transfer');
    const memberMembershipId = await addMember(
      workspaceId,
      member.id,
      'member',
    );
    const adminMembershipId = await addMember(workspaceId, admin.id, 'admin');

    const promoted = await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${memberMembershipId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'OWNER' })
      .expect(200);

    expect(promoted.body.role).toBe('OWNER');

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/leave`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(204);

    await request(app.getHttpServer())
      .delete(`/api/v1/workspaces/${workspaceId}/members/${adminMembershipId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(404);

    const ownerMembershipId = await membershipId(workspaceId, member.id);
    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${ownerMembershipId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'SUSPENDED' })
      .expect(409);
  });

  it('suspends a member and immediately revokes workspace access', async () => {
    const workspaceId = await createWorkspace('Suspension');
    const memberMembershipId = await addMember(
      workspaceId,
      member.id,
      'member',
    );

    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${workspaceId}/members/${memberMembershipId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(404);

    const list = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);

    expect(list.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: member.id,
          status: 'SUSPENDED',
        }),
      ]),
    );
  });
});
