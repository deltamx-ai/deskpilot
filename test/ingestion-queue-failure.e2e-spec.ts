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
  ingestionRuns,
} from './../src/database/schema/documents.schema.js';
import { workspaces } from './../src/database/schema/workspaces.schema.js';
import { users } from './../src/database/schema/users.schema.js';
import { IngestionQueueService } from './../src/infrastructure/queue/ingestion-queue.service.js';

const PASSWORD = 'correct horse battery staple';

describe('Ingestion queue failure compensation (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let workspaceId: string;
  let email: string;
  let uploadResponse: request.Response;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IngestionQueueService)
      .useValue({
        enqueue: vi.fn().mockRejectedValue(new Error('redis unavailable')),
      })
      .compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    db = app.get<Database>(DRIZZLE);

    email = `queue-failure-${randomUUID()}@example.com`;
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, displayName: 'Queue Failure' })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);

    const workspace = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ name: 'Queue Failure', slug: `queue-failure-${randomUUID()}` })
      .expect(201);
    workspaceId = workspace.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ name: 'Queue KB' })
      .expect(201);

    const kb = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${workspaceId}/knowledge-bases`)
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);

    const upload = await request(app.getHttpServer())
      .post(
        `/api/v1/workspaces/${workspaceId}/knowledge-bases/${kb.body[0].id}/documents`,
      )
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .attach('file', Buffer.from('# Queue\n\nRedis is down.'), {
        filename: 'queue.md',
        contentType: 'text/markdown',
      });

    expect(upload.status).toBe(503);
    uploadResponse = upload;
  });

  it('marks the version and ingestion run as failed', async () => {
    expect(uploadResponse.status).toBe(503);

    const [run] = await db
      .select()
      .from(ingestionRuns)
      .where(eq(ingestionRuns.workspaceId, workspaceId));
    expect(run).toBeDefined();
    expect(run!.status).toBe('failed');
    expect(run!.errorCode).toBe('INGESTION_QUEUE_UNAVAILABLE');

    const [version] = await db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.documentId, run!.documentId));
    expect(version!.status).toBe('failed');

    const [document] = await db
      .select()
      .from(documents)
      .where(eq(documents.workspaceId, workspaceId));
    expect(document).toBeDefined();
  });

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(users).where(inArray(users.email, [email]));
    await rm(resolve(process.cwd(), 'var/storage-test'), {
      recursive: true,
      force: true,
    });
    await app.close();
  });
});
