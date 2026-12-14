export type GeminiErrorCategory =
  | 'RATE_LIMIT_TEMPORARY'
  | 'QUOTA_EXHAUSTED'
  | 'SERVICE_UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'AUTH_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'BAD_REQUEST'
  | 'INTERNAL_ERROR';

export interface ClassifiedGeminiError {
  category: GeminiErrorCategory;
  httpStatus: number;
  code: string;
  retryable: boolean;
  retryAfterSeconds?: number;
  userMessage: string;
  internalSummary: string;
}

interface ModelCooldownState {
  rateLimitedUntilMs: number;
  quotaExhaustedUntilMs: number;
  unavailableUntilMs: number;
}

const modelStates = new Map<string, ModelCooldownState>();

function getOrCreateModelState(model: string): ModelCooldownState {
  let state = modelStates.get(model);
  if (!state) {
    state = {
      rateLimitedUntilMs: 0,
      quotaExhaustedUntilMs: 0,
      unavailableUntilMs: 0,
    };
    modelStates.set(model, state);
  }
  return state;
}

export function resetModelCooldownsForTest(): void {
  modelStates.clear();
}

export function isModelQuotaExhausted(model: string): boolean {
  const state = modelStates.get(model);
  return Boolean(state && Date.now() < state.quotaExhaustedUntilMs);
}

export function isModelInCooldown(model: string): boolean {
  const state = modelStates.get(model);
  if (!state) return false;
  const now = Date.now();
  return (
    now < state.quotaExhaustedUntilMs ||
    now < state.rateLimitedUntilMs ||
    now < state.unavailableUntilMs
  );
}

export function recordModelFailure(model: string, classified: ClassifiedGeminiError): void {
  const state = getOrCreateModelState(model);
  const now = Date.now();

  if (classified.category === 'QUOTA_EXHAUSTED') {
    const waitMs = Math.max(60_000, Math.min(3_600_000, (classified.retryAfterSeconds ?? 900) * 1000));
    state.quotaExhaustedUntilMs = now + waitMs;
  } else if (classified.category === 'RATE_LIMIT_TEMPORARY') {
    const waitMs = Math.max(3_000, Math.min(60_000, (classified.retryAfterSeconds ?? 8) * 1000));
    state.rateLimitedUntilMs = now + waitMs;
  } else if (classified.category === 'SERVICE_UNAVAILABLE' || classified.category === 'TIMEOUT') {
    state.unavailableUntilMs = now + 45_000;
  }
}

export function recordModelSuccess(model: string): void {
  modelStates.delete(model);
}

export function parseDurationToSeconds(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Numeric seconds header ("12" or "12.5")
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.ceil(Number(trimmed));
  }

  // Compound durations such as "1h9m26.45s", "2m30s", "4166s", "500ms"
  let totalSeconds = 0;
  let matched = false;
  const regex = /(\d+(?:\.\d+)?)(ms|s|m|h)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(trimmed)) !== null) {
    matched = true;
    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === 'h') totalSeconds += val * 3600;
    else if (unit === 'm') totalSeconds += val * 60;
    else if (unit === 's') totalSeconds += val;
    else if (unit === 'ms') totalSeconds += val / 1000;
  }
  if (matched) return Math.max(1, Math.ceil(totalSeconds));

  // HTTP-date Retry-After header
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diffSec = Math.ceil((parsedDate - Date.now()) / 1000);
    return diffSec > 0 ? diffSec : 1;
  }

  return undefined;
}

function extractRetryAfterSeconds(errorObj: Record<string, unknown>, message: string): number | undefined {
  // 1. Direct headers from Response or error wrapper
  const headers = errorObj.headers as
    | { get?: (key: string) => string | null; [key: string]: unknown }
    | undefined;
  if (headers) {
    const retryHeader =
      typeof headers.get === 'function'
        ? headers.get('retry-after') || headers.get('Retry-After')
        : (headers['retry-after'] as string | undefined) || (headers['Retry-After'] as string | undefined);
    if (typeof retryHeader === 'string') {
      const parsed = parseDurationToSeconds(retryHeader);
      if (parsed !== undefined) return parsed;
    }
  }

  if (typeof errorObj.retryAfterSeconds === 'number' && Number.isFinite(errorObj.retryAfterSeconds)) {
    return Math.max(1, Math.ceil(errorObj.retryAfterSeconds));
  }

  // 2. Structured RetryInfo inside message JSON or details array
  const retryDelayMatch = message.match(/"retryDelay"\s*:\s*"([^"]+)"/i);
  if (retryDelayMatch?.[1]) {
    const parsed = parseDurationToSeconds(retryDelayMatch[1]);
    if (parsed !== undefined) return parsed;
  }

  // 3. Human-readable phrase "Please retry in 1h9m26s" or "retry in 12.5s"
  const retryInMatch = message.match(/retry\s+in\s+([0-9hms.\s]+)/i);
  if (retryInMatch?.[1]) {
    const parsed = parseDurationToSeconds(retryInMatch[1]);
    if (parsed !== undefined) return parsed;
  }

  return undefined;
}

function extractNumericStatus(errorObj: Record<string, unknown>, message: string): number | undefined {
  if (typeof errorObj.status === 'number') return errorObj.status;
  if (typeof errorObj.statusCode === 'number') return errorObj.statusCode;
  const nestedError = errorObj.error as { code?: number } | undefined;
  if (typeof nestedError?.code === 'number') return nestedError.code;
  const codeMatch = message.match(/"code"\s*:\s*(\d{3})/);
  if (codeMatch?.[1]) return Number(codeMatch[1]);
  return undefined;
}

function isDailyQuotaMessage(message: string, retryAfterSeconds?: number): boolean {
  const lower = message.toLowerCase();
  if (
    lower.includes('perday') ||
    lower.includes('per_day') ||
    lower.includes('requestsperday') ||
    lower.includes('generate_content_free_tier_requests') ||
    lower.includes('daily limit') ||
    lower.includes('daily quota') ||
    lower.includes('requests per day')
  ) {
    return true;
  }
  // Long retry delay (> 5 minutes) indicates daily quota reset rather than a short burst rate limit
  if (retryAfterSeconds !== undefined && retryAfterSeconds >= 300) {
    return true;
  }
  return false;
}

export function classifyGeminiError(error: unknown): ClassifiedGeminiError {
  const errObj = (typeof error === 'object' && error !== null ? error : {}) as Record<string, unknown>;
  const rawMessage = error instanceof Error ? error.message : String(errObj.message || error || '');
  const code = typeof errObj.code === 'string' ? errObj.code : '';
  const status = extractNumericStatus(errObj, rawMessage);
  const retryAfterSeconds = extractRetryAfterSeconds(errObj, rawMessage);

  // Missing API key
  if (code === 'GEMINI_KEY_MISSING') {
    return {
      category: 'AUTH_ERROR',
      httpStatus: 503,
      code: 'GEMINI_KEY_MISSING',
      retryable: false,
      userMessage: 'AI service configuration is missing on the server. Please contact the administrator.',
      internalSummary: 'GEMINI_API_KEY missing or placeholder',
    };
  }

  // Timeout
  if (code === 'GEMINI_TIMEOUT' || code === 'ABORT_ERR' || /timed out|timeout/i.test(rawMessage)) {
    return {
      category: 'TIMEOUT',
      httpStatus: 504,
      code: 'GEMINI_TIMEOUT',
      retryable: true,
      retryAfterSeconds: 3,
      userMessage: 'Our AI service took too long to respond. Your input is preserved—please retry.',
      internalSummary: `Timeout (${rawMessage.slice(0, 120)})`,
    };
  }

  // Network / connection failure
  if (
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    /fetch failed|network|socket hang up|econnreset|enotfound/i.test(rawMessage)
  ) {
    return {
      category: 'NETWORK_ERROR',
      httpStatus: 502,
      code: 'GEMINI_NETWORK_ERROR',
      retryable: true,
      retryAfterSeconds: 3,
      userMessage: 'A temporary network issue interrupted the AI connection. Please retry in a moment.',
      internalSummary: `Network error (${code || rawMessage.slice(0, 100)})`,
    };
  }

  // Auth / invalid API key
  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED/i.test(rawMessage)
  ) {
    return {
      category: 'AUTH_ERROR',
      httpStatus: 403,
      code: 'GEMINI_AUTH_ERROR',
      retryable: false,
      userMessage: 'AI authentication failed. Please verify the server Gemini API key configuration.',
      internalSummary: `Auth error (status=${status ?? 'unknown'})`,
    };
  }

  // Model not found / deprecated
  if (status === 404 || /NOT_FOUND|is not found for API version/i.test(rawMessage)) {
    return {
      category: 'MODEL_NOT_FOUND',
      httpStatus: 404,
      code: 'GEMINI_MODEL_NOT_FOUND',
      retryable: false,
      userMessage: 'The configured AI model is unavailable. Please contact support or update model settings.',
      internalSummary: `Model not found (${rawMessage.slice(0, 140)})`,
    };
  }

  // 429 Rate Limit vs Daily Quota Exhaustion
  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|too many requests|quota/i.test(rawMessage)) {
    if (isDailyQuotaMessage(rawMessage, retryAfterSeconds)) {
      return {
        category: 'QUOTA_EXHAUSTED',
        httpStatus: 429,
        code: 'GEMINI_QUOTA_EXHAUSTED',
        retryable: false,
        retryAfterSeconds,
        userMessage:
          'AI processing is temporarily unavailable because the AI usage limit has been reached. Please try again later.',
        internalSummary: `Daily quota exhausted (retryAfter=${retryAfterSeconds ?? 'unknown'}s)`,
      };
    }

    return {
      category: 'RATE_LIMIT_TEMPORARY',
      httpStatus: 429,
      code: 'GEMINI_RATE_LIMIT',
      retryable: true,
      retryAfterSeconds: Math.min(30, Math.max(2, retryAfterSeconds ?? 4)),
      userMessage:
        'Our AI service is currently busy. Please wait a moment and try again.',
      internalSummary: `Temporary rate limit (retryAfter=${retryAfterSeconds ?? 4}s)`,
    };
  }

  // 503 Service Unavailable / high demand
  if (
    status === 503 ||
    status === 502 ||
    status === 500 ||
    /UNAVAILABLE|OVERLOADED|high demand|internal error/i.test(rawMessage)
  ) {
    return {
      category: 'SERVICE_UNAVAILABLE',
      httpStatus: 503,
      code: 'GEMINI_UNAVAILABLE',
      retryable: true,
      retryAfterSeconds: Math.min(20, Math.max(2, retryAfterSeconds ?? 4)),
      userMessage:
        'Our AI service is temporarily experiencing high demand. Please try again shortly.',
      internalSummary: `Upstream unavailable (status=${status ?? 503})`,
    };
  }

  // Invalid request
  if (status === 400 || /INVALID_ARGUMENT/i.test(rawMessage)) {
    return {
      category: 'BAD_REQUEST',
      httpStatus: 400,
      code: 'GEMINI_BAD_REQUEST',
      retryable: false,
      userMessage: 'The submitted content could not be processed by the AI model. Please check your input and try again.',
      internalSummary: `Bad request (${rawMessage.slice(0, 120)})`,
    };
  }

  // Safe generic fallback — never leak stack traces, keys, or raw JSON error blobs
  return {
    category: 'INTERNAL_ERROR',
    httpStatus: 500,
    code: 'GEMINI_ERROR',
    retryable: false,
    userMessage: 'Unable to complete AI processing right now. Please try again shortly.',
    internalSummary: `Unexpected error (${rawMessage.slice(0, 140)})`,
  };
}

export function formatSafeApiError(error: unknown): {
  status: number;
  error: string;
  code: string;
  errorType: GeminiErrorCategory;
  retryable: boolean;
  retryAfterSeconds?: number;
  message: string;
} {
  const classified = classifyGeminiError(error);
  return {
    status: classified.httpStatus,
    error: classified.code,
    code: classified.code,
    errorType: classified.category,
    retryable: classified.retryable,
    ...(classified.retryAfterSeconds !== undefined
      ? { retryAfterSeconds: classified.retryAfterSeconds }
      : {}),
    message: classified.userMessage,
  };
}
