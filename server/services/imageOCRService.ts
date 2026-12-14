import crypto from 'node:crypto';
import { Type } from '@google/genai';
import { Jimp } from 'jimp';
import { generateStructuredJson } from '../geminiClient.ts';
import { ResumeExtractionError } from './pdfExtractionService.ts';
import type { SupportedResumeExtension } from './resumeFileValidationService.ts';
import { formatExtensionLabel } from '../../shared/fileMetadata.ts';

interface ImageOcrSchemaResult {
  isReadable: boolean;
  readabilityScore: number;
  readabilityIssue: string;
  extractedText: string;
}

const imageOcrSchema = {
  type: Type.OBJECT,
  properties: {
    isReadable: { type: Type.BOOLEAN },
    readabilityScore: { type: Type.NUMBER },
    readabilityIssue: { type: Type.STRING },
    extractedText: { type: Type.STRING },
  },
  required: ['isReadable', 'readabilityScore', 'readabilityIssue', 'extractedText'],
};

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  const chunkType = buf.subarray(12, 16).toString('ascii');
  if (chunkType === 'VP8X' && buf.length >= 30) {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width, height };
  }
  if (chunkType === 'VP8 ' && buf.length >= 30) {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunkType === 'VP8L' && buf.length >= 25) {
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

function measureBitmapContrast(image: Awaited<ReturnType<typeof Jimp.fromBuffer>>): {
  luminanceRange: number;
  meanLuminance: number;
} {
  const { width, height, data } = image.bitmap;
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));
  let minLuma = 255;
  let maxLuma = 0;
  let sum = 0;
  let count = 0;

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (luma < minLuma) minLuma = luma;
      if (luma > maxLuma) maxLuma = luma;
      sum += luma;
      count++;
    }
  }

  return {
    luminanceRange: count > 0 ? maxLuma - minLuma : 0,
    meanLuminance: count > 0 ? sum / count : 0,
  };
}

export async function extractTextFromImageBuffer(params: {
  buffer: Buffer;
  extension: SupportedResumeExtension;
  fileName: string;
}): Promise<{
  extractedText: string;
  extractionMethod: 'image-ocr';
  warnings: string[];
}> {
  const warnings: string[] = [];
  let ocrMimeType: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png';
  let ocrBuffer = params.buffer;

  if (params.extension === 'webp') {
    const dims = parseWebpDimensions(params.buffer);
    if (!dims || dims.width <= 0 || dims.height <= 0) {
      throw new ResumeExtractionError(
        'CORRUPTED_IMAGE',
        422,
        'This WEBP image appears corrupted or incomplete.'
      );
    }
    if (dims.width < 80 || dims.height < 80) {
      throw new ResumeExtractionError(
        'UNREADABLE_IMAGE',
        422,
        'Image resolution is too small to read resume content. Please upload a clearer, higher-resolution image.'
      );
    }
    ocrMimeType = 'image/webp';
  } else {
    let image: Awaited<ReturnType<typeof Jimp.fromBuffer>>;
    try {
      image = await Jimp.fromBuffer(params.buffer);
    } catch {
      throw new ResumeExtractionError(
        'CORRUPTED_IMAGE',
        422,
        `The uploaded .${params.extension} image appears corrupted or unreadable.`
      );
    }

    if (image.width < 80 || image.height < 80) {
      throw new ResumeExtractionError(
        'UNREADABLE_IMAGE',
        422,
        `Image dimensions (${image.width}x${image.height}px) are too small to extract resume text reliably.`
      );
    }

    const contrast = measureBitmapContrast(image);
    if (contrast.luminanceRange < 10) {
      throw new ResumeExtractionError(
        'UNREADABLE_IMAGE',
        422,
        'The uploaded image appears blank or lacks readable contrast. Please upload a clear scan or photo of your resume.'
      );
    }

    // Resize overly large photos to stay fast and clean for OCR while preserving crispness
    if (image.width > 2400 || image.height > 3200) {
      image.scaleToFit({ w: 2400, h: 3200 });
    }

    if (params.extension === 'bmp' || params.extension === 'tiff') {
      warnings.push(`Converted .${formatExtensionLabel(params.extension, 'IMAGE')} image to PNG for AI vision OCR.`);
      ocrBuffer = await image.getBuffer('image/png');
      ocrMimeType = 'image/png';
    } else if (params.extension === 'jpg' || params.extension === 'jpeg') {
      ocrMimeType = 'image/jpeg';
    } else {
      ocrMimeType = 'image/png';
    }
  }

  const imgHash = crypto.createHash('sha256').update(ocrBuffer).digest('hex');
  const ocrResult = await generateStructuredJson<ImageOcrSchemaResult>({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: ocrMimeType,
            data: ocrBuffer.toString('base64'),
          },
        },
        {
          text: `Inspect this resume image (${params.fileName}) and extract all visible text accurately in natural reading order. Include name, contact info, summary, education, skills, work experience, internships, projects, certifications, and achievements.`,
        },
      ],
    },
    systemInstruction: `You are a precision OCR parser for resume images.
Assess image legibility honestly before extracting text:
- If the image is blank, heavily blurred, cut off, dark, severely pixelated, or contains no readable resume text, set isReadable: false, readabilityScore < 25, explain why in readabilityIssue, and leave extractedText empty.
- If readable, set isReadable: true, readabilityScore (25-100), readabilityIssue: "", and transcribe all text accurately without fabricating content.`,
    responseSchema: imageOcrSchema,
    maxRetries: 2,
    timeoutMs: 65000,
    operationName: 'image-ocr',
    dedupeKey: `image-ocr:${imgHash}`,
    lowLatency: true,
  });

  const extracted = (ocrResult.extractedText || '').trim();
  const alphanumericCount = extracted.replace(/[^a-zA-Z0-9]/g, '').length;

  if (!ocrResult.isReadable || ocrResult.readabilityScore < 25 || alphanumericCount < 25) {
    throw new ResumeExtractionError(
      'UNREADABLE_IMAGE',
      422,
      ocrResult.readabilityIssue?.trim() ||
        'This image has poor readability or contains insufficient readable resume text. Please upload a sharper, well-lit scan.'
    );
  }

  return {
    extractedText: extracted.slice(0, 20000),
    extractionMethod: 'image-ocr',
    warnings,
  };
}
