import { ApiProperty } from '@nestjs/swagger';
import type {
  Document,
  DocumentVersion,
  IngestionRun,
} from '../../database/schema/documents.schema.js';
import type { DocumentDetail, UploadResult } from '../documents.types.js';

const documentStatusByDb = {
  active: 'ACTIVE',
  archived: 'ARCHIVED',
} as const;

const versionStatusByDb = {
  uploaded: 'UPLOADED',
  queued: 'QUEUED',
  processing: 'PROCESSING',
  ready_for_review: 'READY_FOR_REVIEW',
  published: 'PUBLISHED',
  failed: 'FAILED',
  archived: 'ARCHIVED',
  deleted: 'DELETED',
} as const;

const runStatusByDb = {
  queued: 'QUEUED',
  parsing: 'PARSING',
  chunking: 'CHUNKING',
  embedding: 'EMBEDDING',
  ready_for_review: 'READY_FOR_REVIEW',
  completed: 'COMPLETED',
  failed: 'FAILED',
} as const;

export class DocumentVersionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  documentId!: string;

  @ApiProperty({ example: 1 })
  versionNumber!: number;

  @ApiProperty({
    enum: [
      'UPLOADED',
      'QUEUED',
      'PROCESSING',
      'READY_FOR_REVIEW',
      'PUBLISHED',
      'FAILED',
      'ARCHIVED',
      'DELETED',
    ],
  })
  status!: (typeof versionStatusByDb)[keyof typeof versionStatusByDb];

  @ApiProperty()
  originalFilename!: string;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty({ format: 'date-time', nullable: true })
  publishedAt!: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  static from(version: DocumentVersion): DocumentVersionResponseDto {
    return Object.assign(new DocumentVersionResponseDto(), {
      id: version.id,
      documentId: version.documentId,
      versionNumber: version.versionNumber,
      status: versionStatusByDb[version.status],
      originalFilename: version.originalFilename,
      mimeType: version.mimeType,
      sizeBytes: version.sizeBytes,
      publishedAt: version.publishedAt,
      createdAt: version.createdAt,
    });
  }
}

export class DocumentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty({ format: 'uuid' })
  knowledgeBaseId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty()
  filename!: string;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty({ enum: ['ACTIVE', 'ARCHIVED'] })
  status!: 'ACTIVE' | 'ARCHIVED';

  @ApiProperty({ format: 'uuid', nullable: true })
  currentPublishedVersionId!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(document: Document): DocumentResponseDto {
    return Object.assign(new DocumentResponseDto(), {
      id: document.id,
      workspaceId: document.workspaceId,
      knowledgeBaseId: document.knowledgeBaseId,
      title: document.title,
      description: document.description,
      filename: document.filename,
      mimeType: document.mimeType,
      status: documentStatusByDb[document.status],
      currentPublishedVersionId: document.currentPublishedVersionId,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
    });
  }
}

export class IngestionRunResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  documentVersionId!: string;

  @ApiProperty({ enum: Object.values(runStatusByDb) })
  status!: (typeof runStatusByDb)[keyof typeof runStatusByDb];

  @ApiProperty({ enum: Object.values(runStatusByDb) })
  stage!: (typeof runStatusByDb)[keyof typeof runStatusByDb];

  @ApiProperty()
  progressCompleted!: number;

  @ApiProperty()
  progressTotal!: number;

  @ApiProperty({ nullable: true })
  errorCode!: string | null;

  @ApiProperty({ nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  startedAt!: Date | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  finishedAt!: Date | null;

  static from(run: IngestionRun): IngestionRunResponseDto {
    return Object.assign(new IngestionRunResponseDto(), {
      id: run.id,
      documentVersionId: run.documentVersionId,
      status: runStatusByDb[run.status],
      stage: runStatusByDb[run.stage],
      progressCompleted: run.progressCompleted,
      progressTotal: run.progressTotal,
      errorCode: run.errorCode,
      errorMessage: run.errorMessage,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    });
  }
}

export class DocumentDetailResponseDto {
  @ApiProperty({ type: DocumentResponseDto })
  document!: DocumentResponseDto;

  @ApiProperty({ type: DocumentVersionResponseDto, nullable: true })
  latestVersion!: DocumentVersionResponseDto | null;

  @ApiProperty({ type: DocumentVersionResponseDto, nullable: true })
  currentPublishedVersion!: DocumentVersionResponseDto | null;

  static from(detail: DocumentDetail): DocumentDetailResponseDto {
    return Object.assign(new DocumentDetailResponseDto(), {
      document: DocumentResponseDto.from(detail.document),
      latestVersion: detail.latestVersion
        ? DocumentVersionResponseDto.from(detail.latestVersion)
        : null,
      currentPublishedVersion: detail.currentPublishedVersion
        ? DocumentVersionResponseDto.from(detail.currentPublishedVersion)
        : null,
    });
  }
}

export class UploadDocumentResponseDto {
  @ApiProperty({ type: DocumentResponseDto })
  document!: DocumentResponseDto;

  @ApiProperty({ type: DocumentVersionResponseDto })
  version!: DocumentVersionResponseDto;

  @ApiProperty({ type: IngestionRunResponseDto })
  ingestionRun!: IngestionRunResponseDto;

  static from(result: UploadResult): UploadDocumentResponseDto {
    return Object.assign(new UploadDocumentResponseDto(), {
      document: DocumentResponseDto.from(result.document),
      version: DocumentVersionResponseDto.from(result.version),
      ingestionRun: IngestionRunResponseDto.from(result.ingestionRun),
    });
  }
}
