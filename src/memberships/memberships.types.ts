import type { WorkspaceMember } from '../database/schema/workspaces.schema.js';
import type { UserView } from '../users/users.types.js';
import type {
  WorkspaceMemberStatusApi,
  WorkspaceRoleApi,
} from '../workspaces/workspace-role.utils.js';

export interface MembershipView {
  membership: WorkspaceMember;
  user: Pick<UserView, 'id' | 'email' | 'displayName'>;
}

export interface UpdateMembershipInput {
  role?: WorkspaceRoleApi;
  status?: WorkspaceMemberStatusApi;
}
