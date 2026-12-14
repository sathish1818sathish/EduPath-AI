import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { getPrimaryGeminiModel, supportsThinkingLevel } from './services/geminiModelService.ts';
import { formatSafeApiError } from './services/geminiRateLimitHandler.ts';
import { executeWithGeminiRetry } from './services/geminiRetryService.ts';

export const GEMINI_MODEL = getPrimaryGeminiModel();

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.'
    ) as Error & { code?: string; status?: number };
    err.code = 'GEMINI_KEY_MISSING';
    err.status = 503;
    throw err;
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export type GeminiContents =
  | string
  | { parts: GeminiPart[] }
  | Array<{ role?: string; parts: GeminiPart[] }>;

export interface GenerateStructuredOptions {
  contents: GeminiContents;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
  maxRetries?: number;
  timeoutMs?: number;
  operationName?: string;
  dedupeKey?: string;
  lowLatency?: boolean;
}

export async function generateStructuredJsonWithMeta<T>(
  params: GenerateStructuredOptions
): Promise<{ data: T; modelUsed: string; attempts: number }> {
  const ai = getGeminiClient();

  return executeWithGeminiRetry<T>(
    async (model) => {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      };

      if (params.lowLatency && supportsThinkingLevel(model)) {
        config.thinkingConfig = {
          thinkingLevel: ThinkingLevel.LOW,
        };
      }

      const response = await ai.models.generateContent({
        model,
        contents: params.contents as never,
        config: config as never,
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty response received from Gemini model.');
      }

      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      return JSON.parse(cleaned) as T;
    },
    {
      operationName: params.operationName || 'structured-json',
      dedupeKey: params.dedupeKey,
      maxRetriesPerModel: params.maxRetries ?? 2,
      timeoutMs: params.timeoutMs ?? 60000,
    }
  );
}

export async function generateStructuredJson<T>(
  params: GenerateStructuredOptions
): Promise<T> {
  const { data } = await generateStructuredJsonWithMeta<T>(params);
  return data;
}

export function formatGeminiError(error: unknown) {
  return formatSafeApiError(error);
}
