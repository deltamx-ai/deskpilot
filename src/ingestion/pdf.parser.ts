import type { ParsedDocument, ParsedSection } from './parsing.types.js';

interface PdfTextItem {
  str?: string;
}

interface PdfPage {
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
}

export async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
  });
  const document = await loadingTask.promise;
  const sections: ParsedSection[] = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = (await document.getPage(pageNumber)) as PdfPage;
    const text = await page.getTextContent();
    const content = text.items
      .map((item) => item.str ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (content) {
      sections.push({
        content,
        headingPath: [],
        pageStart: pageNumber,
        pageEnd: pageNumber,
      });
    }
  }

  await loadingTask.destroy();
  return { sections };
}
