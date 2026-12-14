import { isModelInCooldown, isModelQuotaExhausted } from './geminiRateLimitHandler.ts';

export const DEFAULT_PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

// Paid-only models that must never be selected automatically unless explicitly configured
const PAID_ONLY_MODELS = new Set([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

// Models supporting ThinkingConfig.thinkingLevel
export function supportsThinkingLevel(model: string): boolean {
  return (
    model.startsWith('gemini-4-') ||
    model.startsWith('gemini-3.5-') ||
    model.startsWith('gemini-3-')
  );
}

export function getPrimaryGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || DEFAULT_PRIMARY_GEMINI_MODEL;
}

export function getFallbackGeminiModel(): string | null {
  const raw = process.env.GEMINI_FALLBACK_MODEL;
  if (raw !== undefined) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'off') {
      return null;
    }
    return trimmed;
  }
  const primary = getPrimaryGeminiModel();
  if (primary === DEFAULT_FALLBACK_GEMINI_MODEL) return null;
  if (PAID_ONLY_MODELS.has(DEFAULT_FALLBACK_GEMINI_MODEL)) return null;
  return DEFAULT_FALLBACK_GEMINI_MODEL;
}

/**
 * Selects ordered candidate models for a single request.
 * Never oscillates repeatedly when quotas are exhausted:
 * - Skips models currently marked quota-exhausted.
 * - Prefers models not in temporary cooldown, keeping fallback controlled.
 */
export function getOrderedCandidateModels(): {
  candidates: string[];
  allQuotaExhausted: boolean;
} {
  const primary = getPrimaryGeminiModel();
  const fallback = getFallbackGeminiModel();

  const configured = [primary];
  if (fallback && fallback !== primary && !PAID_ONLY_MODELS.has(fallback)) {
    configured.push(fallback);
  }

  const nonExhausted = configured.filter((m) => !isModelQuotaExhausted(m));
  if (nonExhausted.length === 0) {
    return { candidates: [], allQuotaExhausted: true };
  }

  // Sort ready models ahead of temporarily cooled-down models while preserving primary preference
  const ready = nonExhausted.filter((m) => !isModelInCooldown(m));
  const cooling = nonExhausted.filter((m) => isModelInCooldown(m));

  return {
    candidates: [...ready, ...cooling],
    allQuotaExhausted: false,
  };
}

export function getGeminiModelStatusSnapshot() {
  const primaryModel = getPrimaryGeminiModel();
  const fallbackModel = getFallbackGeminiModel();
  return {
    primaryModel,
    fallbackModel,
    primaryQuotaExhausted: isModelQuotaExhausted(primaryModel),
    fallbackQuotaExhausted: fallbackModel ? isModelQuotaExhausted(fallbackModel) : false,
  };
}
