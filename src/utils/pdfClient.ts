import { MAX_UPLOAD_MB } from '../constants/upload';

export class FetchHttpError extends Error {
  status: number;
  retryAfterSeconds?: number;
  constructor(status: number, message: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    if (retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = retryAfterSeconds;
    }
  }
}

export async function safeParseJsonResponse<T>(
  res: Response,
  fallbackError = 'Unexpected server error.'
): Promise<T> {
  const rawText = await res.text();
  let parsed: unknown = null;

  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  const parsedObj =
    parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  const serverError =
    parsedObj && typeof parsedObj.error === 'string' && parsedObj.error.trim().length > 0
      ? parsedObj.error.trim()
      : null;

  let retryAfterSeconds: number | undefined;
  if (
    parsedObj &&
    typeof parsedObj.retryAfterSeconds === 'number' &&
    Number.isFinite(parsedObj.retryAfterSeconds) &&
    parsedObj.retryAfterSeconds > 0
  ) {
    retryAfterSeconds = Math.ceil(parsedObj.retryAfterSeconds);
  } else {
    const headerVal = Number(res.headers.get('Retry-After'));
    if (Number.isFinite(headerVal) && headerVal > 0) {
      retryAfterSeconds = Math.ceil(headerVal);
    }
  }

  if (res.ok) {
    if (parsedObj) {
      return parsedObj as T;
    }
    throw new FetchHttpError(res.status || 500, 'Server returned an unexpected response.');
  }

  if (res.status === 413) {
    throw new FetchHttpError(
      413,
      `This PDF is too large for the hosted version (max ${MAX_UPLOAD_MB} MB)`
    );
  }

  if (res.status === 429) {
    const waitSec = retryAfterSeconds ?? 15;
    throw new FetchHttpError(
      429,
      serverError || 'Rate limit reached while contacting Gemini.',
      waitSec
    );
  }

  if (res.status === 504) {
    throw new FetchHttpError(
      504,
      'The request timed out on the server. Please try again with a shorter PDF or fewer questions.'
    );
  }

  if (res.status === 404) {
    throw new FetchHttpError(
      404,
      serverError || 'API endpoint not found (404). Verify that the /api routes are deployed.'
    );
  }

  throw new FetchHttpError(
    res.status || 500,
    serverError || fallbackError,
    retryAfterSeconds
  );
}

export async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
