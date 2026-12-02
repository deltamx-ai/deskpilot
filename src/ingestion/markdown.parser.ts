import type { ParsedDocument, ParsedSection } from './parsing.types.js';

interface OpenSection {
  headingPath: string[];
  lines: string[];
  pageStart: number | null;
  pageEnd: number | null;
}

export function parseMarkdown(buffer: Buffer): ParsedDocument {
  const text = buffer.toString('utf8').replace(/\r\n/g, '\n');
  const headingStack: string[] = [];
  const sections: ParsedSection[] = [];
  let current: OpenSection = {
    headingPath: [],
    lines: [],
    pageStart: null,
    pageEnd: null,
  };

  const flush = () => {
    const content = current.lines.join('\n').trim();

    if (content) {
      sections.push({
        content,
        headingPath: current.headingPath,
        pageStart: null,
        pageEnd: null,
      });
    }

    current = {
      headingPath: [...headingStack],
      lines: [],
      pageStart: null,
      pageEnd: null,
    };
  };

  for (const line of text.split('\n')) {
    const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line);

    if (heading) {
      flush();
      const level = heading[1]!.length;
      headingStack.length = level - 1;
      headingStack[level - 1] = heading[2]!.trim();
      current.headingPath = [...headingStack];
      continue;
    }

    current.lines.push(line);
  }

  flush();

  return { sections };
}
