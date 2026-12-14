import { getOrderedCandidateModels } from './geminiModelService.ts';
import {
  classifyGeminiError,
  recordModelFailure,
  recordModelSuccess,
  type ClassifiedGeminiError,
} from './geminiRateLimitHandler.ts';

export class GeminiOperationError extends Error {
  code: string;
  status: number;
  classified: ClassifiedGeminiError;

  constructor(classified: ClassifiedGeminiError) {
    super(classified.userMessage);
    this.code = classified.code;
    this.status = classified.httpStatus;
    this.classified = classified;
  }
}

export interface GeminiRetryOptions {
  operationName: string;
  dedupeKey?: string;
  maxRetriesPerModel?: number;
  baseDelayMs?: number;
  maxBackoffMs?: number;
  timeoutMs?: number;
  randomFn?: () => number;
  sleepFn?: (ms: number) => Promise<void>;
}

const inFlightRequests = new Map<string, Promise<unknown>>();

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function computeBackoffWithJitterMs(params: {
  attempt: number;
  baseDelayMs: number;
  maxBackoffMs: number;
  retryAfterSeconds?: number;
  randomFn?: () => number;
}): number {
  const rand = (params.randomFn ?? Math.random)();
  const exp = Math.min(params.maxBackoffMs, params.baseDelayMs * Math.pow(2, params.attempt));
  const jitter = Math.round(exp * 0.25 * rand);
  const serverSuggestedMs = params.retryAfterSeconds ? params.retryAfterSeconds * 1000 : 0;
  return Math.min(params.maxBackoffMs, Math.max(exp + jitter, serverSuggestedMs));
}

async function runWithTimeout<T>(
  promiseFactory: () => Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const timeoutErr = new Error('AI request timed out.') as Error & {
          code?: string;
          status?: number;
        };
        timeoutErr.code = 'GEMINI_TIMEOUT';
        timeoutErr.status = 504;
        reject(timeoutErr);
      }, timeoutMs);
    });
    return await Promise.race([promiseFactory(), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function executeWithGeminiRetry<T>(
  executor: (model: string) => Promise<T>,
  options: GeminiRetryOptions
): Promise<{ data: T; modelUsed: string; attempts: number }> {
  const dedupeKey = options.dedupeKey;
  if (dedupeKey && inFlightRequests.has(dedupeKey)) {
    console.info(`[GeminiRetry] Coalescing duplicate in-flight request: ${options.operationName}`);
    return (await inFlightRequests.get(dedupeKey)) as {
      data: T;
      modelUsed: string;
      attempts: number;
    };
  }

  const runPromise = (async () => {
    const { candidates, allQuotaExhausted } = getOrderedCandidateModels();
    if (allQuotaExhausted || candidates.length === 0) {
      throw new GeminiOperationError({
        category: 'QUOTA_EXHAUSTED',
        httpStatus: 429,
        code: 'GEMINI_QUOTA_EXHAUSTED',
        retryable: false,
        userMessage:
          'AI processing is temporarily unavailable because the AI usage limit has been reached. Please try again later.',
        internalSummary: 'All configured models currently marked quota exhausted',
      });
    }

    const maxRetriesPerModel = options.maxRetriesPerModel ?? 2;
    const baseDelayMs = options.baseDelayMs ?? 1200;
    const maxBackoffMs = options.maxBackoffMs ?? 15000;
    const timeoutMs = options.timeoutMs ?? 60000;
    const sleep = options.sleepFn ?? defaultSleep;

    let totalAttempts = 0;
    let lastClassified: ClassifiedGeminiError | null = null;

    // Limit to primary + at most 1 controlled fallback model
    const boundedCandidates = candidates.slice(0, 2);

    for (let modelIdx = 0; modelIdx < boundedCandidates.length; modelIdx++) {
      const model = boundedCandidates[modelIdx];

      for (let attempt = 0; attempt <= maxRetriesPerModel; attempt++) {
        totalAttempts++;
        const startedAt = Date.now();
        try {
          const data = await runWithTimeout(() => executor(model), timeoutMs);
          recordModelSuccess(model);
          console.info(
            `[GeminiRetry] op=${options.operationName} model=${model} attempt=${attempt + 1} status=ok durationMs=${Date.now() - startedAt}`
          );
          return { data, modelUsed: model, attempts: totalAttempts };
        } catch (err) {
          const classified = classifyGeminiError(err);
          lastClassified = classified;
          recordModelFailure(model, classified);

          console.warn(
            `[GeminiRetry] op=${options.operationName} model=${model} attempt=${attempt + 1} category=${classified.category} summary="${classified.internalSummary}" durationMs=${Date.now() - startedAt}`
          );

          // Never retry auth or validation errors; fail immediately
          if (classified.category === 'AUTH_ERROR' || classified.category === 'BAD_REQUEST') {
            throw new GeminiOperationError(classified);
          }

          // Daily quota exhaustion: do NOT retry same model; allow single check of fallback only if fallback is untouched
          if (classified.category === 'QUOTA_EXHAUSTED') {
            break;
          }

          // Model not found: immediately check fallback if available
          if (classified.category === 'MODEL_NOT_FOUND') {
            break;
          }

          // Interactive server wait limit: if upstream asks for > 20s wait on temporary 429, let fallback or client handle
          if (
            classified.category === 'RATE_LIMIT_TEMPORARY' &&
            (classified.retryAfterSeconds ?? 0) > 20
          ) {
            break;
          }

          // Fail over immediately to healthy fallback model on timeout or 503 when fallback is available
          if (
            (classified.category === 'TIMEOUT' || classified.category === 'SERVICE_UNAVAILABLE') &&
            modelIdx + 1 < boundedCandidates.length
          ) {
            break;
          }

          if (classified.retryable && attempt < maxRetriesPerModel) {
            const waitMs = computeBackoffWithJitterMs({
              attempt,
              baseDelayMs,
              maxBackoffMs,
              retryAfterSeconds: classified.retryAfterSeconds,
              randomFn: options.randomFn,
            });
            await sleep(waitMs);
            continue;
          }
          break;
        }
      }
    }

    throw new GeminiOperationError(
      lastClassified ?? {
        category: 'INTERNAL_ERROR',
        httpStatus: 500,
        code: 'GEMINI_ERROR',
        retryable: false,
        userMessage: 'Unable to complete AI processing right now. Please try again shortly.',
        internalSummary: 'Exhausted candidate models without classified error',
      }
    );
  })();

  if (dedupeKey) {
    inFlightRequests.set(dedupeKey, runPromise);
  }

  try {
    return await runPromise;
  } finally {
    if (dedupeKey) {
      inFlightRequests.delete(dedupeKey);
    }
  }
}

export function getInFlightRequestCount(): number {
  return inFlightRequests.size;
}
