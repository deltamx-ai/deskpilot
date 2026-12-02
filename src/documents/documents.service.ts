import { createHash, randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service.js';
import { StorageService } from '../infrastructure/storage/storage.service.js';
import type { WorkspaceMember } from '../database/schema/workspaces.schema.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { DocumentsRepository } from './documents.repository.js';
import { IngestionQueueService } from '../infrastructure/queue/ingestion-queue.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { DocumentDetail, UploadResult } from './documents.types.js';
import type {
  DocumentVersion,
  IngestionRun,
} from '../database/schema/documents.schema.js';
import type { UploadDocumentDto } from './dto/upload-document.dto.js';

type Role = WorkspaceMember['role'];

interface ValidatedFile {
  filename: string;
  mimeType: string;
  hash: string;
  buffer: Buffer;
  sizeBytes: number;
}

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly maxUploadBytes: number;

  constructor(
    private readonly repository: DocumentsRepository,
    private readonly ingestionQueue: IngestionQueueService,
    private readonly workspacesService: WorkspacesService,
    private readonly knowledgeBasesService: KnowledgeBasesService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    configService: ConfigService,
  ) {
    this.maxUploadBytes =
      configService.get<number>('MAX_UPLOAD_BYTES') ?? 20 * 1024 * 1024;
  }

  async upload(
    workspaceId: string,
    knowledgeBaseId: string,
    userId: string,
    dto: UploadDocumentDto,
    file: Express.Multer.File | undefined,
  ): Promise<UploadResult> {
    await this.requireManager(workspaceId, userId);
    const knowledgeBase = await this.knowledgeBasesService.get(
      workspaceId,
      userId,
      knowledgeBaseId,
    );

    if (knowledgeBase.status !== 'active') {
      throw new ConflictException('Knowledge base is archived');
    }

    const validated = this.validateFile(file);

    const documentId = randomUUID();
    const versionId = randomUUID();
    const ingestionRunId = randomUUID();
    const storageKey = this.storageKey(
      workspaceId,
      documentId,
      versionId,
      validated.filename,
    );

    await this.storage.save(storageKey, validated.buffer);

    try {
      const result = await this.repository.createDocument({
        documentId,
        versionId,
        ingestionRunId,
        workspaceId,
        knowledgeBaseId,
        title: dto.title || this.titleFromFilename(validated.filename),
        description: dto.description,
        filename: validated.filename,
        mimeType: validated.mimeType,
        storageKey,
        fileHash: validated.hash,
        sizeBytes: validated.sizeBytes,
        createdBy: userId,
      });

      await this.ingestionQueue
        .enqueue({
          runId: result.ingestionRun.id,
          workspaceId,
          documentId: result.document.id,
          documentVersionId: result.version.id,
        })
        .catch((error: unknown) => {
          this.logger.error(
            `Failed to enqueue ingestion run ${result.ingestionRun.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        });

      return result;
    } catch (error) {
      await this.storage.delete(storageKey);
      throw error;
    }
  }

  async uploadVersion(
    workspaceId: string,
    documentId: string,
    userId: string,
    file: Express.Multer.File | undefined,
  ): Promise<UploadResult> {
    await this.requireManager(workspaceId, userId);
    const document = await this.repository.findDocument(
      workspaceId,
      documentId,
    );

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    if (document.status !== 'active') {
      throw new ConflictException('Document is archived');
    }

    await this.knowledgeBasesService.get(
      workspaceId,
      userId,
      document.knowledgeBaseId,
    );

    const validated = this.validateFile(file);
    const latest = await this.repository.findLatestVersion(documentId);

    if (latest?.fileHash === validated.hash) {
      throw new ConflictException('DOCUMENT_CONTENT_UNCHANGED');
    }

    const versionId = randomUUID();
    const ingestionRunId = randomUUID();
    const storageKey = this.storageKey(
      workspaceId,
      documentId,
      versionId,
      validated.filename,
    );

    await this.storage.save(storageKey, validated.buffer);

    try {
      const result = await this.repository.createVersion({
        documentId,
        versionId,
        ingestionRunId,
        workspaceId,
        knowledgeBaseId: document.knowledgeBaseId,
        filename: validated.filename,
        mimeType: validated.mimeType,
        storageKey,
        fileHash: validated.hash,
        sizeBytes: validated.sizeBytes,
        createdBy: userId,
      });

      await this.ingestionQueue
        .enqueue({
          runId: result.ingestionRun.id,
          workspaceId,
          documentId: result.document.id,
          documentVersionId: result.version.id,
        })
        .catch((error: unknown) => {
          this.logger.error(
            `Failed to enqueue ingestion run ${result.ingestionRun.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        });

      return result;
    } catch (error) {
      await this.storage.delete(storageKey);
      throw error;
    }
  }

  async listForKnowledgeBase(
    workspaceId: string,
    knowledgeBaseId: string,
    userId: string,
    status?: 'active' | 'archived',
  ) {
    await this.knowledgeBasesService.get(workspaceId, userId, knowledgeBaseId);
    return this.repository.listForKnowledgeBase(
      workspaceId,
      knowledgeBaseId,
      status,
    );
  }

  async getDetail(
    workspaceId: string,
    documentId: string,
    userId: string,
  ): Promise<DocumentDetail> {
    await this.workspacesService.get(workspaceId, userId);
    const detail = await this.repository.findDocumentDetail(
      workspaceId,
      documentId,
    );

    if (!detail) {
      throw new NotFoundException('Document not found');
    }

    return detail;
  }

  async listVersions(workspaceId: string, documentId: string, userId: string) {
    await this.workspacesService.get(workspaceId, userId);
    const document = await this.repository.findDocument(
      workspaceId,
      documentId,
    );

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    return this.repository.listVersions(workspaceId, documentId);
  }

  async getVersion(
    workspaceId: string,
    documentId: string,
    versionId: string,
    userId: string,
  ) {
    await this.workspacesService.get(workspaceId, userId);
    const version = await this.repository.findVersion(
      workspaceId,
      documentId,
      versionId,
    );

    if (!version) {
      throw new NotFoundException('Document version not found');
    }

    return version;
  }

  async getIngestionRun(workspaceId: string, runId: string, userId: string) {
    await this.workspacesService.get(workspaceId, userId);
    const run = await this.repository.findIngestionRun(workspaceId, runId);

    if (!run) {
      throw new NotFoundException('Ingestion run not found');
    }

    return run;
  }

  async archiveDocument(
    workspaceId: string,
    documentId: string,
    userId: string,
  ): Promise<void> {
    await this.requireManager(workspaceId, userId);
    const document = await this.repository.archiveDocument(
      workspaceId,
      documentId,
    );

    if (!document) {
      throw new NotFoundException('Document not found');
    }
  }

  async retryVersion(
    workspaceId: string,
    documentId: string,
    versionId: string,
    userId: string,
  ): Promise<IngestionRun> {
    await this.requireManager(workspaceId, userId);
    const document = await this.repository.findDocument(
      workspaceId,
      documentId,
    );

    if (!document) {
      throw new NotFoundException('Document not found');
    }

    const version = await this.repository.findVersion(
      workspaceId,
      documentId,
      versionId,
    );

    if (!version) {
      throw new NotFoundException('Document version not found');
    }

    if (version.status !== 'failed') {
      throw new ConflictException('VERSION_NOT_FAILED');
    }

    const runId = randomUUID();

    try {
      const run = await this.repository.retryVersion(
        workspaceId,
        documentId,
        versionId,
        runId,
      );

      await this.ingestionQueue
        .enqueue({
          runId: run.id,
          workspaceId,
          documentId,
          documentVersionId: versionId,
        })
        .catch((error: unknown) => {
          this.logger.error(
            `Failed to enqueue retry run ${run.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        });

      return run;
    } catch (error) {
      if (error instanceof Error && error.message === 'VERSION_NOT_FAILED') {
        throw new ConflictException('VERSION_NOT_FAILED');
      }

      if (error instanceof Error && error.message === 'Version not found') {
        throw new NotFoundException('Document version not found');
      }

      throw error;
    }
  }

  async publishVersion(
    workspaceId: string,
    documentId: string,
    versionId: string,
    userId: string,
  ): Promise<DocumentVersion> {
    await this.requireManager(workspaceId, userId);

    try {
      const published = await this.repository.publishVersion(
        workspaceId,
        documentId,
        versionId,
      );
      await this.audit.record({
        workspaceId,
        actorUserId: userId,
        action: 'document.published',
        targetType: 'document_version',
        targetId: versionId,
        metadata: { documentId },
      });
      return published;
    } catch (error) {
      if (error instanceof Error && error.message === 'Document not found') {
        throw new NotFoundException('Document not found');
      }

      if (error instanceof Error && error.message === 'Version not found') {
        throw new NotFoundException('Document version not found');
      }

      if (
        error instanceof Error &&
        error.message === 'VERSION_NOT_READY_FOR_REVIEW'
      ) {
        throw new ConflictException('VERSION_NOT_READY_FOR_REVIEW');
      }

      if (error instanceof Error && error.message === 'VERSION_HAS_NO_CHUNKS') {
        throw new ConflictException('VERSION_HAS_NO_CHUNKS');
      }

      throw error;
    }
  }

  async getChunks(
    workspaceId: string,
    documentId: string,
    versionId: string,
    userId: string,
  ) {
    await this.requireManager(workspaceId, userId);
    const version = await this.repository.findVersion(
      workspaceId,
      documentId,
      versionId,
    );

    if (!version) {
      throw new NotFoundException('Document version not found');
    }

    return this.repository.listChunks(documentId, versionId);
  }

  private async requireManager(
    workspaceId: string,
    userId: string,
  ): Promise<void> {
    const access = await this.workspacesService.get(workspaceId, userId);
    const allowed: Role[] = ['owner', 'admin', 'knowledge_manager'];

    if (!allowed.includes(access.membership.role)) {
      throw new ForbiddenException('Insufficient workspace role');
    }
  }

  private validateFile(file: Express.Multer.File | undefined): ValidatedFile {
    if (!file?.buffer?.length) {
      throw new BadRequestException('File is required');
    }

    if (file.size > this.maxUploadBytes) {
      throw new PayloadTooLargeException('File is too large');
    }

    const filename = basename(file.originalname || 'upload');

    if (!filename || filename === '.' || filename === '..') {
      throw new BadRequestException('Invalid filename');
    }

    const extension = extname(filename).toLowerCase();
    const isPdf =
      extension === '.pdf' &&
      file.buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    const isMarkdown =
      (extension === '.md' || extension === '.markdown') &&
      (file.mimetype === 'text/markdown' ||
        file.mimetype === 'text/plain' ||
        file.mimetype === 'application/octet-stream');

    if (!isPdf && !isMarkdown) {
      throw new BadRequestException(
        'Only textual PDF and Markdown files are supported',
      );
    }

    return {
      filename,
      mimeType: isPdf ? 'application/pdf' : 'text/markdown',
      hash: createHash('sha256').update(file.buffer).digest('hex'),
      buffer: file.buffer,
      sizeBytes: file.size,
    };
  }

  private titleFromFilename(filename: string): string {
    const extension = extname(filename);
    return filename.slice(0, filename.length - extension.length).slice(0, 255);
  }

  private storageKey(
    workspaceId: string,
    documentId: string,
    versionId: string,
    filename: string,
  ): string {
    const safeName = filename.replace(/[^A-Za-z0-9._-]/g, '_');
    return `workspaces/${workspaceId}/documents/${documentId}/versions/${versionId}/${safeName}`;
  }
}
