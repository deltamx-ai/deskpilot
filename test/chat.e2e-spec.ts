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
import { conversations } from './../src/database/schema/conversations.schema.js';
import {
  workspaceMembers,
  workspaces,
} from './../src/database/schema/workspaces.schema.js';
import { users } from './../src/database/schema/users.schema.js';
import { IngestionModule } from './../src/ingestion/ingestion.module.js';
import { IngestionService } from './../src/ingestion/ingestion.service.js';

const PASSWORD = 'correct horse battery staple';
const QUESTION = 'Enterprise refunds require review.';

interface TestUser {
  id: string;
  email: string;
  token: string;
}

describe('Conversations and grounded chat (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let ingestion: IngestionService;
  let owner: TestUser;
  let member: TestUser;
  let workspaceId: string;
  let knowledgeBaseId: string;
  let conversationId: string;
  let messageId: string;
  let sourceId: string;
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
      imports: [AppModule, IngestionModule],
    }).compile();
    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get<Database>(DRIZZLE);
    ingestion = app.get(IngestionService);

    owner = await createUser('chat-owner');
    member = await createUser('chat-member');

    const workspace = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Chat Space', slug: `chat-${randomUUID()}` })
      .expect(201);
    workspaceId = workspace.body.id;

    await db.insert(workspaceMembers).values({
      workspaceId,
      userId: member.id,
      role: 'member',
      status: 'active',
    });

    const kb = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Chat KB', description: 'Grounded answers' })
      .expect(201);
    knowledgeBaseId = kb.body.id;

    const upload = await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${knowledgeBaseId}/documents`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .field('title', 'Refund Policy')
      .attach(
        'file',
        Buffer.from('# Refund Policy\n\nEnterprise refunds require review.\n'),
        { filename: 'refund-policy.md', contentType: 'text/markdown' },
      )
      .expect(202);

    await ingestion.process({
      runId: upload.body.ingestionRun.id,
      workspaceId,
      documentId: upload.body.document.id,
      documentVersionId: upload.body.version.id,
    });

    await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/documents/${upload.body.document.id}/versions/${upload.body.version.id}/publish`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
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

  it('creates a conversation bound to the knowledge base', async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/conversations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ knowledgeBaseId, title: 'Refund questions' })
      .expect(201);

    expect(response.body).toMatchObject({
      workspaceId,
      knowledgeBaseId,
      title: 'Refund questions',
    });
    conversationId = response.body.id;
  });

  it('generates an answer with verified sources and supports idempotency', async () => {
    const key = `request-${randomUUID()}`;
    const first = await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/conversations/${conversationId}/messages`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .set('Idempotency-Key', key)
      .send({ content: QUESTION })
      .expect(201);

    expect(first.body.assistantMessage.answerStatus).toBe('ANSWERED');
    expect(first.body.sources).toHaveLength(1);
    expect(first.body.sources[0]).toMatchObject({
      documentTitle: 'Refund Policy',
      filename: 'refund-policy.md',
    });
    messageId = first.body.assistantMessage.id;
    sourceId = first.body.sources[0].id;

    const second = await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/conversations/${conversationId}/messages`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .set('Idempotency-Key', key)
      .send({ content: QUESTION })
      .expect(201);

    expect(second.body.assistantMessage.id).toBe(
      first.body.assistantMessage.id,
    );

    const history = await request(app.getHttpServer())
      .get(
        `/api/v1/workspaces/${workspaceId}/conversations/${conversationId}/messages`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(history.body).toHaveLength(2);
  });

  it('serves source detail only to the conversation creator', async () => {
    const source = await request(app.getHttpServer())
      .get(
        `/api/v1/workspaces/${workspaceId}/messages/${messageId}/sources/${sourceId}`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(source.body.excerpt).toContain('Enterprise refunds');

    await request(app.getHttpServer())
      .get(
        `/api/v1/workspaces/${workspaceId}/messages/${messageId}/sources/${sourceId}`,
      )
      .set('Authorization', `Bearer ${member.token}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(404);
  });

  it('returns INSUFFICIENT_EVIDENCE for an empty knowledge base', async () => {
    const emptyKb = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Empty KB' })
      .expect(201);
    const conversation = await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/conversations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ knowledgeBaseId: emptyKb.body.id, title: 'Empty' })
      .expect(201);

    const answer = await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/conversations/${conversation.body.id}/messages`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ content: 'What is the policy?' })
      .expect(201);

    expect(answer.body.assistantMessage.answerStatus).toBe(
      'INSUFFICIENT_EVIDENCE',
    );
    expect(answer.body.sources).toEqual([]);
  });

  it('upserts feedback and enforces usage/audit visibility', async () => {
    const feedback = await request(app.getHttpServer())
      .put(`/api/v1/workspaces/${workspaceId}/messages/${messageId}/feedback`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ rating: 'POSITIVE', comment: 'Useful' })
      .expect(200);
    expect(feedback.body).toMatchObject({ rating: 'POSITIVE' });

    const updated = await request(app.getHttpServer())
      .put(`/api/v1/workspaces/${workspaceId}/messages/${messageId}/feedback`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ rating: 'NEGATIVE', reason: 'SOURCE_OUTDATED' })
      .expect(200);
    expect(updated.body).toMatchObject({
      rating: 'NEGATIVE',
      reason: 'SOURCE_OUTDATED',
    });

    await request(app.getHttpServer())
      .put(`/api/v1/workspaces/${workspaceId}/messages/${messageId}/feedback`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ rating: 'POSITIVE' })
      .expect(404);

    const usage = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/usage`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(usage.body.generationRequests).toBeGreaterThanOrEqual(1);
    expect(usage.body.embeddingRequests).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/usage`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(403);
  });

  it('exposes chunks to managers through the document preview endpoint', async () => {
    const [conversation] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(conversation).toBeDefined();

    const docs = await request(app.getHttpServer())
      .get(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${knowledgeBaseId}/documents`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    const documentId = docs.body[0].id;

    const versions = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/documents/${documentId}/versions`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    const versionId = versions.body[0].id;

    const chunks = await request(app.getHttpServer())
      .get(
        `/api/v1/workspaces/${workspaceId}/documents/${documentId}/versions/${versionId}/chunks`,
      )
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(chunks.body.length).toBeGreaterThan(0);
    expect(chunks.body[0].content).toContain('Enterprise refunds');
  });
});
