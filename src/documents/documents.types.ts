import type {
  Document,
  DocumentVersion,
  IngestionRun,
} from '../database/schema/documents.schema.js';

export interface UploadedFileInput {
  buffer: Buffer;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface CreateDocumentInput {
  documentId: string;
  versionId: string;
  ingestionRunId: string;
  workspaceId: string;
  knowledgeBaseId: string;
  title: string;
  description?: string | null;
  filename: string;
  mimeType: string;
  storageKey: string;
  fileHash: string;
  sizeBytes: number;
  createdBy: string;
}

export interface CreateVersionInput {
  documentId: string;
  versionId: string;
  ingestionRunId: string;
  workspaceId: string;
  knowledgeBaseId: string;
  filename: string;
  mimeType: string;
  storageKey: string;
  fileHash: string;
  sizeBytes: number;
  createdBy: string;
}

export interface DocumentDetail {
  document: Document;
  latestVersion: DocumentVersion | null;
  currentPublishedVersion: DocumentVersion | null;
}

export interface UploadResult {
  document: Document;
  version: DocumentVersion;
  ingestionRun: IngestionRun;
}
