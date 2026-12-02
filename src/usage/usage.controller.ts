import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UserView } from '../users/users.types.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { UsageService } from './usage.service.js';

@ApiTags('usage')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId/usage')
export class UsageController {
  constructor(
    private readonly usageService: UsageService,
    private readonly workspacesService: WorkspacesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get workspace usage summary' })
  @ApiOkResponse()
  async get(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const access = await this.workspacesService.get(workspaceId, user.id);

    if (
      access.membership.role !== 'owner' &&
      access.membership.role !== 'admin'
    ) {
      throw new ForbiddenException('Usage is restricted to owners and admins');
    }

    return this.usageService.summary(
      workspaceId,
      from ? new Date(from) : undefined,
      to ? new Date(to) : undefined,
    );
  }
}
