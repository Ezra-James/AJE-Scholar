import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import {
  analyzePdfStudyNotes,
  formatApiError,
  generatePracticeExamItems,
  verifyIdentificationInput,
} from './lib/studyBackend.ts';
import { MAX_UPLOAD_MB } from './src/constants/upload.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: '5mb' }));

function sendApiError(res: Response, err: unknown) {
  const formatted = formatApiError(err);
  if (formatted.retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', String(formatted.retryAfterSeconds));
  }
  const payload: { error: string; retryAfterSeconds?: number } = {
    error: formatted.message,
  };
  if (formatted.retryAfterSeconds !== undefined) {
    payload.retryAfterSeconds = formatted.retryAfterSeconds;
  }
  return res.status(formatted.status).json(payload);
}

app.post('/api/study/analyze-pdf', async (req: Request, res: Response) => {
  try {
    const studyDocument = await analyzePdfStudyNotes(req.body ?? {});
    return res.json({ document: studyDocument });
  } catch (err) {
    return sendApiError(res, err);
  }
});

app.post('/api/study/generate-exam', async (req: Request, res: Response) => {
  try {
    const items = await generatePracticeExamItems(req.body ?? {});
    return res.json({ items });
  } catch (err) {
    return sendApiError(res, err);
  }
});

app.post('/api/study/verify-identification', async (req: Request, res: Response) => {
  try {
    const result = await verifyIdentificationInput(req.body ?? {});
    return res.json(result);
  } catch (err) {
    return sendApiError(res, err);
  }
});

app.all('/api/*', (_req: Request, res: Response) => {
  return res.status(404).json({ error: 'API endpoint not found.' });
});

app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const errObj = err as { status?: number; statusCode?: number; type?: string };
  if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
    return res.status(413).json({
      error: `This PDF is too large for the hosted version (max ${MAX_UPLOAD_MB} MB).`,
    });
  }
  if (errObj?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  return sendApiError(res, err);
});

async function startLocalServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AJE Scholar server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startLocalServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
