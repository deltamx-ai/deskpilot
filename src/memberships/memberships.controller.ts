import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UserView } from '../users/users.types.js';
import { MembershipResponseDto } from './dto/membership-response.dto.js';
import { UpdateMembershipDto } from './dto/update-membership.dto.js';
import { MembershipsService } from './memberships.service.js';

@ApiTags('workspace-members')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId')
export class MembershipsController {
  constructor(private readonly membershipsService: MembershipsService) {}

  @Get('members')
  @ApiOperation({ summary: 'List workspace members' })
  @ApiOkResponse({ type: [MembershipResponseDto] })
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse({ description: 'Workspace not found or not accessible' })
  async list(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
  ): Promise<MembershipResponseDto[]> {
    const views = await this.membershipsService.list(workspaceId, user.id);
    return views.map((view) => MembershipResponseDto.from(view));
  }

  @Patch('members/:membershipId')
  @ApiOperation({ summary: 'Update a member role or status' })
  @ApiOkResponse({ type: MembershipResponseDto })
  @ApiBadRequestResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'LAST_OWNER_REQUIRED' })
  @ApiUnauthorizedResponse()
  async update(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() dto: UpdateMembershipDto,
  ): Promise<MembershipResponseDto> {
    const view = await this.membershipsService.update(
      workspaceId,
      user.id,
      membershipId,
      dto,
    );
    return MembershipResponseDto.from(view);
  }

  @Delete('members/:membershipId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member from the workspace' })
  @ApiNoContentResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'LAST_OWNER_REQUIRED' })
  @ApiUnauthorizedResponse()
  async remove(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
  ): Promise<void> {
    await this.membershipsService.remove(workspaceId, user.id, membershipId);
  }

  @Post('leave')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Leave the workspace' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'LAST_OWNER_REQUIRED' })
  @ApiUnauthorizedResponse()
  async leave(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
  ): Promise<void> {
    await this.membershipsService.leave(workspaceId, user.id);
  }
}
