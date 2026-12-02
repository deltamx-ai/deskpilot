import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users.schema.js';
import { workspaceRole, workspaces } from './workspaces.schema.js';

export const invitationStatus = pgEnum('workspace_invitation_status', [
  'pending',
  'accepted',
  'revoked',
  'expired',
]);

export const workspaceInvitations = pgTable(
  'workspace_invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 320 }).notNull(),
    role: workspaceRole('role').notNull().default('member'),
    tokenHash: text('token_hash').notNull(),
    status: invitationStatus('status').notNull().default('pending'),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    acceptedAt: timestamp('accepted_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('workspace_invitations_token_hash_unique').on(table.tokenHash),
    index('workspace_invitations_workspace_idx').on(table.workspaceId),
    index('workspace_invitations_email_idx').on(table.email),
    index('workspace_invitations_status_idx').on(table.status),
    uniqueIndex('workspace_invitations_pending_email_unique')
      .on(table.workspaceId, table.email)
      .where(sql`${table.status} = 'pending'`),
    check(
      'workspace_invitations_email_normalized_check',
      sql`${table.email} = lower(btrim(${table.email}))`,
    ),
    check(
      'workspace_invitations_role_not_owner_check',
      sql`${table.role} <> 'owner'`,
    ),
  ],
);

export type WorkspaceInvitation = typeof workspaceInvitations.$inferSelect;
export type NewWorkspaceInvitation = typeof workspaceInvitations.$inferInsert;
