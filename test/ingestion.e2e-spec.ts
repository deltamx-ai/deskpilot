import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { AppModule } from './../src/app.module.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import type { Database } from './../src/database/database.types.js';
import {
  documentVersions,
  documents,
  ingestionRuns,
} from './../src/database/schema/documents.schema.js';
import { documentChunks } from './../src/database/schema/chunks.schema.js';
import { knowledgeBases } from './../src/database/schema/knowledge-bases.schema.js';
import { workspaces } from './../src/database/schema/workspaces.schema.js';
import { users } from './../src/database/schema/users.schema.js';
import { IngestionModule } from './../src/ingestion/ingestion.module.js';
import { DocumentsRepository } from './../src/documents/documents.repository.js';
import { RetrievalModule } from './../src/retrieval/retrieval.module.js';
import { RetrievalService } from './../src/retrieval/retrieval.service.js';
import { IngestionService } from './../src/ingestion/ingestion.service.js';
import { StorageService } from './../src/infrastructure/storage/storage.service.js';

describe('Document ingestion worker (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  let storage: StorageService;
  let ingestion: IngestionService;
  let documentsRepository: DocumentsRepository;
  let retrieval: RetrievalService;
  let workspaceId: string;
  let knowledgeBaseId: string;
  let userId: string;
  let storageKey: string;
  let versionId: string;
  let runId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule, IngestionModule, RetrievalModule],
    }).compile();
    app = moduleFixture.createNestApplication({ bodyParser: false });
    await app.init();
    db = app.get<Database>(DRIZZLE);
    storage = app.get(StorageService);
    ingestion = app.get(IngestionService);
    documentsRepository = app.get(DocumentsRepository);
    retrieval = app.get(RetrievalService);

    const email = `ingestion-${randomUUID()}@example.com`;
    const [user] = await db
      .insert(users)
      .values({
        email,
        passwordHash: 'test-hash',
        displayName: 'Ingestion User',
      })
      .returning();
    userId = user!.id;
    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: 'Ingestion Workspace',
        slug: `ingestion-${randomUUID()}`,
      })
      .returning();
    workspaceId = workspace!.id;
    const [knowledgeBase] = await db
      .insert(knowledgeBases)
      .values({
        workspaceId,
        name: 'Ingestion KB',
        createdBy: userId,
      })
      .returning();
    knowledgeBaseId = knowledgeBase!.id;
    const documentId = randomUUID();
    const [document] = await db
      .insert(documents)
      .values({
        id: documentId,
        workspaceId,
        knowledgeBaseId: knowledgeBase!.id,
        title: 'Refund Policy',
        filename: 'refund-policy.md',
        mimeType: 'text/markdown',
        createdBy: userId,
      })
      .returning();
    versionId = randomUUID();
    storageKey = `workspaces/${workspaceId}/documents/${documentId}/versions/${versionId}/refund-policy.md`;
    await storage.save(
      storageKey,
      Buffer.from('# Refund Policy\n\nEnterprise refunds require review.\n'),
    );
    await db.insert(documentVersions).values({
      id: versionId,
      documentId: document!.id,
      versionNumber: 1,
      status: 'queued',
      storageKey,
      originalFilename: 'refund-policy.md',
      mimeType: 'text/markdown',
      fileHash: 'a'.repeat(64),
      sizeBytes: 64,
      createdBy: userId,
    });
    runId = randomUUID();
    await db.insert(ingestionRuns).values({
      id: runId,
      workspaceId,
      documentId: document!.id,
      documentVersionId: versionId,
      status: 'queued',
      stage: 'queued',
    });
  });

  afterAll(async () => {
    if (storageKey) {
      await storage.delete(storageKey);
    }
    if (workspaceId) {
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    if (userId) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await app.close();
  });

  it('chunks and embeds a document, then marks it ready for review', async () => {
    await ingestion.process({
      runId,
      workspaceId,
      documentId: (
        await db
          .select({ id: documents.id })
          .from(documents)
          .where(eq(documents.workspaceId, workspaceId))
          .limit(1)
      )[0]!.id,
      documentVersionId: versionId,
    });

    const [version] = await db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.id, versionId));
    expect(version!.status).toBe('ready_for_review');

    const [run] = await db
      .select()
      .from(ingestionRuns)
      .where(eq(ingestionRuns.id, runId));
    expect(run!.status).toBe('ready_for_review');
    expect(run!.progressTotal).toBeGreaterThan(0);

    const chunks = await db
      .select()
      .from(documentChunks)
      .where(eq(documentChunks.documentVersionId, versionId));
    expect(chunks.length).toBe(run!.progressTotal);
    expect(chunks[0]!.embedding).toHaveLength(1536);
    expect(chunks[0]!.content).toContain('Enterprise refunds');
  });

  it('is idempotent when the same ingestion job is processed again', async () => {
    const [document] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.workspaceId, workspaceId));
    await ingestion.process({
      runId,
      workspaceId,
      documentId: document!.id,
      documentVersionId: versionId,
    });

    const chunks = await db
      .select()
      .from(documentChunks)
      .where(eq(documentChunks.documentVersionId, versionId));
    expect(chunks.length).toBe(1);
  });

  it('retrieves only the current published version', async () => {
    const [document] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.workspaceId, workspaceId));

    const published = await documentsRepository.publishVersion(
      workspaceId,
      document!.id,
      versionId,
    );
    expect(published.status).toBe('published');

    const results = await retrieval.retrieve({
      workspaceId,
      knowledgeBaseId,
      query: 'Enterprise refunds',
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results[0]).toMatchObject({
      documentId: document!.id,
      documentVersionId: versionId,
    });
    expect(results[0]!.content).toContain('Enterprise refunds');
  });
});
