export class FetchHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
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

  if (parsed && typeof parsed === 'object') {
    if (!res.ok) {
      const errMsg =
        'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : fallbackError;
      throw new FetchHttpError(res.status, errMsg);
    }
    return parsed as T;
  }

  if (res.status === 413) {
    throw new FetchHttpError(
      413,
      'This PDF exceeds the 4.5 MB serverless upload limit.'
    );
  }
  if (res.status === 404) {
    throw new FetchHttpError(
      404,
      'API endpoint not found (404). Verify that the /api routes are deployed.'
    );
  }
  if (res.status === 504) {
    throw new FetchHttpError(
      504,
      'Server timed out while processing the PDF. Please try a shorter document.'
    );
  }

  throw new FetchHttpError(res.status || 500, fallbackError);
}

const MAX_EXTRACTED_CHARS = 340_000;

export async function extractPdfTextFromFile(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const pageChunks: string[] = [];
  let totalChars = 0;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const strings: string[] = [];

    for (const item of textContent.items) {
      if (item && typeof item === 'object' && 'str' in item && typeof item.str === 'string') {
        strings.push(item.str);
      }
    }

    const pageText = strings.join(' ').replace(/\s+/g, ' ').trim();
    if (pageText) {
      const chunk = `--- Page ${pageNum} ---\n${pageText}`;
      pageChunks.push(chunk);
      totalChars += chunk.length;
      if (totalChars >= MAX_EXTRACTED_CHARS) {
        break;
      }
    }
  }

  return pageChunks.join('\n\n').slice(0, MAX_EXTRACTED_CHARS).trim();
}
