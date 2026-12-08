import React, { useRef, useState } from 'react';
import { FileUp, BookOpen, ArrowRight, Trash2, AlertCircle, Loader2 } from 'lucide-react';
import type { StudyDocument } from '../types/study';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '../constants/upload';

interface UploadStageProps {
  isAnalyzing: boolean;
  cooldownSeconds?: number;
  errorMessage: string | null;
  recentDocuments: StudyDocument[];
  onUploadPdf: (file: File) => void;
  onLoadSampleSdg4: () => void;
  onOpenRecentDocument: (doc: StudyDocument) => void;
  onDeleteRecentDocument: (docId: string) => void;
}

export const UploadStage: React.FC<UploadStageProps> = ({
  isAnalyzing,
  cooldownSeconds = 0,
  errorMessage,
  recentDocuments,
  onUploadPdf,
  onLoadSampleSdg4,
  onOpenRecentDocument,
  onDeleteRecentDocument,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const isLocked = isAnalyzing || cooldownSeconds > 0;

  const handleSelectedFile = (file: File | undefined | null) => {
    setLocalError(null);
    if (!file || isLocked) return;

    const isPdfType = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfType) {
      setLocalError('Please choose a valid .pdf document.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setLocalError(`This PDF is too large for the hosted version (max ${MAX_UPLOAD_MB} MB)`);
      return;
    }
    onUploadPdf(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isLocked) return;
    handleSelectedFile(e.dataTransfer.files?.[0]);
  };

  const rawDisplayedError = localError || errorMessage;
  const displayedError =
    cooldownSeconds > 0
      ? `${rawDisplayedError || 'Rate limit reached.'} Try again in ${cooldownSeconds}s.`
      : rawDisplayedError;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-10 lg:py-14 space-y-14">
      {/* Split Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-medium text-slate-500 tracking-wide">
              AJE Scholar · SDG 4
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-slate-950 leading-[1.14] tracking-tight text-balance">
              Turn any PDF into ready-made notes and abstract-level exams.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-[65ch]">
              Submit lecture slides, textbooks, or policy briefs to generate structured study notes
              automatically—then test deep comprehension across Normal, Medium, and Hard tiers with
              multiple-choice, identification, or mixed practice exams.
            </p>
          </div>

          {/* Interactive PDF Upload Zone */}
          <div className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isLocked) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative rounded-xl border transition-colors p-6 sm:p-8 bg-white ${
                isDragging
                  ? 'border-[#0284C7] bg-sky-50/50'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                disabled={isLocked}
                onChange={(e) => {
                  handleSelectedFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              {isAnalyzing ? (
                <div className="py-6 flex flex-col items-center text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-[#C5192D] animate-spin" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-slate-900">
                      Reading document and building your study workspace
                    </p>
                    <p className="text-sm text-slate-500">
                      Extracting structured sections, underlying abstract principles, and identification glossary terms.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5 text-slate-900 font-semibold text-base">
                      <FileUp className="w-5 h-5 text-[#C5192D] shrink-0" aria-hidden="true" />
                      <span>Drop a PDF file here, or browse from your device</span>
                    </div>
                    <p className="text-sm text-slate-500">
                      Supports lecture notes, research papers, and study guides up to {MAX_UPLOAD_MB} MB.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900"
                  >
                    {cooldownSeconds > 0 ? `Wait ${cooldownSeconds}s` : 'Choose PDF File'}
                  </button>
                </div>
              )}
            </div>

            {displayedError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#C5192D]" aria-hidden="true" />
                <span>{displayedError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <button
                type="button"
                disabled={isLocked}
                onClick={onLoadSampleSdg4}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F4C81] hover:text-[#0284C7] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {cooldownSeconds > 0
                    ? `Try the Sample SDG 4 Policy Brief (wait ${cooldownSeconds}s)`
                    : 'Try the Sample SDG 4 Quality Education Policy Brief'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
              <span className="text-xs text-slate-500 tabular-nums">
                Notes · Practice Exams
              </span>
            </div>
          </div>
        </div>

        {/* Right Editorial Image */}
        <div className="lg:col-span-5">
          <div className="relative h-full min-h-[280px] lg:min-h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/hero_study_atelier_1796199421587.jpg"
                alt="Architectural oak study desk with open notebooks, printed academic papers, and natural window daylight"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full lg:h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 text-center space-y-2">
                <BookOpen className="w-10 h-10 text-slate-500" aria-hidden="true" />
                <p className="font-display text-lg font-semibold text-slate-800">
                  AJE Scholar Atelier
                </p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/80 via-black/45 to-transparent text-white">
              <p className="text-xs font-medium text-slate-200">
                SDG 4 · Equitable &amp; Inclusive Knowledge
              </p>
              <p className="font-display text-base font-semibold mt-0.5">
                From raw course PDFs to active conceptual recall
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Capability Strip */}
      <section className="border-t border-slate-200 pt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        <div className="space-y-2">
          <p className="font-mono text-xs font-semibold text-[#C5192D] tabular-nums">01</p>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Ready-Made Study Notes
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Distills dense PDFs into structured topic outlines, underlying abstract principles, key
            frameworks, and searchable terminology.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs font-semibold text-[#C5192D] tabular-nums">02</p>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Normal, Medium &amp; Hard
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Calibrate exam difficulty from foundational definitions to relational mechanisms and
            unfamiliar scenario transfer.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs font-semibold text-[#C5192D] tabular-nums">03</p>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Abstract Idea Synthesis
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Hard-tier questions probe hidden assumptions, competing principles, and structural
            implications rather than rote wording.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs font-semibold text-[#C5192D] tabular-nums">04</p>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Exact Identification Mode
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Practice pure active recall with zero multiple-choice hints—type the exact term, name,
            or concept requested.
          </p>
        </div>
      </section>

      {/* Recent Library if any */}
      {recentDocuments.length > 0 && (
        <section className="border-t border-slate-200 pt-10 space-y-5">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Recent Study Documents
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {recentDocuments.length} saved locally
            </span>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
            {recentDocuments.map((doc) => (
              <div
                key={doc.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-semibold text-slate-900 truncate">{doc.title}</h3>
                  <p className="text-xs text-slate-500 truncate">
                    {doc.fileName} · {doc.subjectArea} · {doc.sections.length} topics ·{' '}
                    {doc.glossary.length} terms
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenRecentDocument(doc)}
                    className="px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Open Notes
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${doc.title}`}
                    onClick={() => onDeleteRecentDocument(doc.id)}
                    className="p-2 text-slate-400 hover:text-[#C5192D] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
