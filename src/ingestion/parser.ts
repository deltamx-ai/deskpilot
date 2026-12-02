import { parseMarkdown } from './markdown.parser.js';
import { parsePdf } from './pdf.parser.js';
import type { ParsedDocument } from './parsing.types.js';

export async function parseDocument(
  mimeType: string,
  buffer: Buffer,
): Promise<ParsedDocument> {
  if (mimeType === 'application/pdf') {
    return parsePdf(buffer);
  }

  if (mimeType === 'text/markdown') {
    return parseMarkdown(buffer);
  }

  throw new Error(`Unsupported document MIME type: ${mimeType}`);
}
