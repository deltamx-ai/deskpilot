import type {
  ChunkDraft,
  ParsedDocument,
  ParsedSection,
} from './parsing.types.js';

const MAX_TOKENS = 600;
const OVERLAP_TOKENS = 80;

/**
 * Conservative token estimate. CJK characters are close to one token each,
 * while Latin text is roughly four characters per token. This intentionally
 * over-estimates CJK so a Chinese chunk cannot silently become far larger
 * than the configured budget.
 */
export function countTokens(text: string): number {
  let cjk = 0;
  let other = 0;

  for (const char of text) {
    if (isCjk(char)) {
      cjk += 1;
    } else {
      other += 1;
    }
  }

  return Math.max(1, cjk + Math.ceil(other / 4));
}

export function chunkDocument(document: ParsedDocument): ChunkDraft[] {
  return document.sections.flatMap((section) => chunkSection(section));
}

function chunkSection(section: ParsedSection): ChunkDraft[] {
  const paragraphs = section.content
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const chunks: ChunkDraft[] = [];
  let buffer = '';

  const flush = () => {
    const content = buffer.trim();
    buffer = '';

    if (content) {
      chunks.push(toChunk(content, section));
    }
  };

  for (const paragraph of paragraphs) {
    // Single newlines are meaningful in PDFs and in Markdown lists. Split
    // them into units first, then rely on hard splitting for anything longer
    // than the token budget.
    const units = splitIntoUnits(paragraph);

    for (const unit of units) {
      const candidate = buffer ? `${buffer}\n${unit}` : unit;

      if (countTokens(candidate) <= MAX_TOKENS) {
        buffer = candidate;
        continue;
      }

      flush();

      if (countTokens(unit) <= MAX_TOKENS) {
        buffer = unit;
        continue;
      }

      // Never discard an overlong unit: split it into bounded windows. This
      // is what protects code blocks, tables and unpunctuated CJK text.
      for (const piece of hardSplit(unit)) {
        chunks.push(toChunk(piece, section));
      }
      buffer = '';
    }
  }

  flush();
  addOverlap(chunks);
  return chunks;
}

function toChunk(content: string, section: ParsedSection): ChunkDraft {
  const trimmed = content.trim();

  return {
    content: trimmed,
    tokenCount: countTokens(trimmed),
    headingPath: section.headingPath,
    pageStart: section.pageStart,
    pageEnd: section.pageEnd,
  };
}

function splitIntoUnits(text: string): string[] {
  const units = text
    .split(/(?<=[。！？；.!?])\s*|\n+/)
    .map((unit) => unit.trim())
    .filter(Boolean);

  return units.length > 0 ? units : [text.trim()].filter(Boolean);
}

function hardSplit(text: string): string[] {
  const chars = Array.from(text);
  const pieces: string[] = [];
  let start = 0;

  while (start < chars.length) {
    let end = start + 1;
    let candidate = chars.slice(start, end).join('');

    while (end < chars.length) {
      const next = chars.slice(start, end + 1).join('');

      if (countTokens(next) > MAX_TOKENS) {
        break;
      }

      end += 1;
      candidate = next;
    }

    const piece = candidate.trim();

    if (piece) {
      pieces.push(piece);
    }

    start = end;
  }

  return pieces;
}

function addOverlap(chunks: ChunkDraft[]): void {
  for (let index = 1; index < chunks.length; index += 1) {
    const previous = chunks[index - 1];
    const current = chunks[index];

    if (!previous || !current) {
      continue;
    }

    const overlap = takeTail(previous.content, OVERLAP_TOKENS);
    const candidate = overlap
      ? `${overlap}\n${current.content}`
      : current.content;

    if (overlap && countTokens(candidate) <= MAX_TOKENS) {
      current.content = candidate;
      current.tokenCount = countTokens(candidate);
    }
  }
}

function takeTail(text: string, maxTokens: number): string {
  const chars = Array.from(text);
  let start = chars.length;
  let candidate = '';

  while (start > 0) {
    const next = chars.slice(start - 1).join('');

    if (countTokens(next) > maxTokens) {
      break;
    }

    start -= 1;
    candidate = next;
  }

  return candidate.trim();
}

function isCjk(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;

  return (
    (code >= 0x3040 && code <= 0x30ff) || // Hiragana / Katakana
    (code >= 0x3400 && code <= 0x4dbf) || // CJK Extension A
    (code >= 0x4e00 && code <= 0x9fff) || // CJK Unified Ideographs
    (code >= 0xac00 && code <= 0xd7af) || // Hangul
    (code >= 0xf900 && code <= 0xfaff) // CJK Compatibility Ideographs
  );
}
