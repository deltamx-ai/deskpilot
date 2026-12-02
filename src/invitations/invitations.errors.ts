export class InvitationNotFoundError extends Error {
  constructor() {
    super('Invitation not found');
    this.name = 'InvitationNotFoundError';
  }
}

export class InvitationNotPendingError extends Error {
  constructor() {
    super('Invitation is not pending');
    this.name = 'InvitationNotPendingError';
  }
}

export class InvitationExpiredError extends Error {
  constructor() {
    super('Invitation has expired');
    this.name = 'InvitationExpiredError';
  }
}

export class InvitationEmailMismatchError extends Error {
  constructor() {
    super('Invitation email does not match the current user');
    this.name = 'InvitationEmailMismatchError';
  }
}

export class InvitationAlreadyMemberError extends Error {
  constructor() {
    super('User is already a member of this workspace');
    this.name = 'InvitationAlreadyMemberError';
  }
}

export class InvitationAlreadyPendingError extends Error {
  constructor() {
    super('A pending invitation already exists for this email');
    this.name = 'InvitationAlreadyPendingError';
  }
}
