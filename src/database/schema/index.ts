import {
  invitationStatus,
  workspaceInvitations,
} from './invitations.schema.js';
import {
  knowledgeBaseStatus,
  knowledgeBases,
} from './knowledge-bases.schema.js';
import {
  documentStatus,
  documents,
  documentVersionStatus,
  documentVersions,
  ingestionRunStage,
  ingestionRuns,
  ingestionRunStatus,
} from './documents.schema.js';
import { documentChunks } from './chunks.schema.js';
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
  knowledgeBases,
  documents,
  documentVersions,
  ingestionRuns,
  documentChunks,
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
  workspaceInvitations,
  invitationStatus,
  knowledgeBases,
  knowledgeBaseStatus,
  documents,
  documentStatus,
  documentVersions,
  documentVersionStatus,
  ingestionRuns,
  ingestionRunStatus,
  documentChunks,
  ingestionRunStage,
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
  KnowledgeBase,
  NewKnowledgeBase,
} from './knowledge-bases.schema.js';
export type {
  Document,
  DocumentVersion,
  IngestionRun,
  NewDocument,
  NewDocumentVersion,
  NewIngestionRun,
} from './documents.schema.js';
export type { NewDocumentChunk } from './chunks.schema.js';
export type {
  NewWorkspace,
  NewWorkspaceMember,
  Workspace,
  WorkspaceMember,
} from './workspaces.schema.js';
