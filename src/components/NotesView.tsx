import React, { useMemo, useState } from 'react';
import { Download, FileText, ArrowRight, Search } from 'lucide-react';
import type { StudyDocument } from '../types/study';
import { exportStudyNotesToTwoColumnPdf } from '../utils/exportNotesPdf';

interface NotesViewProps {
  document: StudyDocument;
  onGoToPractice: () => void;
}

export const NotesView: React.FC<NotesViewProps> = ({
  document,
  onGoToPractice,
}) => {
  const [glossaryQuery, setGlossaryQuery] = useState('');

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

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-8 lg:py-10 space-y-8">
      {/* Document Title Header */}
      <div className="pb-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-medium text-slate-500">
            {document.fileName} · {document.subjectArea} · {document.estimatedReadMinutes} min study ·{' '}
            <span className="tabular-nums">{document.sections.length}</span> sections
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 leading-tight text-balance">
            {document.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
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
        </div>
      </div>

      {/* Two-Zone Reading Layout */}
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
              {document.sections.map((sec, idx) => (
                <a
                  key={sec.id}
                  href={`#section-${sec.id}`}
                  className="block py-1.5 text-sm text-slate-600 hover:text-slate-950 transition-colors truncate"
                >
                  <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  {sec.title}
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
              {document.glossary.length > 0 && (
                <a
                  href="#glossary"
                  className="block py-1.5 text-sm text-slate-600 hover:text-slate-950 transition-colors"
                >
                  Essential Terminology ({document.glossary.length})
                </a>
              )}
            </nav>
          </div>

          <div className="pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onGoToPractice}
              className="w-full px-4 py-2.5 text-xs font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors text-center cursor-pointer"
            >
              Open Practice Exam →
            </button>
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
              <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed max-w-[72ch]">
                {document.executiveSummary}
              </p>
            </div>

            <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">Core Thesis</p>
              <p className="text-[15px] font-medium text-slate-900 leading-relaxed max-w-[70ch]">
                {document.coreThesis}
              </p>
            </div>
          </section>

          {/* Topic Sections */}
          <section className="space-y-6">
            {document.sections.map((sec, idx) => (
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

                {/* Abstract Principle Highlight (no thick left border!) */}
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
            ))}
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
          {document.glossary.length > 0 && (
            <section id="glossary" className="space-y-4 scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-950">
                    Essential Terminology
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Showing {filteredGlossary.length} of {document.glossary.length} key terms
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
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
              </div>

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
                        <td className="py-3.5 px-4 font-semibold text-slate-900">{item.term}</td>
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
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
