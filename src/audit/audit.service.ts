import { Inject, Injectable, Logger } from '@nestjs/common';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { auditLogs } from '../database/schema/audit.schema.js';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async record(input: {
    workspaceId?: string | null;
    actorUserId?: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.db.insert(auditLogs).values(input);
    } catch (error) {
      this.logger.warn(
        `Audit write failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
