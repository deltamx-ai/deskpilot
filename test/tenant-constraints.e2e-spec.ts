import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import { AppConfigModule } from './../src/config/config.module.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import { DatabaseModule } from './../src/database/database.module.js';
import type { Database } from './../src/database/database.types.js';
import { conversations } from './../src/database/schema/conversations.schema.js';
import {
  documentVersions,
  documents,
  ingestionRuns,
} from './../src/database/schema/documents.schema.js';
import { knowledgeBases } from './../src/database/schema/knowledge-bases.schema.js';
import { workspaces } from './../src/database/schema/workspaces.schema.js';
import { users } from './../src/database/schema/users.schema.js';

function codeOf(error: unknown): string | undefined {
  const record = error as { code?: string; cause?: { code?: string } };
  return record.code ?? record.cause?.code;
}

describe('Cross-tenant database constraints (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  let userId: string;
  let workspaceA: string;
  let workspaceB: string;
  let kbA: string;
  let kbB: string;
  let documentA: string;
  let versionA: string;
  let versionB: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppConfigModule, DatabaseModule],
    }).compile();
    app = moduleFixture.createNestApplication({ bodyParser: false });
    await app.init();
    db = app.get<Database>(DRIZZLE);

    const [user] = await db
      .insert(users)
      .values({
        email: `constraints-${randomUUID()}@example.com`,
        passwordHash: 'hash',
        displayName: 'Constraints',
      })
      .returning();
    userId = user!.id;

    const makeWorkspace = async (name: string) => {
      const [row] = await db
        .insert(workspaces)
        .values({
          name,
          slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${randomUUID()}`,
        })
        .returning();
      return row!.id;
    };
    workspaceA = await makeWorkspace('Tenant A');
    workspaceB = await makeWorkspace('Tenant B');

    const makeKb = async (workspaceId: string, name: string) => {
      const [row] = await db
        .insert(knowledgeBases)
        .values({ workspaceId, name, createdBy: userId })
        .returning();
      return row!.id;
    };
    kbA = await makeKb(workspaceA, 'KB A');
    kbB = await makeKb(workspaceB, 'KB B');

    const makeDocument = async (
      workspaceId: string,
      knowledgeBaseId: string,
      title: string,
    ) => {
      const documentId = randomUUID();
      const [document] = await db
        .insert(documents)
        .values({
          id: documentId,
          workspaceId,
          knowledgeBaseId,
          title,
          filename: `${title}.md`,
          mimeType: 'text/markdown',
          createdBy: userId,
        })
        .returning();
      const versionId = randomUUID();
      await db.insert(documentVersions).values({
        id: versionId,
        documentId: document!.id,
        versionNumber: 1,
        status: 'queued',
        storageKey: `test/${versionId}`,
        originalFilename: `${title}.md`,
        mimeType: 'text/markdown',
        fileHash: 'a'.repeat(64),
        sizeBytes: 10,
        createdBy: userId,
      });
      return { documentId: document!.id, versionId };
    };

    ({ documentId: documentA, versionId: versionA } = await makeDocument(
      workspaceA,
      kbA,
      'Doc A',
    ));
    ({ versionId: versionB } = await makeDocument(workspaceB, kbB, 'Doc B'));
  });

  afterAll(async () => {
    await db
      .delete(workspaces)
      .where(inArray(workspaces.id, [workspaceA, workspaceB]));
    await db.delete(users).where(eq(users.id, userId));
    await app.close();
  });

  it('rejects a document whose knowledge base belongs to another workspace', async () => {
    let error: unknown;
    try {
      await db.insert(documents).values({
        workspaceId: workspaceA,
        knowledgeBaseId: kbB,
        title: 'Cross Tenant',
        filename: 'cross.md',
        mimeType: 'text/markdown',
        createdBy: userId,
      });
    } catch (caught) {
      error = caught;
    }
    expect(codeOf(error)).toBe('23503');
  });

  it('rejects a conversation whose knowledge base belongs to another workspace', async () => {
    let error: unknown;
    try {
      await db.insert(conversations).values({
        workspaceId: workspaceA,
        knowledgeBaseId: kbB,
        createdBy: userId,
        title: 'Cross Tenant',
      });
    } catch (caught) {
      error = caught;
    }
    expect(codeOf(error)).toBe('23503');
  });

  it('rejects an ingestion run with a version from another document', async () => {
    let error: unknown;
    try {
      await db.insert(ingestionRuns).values({
        workspaceId: workspaceA,
        documentId: documentA,
        documentVersionId: versionB,
        status: 'queued',
        stage: 'queued',
      });
    } catch (caught) {
      error = caught;
    }
    expect(codeOf(error)).toBe('23503');
  });

  it('rejects a current published version from another document', async () => {
    let error: unknown;
    try {
      await db
        .update(documents)
        .set({ currentPublishedVersionId: versionB })
        .where(eq(documents.id, documentA));
    } catch (caught) {
      error = caught;
    }
    expect(codeOf(error)).toBe('23514');

    await db
      .update(documents)
      .set({ currentPublishedVersionId: versionA })
      .where(eq(documents.id, documentA));
  });

  it('accepts consistent workspace, document and version references', async () => {
    const [run] = await db
      .insert(ingestionRuns)
      .values({
        workspaceId: workspaceA,
        documentId: documentA,
        documentVersionId: versionA,
        status: 'queued',
        stage: 'queued',
      })
      .returning();
    expect(run).toBeDefined();
  });
});
