import {
  invitationStatus,
  workspaceInvitations,
} from './invitations.schema.js';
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
  workspaceInvitations,
};

export {
  users,
  userStatus,
  refreshSessions,
  workspaces,
  workspaceStatus,
  workspaceInvitations,
  invitationStatus,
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
  NewWorkspaceInvitation,
  WorkspaceInvitation,
} from './invitations.schema.js';
export type {
  NewWorkspace,
  NewWorkspaceMember,
  Workspace,
  WorkspaceMember,
} from './workspaces.schema.js';
