import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import { AppConfigModule } from './../src/config/config.module.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import { DatabaseModule } from './../src/database/database.module.js';
import type { Database } from './../src/database/database.types.js';
import {
  workspaceMembers,
  workspaces,
} from './../src/database/schema/workspaces.schema.js';
import { users } from './../src/database/schema/users.schema.js';
import { WorkspaceSlugAlreadyInUseError } from './../src/workspaces/workspaces.errors.js';
import { WorkspacesModule } from './../src/workspaces/workspaces.module.js';
import { WorkspacesRepository } from './../src/workspaces/workspaces.repository.js';

function getPostgresErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }

  const record = error as {
    code?: string;
    cause?: { code?: string };
  };

  return record.code ?? record.cause?.code;
}

describe('Workspaces schema and repository (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  let repository: WorkspacesRepository;
  const emailsToCleanUp = new Set<string>();
  const slugsToCleanUp = new Set<string>();

  async function createUser(label: string) {
    const email = `${label}-${randomUUID()}@example.com`;
    emailsToCleanUp.add(email);

    const [user] = await db
      .insert(users)
      .values({
        email,
        passwordHash: 'argon2id-placeholder-hash',
        displayName: `${label} user`,
      })
      .returning();

    if (!user) {
      throw new Error('Test user insert returned no row');
    }

    return user;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppConfigModule, DatabaseModule, WorkspacesModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    await app.init();
    db = app.get<Database>(DRIZZLE);
    repository = app.get(WorkspacesRepository);
  });

  afterAll(async () => {
    if (slugsToCleanUp.size > 0) {
      await db
        .delete(workspaces)
        .where(inArray(workspaces.slug, Array.from(slugsToCleanUp)));
    }

    if (emailsToCleanUp.size > 0) {
      await db
        .delete(users)
        .where(inArray(users.email, Array.from(emailsToCleanUp)));
    }

    await app.close();
  });

  it('creates an workspace and its owner membership atomically', async () => {
    const owner = await createUser('owner');
    const slug = `org-${randomUUID()}`;
    slugsToCleanUp.add(slug);

    const { workspace, membership } = await repository.createWithOwner({
      name: '  Acme Knowledge  ',
      slug: `  ${slug.toUpperCase()}  `,
      ownerUserId: owner.id,
    });

    expect(workspace).toMatchObject({
      name: 'Acme Knowledge',
      slug,
      status: 'active',
    });
    expect(workspace.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(membership).toMatchObject({
      workspaceId: workspace.id,
      userId: owner.id,
      role: 'owner',
      status: 'active',
    });

    await expect(
      repository.findMembership(workspace.id, owner.id),
    ).resolves.toMatchObject({ role: 'owner' });
  });

  it('exposes an workspace only to active members', async () => {
    const owner = await createUser('owner-access');
    const outsider = await createUser('outsider');
    const slug = `org-access-${randomUUID()}`;
    slugsToCleanUp.add(slug);

    const { workspace } = await repository.createWithOwner({
      name: 'Access Test',
      slug,
      ownerUserId: owner.id,
    });

    await expect(
      repository.findByIdForUser(workspace.id, owner.id),
    ).resolves.toMatchObject({
      workspace: { id: workspace.id },
      membership: { role: 'owner' },
    });
    await expect(
      repository.findByIdForUser(workspace.id, outsider.id),
    ).resolves.toBeNull();
    await expect(repository.listForUser(owner.id)).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          workspace: expect.objectContaining({ id: workspace.id }),
        }),
      ]),
    );
    await expect(repository.listForUser(outsider.id)).resolves.toEqual([]);
  });

  it('rejects a duplicate slug and keeps only one workspace', async () => {
    const owner = await createUser('slug-owner');
    const otherOwner = await createUser('slug-other');
    const slug = `org-duplicate-${randomUUID()}`;
    slugsToCleanUp.add(slug);

    await repository.createWithOwner({
      name: 'Original',
      slug,
      ownerUserId: owner.id,
    });

    await expect(
      repository.createWithOwner({
        name: 'Duplicate',
        slug,
        ownerUserId: otherOwner.id,
      }),
    ).rejects.toBeInstanceOf(WorkspaceSlugAlreadyInUseError);

    const rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.slug, slug));

    expect(rows).toHaveLength(1);
  });

  it('enforces one membership per user and workspace', async () => {
    const owner = await createUser('member-owner');
    const slug = `org-membership-${randomUUID()}`;
    slugsToCleanUp.add(slug);

    const { workspace } = await repository.createWithOwner({
      name: 'Membership Test',
      slug,
      ownerUserId: owner.id,
    });

    let error: unknown;
    try {
      await db.insert(workspaceMembers).values({
        workspaceId: workspace.id,
        userId: owner.id,
        role: 'member',
      });
    } catch (caught) {
      error = caught;
    }

    expect(getPostgresErrorCode(error)).toBe('23505');
  });

  it('rolls back the workspace when the owner membership cannot be created', async () => {
    const missingUserId = randomUUID();
    const slug = `org-rollback-${randomUUID()}`;
    slugsToCleanUp.add(slug);

    let error: unknown;
    try {
      await repository.createWithOwner({
        name: 'Rollback Test',
        slug,
        ownerUserId: missingUserId,
      });
    } catch (caught) {
      error = caught;
    }

    expect(getPostgresErrorCode(error)).toBe('23503');

    const rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.slug, slug));

    expect(rows).toHaveLength(0);
  });
});
