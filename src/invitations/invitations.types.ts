import type { WorkspaceInvitation } from '../database/schema/invitations.schema.js';
import type { WorkspaceMember } from '../database/schema/workspaces.schema.js';
import type { Workspace } from '../database/schema/workspaces.schema.js';
import type { UserView } from '../users/users.types.js';

export interface CreateInvitationInput {
  workspaceId: string;
  email: string;
  role: 'admin' | 'knowledge_manager' | 'member';
  invitedBy: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface AcceptedInvitation {
  invitation: WorkspaceInvitation;
  workspace: Workspace;
  membership: WorkspaceMember;
  user: UserView;
}
