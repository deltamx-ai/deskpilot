export class WorkspaceSlugAlreadyInUseError extends Error {
  constructor() {
    super('Workspace slug is already in use');
    this.name = 'WorkspaceSlugAlreadyInUseError';
  }
}
