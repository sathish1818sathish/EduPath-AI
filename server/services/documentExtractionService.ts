import JSZip from 'jszip';
import mammoth from 'mammoth';
import WordExtractor from 'word-extractor';
import { ResumeExtractionError } from './pdfExtractionService.ts';
import type { SupportedResumeExtension } from './resumeFileValidationService.ts';

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => XML_ENTITIES[name] ?? full);
}

function normalizeExtractedText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractTextFromRtf(rtfRaw: string): string {
  const skipDestinations = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'footnote',
    'themedata',
    'colorschememapping',
    'latentstyles',
    'datastore',
    'xmlnstbl',
    'rsidtbl',
    'mmathPr',
    'generator',
    'listtable',
    'listoverridetable',
  ]);

  const stack: Array<{ ucSkip: number; ignorable: boolean }> = [{ ucSkip: 1, ignorable: false }];
  const out: string[] = [];
  let i = 0;
  let hexBuffer: number[] = [];

  const flushHex = () => {
    if (hexBuffer.length > 0) {
      out.push(Buffer.from(hexBuffer).toString('latin1'));
      hexBuffer = [];
    }
  };

  while (i < rtfRaw.length) {
    const ch = rtfRaw[i];
    const current = stack[stack.length - 1] || { ucSkip: 1, ignorable: false };

    if (ch === '{') {
      flushHex();
      stack.push({ ucSkip: current.ucSkip, ignorable: current.ignorable });
      i++;
      continue;
    }

    if (ch === '}') {
      flushHex();
      if (stack.length > 1) stack.pop();
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    if (ch === '\\') {
      const next = rtfRaw[i + 1];
      if (!next) break;

      if (next === '*' && rtfRaw[i + 2] === '\\') {
        flushHex();
        if (stack.length > 0) stack[stack.length - 1].ignorable = true;
        i += 2;
        continue;
      }

      if (next === '\\' || next === '{' || next === '}') {
        flushHex();
        if (!current.ignorable) out.push(next);
        i += 2;
        continue;
      }

      if (next === '~') {
        flushHex();
        if (!current.ignorable) out.push(' ');
        i += 2;
        continue;
      }

      if (next === '-' || next === '_') {
        flushHex();
        if (!current.ignorable && next === '_') out.push('-');
        i += 2;
        continue;
      }

      if (next === '\n' || next === '\r') {
        flushHex();
        if (!current.ignorable) out.push('\n');
        i += 2;
        continue;
      }

      if (next === "'" && i + 3 < rtfRaw.length) {
        const hex = rtfRaw.slice(i + 2, i + 4);
        const byte = Number.parseInt(hex, 16);
        if (!Number.isNaN(byte) && !current.ignorable) {
          hexBuffer.push(byte);
        }
        i += 4;
        continue;
      }

      flushHex();
      const match = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtfRaw.slice(i + 1));
      if (match) {
        const word = match[1];
        const param = match[2] !== undefined ? Number.parseInt(match[2], 10) : undefined;
        i += 1 + match[0].length;

        if (skipDestinations.has(word)) {
          if (stack.length > 0) stack[stack.length - 1].ignorable = true;
          continue;
        }

        if (word === 'uc' && param !== undefined) {
          if (stack.length > 0) stack[stack.length - 1].ucSkip = Math.max(0, param);
          continue;
        }

        if (word === 'u' && param !== undefined) {
          if (!current.ignorable) {
            const codePoint = param < 0 ? 65536 + param : param;
            out.push(String.fromCodePoint(codePoint));
          }
          // Skip fallback characters
          let skipped = 0;
          while (skipped < current.ucSkip && i < rtfRaw.length) {
            if (rtfRaw[i] === '\\' && rtfRaw[i + 1] === "'") {
              i += 4;
            } else {
              i++;
            }
            skipped++;
          }
          continue;
        }

        if (!current.ignorable) {
          if (word === 'par' || word === 'line') out.push('\n');
          else if (word === 'tab') out.push('\t');
          else if (word === 'emdash') out.push('—');
          else if (word === 'endash') out.push('–');
          else if (word === 'bullet') out.push('• ');
          else if (word === 'lquote' || word === 'rquote') out.push("'");
          else if (word === 'ldblquote' || word === 'rdblquote') out.push('"');
        }
        continue;
      }

      i += 2;
      continue;
    }

    flushHex();
    if (!current.ignorable) {
      out.push(ch);
    }
    i++;
  }

  flushHex();
  return normalizeExtractedText(out.join(''));
}

async function extractDocx(buffer: Buffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    if (!zip.file('word/document.xml')) {
      if (zip.file('EncryptedPackage') || zip.file('EncryptionInfo')) {
        throw new ResumeExtractionError(
          'ENCRYPTED_DOCUMENT',
          422,
          'This DOCX file is password-protected. Please remove the password and upload again.'
        );
      }
      throw new ResumeExtractionError(
        'CORRUPTED_DOCX',
        422,
        'This DOCX archive is missing its document content and appears corrupted.'
      );
    }
    const { value } = await mammoth.extractRawText({ buffer });
    return normalizeExtractedText(value || '');
  } catch (err) {
    if (err instanceof ResumeExtractionError) throw err;
    throw new ResumeExtractionError(
      'CORRUPTED_DOCX',
      422,
      'Failed to parse this DOCX document. The file may be corrupted or unsupported.'
    );
  }
}

async function extractDoc(buffer: Buffer): Promise<{ text: string; warnings: string[] }> {
  const warnings: string[] = [];
  const head = buffer.subarray(0, 64).toString('utf8').trimStart();
  if (head.toLowerCase().startsWith('{\\rtf')) {
    warnings.push('Legacy .doc file contained RTF content; decoded using RTF parser.');
    return { text: extractTextFromRtf(buffer.toString('latin1')), warnings };
  }

  try {
    const extractor = new WordExtractor();
    const doc = await extractor.extract(buffer);
    const parts = [
      doc.getHeaders({ includeFooters: false }),
      doc.getBody({ includeHeadersAndFooters: false }),
      doc.getTextboxes({ includeHeadersAndFooters: false }),
      doc.getFootnotes(),
      doc.getEndnotes(),
      doc.getFooters(),
    ]
      .map((s) => (s || '').trim())
      .filter(Boolean);
    return { text: normalizeExtractedText(parts.join('\n\n')), warnings };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt|password/i.test(msg)) {
      throw new ResumeExtractionError(
        'ENCRYPTED_DOCUMENT',
        422,
        'This .doc document is password-protected. Please unlock it and try again.'
      );
    }
    throw new ResumeExtractionError(
      'CORRUPTED_DOC',
      422,
      'Unable to read this legacy .doc file. Please verify it is not corrupted or save it as .docx / .pdf.'
    );
  }
}

async function extractOdt(buffer: Buffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const contentFile = zip.file('content.xml');
    if (!contentFile) {
      throw new ResumeExtractionError(
        'CORRUPTED_ODT',
        422,
        'This ODT file is missing content.xml and appears corrupted or encrypted.'
      );
    }
    const xml = await contentFile.async('string');
    const withBreaks = xml
      .replace(/<text:line-break\s*\/>/g, '\n')
      .replace(/<text:tab\s*\/>/g, '\t')
      .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/>/g, (_, c) => ' '.repeat(Number(c) || 1))
      .replace(/<\/(?:text:p|text:h|text:list-item|table:table-row)>/g, '\n')
      .replace(/<\/table:table-cell>/g, '  ')
      .replace(/<[^>]+>/g, '');
    return normalizeExtractedText(decodeXmlEntities(withBreaks));
  } catch (err) {
    if (err instanceof ResumeExtractionError) throw err;
    throw new ResumeExtractionError(
      'CORRUPTED_ODT',
      422,
      'Failed to parse this ODT document. Please verify the file is valid.'
    );
  }
}

function extractTxt(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return normalizeExtractedText(buffer.subarray(2).toString('utf16le'));
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    // Swap UTF-16 BE bytes to LE
    const body = Buffer.from(buffer.subarray(2));
    body.swap16();
    return normalizeExtractedText(body.toString('utf16le'));
  }
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  return normalizeExtractedText(text);
}

export async function extractTextFromDocumentBuffer(params: {
  buffer: Buffer;
  extension: SupportedResumeExtension;
}): Promise<{
  extractedText: string;
  extractionMethod: 'docx' | 'doc' | 'txt' | 'rtf' | 'odt';
  warnings: string[];
}> {
  const warnings: string[] = [];
  let text = '';
  let extractionMethod: 'docx' | 'doc' | 'txt' | 'rtf' | 'odt';

  switch (params.extension) {
    case 'docx':
      text = await extractDocx(params.buffer);
      extractionMethod = 'docx';
      break;
    case 'doc': {
      const docResult = await extractDoc(params.buffer);
      text = docResult.text;
      warnings.push(...docResult.warnings);
      extractionMethod = 'doc';
      break;
    }
    case 'odt':
      text = await extractOdt(params.buffer);
      extractionMethod = 'odt';
      break;
    case 'rtf':
      text = extractTextFromRtf(params.buffer.toString('latin1'));
      extractionMethod = 'rtf';
      break;
    case 'txt':
      text = extractTxt(params.buffer);
      extractionMethod = 'txt';
      break;
    default:
      throw new ResumeExtractionError(
        'UNSUPPORTED_DOCUMENT_TYPE',
        400,
        `Unsupported document format ".${params.extension}".`
      );
  }

  if (text.replace(/[^a-zA-Z0-9]/g, '').length < 20) {
    throw new ResumeExtractionError(
      'EMPTY_DOCUMENT',
      422,
      'This document appears empty or contains no readable resume text.'
    );
  }

  return {
    extractedText: text.slice(0, 20000),
    extractionMethod,
    warnings,
  };
}
