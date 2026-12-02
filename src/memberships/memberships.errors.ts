export class LastWorkspaceOwnerError extends Error {
  constructor() {
    super('At least one active workspace owner is required');
    this.name = 'LastWorkspaceOwnerError';
  }
}

export class InsufficientWorkspaceRoleError extends Error {
  constructor() {
    super('Insufficient workspace role');
    this.name = 'InsufficientWorkspaceRoleError';
  }
}
