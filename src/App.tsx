import { useEffect, useState } from 'react';
import { FileUp, BookOpen, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import { TopBar, type ActiveView } from './components/TopBar';
import { UploadStage } from './components/UploadStage';
import { NotesView } from './components/NotesView';
import { PracticeExamView } from './components/PracticeExamView';
import type { StudyDocument, StudySessionAttempt } from './types/study';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from './constants/upload';
import {
  computeFileSha256,
  FetchHttpError,
  safeParseJsonResponse,
} from './utils/pdfClient';

const STORAGE_DOCS_KEY = 'aje_scholar_docs_v1';
const STORAGE_ATTEMPTS_KEY = 'aje_scholar_attempts_v1';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read PDF file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read PDF file.'));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [recentDocuments, setRecentDocuments] = useState<StudyDocument[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_DOCS_KEY);
      return raw ? (JSON.parse(raw) as StudyDocument[]) : [];
    } catch {
      return [];
    }
  });

  const [attempts, setAttempts] = useState<StudySessionAttempt[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_ATTEMPTS_KEY);
      return raw ? (JSON.parse(raw) as StudySessionAttempt[]) : [];
    } catch {
      return [];
    }
  });

  const [activeDoc, setActiveDoc] = useState<StudyDocument | null>(() => recentDocuments[0] ?? null);
  const [activeView, setActiveView] = useState<ActiveView>(() =>
    recentDocuments.length > 0 ? 'notes' : 'upload'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [targetSectionId, setTargetSectionId] = useState<string | null>(null);

  const startCooldown = (seconds: number) => {
    const clean = Math.max(1, Math.ceil(seconds));
    setCooldownSeconds((prev) => Math.max(prev, clean));
  };

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DOCS_KEY, JSON.stringify(recentDocuments.slice(0, 8)));
    } catch {
      // Ignore storage quota issues gracefully
    }
  }, [recentDocuments]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ATTEMPTS_KEY, JSON.stringify(attempts.slice(0, 30)));
    } catch {
      // Ignore storage quota issues gracefully
    }
  }, [attempts]);

  const postAnalyzePayload = async (payload: {
    pdfBase64?: string;
    fileName?: string;
    useSampleSdg4?: boolean;
  }): Promise<StudyDocument> => {
    const res = await fetch('/api/study/analyze-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await safeParseJsonResponse<{ document: StudyDocument }>(
      res,
      'Failed to analyze PDF document.'
    );
    return data.document;
  };

  const ensureOriginalSnapshot = (doc: StudyDocument): StudyDocument => {
    if (doc.original) return doc;
    return {
      ...doc,
      original: {
        title: doc.title,
        subjectArea: doc.subjectArea,
        sdg4Relevance: doc.sdg4Relevance,
        estimatedReadMinutes: doc.estimatedReadMinutes,
        executiveSummary: doc.executiveSummary,
        coreThesis: doc.coreThesis,
        sections: doc.sections.map((s) => ({
          ...s,
          keyPoints: [...s.keyPoints],
          examplesOrContext: [...s.examplesOrContext],
        })),
        glossary: doc.glossary.map((g) => ({ ...g })),
        frameworks: doc.frameworks.map((f) => ({ ...f })),
      },
    };
  };

  const applyAnalyzedDocument = (doc: StudyDocument) => {
    const normalized = ensureOriginalSnapshot(doc);
    setActiveDoc(normalized);
    setRecentDocuments((prev) =>
      [normalized, ...prev.filter((d) => d.id !== normalized.id)].slice(0, 8)
    );
    setActiveView((current) => (current === 'upload' ? 'notes' : current));
  };

  const handleUpdateDocument = (updatedDoc: StudyDocument) => {
    setActiveDoc(updatedDoc);
    setRecentDocuments((prev) =>
      prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
    );
  };

  const handleUploadPdf = async (file: File) => {
    if (isAnalyzing || cooldownSeconds > 0) return;
    setAnalysisError(null);

    if (file.size > MAX_UPLOAD_BYTES) {
      setAnalysisError(`This PDF is too large for the hosted version (max ${MAX_UPLOAD_MB} MB)`);
      return;
    }

    setIsAnalyzing(true);
    try {
      const fileHash = await computeFileSha256(file);
      const existingDoc = recentDocuments.find((doc) => doc.fileHash === fileHash);
      if (existingDoc) {
        applyAnalyzedDocument(existingDoc);
        setActiveView('notes');
        return;
      }

      const dataUrl = await readFileAsDataUrl(file);
      const doc = await postAnalyzePayload({
        pdfBase64: dataUrl,
        fileName: file.name,
      });
      applyAnalyzedDocument({ ...doc, fileHash });
    } catch (err) {
      if (err instanceof FetchHttpError && err.status === 429) {
        startCooldown(err.retryAfterSeconds ?? 15);
      }
      setAnalysisError(err instanceof Error ? err.message : 'Unable to process the document.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleLoadSampleSdg4 = async () => {
    if (isAnalyzing || cooldownSeconds > 0) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      const doc = await postAnalyzePayload({ useSampleSdg4: true });
      applyAnalyzedDocument(doc);
    } catch (err) {
      if (err instanceof FetchHttpError && err.status === 429) {
        startCooldown(err.retryAfterSeconds ?? 15);
      }
      setAnalysisError(err instanceof Error ? err.message : 'Unable to load sample brief.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDeleteRecent = (docId: string) => {
    setRecentDocuments((prev) => prev.filter((d) => d.id !== docId));
    if (activeDoc?.id === docId) {
      setActiveDoc(null);
      setActiveView('upload');
    }
  };

  const handleRecordAttempt = (attempt: StudySessionAttempt) => {
    setAttempts((prev) => [attempt, ...prev].slice(0, 30));
  };

  const handleSelectView = (view: ActiveView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenStudySection = (sectionId?: string) => {
    setTargetSectionId(sectionId || '__overview__');
    setActiveView('notes');
  };

  const renderMissingDocumentState = (targetLabel: string) => (
    <div className="max-w-[760px] mx-auto px-4 sm:px-8 py-14">
      <div className="p-8 rounded-xl bg-white border border-slate-200 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500">{targetLabel}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 text-balance">
            Submit a PDF first to unlock {targetLabel.toLowerCase()}.
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Upload your own PDF document on the Documents page, or load the sample SDG 4 study
            brief right now to generate notes and start practicing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => handleSelectView('upload')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Go to PDF Upload</span>
          </button>

          <button
            type="button"
            disabled={isAnalyzing || cooldownSeconds > 0}
            onClick={handleLoadSampleSdg4}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                <span>Preparing Sample Brief...</span>
              </>
            ) : (
              <>
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {cooldownSeconds > 0
                    ? `Load Sample SDG 4 Brief (${cooldownSeconds}s)`
                    : 'Load Sample SDG 4 Brief'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </>
            )}
          </button>
        </div>

        {(analysisError || cooldownSeconds > 0) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#C5192D]" aria-hidden="true" />
            <span>
              {cooldownSeconds > 0
                ? `${analysisError || 'Rate limit reached.'} Try again in ${cooldownSeconds}s.`
                : analysisError}
            </span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <TopBar
        activeView={activeView}
        hasDocument={Boolean(activeDoc)}
        onSelectView={handleSelectView}
        onRequestUpload={() => handleSelectView('upload')}
      />

      <div className="flex-1">
        {activeView === 'upload' && (
          <UploadStage
            isAnalyzing={isAnalyzing}
            cooldownSeconds={cooldownSeconds}
            errorMessage={analysisError}
            recentDocuments={recentDocuments}
            onUploadPdf={handleUploadPdf}
            onLoadSampleSdg4={handleLoadSampleSdg4}
            onOpenRecentDocument={(doc) => {
              setActiveDoc(doc);
              setActiveView('notes');
            }}
            onDeleteRecentDocument={handleDeleteRecent}
          />
        )}

        {activeView === 'notes' &&
          (activeDoc ? (
            <NotesView
              key={activeDoc.id}
              document={activeDoc}
              onUpdateDocument={handleUpdateDocument}
              onGoToPractice={() => handleSelectView('practice')}
              targetSectionId={targetSectionId}
              onClearTargetSection={() => setTargetSectionId(null)}
            />
          ) : (
            renderMissingDocumentState('Study Notes')
          ))}

        {activeView === 'practice' &&
          (activeDoc ? (
            <PracticeExamView
              key={activeDoc.id}
              document={activeDoc}
              cooldownSeconds={cooldownSeconds}
              onStartCooldown={startCooldown}
              onRecordAttempt={handleRecordAttempt}
              onOpenStudySection={handleOpenStudySection}
            />
          ) : (
            renderMissingDocumentState('Practice Exam')
          ))}
      </div>

      <footer className="border-t border-slate-200 bg-white py-6 px-4 sm:px-8">
        <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>AJE Scholar · SDG 4</p>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => handleSelectView('upload')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Documents
            </button>
            <button
              type="button"
              onClick={() => handleSelectView('notes')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Study Notes
            </button>
            <button
              type="button"
              onClick={() => handleSelectView('practice')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Practice Exam
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
