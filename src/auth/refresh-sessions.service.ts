import { randomUUID } from 'node:crypto';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, isNull } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { refreshSessions } from '../database/schema/refresh-sessions.schema.js';
import { UsersService } from '../users/users.service.js';
import type { UserView } from '../users/users.types.js';
import { createRefreshToken, hashRefreshToken } from './refresh-token.utils.js';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export interface RotatedRefreshToken extends IssuedRefreshToken {
  user: UserView;
}

@Injectable()
export class RefreshSessionsService {
  private readonly ttlSeconds: number;
  private readonly pepper: string;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly usersService: UsersService,
    configService: ConfigService,
  ) {
    this.ttlSeconds =
      configService.get<number>('REFRESH_SESSION_TTL_SECONDS') ?? 2_592_000;
    this.pepper = configService.getOrThrow<string>('REFRESH_TOKEN_PEPPER');
  }

  async create(userId: string): Promise<IssuedRefreshToken> {
    return this.insertSession(userId, this.db, randomUUID());
  }

  async rotate(token: string): Promise<RotatedRefreshToken> {
    const tokenHash = hashRefreshToken(token, this.pepper);
    const [session] = await this.db
      .select()
      .from(refreshSessions)
      .where(eq(refreshSessions.tokenHash, tokenHash))
      .limit(1);

    if (!session) {
      throw new UnauthorizedException('Refresh token is invalid');
    }

    if (session.revokedAt) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('Refresh token is invalid');
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      await this.revokeSession(session.id);
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = await this.usersService.findById(session.userId);

    if (!user || user.status !== 'active') {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('User is not active');
    }

    const now = new Date();
    const rotated = await this.db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(refreshSessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshSessions.id, session.id),
            isNull(refreshSessions.revokedAt),
          ),
        )
        .returning({ id: refreshSessions.id });

      if (!claimed) {
        return null;
      }

      return this.insertSession(session.userId, tx, session.familyId);
    });

    if (!rotated) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('Refresh token is invalid');
    }

    return { ...rotated, user };
  }

  async revoke(token: string): Promise<void> {
    const tokenHash = hashRefreshToken(token, this.pepper);
    await this.db
      .update(refreshSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(refreshSessions.tokenHash, tokenHash),
          isNull(refreshSessions.revokedAt),
        ),
      );
  }

  private async insertSession(
    userId: string,
    tx: Pick<Database, 'insert'>,
    familyId: string,
  ): Promise<IssuedRefreshToken> {
    const token = createRefreshToken();
    const expiresAt = new Date(Date.now() + this.ttlSeconds * 1000);

    await tx.insert(refreshSessions).values({
      userId,
      familyId,
      tokenHash: hashRefreshToken(token, this.pepper),
      expiresAt,
    });

    return { token, expiresAt };
  }

  private async revokeSession(id: string): Promise<void> {
    await this.db
      .update(refreshSessions)
      .set({ revokedAt: new Date() })
      .where(eq(refreshSessions.id, id));
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.db
      .update(refreshSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(refreshSessions.familyId, familyId),
          isNull(refreshSessions.revokedAt),
        ),
      );
  }
}
