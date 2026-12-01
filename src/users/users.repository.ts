import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { users } from '../database/schema/users.schema.js';
import type { User } from '../database/schema/users.schema.js';
import { EmailAlreadyInUseError } from './users.errors.js';
import type { CreateUserInput, UserView } from './users.types.js';

const userSafeColumns = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  status: users.status,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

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

@Injectable()
export class UsersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async create(input: CreateUserInput): Promise<UserView> {
    try {
      const [user] = await this.db
        .insert(users)
        .values(input)
        .returning(userSafeColumns);

      if (!user) {
        throw new Error('User insert returned no row');
      }

      return user;
    } catch (error) {
      if (getPostgresErrorCode(error) === '23505') {
        throw new EmailAlreadyInUseError();
      }

      throw error;
    }
  }

  async findById(id: string): Promise<UserView | null> {
    const [user] = await this.db
      .select(userSafeColumns)
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return user ?? null;
  }

  async findByEmail(email: string): Promise<UserView | null> {
    const [user] = await this.db
      .select(userSafeColumns)
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return user ?? null;
  }

  /**
   * Credential lookup is intentionally separate from normal user reads.
   * Only AuthService should call this method.
   */
  async findCredentialsByEmail(email: string): Promise<User | null> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return user ?? null;
  }
}
