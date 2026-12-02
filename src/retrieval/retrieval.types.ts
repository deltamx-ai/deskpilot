export interface RetrievalQuery {
  workspaceId: string;
  knowledgeBaseId: string;
  query: string;
  limit?: number;
  minScore?: number;
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentVersionId: string;
  documentTitle: string;
  filename: string;
  content: string;
  chunkIndex: number;
  pageStart: number | null;
  pageEnd: number | null;
  headingPath: string[];
  score: number;
}
