import type { WorkspaceMember } from '../database/schema/workspaces.schema.js';

export type WorkspaceRoleApi =
  'OWNER' | 'ADMIN' | 'KNOWLEDGE_MANAGER' | 'MEMBER';
export type WorkspaceStatusApi = 'ACTIVE' | 'ARCHIVED' | 'SUSPENDED';
export type WorkspaceMemberStatusApi = 'ACTIVE' | 'SUSPENDED';

const dbRoleToApi = {
  owner: 'OWNER',
  admin: 'ADMIN',
  knowledge_manager: 'KNOWLEDGE_MANAGER',
  member: 'MEMBER',
} as const satisfies Record<WorkspaceMember['role'], WorkspaceRoleApi>;

const dbStatusToApi = {
  active: 'ACTIVE',
  archived: 'ARCHIVED',
  suspended: 'SUSPENDED',
} as const;

const dbMemberStatusToApi = {
  active: 'ACTIVE',
  suspended: 'SUSPENDED',
} as const;

export function toWorkspaceRoleApi(
  role: WorkspaceMember['role'],
): WorkspaceRoleApi {
  return dbRoleToApi[role];
}

export function toWorkspaceStatusApi(
  status: 'active' | 'archived' | 'suspended',
): WorkspaceStatusApi {
  return dbStatusToApi[status];
}

export function toWorkspaceMemberStatusApi(
  status: WorkspaceMember['status'],
): WorkspaceMemberStatusApi {
  return dbMemberStatusToApi[status];
}

export function toWorkspaceRoleDb(
  role: WorkspaceRoleApi,
): WorkspaceMember['role'] {
  const entry = Object.entries(dbRoleToApi).find(([, api]) => api === role);

  if (!entry) {
    throw new Error(`Unknown workspace role: ${role}`);
  }

  return entry[0] as WorkspaceMember['role'];
}

export function toWorkspaceMemberStatusDb(
  status: WorkspaceMemberStatusApi,
): WorkspaceMember['status'] {
  return status === 'ACTIVE' ? 'active' : 'suspended';
}
