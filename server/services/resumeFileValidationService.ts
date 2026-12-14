import path from 'node:path';
import {
  ALLOWED_MIMES_BY_EXT,
  buildNormalizedFileMetadata,
  EXTENSION_CANONICAL_MIME,
  EXTENSION_CATEGORY,
  hasUnsafeMagicBytes,
  isRtfMagicBytes,
  MAX_RESUME_FILE_BYTES,
  matchesSignatureForExtension,
  normalizeMimeType,
  safeString,
  SUPPORTED_EXTENSIONS_LABEL,
  type FileDetectionSource,
  type NormalizedFileMetadata,
  type ResumeFormatCategory,
  type SupportedResumeExtension,
} from '../../shared/fileMetadata.ts';

export {
  MAX_RESUME_FILE_BYTES,
  SUPPORTED_EXTENSIONS_LABEL,
  type ResumeFormatCategory,
  type SupportedResumeExtension,
};

export interface ValidatedResumeFile {
  sanitizedFileName: string;
  extension: SupportedResumeExtension;
  category: ResumeFormatCategory;
  detectedMimeType: string;
  fileSizeBytes: number;
  lastModified: number;
  detectedBy: FileDetectionSource;
  metadata: NormalizedFileMetadata;
}

export class ResumeFileValidationError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function sanitizeResumeFileName(originalName: unknown): string {
  const rawName = safeString(originalName, 'resume');
  const base = path.basename(rawName || 'resume')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[^a-zA-Z0-9._\- ]+/g, '_')
    .trim();
  const safe = base && base !== '.' && base !== '..' ? base : 'resume';
  return safe.slice(0, 180);
}

export function validateUploadedResumeFile(params: {
  originalName?: unknown;
  mimeType?: unknown;
  buffer: Buffer;
  lastModified?: unknown;
}): ValidatedResumeFile {
  const sanitizedFileName = sanitizeResumeFileName(params.originalName);
  const buffer = params.buffer;
  const fileSizeBytes = buffer ? buffer.length : 0;

  if (!buffer || fileSizeBytes === 0) {
    throw new ResumeFileValidationError(
      'EMPTY_FILE',
      400,
      'The uploaded file is empty. Please choose a valid resume file.'
    );
  }

  if (fileSizeBytes > MAX_RESUME_FILE_BYTES) {
    throw new ResumeFileValidationError(
      'FILE_TOO_LARGE',
      400,
      'Uploaded file exceeds the 10 MB size limit. Please compress or split your resume.'
    );
  }

  const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (hasUnsafeMagicBytes(bytes)) {
    throw new ResumeFileValidationError(
      'UNSAFE_FILE',
      400,
      'Unsupported or unsafe file content detected. Executable and script files are not allowed.'
    );
  }

  const normalized = buildNormalizedFileMetadata({
    name: sanitizedFileName,
    type: params.mimeType,
    size: fileSizeBytes,
    lastModified: params.lastModified,
    bytes,
  });

  if (!normalized.extension) {
    throw new ResumeFileValidationError(
      'UNSUPPORTED_FILE_TYPE',
      400,
      `Unsupported file format ".${normalized.rawExtension || 'unknown'}". Supported formats: ${SUPPORTED_EXTENSIONS_LABEL}.`
    );
  }

  const resolvedExt = normalized.extension;
  const cleanMime = normalizeMimeType(params.mimeType);
  const allowedMimes = ALLOWED_MIMES_BY_EXT[resolvedExt] || [];

  // Missing MIME type is allowed and falls back to extension + magic bytes.
  // Only reject when a clear conflicting non-generic MIME type is declared.
  if (cleanMime && !allowedMimes.includes(cleanMime)) {
    if (!(resolvedExt === 'doc' && isRtfMagicBytes(bytes))) {
      throw new ResumeFileValidationError(
        'MIME_MISMATCH',
        400,
        `The file MIME type (${cleanMime}) does not match the .${resolvedExt} file extension.`
      );
    }
  }

  // Verify magic bytes / structural signature matches the resolved format
  if (!matchesSignatureForExtension(bytes, resolvedExt)) {
    throw new ResumeFileValidationError(
      'CORRUPTED_OR_SPOOFED_FILE',
      422,
      `The file "${sanitizedFileName}" is corrupted or does not match the .${resolvedExt} format.`
    );
  }

  const finalName = normalized.rawExtension ? sanitizedFileName : `${sanitizedFileName}.${resolvedExt}`;

  return {
    sanitizedFileName: finalName,
    extension: resolvedExt,
    category: EXTENSION_CATEGORY[resolvedExt],
    detectedMimeType: EXTENSION_CANONICAL_MIME[resolvedExt],
    fileSizeBytes,
    lastModified: normalized.lastModified,
    detectedBy: normalized.detectedBy,
    metadata: {
      ...normalized,
      name: finalName,
      mimeType: EXTENSION_CANONICAL_MIME[resolvedExt],
      isSupported: true,
    },
  };
}
