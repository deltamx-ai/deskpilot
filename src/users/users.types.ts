import type { User } from '../database/schema/users.schema.js';

export type UserView = Pick<
  User,
  'id' | 'email' | 'displayName' | 'status' | 'createdAt' | 'updatedAt'
>;

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  displayName: string;
}

export function toUserView(user: User): UserView {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
