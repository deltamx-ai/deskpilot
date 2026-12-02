export interface IngestionJobData {
  runId: string;
  workspaceId: string;
  documentId: string;
  documentVersionId: string;
}

export interface IngestionContext {
  workspaceId: string;
  knowledgeBaseId: string;
  createdBy: string;
  documentId: string;
  documentVersionId: string;
  storageKey: string;
  mimeType: string;
}
