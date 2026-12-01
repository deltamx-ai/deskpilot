import type { Request } from 'express';
import type { UserView } from '../users/users.types.js';

export interface AccessTokenPayload {
  sub: string;
}

export interface AuthenticatedRequest extends Request {
  user?: UserView;
}

export interface AuthResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: UserView;
}
