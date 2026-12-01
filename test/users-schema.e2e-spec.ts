import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { AppConfigModule } from './../src/config/config.module.js';
import { DRIZZLE } from './../src/database/database.constants.js';
import { DatabaseModule } from './../src/database/database.module.js';
import type { Database } from './../src/database/database.types.js';
import { users } from './../src/database/schema/users.schema.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createEmail(prefix: string): string {
  return `${prefix}-${randomUUID()}@example.com`;
}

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

describe('Users schema (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  const emailsToCleanUp = new Set<string>();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppConfigModule, DatabaseModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    await app.init();
    db = app.get<Database>(DRIZZLE);
  });

  afterAll(async () => {
    for (const email of emailsToCleanUp) {
      await db.delete(users).where(eq(users.email, email));
    }

    await app.close();
  });

  it('persists a user with database defaults and a UUID primary key', async () => {
    const email = createEmail('schema-user');
    emailsToCleanUp.add(email);

    const [user] = await db
      .insert(users)
      .values({
        email,
        passwordHash: 'argon2id-placeholder-hash',
        displayName: 'Schema Test User',
      })
      .returning();

    expect(user).toBeDefined();
    expect(user.id).toMatch(UUID_PATTERN);
    expect(user.email).toBe(email);
    expect(user.status).toBe('active');
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });

  it('rejects a duplicate email through the database unique constraint', async () => {
    const email = createEmail('duplicate-user');
    emailsToCleanUp.add(email);

    const values = {
      email,
      passwordHash: 'argon2id-placeholder-hash',
      displayName: 'Duplicate User',
    };

    await db.insert(users).values(values);

    let error: unknown;
    try {
      await db.insert(users).values(values);
    } catch (caught) {
      error = caught;
    }

    expect(getPostgresErrorCode(error)).toBe('23505');
  });

  it('rejects an email that is not already normalized', async () => {
    const email = `MixedCase-${randomUUID()}@Example.com`;
    emailsToCleanUp.add(email);

    let error: unknown;
    try {
      await db.insert(users).values({
        email,
        passwordHash: 'argon2id-placeholder-hash',
        displayName: 'Mixed Case',
      });
    } catch (caught) {
      error = caught;
    }

    expect(getPostgresErrorCode(error)).toBe('23514');
  });
});
