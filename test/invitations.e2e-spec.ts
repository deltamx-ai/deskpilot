import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import type { Database } from './../src/database/database.types.js';
import { workspaceInvitations } from './../src/database/schema/invitations.schema.js';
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

describe('Workspace invitations (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let owner: TestUser;
  let invitee: TestUser;
  let member: TestUser;
  let outsider: TestUser;
  let workspaceId: string;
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

  async function createInvitation(
    targetEmail: string,
    role: 'ADMIN' | 'KNOWLEDGE_MANAGER' | 'MEMBER' = 'MEMBER',
  ) {
    const response = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetEmail, role, expiresInHours: 72 })
      .expect(201);

    const url = new URL(response.body.inviteUrl);
    const token = url.searchParams.get('token');
    expect(token).toBeTruthy();

    return { response, token: token! };
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get<Database>(DRIZZLE);

    owner = await createUser('invite-owner');
    invitee = await createUser('invite-target');
    member = await createUser('invite-member');
    outsider = await createUser('invite-outsider');

    const workspace = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Invitation Workspace',
        slug: `invitation-${randomUUID()}`,
      })
      .expect(201);

    workspaceId = workspace.body.id;

    await db.insert(workspaceMembers).values({
      workspaceId,
      userId: member.id,
      role: 'member',
      status: 'active',
    });
  });

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));

    if (emails.length > 0) {
      await db.delete(users).where(inArray(users.email, emails));
    }

    await app.close();
  });

  it('restricts invitation creation and listing to owners/admins', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ targetEmail: invitee.email, role: 'MEMBER' })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(404);
  });

  it('creates a pending invitation and returns the raw token once', async () => {
    const { response } = await createInvitation(invitee.email);

    expect(response.body.invitation).toMatchObject({
      workspaceId,
      targetEmail: invitee.email,
      role: 'MEMBER',
      status: 'PENDING',
    });
    expect(response.body.inviteUrl).toContain('token=');

    const list = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);

    expect(list.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: response.body.invitation.id,
          status: 'PENDING',
        }),
      ]),
    );
    expect(JSON.stringify(list.body)).not.toContain(
      new URL(response.body.inviteUrl).searchParams.get('token'),
    );
  });

  it('rejects duplicate pending invites and invites for existing members', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetEmail: invitee.email, role: 'MEMBER' })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetEmail: member.email, role: 'MEMBER' })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetEmail: invitee.email, role: 'OWNER' })
      .expect(400);
  });

  it('accepts the invitation once and creates the membership', async () => {
    const list = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    const pending = list.body.find(
      (invitation: { targetEmail: string; status: string }) =>
        invitation.targetEmail === invitee.email &&
        invitation.status === 'PENDING',
    );

    // The raw token was intentionally not persisted by the list endpoint.
    // Replace the pending invite with a fresh one for this assertion.
    await db
      .delete(workspaceInvitations)
      .where(eq(workspaceInvitations.id, pending.id));

    const created = await createInvitation(invitee.email, 'KNOWLEDGE_MANAGER');

    const accepted = await request(app.getHttpServer())
      .post('/api/v1/invitations/accept')
      .set('Authorization', `Bearer ${invitee.token}`)
      .send({ token: created.token })
      .expect(200);

    expect(accepted.body).toMatchObject({
      workspaceId,
      role: 'KNOWLEDGE_MANAGER',
      status: 'ACTIVE',
    });

    await request(app.getHttpServer())
      .post('/api/v1/invitations/accept')
      .set('Authorization', `Bearer ${invitee.token}`)
      .send({ token: created.token })
      .expect(409);
  });

  it('rejects wrong-email acceptance and revoked invitations', async () => {
    const wrongEmail = await createInvitation(outsider.email);
    await request(app.getHttpServer())
      .post('/api/v1/invitations/accept')
      .set('Authorization', `Bearer ${invitee.token}`)
      .send({ token: wrongEmail.token })
      .expect(403);

    await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/invitations/${wrongEmail.response.body.invitation.id}/revoke`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(204);

    const revokable = await createInvitation(outsider.email);
    await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/invitations/${revokable.response.body.invitation.id}/revoke`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/v1/invitations/accept')
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ token: revokable.token })
      .expect(409);
  });

  it('marks an expired invitation and rejects acceptance', async () => {
    const expired = await createInvitation(outsider.email, 'ADMIN');

    await db
      .update(workspaceInvitations)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(workspaceInvitations.id, expired.response.body.invitation.id));

    await request(app.getHttpServer())
      .post('/api/v1/invitations/accept')
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ token: expired.token })
      .expect(409);

    const list = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);

    expect(list.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: expired.response.body.invitation.id,
          status: 'EXPIRED',
        }),
      ]),
    );
  });

  it('allows re-inviting an email after the old pending invite expires', async () => {
    const replacement = await createInvitation(outsider.email, 'MEMBER');

    expect(replacement.response.body.invitation).toMatchObject({
      targetEmail: outsider.email,
      status: 'PENDING',
    });
  });
});
