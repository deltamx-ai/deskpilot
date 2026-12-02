import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import type { Database } from './../src/database/database.types.js';
import {
  documentVersions,
  documents,
} from './../src/database/schema/documents.schema.js';
import {
  workspaceMembers,
  workspaces,
} from './../src/database/schema/workspaces.schema.js';
import { users } from './../src/database/schema/users.schema.js';

const PASSWORD = 'correct horse battery staple';
const MARKDOWN = Buffer.from(
  '# Refund Policy\n\nEnterprise refunds require manual review.\n',
);

interface TestUser {
  id: string;
  email: string;
  token: string;
}

describe('Knowledge bases and documents (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let owner: TestUser;
  let member: TestUser;
  let outsider: TestUser;
  let workspaceId: string;
  let knowledgeBaseId: string;
  let documentId: string;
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

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get<Database>(DRIZZLE);

    owner = await createUser('doc-owner');
    member = await createUser('doc-member');
    outsider = await createUser('doc-outsider');

    const workspace = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Document Space', slug: `documents-${randomUUID()}` })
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
    await rm(resolve(process.cwd(), 'var/storage-test'), {
      recursive: true,
      force: true,
    });
    await app.close();
  });

  it('creates and lists a knowledge base', async () => {
    const created = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Product Support', description: 'Manuals and policies' })
      .expect(201);

    expect(created.body).toMatchObject({
      workspaceId,
      name: 'Product Support',
      status: 'ACTIVE',
    });
    knowledgeBaseId = created.body.id;

    const list = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(200);

    expect(list.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: knowledgeBaseId, status: 'ACTIVE' }),
      ]),
    );
  });

  it('rejects non-managers and hides knowledge bases from outsiders', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ name: 'Member KB' })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(404);
  });

  it('uploads a Markdown document and creates a queued version/run', async () => {
    const response = await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${knowledgeBaseId}/documents`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .field('title', 'Refund Policy')
      .attach('file', MARKDOWN, {
        filename: 'refund-policy.md',
        contentType: 'text/markdown',
      })
      .expect(202);

    expect(response.body).toMatchObject({
      document: {
        knowledgeBaseId,
        title: 'Refund Policy',
        status: 'ACTIVE',
      },
      version: {
        versionNumber: 1,
        status: 'QUEUED',
      },
      ingestionRun: {
        status: 'QUEUED',
        stage: 'QUEUED',
      },
    });
    documentId = response.body.document.id;

    const [stored] = await db
      .select()
      .from(documents)
      .where(eq(documents.id, documentId));
    expect(stored).toBeDefined();

    const [version] = await db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.documentId, documentId));
    expect(version.storageKey).toContain(
      `workspaces/${workspaceId}/documents/${documentId}/`,
    );
  });

  it('allows members to read documents and outsiders to see 404', async () => {
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/documents/${documentId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(200);

    expect(detail.body.document.id).toBe(documentId);
    expect(detail.body.latestVersion.versionNumber).toBe(1);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/documents/${documentId}`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .expect(404);

    const versions = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/documents/${documentId}/versions`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(200);
    expect(versions.body).toHaveLength(1);
  });

  it('rejects member uploads, invalid files, and unchanged versions', async () => {
    await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${knowledgeBaseId}/documents`,
      )
      .set('Authorization', `Bearer ${member.token}`)
      .attach('file', MARKDOWN, {
        filename: 'refund-policy.md',
        contentType: 'text/markdown',
      })
      .expect(403);

    await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${knowledgeBaseId}/documents`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', Buffer.from('not a supported document'), {
        filename: 'malware.exe',
        contentType: 'application/octet-stream',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/documents/${documentId}/versions`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', MARKDOWN, {
        filename: 'refund-policy.md',
        contentType: 'text/markdown',
      })
      .expect(409);
  });

  it('uploads a new version and exposes the ingestion run', async () => {
    const changed = Buffer.from(`${MARKDOWN.toString()}\nUpdated policy.\n`);
    const response = await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/documents/${documentId}/versions`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('file', changed, {
        filename: 'refund-policy.md',
        contentType: 'text/markdown',
      })
      .expect(202);

    expect(response.body.version.versionNumber).toBe(2);
    const runId = response.body.ingestionRun.id;

    const run = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/ingestion-runs/${runId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(200);

    expect(run.body).toMatchObject({
      id: runId,
      status: 'QUEUED',
      progressCompleted: 0,
      progressTotal: 0,
    });
  });

  it('archives a knowledge base and a document', async () => {
    await request(app.getHttpServer())
      .delete(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${knowledgeBaseId}`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(204);

    const archived = await request(app.getHttpServer())
      .get(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${knowledgeBaseId}`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(archived.body.status).toBe('ARCHIVED');

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/documents/${documentId}/archive`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(204);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/documents/${documentId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(detail.body.document.status).toBe('ARCHIVED');
  });
});
