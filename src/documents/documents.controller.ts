import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UserView } from '../users/users.types.js';
import {
  DocumentDetailResponseDto,
  DocumentResponseDto,
  DocumentVersionResponseDto,
  IngestionRunResponseDto,
  UploadDocumentResponseDto,
} from './dto/document-response.dto.js';
import { UploadDocumentDto } from './dto/upload-document.dto.js';
import { DocumentsService } from './documents.service.js';
import { ChunkResponseDto } from './dto/chunk-response.dto.js';

@ApiTags('documents')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('knowledge-bases/:knowledgeBaseId/documents')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }),
  )
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        title: { type: 'string' },
        description: { type: 'string' },
      },
      required: ['file'],
    },
  })
  @ApiOperation({ summary: 'Upload a new document and queue ingestion' })
  @ApiCreatedResponse({ type: UploadDocumentResponseDto })
  async upload(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('knowledgeBaseId', new ParseUUIDPipe())
    knowledgeBaseId: string,
    @Body() dto: UploadDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<UploadDocumentResponseDto> {
    return UploadDocumentResponseDto.from(
      await this.documentsService.upload(
        workspaceId,
        knowledgeBaseId,
        user.id,
        dto,
        file,
      ),
    );
  }

  @Get('knowledge-bases/:knowledgeBaseId/documents')
  @ApiOperation({ summary: 'List documents in a knowledge base' })
  @ApiQuery({ name: 'status', required: false, enum: ['ACTIVE', 'ARCHIVED'] })
  @ApiOkResponse({ type: [DocumentResponseDto] })
  async list(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('knowledgeBaseId', new ParseUUIDPipe())
    knowledgeBaseId: string,
    @Query('status') status?: string,
  ): Promise<DocumentResponseDto[]> {
    const normalizedStatus =
      status === 'ACTIVE'
        ? 'active'
        : status === 'ARCHIVED'
          ? 'archived'
          : undefined;

    const documents = await this.documentsService.listForKnowledgeBase(
      workspaceId,
      knowledgeBaseId,
      user.id,
      normalizedStatus,
    );

    return documents.map((document) => DocumentResponseDto.from(document));
  }

  @Get('documents/:documentId')
  @ApiOperation({ summary: 'Get a document and its current versions' })
  @ApiOkResponse({ type: DocumentDetailResponseDto })
  async detail(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ): Promise<DocumentDetailResponseDto> {
    return DocumentDetailResponseDto.from(
      await this.documentsService.getDetail(workspaceId, documentId, user.id),
    );
  }

  @Get('documents/:documentId/versions')
  @ApiOperation({ summary: 'List document versions' })
  @ApiOkResponse({ type: [DocumentVersionResponseDto] })
  async versions(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ): Promise<DocumentVersionResponseDto[]> {
    const versions = await this.documentsService.listVersions(
      workspaceId,
      documentId,
      user.id,
    );
    return versions.map((version) => DocumentVersionResponseDto.from(version));
  }

  @Post('documents/:documentId/versions')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }),
  )
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiOperation({
    summary: 'Upload a new document version and queue ingestion',
  })
  @ApiCreatedResponse({ type: UploadDocumentResponseDto })
  async uploadVersion(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<UploadDocumentResponseDto> {
    return UploadDocumentResponseDto.from(
      await this.documentsService.uploadVersion(
        workspaceId,
        documentId,
        user.id,
        file,
      ),
    );
  }

  @Get('documents/:documentId/versions/:versionId')
  @ApiOperation({ summary: 'Get a document version' })
  @ApiOkResponse({ type: DocumentVersionResponseDto })
  async version(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
  ): Promise<DocumentVersionResponseDto> {
    return DocumentVersionResponseDto.from(
      await this.documentsService.getVersion(
        workspaceId,
        documentId,
        versionId,
        user.id,
      ),
    );
  }

  @Post('documents/:documentId/versions/:versionId/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Retry a failed ingestion run' })
  @ApiCreatedResponse({ type: IngestionRunResponseDto })
  async retry(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
  ): Promise<IngestionRunResponseDto> {
    return IngestionRunResponseDto.from(
      await this.documentsService.retryVersion(
        workspaceId,
        documentId,
        versionId,
        user.id,
      ),
    );
  }

  @Post('documents/:documentId/versions/:versionId/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish a processed document version' })
  @ApiOkResponse({ type: DocumentVersionResponseDto })
  async publish(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
  ): Promise<DocumentVersionResponseDto> {
    return DocumentVersionResponseDto.from(
      await this.documentsService.publishVersion(
        workspaceId,
        documentId,
        versionId,
        user.id,
      ),
    );
  }

  @Get('documents/:documentId/versions/:versionId/chunks')
  @ApiOperation({ summary: 'Preview processed chunks for a version' })
  @ApiOkResponse({ type: [ChunkResponseDto] })
  async chunks(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
  ): Promise<ChunkResponseDto[]> {
    const chunks = await this.documentsService.getChunks(
      workspaceId,
      documentId,
      versionId,
      user.id,
    );
    return chunks.map((chunk) => ChunkResponseDto.from(chunk));
  }

  @Get('ingestion-runs/:runId')
  @ApiOperation({ summary: 'Get an ingestion run' })
  @ApiOkResponse({ type: IngestionRunResponseDto })
  async ingestionRun(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
  ): Promise<IngestionRunResponseDto> {
    return IngestionRunResponseDto.from(
      await this.documentsService.getIngestionRun(workspaceId, runId, user.id),
    );
  }

  @Post('documents/:documentId/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Archive a document' })
  @ApiNoContentResponse()
  async archive(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ): Promise<void> {
    await this.documentsService.archiveDocument(
      workspaceId,
      documentId,
      user.id,
    );
  }
}
