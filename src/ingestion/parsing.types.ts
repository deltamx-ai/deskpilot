export interface ParsedSection {
  content: string;
  headingPath: string[];
  pageStart: number | null;
  pageEnd: number | null;
}

export interface ParsedDocument {
  sections: ParsedSection[];
}

export interface ChunkDraft {
  content: string;
  tokenCount: number;
  headingPath: string[];
  pageStart: number | null;
  pageEnd: number | null;
}
