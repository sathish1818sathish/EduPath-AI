import { auth } from './firebase';

export class ApiError extends Error {
  code: string;
  status: number;
  errorType?: string;
  retryable: boolean;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    code = 'API_ERROR',
    status = 500,
    extra?: {
      errorType?: string;
      retryable?: boolean;
      retryAfterSeconds?: number;
    }
  ) {
    super(message);
    this.code = code;
    this.status = status;
    this.errorType = extra?.errorType;
    this.retryable = Boolean(extra?.retryable);
    this.retryAfterSeconds = extra?.retryAfterSeconds;
  }
}

export async function apiFetch<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    isFormData?: boolean;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : '';

  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!options.isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  let timedOut = false;
  let callerAborted = false;

  const onExternalAbort = () => {
    callerAborted = true;
    controller.abort();
  };

  if (options.signal) {
    if (options.signal.aborted) {
      throw new ApiError('Request cancelled.', 'CANCELLED', 499, {
        errorType: 'CANCELLED',
        retryable: false,
      });
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutMs = options.timeoutMs ?? 90000;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method || 'POST',
      headers,
      signal: controller.signal,
      body: options.isFormData
        ? (options.body as BodyInit)
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });
  } catch (err) {
    if (callerAborted) {
      throw new ApiError('Request cancelled.', 'CANCELLED', 499, {
        errorType: 'CANCELLED',
        retryable: false,
      });
    }
    if (timedOut || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new ApiError(
        'The request timed out while waiting for the AI service. Your data is preserved—please retry.',
        'CLIENT_TIMEOUT',
        504,
        { errorType: 'TIMEOUT', retryable: true, retryAfterSeconds: 3 }
      );
    }
    throw new ApiError(
      'Unable to reach the server due to a network interruption. Please check your connection and retry.',
      'NETWORK_ERROR',
      503,
      { errorType: 'NETWORK_ERROR', retryable: true, retryAfterSeconds: 3 }
    );
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  const rawText = await response.text().catch(() => '');
  let data: {
    error?: string;
    code?: string;
    errorType?: string;
    retryable?: boolean;
    retryAfterSeconds?: number;
    message?: string;
  } | null = null;

  if (rawText.trim()) {
    try {
      data = JSON.parse(rawText) as {
        error?: string;
        code?: string;
        errorType?: string;
        retryable?: boolean;
        retryAfterSeconds?: number;
        message?: string;
      };
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const retryHeader = response.headers.get('retry-after');
    const parsedRetryHeader = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : undefined;
    throw new ApiError(
      data?.message || `Request failed with status ${response.status}`,
      data?.code || data?.error || 'API_ERROR',
      response.status,
      {
        errorType: data?.errorType,
        retryable: data?.retryable,
        retryAfterSeconds: data?.retryAfterSeconds ?? parsedRetryHeader,
      }
    );
  }

  if (!data || typeof data !== 'object') {
    throw new ApiError(
      'Received an invalid or incomplete response from the server. Please try again.',
      'INVALID_RESPONSE',
      502,
      { errorType: 'SERVICE_UNAVAILABLE', retryable: true, retryAfterSeconds: 2 }
    );
  }

  return data as T;
}
