import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileText,
  ArrowRight,
  Search,
  Layers,
  Pencil,
  Check,
  X,
  RotateCcw,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  FlashcardItem,
  GlossaryTerm,
  StudyDocument,
  StudyNoteSection,
} from '../types/study';
import { exportStudyNotesToTwoColumnPdf } from '../utils/exportNotesPdf';
import { FlashcardsDeck } from './FlashcardsDeck';

interface NotesViewProps {
  document: StudyDocument;
  onUpdateDocument: (updatedDoc: StudyDocument) => void;
  onGoToPractice: () => void;
  targetSectionId?: string | null;
  onClearTargetSection?: () => void;
}

function buildOriginalSnapshot(doc: StudyDocument) {
  return (
    doc.original ?? {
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
    }
  );
}

export const NotesView: React.FC<NotesViewProps> = ({
  document,
  onUpdateDocument,
  onGoToPractice,
  targetSectionId,
  onClearTargetSection,
}) => {
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [studyMode, setStudyMode] = useState<'notes' | 'flashcards'>('notes');

  // Inline note editing state
  const [isEditing, setIsEditing] = useState(false);
  const [draftSummary, setDraftSummary] = useState(document.executiveSummary);
  const [draftThesis, setDraftThesis] = useState(document.coreThesis);
  const [draftSections, setDraftSections] = useState<StudyNoteSection[]>([]);
  const [draftGlossary, setDraftGlossary] = useState<GlossaryTerm[]>([]);

  useEffect(() => {
    if (!targetSectionId) return;
    setStudyMode('notes');
    setIsEditing(false);

    const timer = window.setTimeout(() => {
      const elementId =
        targetSectionId === '__overview__' ? 'overview' : `section-${targetSectionId}`;
      const targetEl =
        window.document.getElementById(elementId) ??
        window.document.getElementById('overview');
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      onClearTargetSection?.();
    }, 60);

    return () => window.clearTimeout(timer);
  }, [targetSectionId, onClearTargetSection]);

  const resolvedFlashcards = useMemo<FlashcardItem[]>(() => {
    if (Array.isArray(document.flashcards)) {
      return document.flashcards;
    }
    return document.glossary.map((g, idx) => ({
      id: `fc_${document.id}_${idx}`,
      front: g.term,
      back: g.definition,
      meta: [g.category, g.sectionRef].filter(Boolean).join(' · '),
    }));
  }, [document.flashcards, document.glossary, document.id]);

  const hasEditedNotes = useMemo(() => {
    if (!document.original) return false;
    return (
      document.executiveSummary !== document.original.executiveSummary ||
      document.coreThesis !== document.original.coreThesis ||
      JSON.stringify(document.sections) !== JSON.stringify(document.original.sections) ||
      JSON.stringify(document.glossary) !== JSON.stringify(document.original.glossary)
    );
  }, [document]);

  const filteredGlossary = useMemo(() => {
    const q = glossaryQuery.trim().toLowerCase();
    if (!q) return document.glossary;
    return document.glossary.filter(
      (item) =>
        item.term.toLowerCase().includes(q) ||
        item.definition.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [document.glossary, glossaryQuery]);

  const handleStartEdit = () => {
    setDraftSummary(document.executiveSummary);
    setDraftThesis(document.coreThesis);
    setDraftSections(
      document.sections.map((s) => ({
        ...s,
        keyPoints: [...s.keyPoints],
        examplesOrContext: [...s.examplesOrContext],
      }))
    );
    setDraftGlossary(document.glossary.map((g) => ({ ...g })));
    setStudyMode('notes');
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
  };

  const handleSaveEdit = () => {
    const cleanedSections = draftSections.map((sec, idx) => ({
      ...sec,
      title: sec.title.trim() || `Topic ${idx + 1}`,
      summary: sec.summary.trim(),
      abstractPrinciple: sec.abstractPrinciple.trim(),
      keyPoints: sec.keyPoints.map((p) => p.trim()).filter(Boolean),
      examplesOrContext: sec.examplesOrContext.map((ex) => ex.trim()).filter(Boolean),
    }));

    const cleanedGlossary = draftGlossary
      .map((g) => ({
        term: g.term.trim(),
        definition: g.definition.trim(),
        category: g.category.trim() || 'General',
        sectionRef: g.sectionRef.trim() || 'Notes',
      }))
      .filter((g) => g.term.length > 0 || g.definition.length > 0);

    const updatedDoc: StudyDocument = {
      ...document,
      original: buildOriginalSnapshot(document),
      executiveSummary: draftSummary.trim(),
      coreThesis: draftThesis.trim(),
      sections: cleanedSections,
      glossary: cleanedGlossary,
    };

    onUpdateDocument(updatedDoc);
    setIsEditing(false);
  };

  const handleResetToOriginal = () => {
    if (!document.original) return;
    const orig = document.original;
    const restoredDoc: StudyDocument = {
      ...document,
      title: orig.title,
      subjectArea: orig.subjectArea,
      sdg4Relevance: orig.sdg4Relevance,
      estimatedReadMinutes: orig.estimatedReadMinutes,
      executiveSummary: orig.executiveSummary,
      coreThesis: orig.coreThesis,
      sections: orig.sections.map((s) => ({
        ...s,
        keyPoints: [...s.keyPoints],
        examplesOrContext: [...s.examplesOrContext],
      })),
      glossary: orig.glossary.map((g) => ({ ...g })),
      frameworks: orig.frameworks.map((f) => ({ ...f })),
    };

    onUpdateDocument(restoredDoc);
    setDraftSummary(restoredDoc.executiveSummary);
    setDraftThesis(restoredDoc.coreThesis);
    setDraftSections(
      restoredDoc.sections.map((s) => ({
        ...s,
        keyPoints: [...s.keyPoints],
        examplesOrContext: [...s.examplesOrContext],
      }))
    );
    setDraftGlossary(restoredDoc.glossary.map((g) => ({ ...g })));
    setIsEditing(false);
  };

  const handleUpdateSectionField = (
    secIdx: number,
    field: 'title' | 'summary' | 'abstractPrinciple',
    value: string
  ) => {
    setDraftSections((prev) =>
      prev.map((sec, i) => (i === secIdx ? { ...sec, [field]: value } : sec))
    );
  };

  const handleUpdateKeyPoint = (secIdx: number, ptIdx: number, value: string) => {
    setDraftSections((prev) =>
      prev.map((sec, i) => {
        if (i !== secIdx) return sec;
        const nextPoints = [...sec.keyPoints];
        nextPoints[ptIdx] = value;
        return { ...sec, keyPoints: nextPoints };
      })
    );
  };

  const handleAddKeyPoint = (secIdx: number) => {
    setDraftSections((prev) =>
      prev.map((sec, i) =>
        i === secIdx ? { ...sec, keyPoints: [...sec.keyPoints, ''] } : sec
      )
    );
  };

  const handleDeleteKeyPoint = (secIdx: number, ptIdx: number) => {
    setDraftSections((prev) =>
      prev.map((sec, i) =>
        i === secIdx
          ? { ...sec, keyPoints: sec.keyPoints.filter((_, k) => k !== ptIdx) }
          : sec
      )
    );
  };

  const handleAddSection = () => {
    setDraftSections((prev) => [
      ...prev,
      {
        id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: `New Topic ${prev.length + 1}`,
        summary: '',
        keyPoints: [''],
        abstractPrinciple: '',
        examplesOrContext: [],
      },
    ]);
  };

  const handleDeleteSection = (secIdx: number) => {
    setDraftSections((prev) => prev.filter((_, i) => i !== secIdx));
  };

  const handleUpdateGlossaryItem = (
    idx: number,
    field: keyof GlossaryTerm,
    value: string
  ) => {
    setDraftGlossary((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleAddGlossaryItem = () => {
    setDraftGlossary((prev) => [
      ...prev,
      {
        term: '',
        definition: '',
        category: 'Key Concept',
        sectionRef: 'Notes',
      },
    ]);
  };

  const handleDeleteGlossaryItem = (idx: number) => {
    setDraftGlossary((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateFlashcards = (nextCards: FlashcardItem[]) => {
    onUpdateDocument({
      ...document,
      flashcards: nextCards,
    });
  };

  const handleDownloadMarkdown = () => {
    const lines: string[] = [
      `# ${document.title}`,
      ``,
      `Source: ${document.fileName} | Subject: ${document.subjectArea} | Est. Study Time: ${document.estimatedReadMinutes} min`,
      ``,
      `## Executive Summary`,
      document.executiveSummary,
      ``,
      `## Core Thesis`,
      document.coreThesis,
      ``,
      `## Topic Notes`,
    ];

    document.sections.forEach((sec, idx) => {
      lines.push(`### ${idx + 1}. ${sec.title}`);
      lines.push(sec.summary);
      lines.push(``);
      lines.push(`**Key Takeaways:**`);
      sec.keyPoints.forEach((pt) => lines.push(`- ${pt}`));
      lines.push(``);
      lines.push(`**Abstract Principle:** ${sec.abstractPrinciple}`);
      if (sec.examplesOrContext.length > 0) {
        lines.push(``);
        lines.push(`**Applied Context:**`);
        sec.examplesOrContext.forEach((ex) => lines.push(`- ${ex}`));
      }
      lines.push(``);
    });

    if (document.frameworks.length > 0) {
      lines.push(`## Core Frameworks & Formulations`);
      document.frameworks.forEach((fw) => {
        lines.push(`- **${fw.name}** (\`${fw.expression}\`): ${fw.explanation}`);
      });
      lines.push(``);
    }

    if (document.glossary.length > 0) {
      lines.push(`## Essential Terminology`);
      document.glossary.forEach((g) => {
        lines.push(`- **${g.term}** (${g.category}): ${g.definition}`);
      });
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = `${document.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-notes.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const outlineSections = isEditing ? draftSections : document.sections;
  const displayedGlossaryCount = isEditing ? draftGlossary.length : document.glossary.length;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-8 lg:py-10 space-y-8">
      {/* Document Title Header */}
      <div className="pb-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-medium text-slate-500">
            {document.fileName} · {document.subjectArea} · {document.estimatedReadMinutes} min study ·{' '}
            <span className="tabular-nums">{outlineSections.length}</span> sections
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 leading-tight text-balance">
            {document.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!isEditing && (
            <div
              role="group"
              aria-label="Study Notes view mode"
              className="inline-flex p-1 bg-slate-100 rounded-lg"
            >
              <button
                type="button"
                onClick={() => setStudyMode('notes')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  studyMode === 'notes'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Notes
              </button>
              <button
                type="button"
                onClick={() => setStudyMode('flashcards')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  studyMode === 'flashcards'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Flashcards ({resolvedFlashcards.length})</span>
              </button>
            </div>
          )}

          {studyMode === 'notes' && !isEditing && (
            <>
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-4 h-4 shrink-0 text-[#0F4C81]" aria-hidden="true" />
                <span>Edit</span>
              </button>
              {hasEditedNotes && document.original && (
                <button
                  type="button"
                  onClick={handleResetToOriginal}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Reset to original</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => exportStudyNotesToTwoColumnPdf(document)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-4 h-4 shrink-0 text-[#C5192D]" aria-hidden="true" />
                <span>Export PDF (2-Column)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Export .md</span>
              </button>
              <button
                type="button"
                onClick={onGoToPractice}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Practice Exam</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </>
          )}

          {studyMode === 'notes' && isEditing && (
            <>
              {document.original && (
                <button
                  type="button"
                  onClick={handleResetToOriginal}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Reset to original</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Save</span>
              </button>
            </>
          )}

          {studyMode === 'flashcards' && (
            <>
              <button
                type="button"
                onClick={onGoToPractice}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Practice Exam</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      {studyMode === 'flashcards' ? (
        <FlashcardsDeck
          cards={resolvedFlashcards}
          glossary={document.glossary}
          documentId={document.id}
          documentTitle={document.title}
          onChangeCards={handleUpdateFlashcards}
          onBackToNotes={() => setStudyMode('notes')}
        />
      ) : (
        <div className="flex flex-col lg:flex-row gap-10 items-start">
          {/* Left Outline Sidebar */}
          <aside className="w-full lg:w-68 shrink-0 lg:sticky lg:top-24 space-y-6">
            <div className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-500 tracking-wide">
                Document Outline
              </h2>
              <nav aria-label="Study notes outline" className="space-y-1">
                <a
                  href="#overview"
                  className="block py-1.5 text-sm text-slate-700 hover:text-[#C5192D] transition-colors"
                >
                  00. Executive Summary
                </a>
                {outlineSections.map((sec, idx) => (
                  <a
                    key={sec.id}
                    href={`#section-${sec.id}`}
                    className="block py-1.5 text-sm text-slate-600 hover:text-slate-950 transition-colors truncate"
                  >
                    <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {sec.title || `Topic ${idx + 1}`}
                  </a>
                ))}
                {document.frameworks.length > 0 && (
                  <a
                    href="#frameworks"
                    className="block py-1.5 text-sm text-slate-600 hover:text-slate-950 transition-colors"
                  >
                    Core Frameworks
                  </a>
                )}
                {(displayedGlossaryCount > 0 || isEditing) && (
                  <a
                    href="#glossary"
                    className="block py-1.5 text-sm text-slate-600 hover:text-slate-950 transition-colors"
                  >
                    Essential Terminology ({displayedGlossaryCount})
                  </a>
                )}
              </nav>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-2">
              {isEditing ? (
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="w-full px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors text-center cursor-pointer"
                >
                  Save Note Changes
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToPractice}
                  className="w-full px-4 py-2.5 text-xs font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors text-center cursor-pointer"
                >
                  Open Practice Exam →
                </button>
              )}
            </div>
          </aside>

          {/* Main Notes Canvas */}
          <main className="flex-1 min-w-0 space-y-10">
            {/* Executive Summary & Core Thesis */}
            <section
              id="overview"
              className="p-6 sm:p-8 rounded-xl bg-white border border-slate-200 space-y-6"
            >
              <div className="space-y-2">
                <h2 className="font-display text-xl font-semibold text-slate-950">
                  Executive Summary
                </h2>
                {isEditing ? (
                  <textarea
                    rows={3}
                    value={draftSummary}
                    onChange={(e) => setDraftSummary(e.target.value)}
                    aria-label="Executive Summary"
                    className="w-full px-3.5 py-2.5 text-[15px] bg-white border border-slate-300 rounded-lg text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                  />
                ) : (
                  <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed max-w-[72ch]">
                    {document.executiveSummary}
                  </p>
                )}
              </div>

              <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-xs font-semibold text-slate-500">Core Thesis</p>
                {isEditing ? (
                  <textarea
                    rows={2}
                    value={draftThesis}
                    onChange={(e) => setDraftThesis(e.target.value)}
                    aria-label="Core Thesis"
                    className="w-full px-3.5 py-2 text-[15px] font-medium bg-white border border-slate-300 rounded-lg text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                  />
                ) : (
                  <p className="text-[15px] font-medium text-slate-900 leading-relaxed max-w-[70ch]">
                    {document.coreThesis}
                  </p>
                )}
              </div>
            </section>

            {/* Topic Sections */}
            <section className="space-y-6">
              {isEditing ? (
                <>
                  {draftSections.map((sec, idx) => (
                    <article
                      key={sec.id}
                      id={`section-${sec.id}`}
                      className="p-6 sm:p-8 rounded-xl bg-white border border-slate-300 space-y-5 scroll-mt-24"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <p className="font-mono text-xs font-medium text-[#C5192D] tabular-nums">
                          Topic {String(idx + 1).padStart(2, '0')}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleDeleteSection(idx)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#C5192D] hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete Section</span>
                        </button>
                      </div>

                      <div className="space-y-4">
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-600">
                            Section Title
                          </label>
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) =>
                              handleUpdateSectionField(idx, 'title', e.target.value)
                            }
                            className="w-full px-3.5 py-2 text-lg font-display font-semibold bg-white border border-slate-300 rounded-lg text-slate-950 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-600">
                            Section Summary
                          </label>
                          <textarea
                            rows={2}
                            value={sec.summary}
                            onChange={(e) =>
                              handleUpdateSectionField(idx, 'summary', e.target.value)
                            }
                            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                          />
                        </div>

                        <div className="p-4 rounded-lg bg-sky-50/50 border border-sky-200/80 space-y-1.5">
                          <label className="block text-xs font-semibold text-[#0F4C81]">
                            Underlying Abstract Principle
                          </label>
                          <textarea
                            rows={2}
                            value={sec.abstractPrinciple}
                            onChange={(e) =>
                              handleUpdateSectionField(idx, 'abstractPrinciple', e.target.value)
                            }
                            className="w-full px-3 py-2 text-sm bg-white border border-sky-200 rounded-lg text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                          />
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-slate-100">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-semibold text-slate-500">Key Takeaways</h4>
                            <button
                              type="button"
                              onClick={() => handleAddKeyPoint(idx)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C81] hover:text-[#0284C7] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Add Key Point</span>
                            </button>
                          </div>

                          <div className="space-y-2">
                            {sec.keyPoints.map((pt, pIdx) => (
                              <div key={pIdx} className="flex items-center gap-2">
                                <span className="font-mono text-xs text-slate-400 w-5 text-right tabular-nums shrink-0">
                                  {pIdx + 1}.
                                </span>
                                <input
                                  type="text"
                                  value={pt}
                                  onChange={(e) =>
                                    handleUpdateKeyPoint(idx, pIdx, e.target.value)
                                  }
                                  placeholder="Enter key takeaway..."
                                  className="flex-1 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                                />
                                <button
                                  type="button"
                                  aria-label={`Delete key point ${pIdx + 1}`}
                                  onClick={() => handleDeleteKeyPoint(idx, pIdx)}
                                  className="p-1.5 text-slate-400 hover:text-[#C5192D] rounded cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>
                            ))}
                            {sec.keyPoints.length === 0 && (
                              <p className="text-xs text-slate-400">
                                No key points yet. Click "Add Key Point" to add one.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}

                  <button
                    type="button"
                    onClick={handleAddSection}
                    className="w-full py-3 px-4 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#0F4C81] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add Topic Section</span>
                  </button>
                </>
              ) : (
                document.sections.map((sec, idx) => (
                  <article
                    key={sec.id}
                    id={`section-${sec.id}`}
                    className="p-6 sm:p-8 rounded-xl bg-white border border-slate-200 space-y-6 scroll-mt-24"
                  >
                    <div className="space-y-2">
                      <p className="font-mono text-xs font-medium text-[#C5192D] tabular-nums">
                        Topic {String(idx + 1).padStart(2, '0')}
                      </p>
                      <h3 className="font-display text-xl sm:text-2xl font-semibold text-slate-950">
                        {sec.title}
                      </h3>
                      <p className="text-[15px] text-slate-700 leading-relaxed max-w-[72ch]">
                        {sec.summary}
                      </p>
                    </div>

                    {/* Abstract Principle Highlight */}
                    <div className="p-5 rounded-lg bg-sky-50/60 border border-sky-200/80 space-y-1.5">
                      <p className="text-xs font-semibold text-[#0F4C81]">
                        Underlying Abstract Principle
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed max-w-[70ch]">
                        {sec.abstractPrinciple}
                      </p>
                    </div>

                    <div
                      className={`grid grid-cols-1 ${
                        sec.examplesOrContext.length > 0 ? 'md:grid-cols-2' : ''
                      } gap-6 pt-2 border-t border-slate-100`}
                    >
                      <div className="space-y-2.5">
                        <h4 className="text-xs font-semibold text-slate-500">Key Takeaways</h4>
                        <ul className="space-y-2 text-sm text-slate-700 leading-relaxed">
                          {sec.keyPoints.map((pt, pIdx) => (
                            <li key={pIdx} className="flex items-start gap-2.5">
                              <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                                {pIdx + 1}.
                              </span>
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {sec.examplesOrContext.length > 0 && (
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-semibold text-slate-500">
                            Applied Context &amp; Evidence
                          </h4>
                          <ul className="space-y-2 text-sm text-slate-600 leading-relaxed">
                            {sec.examplesOrContext.map((ex, eIdx) => (
                              <li key={eIdx} className="flex items-start gap-2">
                                <span aria-hidden="true" className="text-slate-400">
                                  —
                                </span>
                                <span>{ex}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </article>
                ))
              )}
            </section>

            {/* Frameworks & Models */}
            {document.frameworks.length > 0 && (
              <section id="frameworks" className="space-y-4 scroll-mt-24">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-display text-xl font-semibold text-slate-950">
                    Core Frameworks &amp; Models
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {document.frameworks.length} models
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {document.frameworks.map((fw, idx) => (
                    <div
                      key={idx}
                      className="p-5 rounded-xl bg-white border border-slate-200 space-y-2.5"
                    >
                      <h3 className="text-sm font-semibold text-slate-900">{fw.name}</h3>
                      <p className="font-mono text-xs bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-slate-800 overflow-x-auto">
                        {fw.expression}
                      </p>
                      <p className="text-sm text-slate-600 leading-relaxed">{fw.explanation}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Essential Terminology Table */}
            {(document.glossary.length > 0 || isEditing) && (
              <section id="glossary" className="space-y-4 scroll-mt-24">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-slate-950">
                      Essential Terminology
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {isEditing
                        ? `${draftGlossary.length} glossary terms`
                        : `Showing ${filteredGlossary.length} of ${document.glossary.length} key terms`}
                    </p>
                  </div>

                  {isEditing ? (
                    <button
                      type="button"
                      onClick={handleAddGlossaryItem}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Glossary Term</span>
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                      <div className="relative flex-1 sm:w-64">
                        <Search
                          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={glossaryQuery}
                          onChange={(e) => setGlossaryQuery(e.target.value)}
                          placeholder="Filter terminology..."
                          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setStudyMode('flashcards');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#C5192D]" aria-hidden="true" />
                        <span>Study Flashcards</span>
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-3">
                    {draftGlossary.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl border border-slate-300 bg-white space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
                          <input
                            type="text"
                            value={item.term}
                            onChange={(e) =>
                              handleUpdateGlossaryItem(idx, 'term', e.target.value)
                            }
                            placeholder="Term..."
                            aria-label={`Glossary term ${idx + 1}`}
                            className="flex-1 w-full px-3 py-1.5 text-sm font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                          />
                          <div className="flex items-center gap-2 w-full sm:w-auto">
                            <input
                              type="text"
                              value={item.category}
                              onChange={(e) =>
                                handleUpdateGlossaryItem(idx, 'category', e.target.value)
                              }
                              placeholder="Category"
                              aria-label={`Glossary category ${idx + 1}`}
                              className="flex-1 sm:w-32 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                            />
                            <input
                              type="text"
                              value={item.sectionRef}
                              onChange={(e) =>
                                handleUpdateGlossaryItem(idx, 'sectionRef', e.target.value)
                              }
                              placeholder="Section"
                              aria-label={`Glossary section ${idx + 1}`}
                              className="flex-1 sm:w-28 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                            />
                            <button
                              type="button"
                              aria-label={`Delete glossary term ${idx + 1}`}
                              onClick={() => handleDeleteGlossaryItem(idx)}
                              className="p-1.5 text-slate-400 hover:text-[#C5192D] rounded cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={item.definition}
                          onChange={(e) =>
                            handleUpdateGlossaryItem(idx, 'definition', e.target.value)
                          }
                          placeholder="Definition..."
                          aria-label={`Glossary definition ${idx + 1}`}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                        />
                      </div>
                    ))}
                    {draftGlossary.length === 0 && (
                      <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-white text-center text-xs text-slate-500">
                        No glossary terms yet. Click "Add Glossary Term" above to create one.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4 w-1/4">Term</th>
                          <th className="py-3 px-4 w-1/2">Definition</th>
                          <th className="py-3 px-4 w-1/4">Category · Section</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {filteredGlossary.map((item, idx) => (
                          <tr key={idx} className="align-top">
                            <td className="py-3.5 px-4 font-semibold text-slate-900">
                              {item.term}
                            </td>
                            <td className="py-3.5 px-4 text-slate-700 leading-relaxed">
                              {item.definition}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-500">
                              {item.category} · {item.sectionRef}
                            </td>
                          </tr>
                        ))}
                        {filteredGlossary.length === 0 && (
                          <tr>
                            <td colSpan={3} className="py-8 px-4 text-center text-sm text-slate-500">
                              No glossary terms match "{glossaryQuery}".
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      )}
    </div>
  );
};
