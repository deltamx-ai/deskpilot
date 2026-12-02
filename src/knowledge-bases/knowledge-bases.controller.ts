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
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UserView } from '../users/users.types.js';
import { CreateKnowledgeBaseDto } from './dto/create-knowledge-base.dto.js';
import { KnowledgeBaseResponseDto } from './dto/knowledge-base-response.dto.js';
import { UpdateKnowledgeBaseDto } from './dto/update-knowledge-base.dto.js';
import { KnowledgeBasesService } from './knowledge-bases.service.js';

@ApiTags('knowledge-bases')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId/knowledge-bases')
export class KnowledgeBasesController {
  constructor(private readonly knowledgeBasesService: KnowledgeBasesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a knowledge base' })
  @ApiCreatedResponse({ type: KnowledgeBaseResponseDto })
  async create(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Body() dto: CreateKnowledgeBaseDto,
  ): Promise<KnowledgeBaseResponseDto> {
    return KnowledgeBaseResponseDto.from(
      await this.knowledgeBasesService.create(workspaceId, user.id, dto),
    );
  }

  @Get()
  @ApiOperation({ summary: 'List knowledge bases' })
  @ApiQuery({ name: 'status', required: false, enum: ['ACTIVE', 'ARCHIVED'] })
  @ApiOkResponse({ type: [KnowledgeBaseResponseDto] })
  async list(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Query('status') status?: string,
  ): Promise<KnowledgeBaseResponseDto[]> {
    const normalizedStatus =
      status === 'ACTIVE'
        ? 'active'
        : status === 'ARCHIVED'
          ? 'archived'
          : undefined;

    const rows = await this.knowledgeBasesService.list(
      workspaceId,
      user.id,
      normalizedStatus,
    );
    return rows.map((row) => KnowledgeBaseResponseDto.from(row));
  }

  @Get(':knowledgeBaseId')
  @ApiOperation({ summary: 'Get a knowledge base' })
  @ApiOkResponse({ type: KnowledgeBaseResponseDto })
  async get(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('knowledgeBaseId', new ParseUUIDPipe()) knowledgeBaseId: string,
  ): Promise<KnowledgeBaseResponseDto> {
    return KnowledgeBaseResponseDto.from(
      await this.knowledgeBasesService.get(
        workspaceId,
        user.id,
        knowledgeBaseId,
      ),
    );
  }

  @Patch(':knowledgeBaseId')
  @ApiOperation({ summary: 'Update a knowledge base' })
  @ApiOkResponse({ type: KnowledgeBaseResponseDto })
  async update(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('knowledgeBaseId', new ParseUUIDPipe()) knowledgeBaseId: string,
    @Body() dto: UpdateKnowledgeBaseDto,
  ): Promise<KnowledgeBaseResponseDto> {
    return KnowledgeBaseResponseDto.from(
      await this.knowledgeBasesService.update(
        workspaceId,
        user.id,
        knowledgeBaseId,
        dto,
      ),
    );
  }

  @Delete(':knowledgeBaseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Archive a knowledge base' })
  @ApiNoContentResponse()
  async archive(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('knowledgeBaseId', new ParseUUIDPipe()) knowledgeBaseId: string,
  ): Promise<void> {
    await this.knowledgeBasesService.archive(
      workspaceId,
      user.id,
      knowledgeBaseId,
    );
  }
}
