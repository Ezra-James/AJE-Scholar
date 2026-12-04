import { analyzePdfStudyNotes, formatApiError } from '../../lib/studyBackend.ts';

interface VercelReq {
  method?: string;
  body?: Record<string, unknown>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body ?? {});
    const studyDocument = await analyzePdfStudyNotes(body);
    return res.status(200).json({ document: studyDocument });
  } catch (err) {
    const formatted = formatApiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
}
