import { refreshSessions } from './refresh-sessions.schema.js';
import { users, userStatus } from './users.schema.js';
import {
  workspaceMemberStatus,
  workspaceMembers,
  workspaceRole,
  workspaces,
  workspaceStatus,
} from './workspaces.schema.js';

/**
 * Drizzle schema entry point. Every table module is registered here so both
 * DatabaseModule and drizzle-kit use the same schema.
 */
export const schema = {
  users,
  refreshSessions,
  workspaces,
  workspaceMembers,
};

export {
  users,
  userStatus,
  refreshSessions,
  workspaces,
  workspaceStatus,
  workspaceMembers,
  workspaceRole,
  workspaceMemberStatus,
};

export type { NewUser, User } from './users.schema.js';
export type {
  NewRefreshSession,
  RefreshSession,
} from './refresh-sessions.schema.js';
export type {
  NewWorkspace,
  NewWorkspaceMember,
  Workspace,
  WorkspaceMember,
} from './workspaces.schema.js';
