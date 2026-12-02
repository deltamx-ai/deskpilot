export class OrganizationSlugAlreadyInUseError extends Error {
  constructor() {
    super('Organization slug is already in use');
    this.name = 'OrganizationSlugAlreadyInUseError';
  }
}
