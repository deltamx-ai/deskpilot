import { PDFDocument, StandardFonts } from 'pdf-lib';
import { chunkDocument, countTokens } from './chunker.js';
import { parseMarkdown } from './markdown.parser.js';
import { parsePdf } from './pdf.parser.js';

describe('markdown parser and chunker', () => {
  it('preserves heading paths and chunks content', () => {
    const parsed = parseMarkdown(
      Buffer.from(
        '# Refund Policy\n\nEnterprise plans require review.\n\n## Enterprise\n\nContact support.\n',
      ),
    );

    expect(parsed.sections).toHaveLength(2);
    expect(parsed.sections[0]).toMatchObject({
      headingPath: ['Refund Policy'],
      content: 'Enterprise plans require review.',
    });
    expect(parsed.sections[1]).toMatchObject({
      headingPath: ['Refund Policy', 'Enterprise'],
      content: 'Contact support.',
    });

    const chunks = chunkDocument(parsed);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.headingPath).toEqual(['Refund Policy']);
  });

  it('keeps chunks within the token budget', () => {
    const long = Array.from(
      { length: 200 },
      (_, index) => `Paragraph ${index}. ${'word '.repeat(40)}`,
    ).join('\n\n');
    const chunks = chunkDocument(
      parseMarkdown(Buffer.from(`# Long\n\n${long}`)),
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.tokenCount <= 600)).toBe(true);
    expect(
      chunks.every((chunk) => countTokens(chunk.content) === chunk.tokenCount),
    ).toBe(true);
  });

  it('counts CJK characters conservatively', () => {
    expect(countTokens('中文内容')).toBeGreaterThanOrEqual(4);
    expect(countTokens('中文内容')).toBeGreaterThan(
      Math.ceil('中文内容'.length / 4),
    );
  });

  it('never discards unpunctuated CJK content', () => {
    const source = '这是一段没有标点的中文内容'.repeat(400);
    const chunks = chunkDocument(
      parseMarkdown(Buffer.from(`# 中文长文\n\n${source}`)),
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.tokenCount <= 600)).toBe(true);

    const sourceNoWhitespace = source.replace(/\s/g, '');
    const joined = chunks
      .map((chunk) => chunk.content)
      .join('')
      .replace(/\s/g, '');
    let cursor = 0;

    for (const char of joined) {
      if (char === sourceNoWhitespace[cursor]) {
        cursor += 1;
      }
    }

    expect(cursor).toBe(sourceNoWhitespace.length);
  });

  it('preserves punctuation for Chinese sentence splitting', () => {
    const parsed = parseMarkdown(Buffer.from('第一句。第二句！第三句？'));
    const chunks = chunkDocument(parsed);

    expect(chunks.map((chunk) => chunk.content).join('')).toContain('第一句');
    expect(chunks.map((chunk) => chunk.content).join('')).toContain('第三句');
  });

  it('extracts page text from a PDF', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([600, 800]);
    page.drawText('Refund policy for enterprise customers.', {
      x: 40,
      y: 740,
      font,
    });
    const bytes = await pdf.save();

    const parsed = await parsePdf(Buffer.from(bytes));
    expect(parsed.sections.length).toBeGreaterThan(0);
    expect(parsed.sections[0]).toMatchObject({
      pageStart: 1,
      pageEnd: 1,
    });
    expect(parsed.sections[0]!.content).toContain('Refund policy');
  });
});
