import {
  formatExtensionLabel,
  getPreviewTypeForExtension,
  type FileDetectionSource,
  type ResumePreviewType,
} from '../../shared/fileMetadata.ts';
import { extractTextFromDocumentBuffer } from './documentExtractionService.ts';
import { extractTextFromImageBuffer } from './imageOCRService.ts';
import { extractTextFromPdfBuffer } from './pdfExtractionService.ts';
import {
  buildFileExtractionCacheKey,
  getCachedFileExtraction,
  setCachedFileExtraction,
} from './resumeAnalysisCache.ts';
import {
  validateUploadedResumeFile,
  type ResumeFormatCategory,
  type SupportedResumeExtension,
} from './resumeFileValidationService.ts';

export interface NormalizedResumeFileMetadata {
  name: string;
  extension: SupportedResumeExtension;
  formatLabel: string;
  mimeType: string;
  size: number;
  lastModified: number;
  category: ResumeFormatCategory;
  previewType: ResumePreviewType;
  detectedBy: FileDetectionSource;
}

export interface ResumeExtractionOutput {
  fileName: string;
  fileFormat: SupportedResumeExtension;
  category: ResumeFormatCategory;
  detectedMimeType: string;
  fileSizeBytes: number;
  extractionMethod: 'pdf-text' | 'pdf-ocr' | 'image-ocr' | 'docx' | 'doc' | 'txt' | 'rtf' | 'odt';
  extractedText: string;
  warnings: string[];
  fileMetadata: NormalizedResumeFileMetadata;
  cached?: boolean;
}

export async function processUploadedResumeFile(params: {
  originalName?: unknown;
  mimeType?: unknown;
  buffer: Buffer;
  lastModified?: unknown;
  uid?: string;
}): Promise<ResumeExtractionOutput> {
  const validated = validateUploadedResumeFile(params);

  const fileMetadata: NormalizedResumeFileMetadata = {
    name: validated.sanitizedFileName,
    extension: validated.extension,
    formatLabel: formatExtensionLabel(validated.extension, 'FILE'),
    mimeType: validated.detectedMimeType,
    size: validated.fileSizeBytes,
    lastModified: validated.lastModified,
    category: validated.category,
    previewType: getPreviewTypeForExtension(validated.extension),
    detectedBy: validated.detectedBy,
  };

  const cacheKey = buildFileExtractionCacheKey({
    uid: params.uid || 'anon',
    buffer: params.buffer,
    extension: validated.extension,
  });

  const cached = getCachedFileExtraction(cacheKey);
  if (cached) {
    return {
      ...cached,
      fileName: validated.sanitizedFileName,
      fileFormat: cached.fileFormat || validated.extension,
      category: cached.category || validated.category,
      detectedMimeType: cached.detectedMimeType || validated.detectedMimeType,
      fileSizeBytes: cached.fileSizeBytes ?? validated.fileSizeBytes,
      warnings: Array.isArray(cached.warnings) ? cached.warnings : [],
      fileMetadata,
      cached: true,
    };
  }

  let extraction: {
    extractedText: string;
    extractionMethod: ResumeExtractionOutput['extractionMethod'];
    warnings: string[];
  };

  if (validated.category === 'pdf') {
    extraction = await extractTextFromPdfBuffer(params.buffer, validated.sanitizedFileName);
  } else if (validated.category === 'image') {
    extraction = await extractTextFromImageBuffer({
      buffer: params.buffer,
      extension: validated.extension,
      fileName: validated.sanitizedFileName,
    });
  } else {
    extraction = await extractTextFromDocumentBuffer({
      buffer: params.buffer,
      extension: validated.extension,
    });
  }

  const output: ResumeExtractionOutput = {
    fileName: validated.sanitizedFileName,
    fileFormat: validated.extension,
    category: validated.category,
    detectedMimeType: validated.detectedMimeType,
    fileSizeBytes: validated.fileSizeBytes,
    extractionMethod: extraction.extractionMethod,
    extractedText: extraction.extractedText,
    warnings: extraction.warnings,
    fileMetadata,
    cached: false,
  };

  setCachedFileExtraction(cacheKey, output);
  return output;
}
