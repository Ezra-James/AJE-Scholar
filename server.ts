import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  DifficultyLevel,
  ExamFormat,
  ExamItem,
  IdentificationExamItem,
  McqExamItem,
  StudyDocument,
} from './src/types/study.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const MAX_PDF_BASE64_BYTES = 28 * 1024 * 1024; // ~20MB binary PDF

const SAMPLE_SDG4_SOURCE = `
UN SUSTAINABLE DEVELOPMENT GOAL 4: QUALITY EDUCATION — PEDAGOGICAL & POLICY BRIEF

1. Core Mandate and Equity Architecture (Target 4.1 & 4.5)
Sustainable Development Goal 4 (SDG 4) commits global education systems to ensure inclusive and equitable quality education and promote lifelong learning opportunities for all by 2030. A foundational distinction in SDG 4 policy is between nominal access (enrollment rates) and effective learning equity (minimum proficiency in reading and mathematics). Research across low- and middle-income education systems demonstrates the "learning crisis": millions of children attend school without acquiring foundational literacy or numeracy because instructional pacing tracks elite curricula rather than actual student mastery—a phenomenon formalized by Lant Pritchett as "overambitious curricula."

2. Pedagogical Remediation: Teaching at the Right Level (TaRL)
To counter curriculum-mastery divergence, evidence-based interventions employ Teaching at the Right Level (TaRL), originally pioneered by Pratham. Instead of grouping learners strictly by chronological age or grade level, TaRL assesses foundational competency through rapid diagnostic tools (such as the ASER assessment) and regroups learners by current proficiency for dedicated instructional blocks. The abstract principle underlying TaRL is Zone of Proximal Development alignment at institutional scale: learning velocity collapses when instruction sits either far above or far below a learner's existing cognitive scaffold.

3. Structural Barriers, Gender Parity, and Disability Inclusion (Target 4.5 & 4.a)
Inequity in educational outcomes frequently compounds along intersecting axes: household income quintile, rurality, gender, language of instruction, and disability status. Mother-tongue-based multilingual education (MTB-MLE) in early primary grades significantly reduces cognitive load and attrition among minority-language students by separating literacy acquisition from simultaneous second-language acquisition. Universal Design for Learning (UDL) replaces retroactive individual accommodations with proactively flexible representation, expression, and engagement pathways inside mainstream classrooms.

4. Digital Public Infrastructure, Open Educational Resources, and Assessment Literacy (Target 4.4 & 4.c)
Expanding digital access without pedagogical scaffolding widens the "second-level digital divide"—where privileged learners use technology for creation, synthesis, and analytical inquiry while marginalized learners remain confined to passive consumption or rote drills. Open Educational Resources (OER), licensed under open frameworks such as Creative Commons, reduce marginal textbook costs to near zero while enabling localized adaptation. Furthermore, formative assessment (assessment for learning) relies on continuous diagnostic feedback loops to adjust instruction in real time, whereas summative assessment (assessment of learning) evaluates cumulative mastery at the end of an instructional cycle.

5. Education for Sustainable Development and Global Citizenship (Target 4.7)
Target 4.7 shifts the purpose of schooling beyond narrow human-capital credentialing toward Education for Sustainable Development (ESD) and Global Citizenship Education (GCED). ESD integrates cognitive, socio-emotional, and behavioral learning dimensions so students can reason across complex systems—understanding trade-offs between ecological thresholds, economic livelihoods, and intergenerational justice.
`;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if (attempt < maxRetries && (status === 429 || status === 503 || status === 500)) {
        const delayMs = 600 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof Error && err.message === 'MISSING_API_KEY') {
    return {
      status: 503,
      message:
        'Gemini API key is not configured yet. Please ensure GEMINI_API_KEY is set in Settings > Secrets.',
    };
  }
  const apiErr = err as { status?: number; message?: string };
  const status = typeof apiErr?.status === 'number' ? apiErr.status : 500;
  const rawMessage = apiErr?.message || 'Unexpected error communicating with the AI service.';

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected or lacks permission. Please verify your key in Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit reached while processing the document. Please wait a moment and try again.',
    };
  }
  return { status, message: rawMessage };
}

function normalizeAnswerText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/^(a|an|the)\s+/i, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, ' ');
}

function isValidDifficulty(val: unknown): val is DifficultyLevel {
  return val === 'normal' || val === 'medium' || val === 'hard';
}

function serializeStudyContext(doc: StudyDocument, focusSectionId?: string): string {
  const sections = focusSectionId
    ? doc.sections.filter((s) => s.id === focusSectionId)
    : doc.sections;
  const selectedSections = sections.length > 0 ? sections : doc.sections;

  return JSON.stringify(
    {
      title: doc.title,
      subjectArea: doc.subjectArea,
      sdg4Relevance: doc.sdg4Relevance,
      executiveSummary: doc.executiveSummary,
      coreThesis: doc.coreThesis,
      sections: selectedSections,
      glossary: doc.glossary,
      frameworks: doc.frameworks,
    },
    null,
    2
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32mb' }));

  // 1. Analyze PDF or sample SDG 4 document -> Ready-Made Study Notes
  app.post('/api/study/analyze-pdf', async (req: Request, res: Response) => {
    try {
      const { pdfBase64, fileName, useSampleSdg4 } = req.body as {
        pdfBase64?: string;
        fileName?: string;
        useSampleSdg4?: boolean;
      };

      const ai = getAiClient();

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      let resolvedFileName = 'SDG4_Quality_Education_Brief.pdf';

      if (useSampleSdg4) {
        parts.push({
          text: `Skim the following source document and distill ONLY the most important overarching ideas into ultra-concise study notes. Do not copy paragraphs or list minor details.\n\nSOURCE DOCUMENT:\n${SAMPLE_SDG4_SOURCE}`,
        });
      } else {
        if (!pdfBase64 || typeof pdfBase64 !== 'string') {
          return res.status(400).json({ error: 'A PDF file payload is required.' });
        }
        const cleanBase64 = pdfBase64.includes(',') ? pdfBase64.split(',')[1] : pdfBase64;
        if (!cleanBase64 || cleanBase64.length > MAX_PDF_BASE64_BYTES) {
          return res.status(400).json({ error: 'PDF file is empty or exceeds the 20MB size limit.' });
        }
        // Check PDF magic bytes (%PDF in base64 starts with JVBER)
        if (!cleanBase64.startsWith('JVBER')) {
          return res.status(400).json({ error: 'Uploaded file does not appear to be a valid PDF document.' });
        }

        resolvedFileName =
          typeof fileName === 'string' && fileName.trim().length > 0
            ? fileName.trim().slice(0, 140)
            : 'Uploaded_Study_Material.pdf';

        parts.push({
          inlineData: {
            mimeType: 'application/pdf',
            data: cleanBase64,
          },
        });
        parts.push({
          text: `Skim this PDF and compress it down by ~85%. Extract ONLY the central ideas, core mechanisms, and essential takeaways surrounding each topic. Do NOT copy sentences, mirror the PDF's full text, or include minor filler details.`,
        });
      }

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            systemInstruction: `You are an academic synthesis specialist who creates ultra-concise, big-idea study notes.

STRICT ANTI-COPYING & SKIMMING RULES:
1. NEVER copy sentences, paragraphs, or bulk text from the PDF. Rewrite everything from scratch as distilled insights.
2. Compress the document heavily: omit anecdotes, repetitive phrasing, transitions, minor lists, and low-value background details.
3. Focus strictly on the *important ideas surrounding each topic*—why a concept matters, how it works, and the core mental model.
4. Follow any explicit instructions, learning objectives, or rubrics embedded inside the PDF.

Output length discipline:
- "executiveSummary": 1–2 short sentences (max 35 words total) stating the core takeaway.
- "coreThesis": 1 sharp sentence (max 20 words).
- "sections": Group the material into 3 to 5 high-level thematic ideas (do not mirror every minor subheading).
  - "summary": 1 crisp sentence (max 22 words) capturing the central idea.
  - "keyPoints": 2 to 4 short bullet phrases (max 12 words each) naming only the essential ideas.
  - "abstractPrinciple": 1 concise sentence (max 20 words) stating the underlying general rule.
  - "examplesOrContext": 0 to 1 brief phrase (max 12 words) only when needed to clarify an idea; otherwise [].
- "glossary": 5 to 8 high-yield terms only, each with a tight definition (max 14 words).
- "frameworks": 1 to 3 key conceptual models/formulas, each with a 1-sentence explanation (max 18 words).`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                subjectArea: { type: Type.STRING },
                sdg4Relevance: { type: Type.STRING },
                estimatedReadMinutes: { type: Type.INTEGER },
                executiveSummary: {
                  type: Type.STRING,
                  description: '1 to 2 short sentences (max 35 words) synthesizing the main point.',
                },
                coreThesis: {
                  type: Type.STRING,
                  description: '1 crisp single-sentence core thesis (max 20 words).',
                },
                sections: {
                  type: Type.ARRAY,
                  description: '3 to 5 distilled big-idea sections (not a copy of every heading).',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      title: { type: Type.STRING },
                      summary: {
                        type: Type.STRING,
                        description: '1 short synthesized sentence (max 22 words) on the core idea.',
                      },
                      keyPoints: {
                        type: Type.ARRAY,
                        description: '2 to 4 brief distilled bullet points (max 12 words each).',
                        items: { type: Type.STRING },
                      },
                      abstractPrinciple: {
                        type: Type.STRING,
                        description: '1 concise sentence (max 20 words) on the underlying principle.',
                      },
                      examplesOrContext: {
                        type: Type.ARRAY,
                        description: '0 to 1 brief phrase (max 12 words) only if vital; otherwise empty.',
                        items: { type: Type.STRING },
                      },
                    },
                    required: ['id', 'title', 'summary', 'keyPoints', 'abstractPrinciple', 'examplesOrContext'],
                  },
                },
                glossary: {
                  type: Type.ARRAY,
                  description: '5 to 8 high-yield terms with concise definitions (max 14 words each).',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      term: { type: Type.STRING },
                      definition: { type: Type.STRING },
                      category: { type: Type.STRING },
                      sectionRef: { type: Type.STRING },
                    },
                    required: ['term', 'definition', 'category', 'sectionRef'],
                  },
                },
                frameworks: {
                  type: Type.ARRAY,
                  description: '1 to 3 key frameworks or models with brief explanations (max 18 words each).',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      expression: { type: Type.STRING },
                      explanation: { type: Type.STRING },
                    },
                    required: ['name', 'expression', 'explanation'],
                  },
                },
              },
              required: [
                'title',
                'subjectArea',
                'sdg4Relevance',
                'estimatedReadMinutes',
                'executiveSummary',
                'coreThesis',
                'sections',
                'glossary',
                'frameworks',
              ],
            },
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);

      const studyDocument: StudyDocument = {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        fileName: resolvedFileName,
        title: parsed.title,
        subjectArea: parsed.subjectArea,
        sdg4Relevance: parsed.sdg4Relevance,
        estimatedReadMinutes: Math.max(1, Number(parsed.estimatedReadMinutes) || 6),
        executiveSummary: parsed.executiveSummary,
        coreThesis: parsed.coreThesis,
        sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        glossary: Array.isArray(parsed.glossary) ? parsed.glossary : [],
        frameworks: Array.isArray(parsed.frameworks) ? parsed.frameworks : [],
        createdAt: new Date().toISOString(),
      };

      return res.json({ document: studyDocument });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  async function generateMcqBatch(
    ai: GoogleGenAI,
    studyDocument: StudyDocument,
    difficulty: DifficultyLevel,
    questionCount: number,
    focusSectionId?: string
  ): Promise<McqExamItem[]> {
    const contextJson = serializeStudyContext(studyDocument, focusSectionId);
    const difficultyDirective: Record<DifficultyLevel, { thinking: ThinkingLevel; rubric: string }> = {
      normal: {
        thinking: ThinkingLevel.LOW,
        rubric: `DIFFICULTY: NORMAL (Foundational Recall & Direct Comprehension)
- Test explicit definitions, primary concepts, and clearly stated mechanisms from the study notes.
- Questions should be clear, direct, and unambiguous with 1 clearly correct answer and 3 distinct distractors.`,
      },
      medium: {
        thinking: ThinkingLevel.MEDIUM,
        rubric: `DIFFICULTY: MEDIUM (Conceptual Application & Relational Reasoning)
- Do NOT ask simple verbatim recall questions.
- Test cause-and-effect chains, comparing two mechanisms, predicting outcomes in novel scenarios, and linking examples back to their underlying principles.
- Distractors should represent plausible surface-level misunderstandings.`,
      },
      hard: {
        thinking: ThinkingLevel.HIGH,
        rubric: `DIFFICULTY: HARD (Abstract Synthesis, First-Principles Reasoning & Transfer)
- Elevate every question to the ABSTRACT IDEAS underlying the topics.
- Require multi-step conceptual synthesis: evaluating hidden assumptions, resolving tensions between competing principles, transferring an abstract mechanism from the document to an unfamiliar structural context, or identifying subtle boundary conditions where a rule breaks down.
- All 4 options must be sophisticated, plausible, and roughly balanced in length/specificity so the learner cannot guess via test-taking heuristics.
- Clearly name the abstract concept tested in "abstractConcept" and explain both why the right answer holds and why each distractor fails in "distractorAnalysis".`,
      },
    };

    const configSpec = difficultyDirective[difficulty];
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Generate exactly ${questionCount} multiple-choice practice exam questions at the ${difficulty.toUpperCase()} difficulty level based on the following study notes.\n\nSTUDY NOTES CONTEXT:\n${contextJson}`,
        config: {
          thinkingConfig: { thinkingLevel: configSpec.thinking },
          systemInstruction: `You are an expert university examiner designing rigorous conceptual assessments aligned with SDG 4 Quality Education.
${configSpec.rubric}
Ensure each question has exactly 4 options (index 0 to 3) and a valid correctIndex (0, 1, 2, or 3). Vary correctIndex positions evenly across questions.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                topicTitle: { type: Type.STRING },
                abstractConcept: { type: Type.STRING },
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
                distractorAnalysis: { type: Type.STRING },
              },
              required: [
                'id',
                'topicTitle',
                'abstractConcept',
                'question',
                'options',
                'correctIndex',
                'explanation',
                'distractorAnalysis',
              ],
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '[]').trim());
    return (Array.isArray(parsed) ? parsed : []).slice(0, questionCount).map((q, idx) => ({
      id: `mcq_${Date.now()}_${idx + 1}`,
      type: 'mcq' as const,
      difficulty,
      topicTitle: q.topicTitle || studyDocument.title,
      abstractConcept: q.abstractConcept || 'Core Conceptual Principle',
      question: q.question,
      options: Array.isArray(q.options) ? q.options.slice(0, 4) : [],
      correctIndex: Math.min(3, Math.max(0, Number(q.correctIndex) || 0)),
      explanation: q.explanation,
      distractorAnalysis: q.distractorAnalysis,
    }));
  }

  async function generateIdentificationBatch(
    ai: GoogleGenAI,
    studyDocument: StudyDocument,
    difficulty: DifficultyLevel,
    itemCount: number,
    focusSectionId?: string
  ): Promise<IdentificationExamItem[]> {
    const contextJson = serializeStudyContext(studyDocument, focusSectionId);
    const difficultyGuide: Record<DifficultyLevel, string> = {
      normal:
        'NORMAL: Ask for a specific, well-defined term, framework, or named entity directly from its core definition or role in the text.',
      medium:
        'MEDIUM: Describe a mechanism, applied situation, or causal dynamic without naming the term, requiring the student to identify the exact concept or method responsible.',
      hard:
        'HARD: Present an abstract synthesis clue, theoretical contrast, or structural analogy that converges on one precise concept, principle, or model from the material.',
    };

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Generate exactly ${itemCount} identification exam items at the ${difficulty.toUpperCase()} level from the study notes below.\n\nSTUDY NOTES CONTEXT:\n${contextJson}`,
        config: {
          thinkingConfig: { thinkingLevel: difficulty === 'hard' ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM },
          systemInstruction: `You are creating an IDENTIFICATION EXAM where the student receives NO multiple-choice options and must type the exact specific answer asked for.
${difficultyGuide[difficulty]}
Rules:
- Each "expectedAnswer" MUST be a concise, canonical 1-to-5 word term, name, acronym, principle, or exact target (never a long sentence).
- Never leak the expectedAnswer (or obvious root words of it) inside the "prompt".
- Provide "acceptedAliases" (e.g., acronym vs full name, singular/plural, standard equivalent phrasing).
- Provide a subtle "hint" (category or contextual clue without giving away the word directly).
- Provide a clear "explanation" reinforcing why the answer fits the prompt.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                topicTitle: { type: Type.STRING },
                prompt: { type: Type.STRING },
                expectedAnswer: { type: Type.STRING },
                acceptedAliases: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                hint: { type: Type.STRING },
                explanation: { type: Type.STRING },
              },
              required: ['id', 'topicTitle', 'prompt', 'expectedAnswer', 'acceptedAliases', 'hint', 'explanation'],
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '[]').trim());
    return (Array.isArray(parsed) ? parsed : []).slice(0, itemCount).map((item, idx) => ({
      id: `idq_${Date.now()}_${idx + 1}`,
      type: 'identification' as const,
      difficulty,
      topicTitle: item.topicTitle || studyDocument.title,
      prompt: item.prompt,
      expectedAnswer: item.expectedAnswer,
      acceptedAliases: Array.isArray(item.acceptedAliases) ? item.acceptedAliases : [],
      hint: item.hint,
      explanation: item.explanation,
    }));
  }

  // 2. Unified Practice Exam Generator (Multiple Choice, Identification, or Mix of Both)
  app.post('/api/study/generate-exam', async (req: Request, res: Response) => {
    try {
      const { studyDocument, difficulty, format, count, focusSectionId } = req.body as {
        studyDocument?: StudyDocument;
        difficulty?: DifficultyLevel;
        format?: ExamFormat;
        count?: number;
        focusSectionId?: string;
      };

      if (!studyDocument || !Array.isArray(studyDocument.sections) || studyDocument.sections.length === 0) {
        return res.status(400).json({ error: 'Valid study notes are required to generate an exam.' });
      }
      if (!isValidDifficulty(difficulty)) {
        return res.status(400).json({ error: 'Difficulty must be normal, medium, or hard.' });
      }
      const resolvedFormat: ExamFormat =
        format === 'mcq' || format === 'identification' || format === 'mixed' ? format : 'mcq';

      const parsedCount = Math.floor(Number(count));
      if (!Number.isFinite(parsedCount) || parsedCount < 1 || parsedCount > 30) {
        return res.status(400).json({ error: 'Question count must be a whole number between 1 and 30.' });
      }

      const ai = getAiClient();
      let items: ExamItem[] = [];

      if (resolvedFormat === 'mcq') {
        items = await generateMcqBatch(ai, studyDocument, difficulty, parsedCount, focusSectionId);
      } else if (resolvedFormat === 'identification') {
        items = await generateIdentificationBatch(ai, studyDocument, difficulty, parsedCount, focusSectionId);
      } else {
        const mcqCount = Math.ceil(parsedCount / 2);
        const idCount = parsedCount - mcqCount;
        const [mcqItems, idItems] = await Promise.all([
          mcqCount > 0
            ? generateMcqBatch(ai, studyDocument, difficulty, mcqCount, focusSectionId)
            : Promise.resolve([]),
          idCount > 0
            ? generateIdentificationBatch(ai, studyDocument, difficulty, idCount, focusSectionId)
            : Promise.resolve([]),
        ]);

        const maxLen = Math.max(mcqItems.length, idItems.length);
        for (let i = 0; i < maxLen; i++) {
          if (i < mcqItems.length) items.push(mcqItems[i]);
          if (i < idItems.length) items.push(idItems[i]);
        }
      }

      return res.json({ items });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Verify Identification Answer (Deterministic + Smart AI Semantic Equivalence Check)
  app.post('/api/study/verify-identification', async (req: Request, res: Response) => {
    try {
      const { prompt, expectedAnswer, acceptedAliases, userAnswer } = req.body as {
        prompt?: string;
        expectedAnswer?: string;
        acceptedAliases?: string[];
        userAnswer?: string;
      };

      if (!expectedAnswer || typeof userAnswer !== 'string') {
        return res.status(400).json({ error: 'Expected answer and user answer are required.' });
      }

      const trimmedUser = userAnswer.trim();
      if (!trimmedUser) {
        return res.json({
          isCorrect: false,
          matchType: 'incorrect',
          feedback: 'No answer was entered.',
        });
      }

      if (trimmedUser.toLowerCase() === expectedAnswer.trim().toLowerCase()) {
        return res.json({
          isCorrect: true,
          matchType: 'exact',
          feedback: 'Exact match.',
        });
      }

      const normUser = normalizeAnswerText(trimmedUser);
      const candidates = [expectedAnswer, ...(Array.isArray(acceptedAliases) ? acceptedAliases : [])];
      if (candidates.some((c) => normalizeAnswerText(c) === normUser)) {
        return res.json({
          isCorrect: true,
          matchType: 'normalized',
          feedback: `Accepted equivalent answer for "${expectedAnswer}".`,
        });
      }

      // Fall back to Gemini semantic check for minor typos or equivalent exact terminology
      const ai = getAiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Prompt: ${prompt || ''}
Expected canonical answer: ${expectedAnswer}
Accepted aliases: ${candidates.join(', ')}
Student input: ${trimmedUser}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: `You are grading a strict Identification Exam answer.
Mark isCorrect = true ONLY if the student's input identifies the exact same specific concept, entity, or term (allowing minor spelling typos, singular/plural variations, or exact standard synonyms/abbreviations).
Mark isCorrect = false if the student's answer is vague, overly broad, names a related-but-different concept, or is factually wrong.
Give a concise 1-sentence feedback explanation.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isCorrect: { type: Type.BOOLEAN },
                feedback: { type: Type.STRING },
              },
              required: ['isCorrect', 'feedback'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json({
        isCorrect: Boolean(parsed.isCorrect),
        matchType: parsed.isCorrect ? 'semantic' : 'incorrect',
        feedback: parsed.feedback || (parsed.isCorrect ? 'Accepted equivalent.' : `Expected: ${expectedAnswer}`),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AJE Scholar server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
