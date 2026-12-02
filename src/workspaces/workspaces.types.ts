import type {
  Workspace,
  WorkspaceMember,
} from '../database/schema/workspaces.schema.js';

export interface CreateWorkspaceInput {
  name: string;
  slug: string;
  ownerUserId: string;
}

export interface UpdateWorkspaceInput {
  name?: string;
  slug?: string;
}

export interface WorkspaceAccess {
  workspace: Workspace;
  membership: WorkspaceMember;
}
