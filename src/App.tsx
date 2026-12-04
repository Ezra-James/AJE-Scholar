import { useEffect, useState } from 'react';
import { FileUp, BookOpen, ArrowRight, Loader2 } from 'lucide-react';
import { TopBar, type ActiveView } from './components/TopBar';
import { UploadStage } from './components/UploadStage';
import { NotesView } from './components/NotesView';
import { PracticeExamView } from './components/PracticeExamView';
import type { StudyDocument, StudySessionAttempt } from './types/study';

const STORAGE_DOCS_KEY = 'lumina_scholar_docs_v1';
const STORAGE_ATTEMPTS_KEY = 'lumina_scholar_attempts_v1';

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

  const handleAnalyzeRequest = async (payload: {
    pdfBase64?: string;
    fileName?: string;
    useSampleSdg4?: boolean;
  }) => {
    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const res = await fetch('/api/study/analyze-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze PDF document.');
      }
      const doc = data.document as StudyDocument;
      setActiveDoc(doc);
      setRecentDocuments((prev) => [doc, ...prev.filter((d) => d.id !== doc.id)].slice(0, 8));
      setActiveView((current) => (current === 'upload' ? 'notes' : current));
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to process the document.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleUploadPdf = async (file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await handleAnalyzeRequest({
        pdfBase64: dataUrl,
        fileName: file.name,
      });
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Failed to read PDF file.');
    }
  };

  const handleLoadSampleSdg4 = async () => {
    await handleAnalyzeRequest({ useSampleSdg4: true });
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
            disabled={isAnalyzing}
            onClick={handleLoadSampleSdg4}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                <span>Preparing Sample Brief...</span>
              </>
            ) : (
              <>
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Load Sample SDG 4 Brief</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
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
              onGoToPractice={() => handleSelectView('practice')}
            />
          ) : (
            renderMissingDocumentState('Study Notes')
          ))}

        {activeView === 'practice' &&
          (activeDoc ? (
            <PracticeExamView
              key={activeDoc.id}
              document={activeDoc}
              onRecordAttempt={handleRecordAttempt}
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
