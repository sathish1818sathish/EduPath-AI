import crypto from 'node:crypto';
import type { ResumeAnalysisResult } from './resumeAnalyzerService.ts';
import type { ResumeExtractionOutput } from './resumeExtractionOrchestrator.ts';

interface CacheEntry<T> {
  value: T;
  createdAtMs: number;
  expiresAtMs: number;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 200;

const analysisCache = new Map<string, CacheEntry<ResumeAnalysisResult & { modelUsed?: string }>>();
const extractionCache = new Map<string, CacheEntry<ResumeExtractionOutput>>();

function evictExpiredAndOverflow<T>(store: Map<string, CacheEntry<T>>): void {
  const now = Date.now();
  for (const [k, entry] of store.entries()) {
    if (now >= entry.expiresAtMs) {
      store.delete(k);
    }
  }
  while (store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

export function buildResumeAnalysisCacheKey(params: {
  uid: string;
  resumeText: string;
  targetRole?: string;
  targetJobDescription?: string;
  fileFormat?: string;
}): string {
  const normalizedText = params.resumeText.replace(/\s+/g, ' ').trim();
  const normalizedRole = (params.targetRole || '').trim().toLowerCase();
  const normalizedJd = (params.targetJobDescription || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const normalizedFormat = (params.fileFormat || '').trim().toLowerCase();

  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        uid: params.uid || 'anon',
        text: normalizedText,
        role: normalizedRole,
        jd: normalizedJd,
        format: normalizedFormat,
      })
    )
    .digest('hex');
}

export function buildFileExtractionCacheKey(params: {
  uid: string;
  buffer: Buffer;
  extension: string;
}): string {
  const fileHash = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const safeExt = typeof params.extension === 'string' ? params.extension.trim().toLowerCase() : 'unknown';
  return crypto
    .createHash('sha256')
    .update(`${params.uid || 'anon'}:${safeExt}:${fileHash}`)
    .digest('hex');
}

export function getCachedResumeAnalysis(
  key: string
): (ResumeAnalysisResult & { modelUsed?: string }) | null {
  const entry = analysisCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAtMs) {
    analysisCache.delete(key);
    return null;
  }
  // Refresh LRU order
  analysisCache.delete(key);
  analysisCache.set(key, entry);
  return entry.value;
}

export function setCachedResumeAnalysis(
  key: string,
  value: ResumeAnalysisResult & { modelUsed?: string },
  ttlMs = DEFAULT_TTL_MS
): void {
  evictExpiredAndOverflow(analysisCache);
  const now = Date.now();
  analysisCache.set(key, {
    value,
    createdAtMs: now,
    expiresAtMs: now + ttlMs,
  });
}

export function getCachedFileExtraction(key: string): ResumeExtractionOutput | null {
  const entry = extractionCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAtMs) {
    extractionCache.delete(key);
    return null;
  }
  extractionCache.delete(key);
  extractionCache.set(key, entry);
  return entry.value;
}

export function setCachedFileExtraction(
  key: string,
  value: ResumeExtractionOutput,
  ttlMs = DEFAULT_TTL_MS
): void {
  evictExpiredAndOverflow(extractionCache);
  const now = Date.now();
  extractionCache.set(key, {
    value,
    createdAtMs: now,
    expiresAtMs: now + ttlMs,
  });
}

export function clearResumeCachesForTest(): void {
  analysisCache.clear();
  extractionCache.clear();
}

export function getResumeCacheStats() {
  return {
    analysisEntries: analysisCache.size,
    extractionEntries: extractionCache.size,
  };
}
