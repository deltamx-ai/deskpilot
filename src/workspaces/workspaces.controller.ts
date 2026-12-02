import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { UserView } from '../users/users.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CreateWorkspaceDto } from './dto/create-workspace.dto.js';
import { WorkspaceResponseDto } from './dto/workspace-response.dto.js';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto.js';
import { WorkspacesService } from './workspaces.service.js';

@ApiTags('workspaces')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post()
  @ApiOperation({ summary: 'Create an workspace and become its owner' })
  @ApiCreatedResponse({ type: WorkspaceResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid request body' })
  @ApiConflictResponse({ description: 'Workspace slug is already in use' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async create(
    @CurrentUser() user: UserView,
    @Body() dto: CreateWorkspaceDto,
  ): Promise<WorkspaceResponseDto> {
    const access = await this.workspacesService.create(user.id, dto);
    return WorkspaceResponseDto.from(access);
  }

  @Get()
  @ApiOperation({ summary: 'List workspaces for the current user' })
  @ApiOkResponse({ type: [WorkspaceResponseDto] })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async list(@CurrentUser() user: UserView): Promise<WorkspaceResponseDto[]> {
    const accesses = await this.workspacesService.list(user.id);
    return accesses.map((access) => WorkspaceResponseDto.from(access));
  }

  @Get(':workspaceId')
  @ApiOperation({ summary: 'Get an workspace by id' })
  @ApiOkResponse({ type: WorkspaceResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid workspace id' })
  @ApiNotFoundResponse({
    description: 'Workspace not found or not accessible',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async get(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
  ): Promise<WorkspaceResponseDto> {
    const access = await this.workspacesService.get(workspaceId, user.id);
    return WorkspaceResponseDto.from(access);
  }

  @Patch(':workspaceId')
  @ApiOperation({ summary: 'Update workspace name or slug' })
  @ApiOkResponse({ type: WorkspaceResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid workspace id or body' })
  @ApiForbiddenResponse({ description: 'Owner or admin role required' })
  @ApiNotFoundResponse({
    description: 'Workspace not found or not accessible',
  })
  @ApiConflictResponse({ description: 'Workspace slug is already in use' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async update(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Body() dto: UpdateWorkspaceDto,
  ): Promise<WorkspaceResponseDto> {
    const access = await this.workspacesService.update(
      workspaceId,
      user.id,
      dto,
    );
    return WorkspaceResponseDto.from(access);
  }
}
