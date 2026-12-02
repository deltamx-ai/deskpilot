import type { DocumentChunk } from '../database/schema/chunks.schema.js';
import type { DocumentVersion } from '../database/schema/documents.schema.js';

export interface ChunkPreview {
  chunk: DocumentChunk;
}

export interface PublishResult {
  version: DocumentVersion;
}
