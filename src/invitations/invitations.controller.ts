import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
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
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { CreateInvitationDto } from './dto/create-invitation.dto.js';
import {
  AcceptedInvitationResponseDto,
  CreateInvitationResponseDto,
  InvitationResponseDto,
} from './dto/invitation-response.dto.js';
import { InvitationsService } from './invitations.service.js';

@ApiTags('invitations')
@ApiBearerAuth()
@Controller()
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post('workspaces/:workspaceId/invitations')
  @ApiOperation({ summary: 'Create a workspace invitation' })
  @ApiCreatedResponse({ type: CreateInvitationResponseDto })
  @ApiBadRequestResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  @ApiUnauthorizedResponse()
  async create(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Body() dto: CreateInvitationDto,
  ): Promise<CreateInvitationResponseDto> {
    const result = await this.invitationsService.create(
      workspaceId,
      user.id,
      dto,
    );

    return {
      invitation: InvitationResponseDto.from(result.invitation),
      inviteUrl: result.inviteUrl,
    };
  }

  @Get('workspaces/:workspaceId/invitations')
  @ApiOperation({ summary: 'List workspace invitations' })
  @ApiOkResponse({ type: [InvitationResponseDto] })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiUnauthorizedResponse()
  async list(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
  ): Promise<InvitationResponseDto[]> {
    const invitations = await this.invitationsService.list(
      workspaceId,
      user.id,
    );
    return invitations.map((invitation) =>
      InvitationResponseDto.from(invitation),
    );
  }

  @Post('workspaces/:workspaceId/invitations/:invitationId/revoke')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a pending invitation' })
  @ApiNoContentResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  @ApiUnauthorizedResponse()
  async revoke(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('invitationId', new ParseUUIDPipe()) invitationId: string,
  ): Promise<void> {
    await this.invitationsService.revoke(workspaceId, user.id, invitationId);
  }

  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept an invitation as the current user' })
  @ApiOkResponse({ type: AcceptedInvitationResponseDto })
  @ApiBadRequestResponse()
  @ApiForbiddenResponse()
  @ApiConflictResponse()
  @ApiNotFoundResponse()
  @ApiUnauthorizedResponse()
  async accept(
    @CurrentUser() user: UserView,
    @Body() dto: AcceptInvitationDto,
  ): Promise<AcceptedInvitationResponseDto> {
    const result = await this.invitationsService.accept(user, dto);
    return AcceptedInvitationResponseDto.from(result);
  }
}
