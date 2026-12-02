import type {
  ChunkDraft,
  ParsedDocument,
  ParsedSection,
} from './parsing.types.js';

const MAX_TOKENS = 600;

export function countTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function chunkDocument(document: ParsedDocument): ChunkDraft[] {
  return document.sections.flatMap((section) => chunkSection(section));
}

function chunkSection(section: ParsedSection): ChunkDraft[] {
  const paragraphs = section.content
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const chunks: ChunkDraft[] = [];
  let buffer = '';

  const flush = () => {
    const content = buffer.trim();

    if (!content) {
      buffer = '';
      return;
    }

    chunks.push({
      content,
      tokenCount: countTokens(content),
      headingPath: section.headingPath,
      pageStart: section.pageStart,
      pageEnd: section.pageEnd,
    });
    buffer = '';
  };

  for (const paragraph of paragraphs) {
    const candidate = buffer ? `${buffer}\n\n${paragraph}` : paragraph;

    if (countTokens(candidate) <= MAX_TOKENS) {
      buffer = candidate;
      continue;
    }

    flush();

    if (countTokens(paragraph) <= MAX_TOKENS) {
      buffer = paragraph;
      continue;
    }

    for (const piece of splitLongText(paragraph)) {
      if (countTokens(piece) <= MAX_TOKENS) {
        chunks.push({
          content: piece,
          tokenCount: countTokens(piece),
          headingPath: section.headingPath,
          pageStart: section.pageStart,
          pageEnd: section.pageEnd,
        });
      }
    }
  }

  flush();
  return chunks;
}

function splitLongText(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const pieces: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (countTokens(`${current} ${sentence}`.trim()) <= MAX_TOKENS) {
      current = `${current} ${sentence}`.trim();
    } else {
      if (current) {
        pieces.push(current);
      }
      current = sentence;
    }
  }

  if (current) {
    pieces.push(current);
  }

  return pieces;
}
