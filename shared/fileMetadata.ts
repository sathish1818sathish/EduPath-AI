export type ResumeFormatCategory = 'pdf' | 'image' | 'document';

export type SupportedResumeExtension =
  | 'pdf'
  | 'jpg'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'bmp'
  | 'tiff'
  | 'doc'
  | 'docx'
  | 'txt'
  | 'rtf'
  | 'odt';

export type FileDetectionSource = 'extension' | 'mime' | 'signature' | 'fallback';

export type ResumePreviewType = 'image' | 'pdf' | 'text' | 'none';

export interface NormalizedFileMetadata {
  name: string;
  extension: SupportedResumeExtension | '';
  formatLabel: string;
  mimeType: string;
  size: number;
  lastModified: number;
  category: ResumeFormatCategory;
  previewType: ResumePreviewType;
  detectedBy: FileDetectionSource;
  isSupported: boolean;
  isUnsafe: boolean;
  rawExtension: string;
}

export const MAX_RESUME_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const SUPPORTED_EXTENSIONS_LABEL =
  '.pdf, .jpg, .jpeg, .png, .webp, .bmp, .tiff, .doc, .docx, .txt, .rtf, .odt';

export const SUPPORTED_RESUME_EXTENSIONS: readonly SupportedResumeExtension[] = [
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'bmp',
  'tiff',
  'doc',
  'docx',
  'txt',
  'rtf',
  'odt',
] as const;

export const IMAGE_RESUME_EXTENSIONS = new Set<SupportedResumeExtension>([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'bmp',
  'tiff',
]);

export const EXTENSION_ALIASES: Record<string, SupportedResumeExtension> = {
  pdf: 'pdf',
  jpg: 'jpg',
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
  bmp: 'bmp',
  tiff: 'tiff',
  tif: 'tiff',
  doc: 'doc',
  docx: 'docx',
  txt: 'txt',
  rtf: 'rtf',
  odt: 'odt',
};

export const EXTENSION_CATEGORY: Record<SupportedResumeExtension, ResumeFormatCategory> = {
  pdf: 'pdf',
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  webp: 'image',
  bmp: 'image',
  tiff: 'image',
  doc: 'document',
  docx: 'document',
  txt: 'document',
  rtf: 'document',
  odt: 'document',
};

export const EXTENSION_CANONICAL_MIME: Record<SupportedResumeExtension, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text',
};

export const ALLOWED_MIMES_BY_EXT: Record<SupportedResumeExtension, string[]> = {
  pdf: [
    'application/pdf',
    'application/x-pdf',
    'application/acrobat',
    'applications/vnd.pdf',
    'text/pdf',
    'application/octet-stream',
    'binary/octet-stream',
  ],
  jpg: ['image/jpeg', 'image/jpg', 'image/pjpeg', 'application/octet-stream', 'binary/octet-stream'],
  jpeg: ['image/jpeg', 'image/jpg', 'image/pjpeg', 'application/octet-stream', 'binary/octet-stream'],
  png: ['image/png', 'image/x-png', 'application/octet-stream', 'binary/octet-stream'],
  webp: ['image/webp', 'application/octet-stream', 'binary/octet-stream'],
  bmp: [
    'image/bmp',
    'image/x-ms-bmp',
    'image/x-bmp',
    'application/octet-stream',
    'binary/octet-stream',
  ],
  tiff: ['image/tiff', 'image/x-tiff', 'application/octet-stream', 'binary/octet-stream'],
  doc: [
    'application/msword',
    'application/vnd.ms-word',
    'application/vnd.ms-office',
    'application/rtf',
    'text/rtf',
    'application/octet-stream',
    'binary/octet-stream',
  ],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    'binary/octet-stream',
  ],
  txt: ['text/plain', 'application/octet-stream', 'binary/octet-stream'],
  rtf: [
    'application/rtf',
    'text/rtf',
    'application/x-rtf',
    'text/x-rtf',
    'text/richtext',
    'text/plain',
    'application/octet-stream',
    'binary/octet-stream',
  ],
  odt: [
    'application/vnd.oasis.opendocument.text',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    'binary/octet-stream',
  ],
};

const MIME_TO_EXTENSION: Record<string, SupportedResumeExtension> = {
  'application/pdf': 'pdf',
  'application/x-pdf': 'pdf',
  'application/acrobat': 'pdf',
  'text/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/png': 'png',
  'image/x-png': 'png',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/x-bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/x-tiff': 'tiff',
  'application/msword': 'doc',
  'application/vnd.ms-word': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'txt',
  'application/rtf': 'rtf',
  'text/rtf': 'rtf',
  'application/x-rtf': 'rtf',
  'text/x-rtf': 'rtf',
  'text/richtext': 'rtf',
  'application/vnd.oasis.opendocument.text': 'odt',
};

export function safeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function formatExtensionLabel(ext: unknown, fallback = 'FILE'): string {
  const cleaned = safeString(ext).replace(/^\./, '').trim();
  return cleaned ? cleaned.toUpperCase() : fallback;
}

export function formatFileSize(bytes: unknown): string {
  const num = typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
  if (num < 1024) return `${Math.round(num)} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function normalizeMimeType(mimeType: unknown): string {
  return safeString(mimeType).split(';')[0].trim().toLowerCase();
}

export function getSafeFileName(fileOrName: unknown, fallback = 'resume'): string {
  const raw =
    typeof fileOrName === 'string'
      ? fileOrName
      : fileOrName && typeof fileOrName === 'object' && 'name' in fileOrName
        ? safeString((fileOrName as { name?: unknown }).name)
        : '';
  const cleaned = raw.replace(/[\x00-\x1f\x7f]/g, '').trim();
  return cleaned || fallback;
}

export function getRawExtension(fileOrName: unknown): string {
  const fileName = getSafeFileName(fileOrName, '');
  if (!fileName) return '';
  const baseName = fileName.split(/[/\\]/).pop() || '';
  const dotIdx = baseName.lastIndexOf('.');
  // Treat missing dot, leading dotfile (.env), or trailing dot (resume.) as no extension
  if (dotIdx <= 0 || dotIdx === baseName.length - 1) {
    return '';
  }
  return baseName.slice(dotIdx + 1).trim().toLowerCase();
}

export function getFileExtension(fileOrName: unknown): string {
  return formatExtensionLabel(getRawExtension(fileOrName), '');
}

export function normalizeSupportedExtension(ext: unknown): SupportedResumeExtension | '' {
  const cleaned = safeString(ext).replace(/^\./, '').trim().toLowerCase();
  return EXTENSION_ALIASES[cleaned] ?? '';
}

export function detectExtensionFromMimeType(mimeType: unknown): SupportedResumeExtension | '' {
  const cleanMime = normalizeMimeType(mimeType);
  if (!cleanMime) return '';
  return MIME_TO_EXTENSION[cleanMime] ?? '';
}

function bytesToAscii(bytes: Uint8Array, start: number, end: number): string {
  const slice = bytes.subarray(Math.max(0, start), Math.min(bytes.length, end));
  let out = '';
  for (let i = 0; i < slice.length; i++) {
    out += String.fromCharCode(slice[i]);
  }
  return out;
}

export function hasUnsafeMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 2) return false;
  // PE/DOS executable (MZ)
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return true;
  // ELF executable
  if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return true;
  }
  // Mach-O binaries
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0xfe && bytes[1] === 0xed && bytes[2] === 0xfa && (bytes[3] === 0xce || bytes[3] === 0xcf)) ||
      (bytes[0] === 0xcf && bytes[1] === 0xfa && bytes[2] === 0xed && bytes[3] === 0xfe) ||
      (bytes[0] === 0xca && bytes[1] === 0xfe && bytes[2] === 0xba && bytes[3] === 0xbe))
  ) {
    return true;
  }
  // Shell script shebang
  if (bytes[0] === 0x23 && bytes[1] === 0x21) return true;
  return false;
}

export function isZipMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  );
}

export function isOle2MagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  return ole.every((byte, idx) => bytes[idx] === byte);
}

export function isPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const head = bytesToAscii(bytes, 0, 1024);
  return head.includes('%PDF-');
}

export function isJpegMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function isPngMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return png.every((byte, idx) => bytes[idx] === byte);
}

export function isWebpMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 16 &&
    bytesToAscii(bytes, 0, 4) === 'RIFF' &&
    bytesToAscii(bytes, 8, 12) === 'WEBP'
  );
}

export function isBmpMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d;
}

export function isTiffMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  const le = bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00;
  const be = bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a;
  return le || be;
}

export function isRtfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const raw = bytesToAscii(bytes, 0, 64);
  const start = raw.replace(/^\xEF\xBB\xBF/, '').trimStart().toLowerCase();
  return start.startsWith('{\\rtf');
}

export function looksLikePlainTextBytes(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  const hasUtf16LeBom = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  const hasUtf16BeBom = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;
  if (hasUtf16LeBom || hasUtf16BeBom) return true;

  if (
    isPdfMagicBytes(bytes) ||
    isZipMagicBytes(bytes) ||
    isOle2MagicBytes(bytes) ||
    isJpegMagicBytes(bytes) ||
    isPngMagicBytes(bytes) ||
    isWebpMagicBytes(bytes) ||
    isTiffMagicBytes(bytes)
  ) {
    return false;
  }

  const limit = Math.min(bytes.length, 4096);
  let suspiciousControls = 0;
  for (let i = 0; i < limit; i++) {
    const byte = bytes[i];
    if (byte === 0x00) return false;
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20 && byte !== 0x1b)) {
      suspiciousControls++;
    }
  }
  return suspiciousControls / limit < 0.05;
}

export function detectExtensionFromBytes(bytes: Uint8Array): SupportedResumeExtension | '' {
  if (!bytes || bytes.length === 0 || hasUnsafeMagicBytes(bytes)) return '';
  if (isPdfMagicBytes(bytes)) return 'pdf';
  if (isJpegMagicBytes(bytes)) return 'jpg';
  if (isPngMagicBytes(bytes)) return 'png';
  if (isWebpMagicBytes(bytes)) return 'webp';
  if (isBmpMagicBytes(bytes)) return 'bmp';
  if (isTiffMagicBytes(bytes)) return 'tiff';
  if (isRtfMagicBytes(bytes)) return 'rtf';
  if (isOle2MagicBytes(bytes)) return 'doc';
  if (isZipMagicBytes(bytes)) {
    const sample = bytesToAscii(bytes, 0, Math.min(bytes.length, 4096));
    if (sample.includes('application/vnd.oasis.opendocument.text') || sample.includes('META-INF/manifest.xml')) {
      return 'odt';
    }
    if (sample.includes('word/') || sample.includes('[Content_Types].xml')) {
      return 'docx';
    }
    return '';
  }
  if (looksLikePlainTextBytes(bytes)) return 'txt';
  return '';
}

export function matchesSignatureForExtension(
  bytes: Uint8Array,
  ext: SupportedResumeExtension
): boolean {
  switch (ext) {
    case 'pdf':
      return isPdfMagicBytes(bytes);
    case 'jpg':
    case 'jpeg':
      return isJpegMagicBytes(bytes);
    case 'png':
      return isPngMagicBytes(bytes);
    case 'webp':
      return isWebpMagicBytes(bytes);
    case 'bmp':
      return isBmpMagicBytes(bytes);
    case 'tiff':
      return isTiffMagicBytes(bytes);
    case 'docx':
    case 'odt':
      return isZipMagicBytes(bytes);
    case 'doc':
      return isOle2MagicBytes(bytes) || isRtfMagicBytes(bytes);
    case 'rtf':
      return isRtfMagicBytes(bytes);
    case 'txt':
      return looksLikePlainTextBytes(bytes);
  }
}

export function getPreviewTypeForExtension(ext: SupportedResumeExtension | ''): ResumePreviewType {
  if (!ext) return 'none';
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_RESUME_EXTENSIONS.has(ext)) return 'image';
  return 'text';
}

export function buildNormalizedFileMetadata(params: {
  name?: unknown;
  type?: unknown;
  size?: unknown;
  lastModified?: unknown;
  bytes?: Uint8Array;
}): NormalizedFileMetadata {
  const safeName = getSafeFileName(params.name, 'resume');
  const rawExtension = getRawExtension(safeName);
  const extFromName = normalizeSupportedExtension(rawExtension);
  const extFromMime = detectExtensionFromMimeType(params.type);
  const isUnsafe = params.bytes ? hasUnsafeMagicBytes(params.bytes) : false;
  const extFromBytes = params.bytes ? detectExtensionFromBytes(params.bytes) : '';

  let resolvedExt: SupportedResumeExtension | '' = '';
  let detectedBy: FileDetectionSource = 'fallback';

  if (extFromName) {
    resolvedExt = extFromName;
    detectedBy = 'extension';
  } else if (!rawExtension && extFromMime) {
    // Only infer from MIME when filename has no extension (never override explicit unsupported extension like .exe)
    resolvedExt = extFromMime;
    detectedBy = 'mime';
  } else if (!rawExtension && extFromBytes) {
    // Only infer from content signature when filename has no extension
    resolvedExt = extFromBytes;
    detectedBy = 'signature';
  }

  const sizeNum =
    typeof params.size === 'number' && Number.isFinite(params.size) && params.size >= 0
      ? Math.round(params.size)
      : params.bytes
        ? params.bytes.length
        : 0;

  const lastMod =
    typeof params.lastModified === 'number' && Number.isFinite(params.lastModified) && params.lastModified > 0
      ? Math.round(params.lastModified)
      : Date.now();

  const cleanInputMime = normalizeMimeType(params.type);
  const canonicalMime = resolvedExt ? EXTENSION_CANONICAL_MIME[resolvedExt] : '';
  const effectiveMime =
    canonicalMime || cleanInputMime || 'application/octet-stream';

  const category: ResumeFormatCategory = resolvedExt
    ? EXTENSION_CATEGORY[resolvedExt]
    : 'document';

  const isSupported = Boolean(resolvedExt) && !isUnsafe;

  return {
    name: resolvedExt && !rawExtension ? `${safeName}.${resolvedExt}` : safeName,
    extension: resolvedExt,
    formatLabel: formatExtensionLabel(resolvedExt || rawExtension, 'UNKNOWN'),
    mimeType: effectiveMime,
    size: sizeNum,
    lastModified: lastMod,
    category,
    previewType: getPreviewTypeForExtension(resolvedExt),
    detectedBy,
    isSupported,
    isUnsafe,
    rawExtension,
  };
}

export async function extractBrowserFileMetadata(file: File | null | undefined): Promise<NormalizedFileMetadata> {
  if (!file) {
    return buildNormalizedFileMetadata({});
  }
  let headerBytes: Uint8Array | undefined;
  try {
    const sliceSize = Math.min(typeof file.size === 'number' ? file.size : 0, 4096);
    if (sliceSize > 0 && typeof file.slice === 'function') {
      const buf = await file.slice(0, sliceSize).arrayBuffer();
      headerBytes = new Uint8Array(buf);
    }
  } catch {
    headerBytes = undefined;
  }

  return buildNormalizedFileMetadata({
    name: file.name,
    type: file.type,
    size: file.size,
    lastModified: file.lastModified,
    bytes: headerBytes,
  });
}
