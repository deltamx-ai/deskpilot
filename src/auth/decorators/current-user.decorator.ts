import {
  createParamDecorator,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth.types.js';
import type { UserView } from '../../users/users.types.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): UserView => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('Authentication required');
    }

    return request.user;
  },
);
