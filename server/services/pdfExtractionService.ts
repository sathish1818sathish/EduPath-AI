import crypto from 'node:crypto';
import { Type } from '@google/genai';
import { extractText } from 'unpdf';
import { generateStructuredJson } from '../geminiClient.ts';

export class ResumeExtractionError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

interface PdfOcrSchemaResult {
  isReadable: boolean;
  isPasswordProtected: boolean;
  readabilityIssue: string;
  extractedText: string;
}

const pdfOcrSchema = {
  type: Type.OBJECT,
  properties: {
    isReadable: { type: Type.BOOLEAN },
    isPasswordProtected: { type: Type.BOOLEAN },
    readabilityIssue: { type: Type.STRING },
    extractedText: { type: Type.STRING },
  },
  required: ['isReadable', 'isPasswordProtected', 'readabilityIssue', 'extractedText'],
};

function countMeaningfulChars(text: string): number {
  return text.replace(/[^a-zA-Z0-9]/g, '').length;
}

function hasPdfEncryptionMarker(buffer: Buffer): boolean {
  // Check trailer / cross-reference region for /Encrypt entry
  const tail = buffer.subarray(Math.max(0, buffer.length - 8192)).toString('latin1');
  const head = buffer.subarray(0, Math.min(buffer.length, 8192)).toString('latin1');
  return /\/Encrypt\b/.test(tail) || /\/Encrypt\b/.test(head);
}

async function extractScannedPdfWithGemini(buffer: Buffer, fileName: string): Promise<string> {
  if (buffer.length > 10 * 1024 * 1024) {
    throw new ResumeExtractionError(
      'FILE_TOO_LARGE',
      400,
      'Scanned PDF exceeds the 10 MB limit for multimodal OCR.'
    );
  }

  const base64Data = buffer.toString('base64');
  const pdfHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const ocrResult = await generateStructuredJson<PdfOcrSchemaResult>({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: 'application/pdf',
            data: base64Data,
          },
        },
        {
          text: `Inspect this PDF document (${fileName}) and extract all visible resume text faithfully in reading order. Preserve headings, dates, contact info, skills, education, work experience, projects, certifications, and bullet points. Do not invent missing details.`,
        },
      ],
    },
    systemInstruction: `You are a precision OCR document parser for resumes.
Evaluate whether the PDF pages contain readable text/scanned content.
- If the PDF is password-protected or encrypted, set isPasswordProtected: true and isReadable: false.
- If the PDF is completely blank, severely blurred, or unreadable, set isReadable: false and explain clearly in readabilityIssue.
- Otherwise set isReadable: true, isPasswordProtected: false, readabilityIssue: "", and put the complete faithful text in extractedText.`,
    responseSchema: pdfOcrSchema,
    maxRetries: 2,
    timeoutMs: 65000,
    operationName: 'pdf-ocr',
    dedupeKey: `pdf-ocr:${pdfHash}`,
    lowLatency: true,
  });

  if (ocrResult.isPasswordProtected) {
    throw new ResumeExtractionError(
      'PDF_PASSWORD_PROTECTED',
      422,
      'This PDF is password-protected. Please remove the password and upload it again.'
    );
  }

  const cleaned = (ocrResult.extractedText || '').trim();
  if (!ocrResult.isReadable || countMeaningfulChars(cleaned) < 25) {
    throw new ResumeExtractionError(
      'UNREADABLE_SCANNED_PDF',
      422,
      ocrResult.readabilityIssue?.trim() ||
        'Could not extract readable resume text from this scanned PDF. Please upload a clearer scan or a text/DOCX file.'
    );
  }

  return cleaned.slice(0, 20000);
}

export async function extractTextFromPdfBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{
  extractedText: string;
  extractionMethod: 'pdf-text' | 'pdf-ocr';
  warnings: string[];
}> {
  const warnings: string[] = [];
  let selectableText = '';
  let unpdfError: unknown = null;

  try {
    const parsed = await extractText(new Uint8Array(buffer), { mergePages: true });
    selectableText = (typeof parsed.text === 'string' ? parsed.text : String(parsed.text || ''))
      .replace(/\r\n/g, '\n')
      .trim();
  } catch (err) {
    unpdfError = err;
    const msg = err instanceof Error ? err.message : String(err);

    if (/password|encrypt|NeedPassword|PasswordException/i.test(msg)) {
      throw new ResumeExtractionError(
        'PDF_PASSWORD_PROTECTED',
        422,
        'This PDF is password-protected. Please remove the password protection and try again.'
      );
    }

    if (/InvalidPDF|FormatError|bad XRef|Unexpected end|stream must have data/i.test(msg)) {
      throw new ResumeExtractionError(
        'CORRUPTED_PDF',
        422,
        'This PDF file appears corrupted or damaged and could not be parsed.'
      );
    }
  }

  // If unpdf succeeded and yielded meaningful selectable text, use it directly
  if (countMeaningfulChars(selectableText) >= 50) {
    return {
      extractedText: selectableText.slice(0, 20000),
      extractionMethod: 'pdf-text',
      warnings,
    };
  }

  // Check explicit encryption marker before falling back to OCR
  if (hasPdfEncryptionMarker(buffer)) {
    throw new ResumeExtractionError(
      'PDF_PASSWORD_PROTECTED',
      422,
      'This PDF is encrypted or password-protected. Please upload an unlocked PDF.'
    );
  }

  // Check if file appears truncated/corrupted (no %%EOF and unpdf failed)
  const tail = buffer.subarray(Math.max(0, buffer.length - 1024)).toString('latin1');
  if (unpdfError && !tail.includes('%%EOF')) {
    throw new ResumeExtractionError(
      'CORRUPTED_PDF',
      422,
      'This PDF file appears truncated or corrupted and could not be processed.'
    );
  }

  // Fallback to Gemini multimodal OCR for scanned / image-based PDFs
  warnings.push('No selectable text layer detected; processed as a scanned PDF using AI OCR.');
  const ocrText = await extractScannedPdfWithGemini(buffer, fileName);
  return {
    extractedText: ocrText,
    extractionMethod: 'pdf-ocr',
    warnings,
  };
}
