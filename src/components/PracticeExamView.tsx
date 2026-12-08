import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  Loader2,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  HelpCircle,
  BookOpen,
} from 'lucide-react';
import type {
  DifficultyLevel,
  ExamFormat,
  ExamItem,
  IdentificationCheckResult,
  StudyDocument,
  StudySessionAttempt,
  TopicPerformanceStat,
} from '../types/study';
import { FetchHttpError, safeParseJsonResponse } from '../utils/pdfClient';
import {
  getSectionStatKey,
  getTopicFallbackStatKey,
  getWeakTopicsForDocument,
  loadDocumentTopicStats,
  matchSectionForTopic,
  recordExamTopicStats,
} from '../utils/topicStats';

const WEAK_TOPICS_SCOPE = '__weak__';

interface PracticeExamViewProps {
  document: StudyDocument;
  cooldownSeconds?: number;
  onStartCooldown?: (seconds: number) => void;
  onRecordAttempt: (attempt: StudySessionAttempt) => void;
  onOpenStudySection?: (sectionId?: string) => void;
}

interface GradedIdentificationEntry {
  userAnswer: string;
  usedHint: boolean;
  result: IdentificationCheckResult;
}

const FORMAT_META: Record<ExamFormat, { label: string; desc: string }> = {
  mcq: {
    label: 'Multiple Choice',
    desc: '4-option conceptual questions testing comprehension and distractor discrimination.',
  },
  identification: {
    label: 'Identification',
    desc: 'Pure active recall with no choices—type the exact term, name, or principle asked for.',
  },
  mixed: {
    label: 'Both',
    desc: 'Alternates between multiple-choice questions and exact-answer identification prompts.',
  },
};

const DIFFICULTY_META: Record<
  DifficultyLevel,
  { label: string; summary: string; abstractDepth: string }
> = {
  normal: {
    label: 'Normal',
    summary: 'Foundational Recall',
    abstractDepth:
      'Tests explicit facts, primary definitions, and clearly stated concepts directly from the PDF.',
  },
  medium: {
    label: 'Medium',
    summary: 'Applied Reasoning',
    abstractDepth:
      'Tests cause-and-effect relationships, mechanism comparisons, and applying concepts to concrete scenarios.',
  },
  hard: {
    label: 'Hard',
    summary: 'Abstract Synthesis',
    abstractDepth:
      'Probes underlying abstract principles, hidden assumptions, boundary conditions, and cross-topic transfer.',
  },
};

export const PracticeExamView: React.FC<PracticeExamViewProps> = ({
  document,
  cooldownSeconds = 0,
  onStartCooldown,
  onRecordAttempt,
  onOpenStudySection,
}) => {
  const [format, setFormat] = useState<ExamFormat>('mcq');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [questionCountInput, setQuestionCountInput] = useState<string>('5');
  const [focusSectionId, setFocusSectionId] = useState<string>('');
  const [immediateFeedback, setImmediateFeedback] = useState<boolean>(true);
  const [docTopicStats, setDocTopicStats] = useState<Record<string, TopicPerformanceStat>>(() =>
    loadDocumentTopicStats(document.id)
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmittingEnd, setIsSubmittingEnd] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [items, setItems] = useState<ExamItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  // MCQ answers keyed by item.id
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, number>>({});

  // Identification draft text, hint visibility, and verified results keyed by item.id
  const [idInputs, setIdInputs] = useState<Record<string, string>>({});
  const [idHintsOpen, setIdHintsOpen] = useState<Record<string, boolean>>({});
  const [idGraded, setIdGraded] = useState<Record<string, GradedIdentificationEntry>>({});
  const [isCheckingId, setIsCheckingId] = useState(false);

  const [isSubmitted, setIsSubmitted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    setDocTopicStats(loadDocumentTopicStats(document.id));
  }, [document.id]);

  const weakTopics = useMemo(
    () => getWeakTopicsForDocument(document, docTopicStats),
    [document, docTopicStats]
  );

  useEffect(() => {
    if (focusSectionId === WEAK_TOPICS_SCOPE && weakTopics.length === 0) {
      setFocusSectionId('');
    }
  }, [focusSectionId, weakTopics.length]);

  const isExamActive = items.length > 0 && !isSubmitted;
  const currentItem = items[currentIndex];

  useEffect(() => {
    if (!isExamActive) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isExamActive]);

  const parsedCount = Math.floor(Number(questionCountInput));
  const isCountValid = Number.isFinite(parsedCount) && parsedCount >= 1 && parsedCount <= 30;

  const resetExamState = () => {
    setItems([]);
    setMcqAnswers({});
    setIdInputs({});
    setIdHintsOpen({});
    setIdGraded({});
    setCurrentIndex(0);
    setIsSubmitted(false);
    setElapsedSeconds(0);
    setError(null);
  };

  const handleGenerate = async (overrideDifficulty?: DifficultyLevel, customItems?: ExamItem[]) => {
    const targetDiff = overrideDifficulty ?? difficulty;
    if (overrideDifficulty) {
      setDifficulty(overrideDifficulty);
    }

    if (customItems && customItems.length > 0) {
      resetExamState();
      setItems(customItems);
      return;
    }

    if (isGenerating || cooldownSeconds > 0) {
      return;
    }

    if (!isCountValid) {
      setError('Please enter a question count between 1 and 30.');
      return;
    }

    const isWeakFocus = focusSectionId === WEAK_TOPICS_SCOPE;
    if (isWeakFocus && weakTopics.length === 0) {
      setError('No weak topics under 60% are recorded yet. Complete an exam first or select All Topics.');
      return;
    }

    const requestStudyDocument: StudyDocument = isWeakFocus
      ? { ...document, sections: weakTopics.map((w) => w.section) }
      : document;
    const requestFocusSectionId = !isWeakFocus && focusSectionId ? focusSectionId : undefined;

    setIsGenerating(true);
    resetExamState();

    try {
      const res = await fetch('/api/study/generate-exam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studyDocument: requestStudyDocument,
          difficulty: targetDiff,
          format,
          count: parsedCount,
          focusSectionId: requestFocusSectionId,
        }),
      });
      const data = await safeParseJsonResponse<{ items?: ExamItem[] }>(
        res,
        'Could not generate practice exam.'
      );
      if (!Array.isArray(data.items) || data.items.length === 0) {
        throw new Error('No exam questions were returned. Please try again.');
      }
      setItems(data.items);
    } catch (err) {
      if (err instanceof FetchHttpError && err.status === 429) {
        onStartCooldown?.(err.retryAfterSeconds ?? 15);
      }
      setError(err instanceof Error ? err.message : 'Failed to generate exam.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectMcqOption = (optionIndex: number) => {
    if (!currentItem || currentItem.type !== 'mcq') return;
    if (immediateFeedback && mcqAnswers[currentItem.id] !== undefined) {
      return;
    }
    setMcqAnswers((prev) => ({ ...prev, [currentItem.id]: optionIndex }));
  };

  const verifySingleIdentification = async (
    item: Extract<ExamItem, { type: 'identification' }>,
    answerText: string,
    usedHint: boolean
  ): Promise<GradedIdentificationEntry> => {
    const res = await fetch('/api/study/verify-identification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: item.prompt,
        expectedAnswer: item.expectedAnswer,
        acceptedAliases: item.acceptedAliases,
        userAnswer: answerText,
      }),
    });
    const result = await safeParseJsonResponse<IdentificationCheckResult>(
      res,
      'Failed to grade identification answer.'
    );
    return { userAnswer: answerText, usedHint, result };
  };

  const handleCheckCurrentIdentification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !currentItem ||
      currentItem.type !== 'identification' ||
      idGraded[currentItem.id] ||
      isCheckingId ||
      isSubmittingEnd ||
      cooldownSeconds > 0
    ) {
      return;
    }
    const trimmed = (idInputs[currentItem.id] ?? '').trim();
    if (!trimmed) {
      setError('Please type your answer before checking.');
      return;
    }

    setError(null);
    setIsCheckingId(true);
    try {
      const gradedEntry = await verifySingleIdentification(
        currentItem,
        trimmed,
        Boolean(idHintsOpen[currentItem.id])
      );
      setIdGraded((prev) => ({ ...prev, [currentItem.id]: gradedEntry }));
    } catch (err) {
      if (err instanceof FetchHttpError && err.status === 429) {
        onStartCooldown?.(err.retryAfterSeconds ?? 15);
      }
      setError(err instanceof Error ? err.message : 'Could not verify your answer.');
    } finally {
      setIsCheckingId(false);
    }
  };

  const handleFinishExam = async () => {
    if (isSubmittingEnd || isCheckingId) return;
    setError(null);
    const ungradedIdItems = items.filter(
      (item): item is Extract<ExamItem, { type: 'identification' }> =>
        item.type === 'identification' && !idGraded[item.id]
    );
    if (ungradedIdItems.length > 0 && cooldownSeconds > 0) {
      return;
    }

    const updatedIdGraded = { ...idGraded };

    if (ungradedIdItems.length > 0) {
      setIsSubmittingEnd(true);
      try {
        for (const item of ungradedIdItems) {
          const rawText = (idInputs[item.id] ?? '').trim();
          if (!rawText) {
            updatedIdGraded[item.id] = {
              userAnswer: '',
              usedHint: Boolean(idHintsOpen[item.id]),
              result: {
                isCorrect: false,
                matchType: 'incorrect',
                feedback: 'No answer was entered.',
              },
            };
          } else {
            const entry = await verifySingleIdentification(
              item,
              rawText,
              Boolean(idHintsOpen[item.id])
            );
            updatedIdGraded[item.id] = entry;
          }
        }
        setIdGraded(updatedIdGraded);
      } catch (err) {
        setIdGraded(updatedIdGraded);
        if (err instanceof FetchHttpError && err.status === 429) {
          onStartCooldown?.(err.retryAfterSeconds ?? 15);
        }
        setError(err instanceof Error ? err.message : 'Could not verify identification answers.');
        setIsSubmittingEnd(false);
        return;
      }
      setIsSubmittingEnd(false);
    }

    const outcomes = items.map((item) => ({
      item,
      isCorrect:
        item.type === 'mcq'
          ? mcqAnswers[item.id] === item.correctIndex
          : Boolean(updatedIdGraded[item.id]?.result.isCorrect),
    }));
    const score = outcomes.filter((o) => o.isCorrect).length;

    const fallbackSectionId =
      focusSectionId && focusSectionId !== WEAK_TOPICS_SCOPE ? focusSectionId : undefined;
    const updatedStats = recordExamTopicStats(document, outcomes, fallbackSectionId);
    setDocTopicStats(updatedStats);

    setIsSubmitted(true);
    onRecordAttempt({
      id: `att_${Date.now()}`,
      documentId: document.id,
      documentTitle: document.title,
      mode: format,
      difficulty,
      score,
      total: items.length,
      timestamp: new Date().toISOString(),
    });
  };

  const handleNextOrFinish = () => {
    setError(null);
    if (currentIndex < items.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      void handleFinishExam();
    }
  };

  // Keyboard shortcuts (1-4 for MCQ options only)
  useEffect(() => {
    if (!isExamActive || !currentItem || currentItem.type !== 'mcq') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        if (idx < currentItem.options.length) {
          handleSelectMcqOption(idx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const formatDuration = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const displayedError =
    cooldownSeconds > 0
      ? `${error || 'Rate limit reached.'} Try again in ${cooldownSeconds}s.`
      : error;

  // Configuration Deck
  if (items.length === 0) {
    return (
      <div className="max-w-[1000px] mx-auto px-4 sm:px-8 py-10 space-y-8">
        <div className="space-y-2 border-b border-slate-200 pb-6">
          <p className="text-xs font-medium text-slate-500">
            Practice Exam · {document.title}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 text-balance">
            Choose your exam format, difficulty, and question count.
          </h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-[65ch]">
            Practice with multiple-choice questions, exact-answer identification prompts, or a mix
            of both—calibrated across Normal, Medium, and Hard conceptual tiers.
          </p>
        </div>

        <div className="p-6 sm:p-8 rounded-xl bg-white border border-slate-200 space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Exam Format Dropdown */}
            <div className="space-y-2">
              <label htmlFor="question-format-select" className="block text-sm font-semibold text-slate-900">
                Question Format
              </label>
              <select
                id="question-format-select"
                value={format}
                onChange={(e) => setFormat(e.target.value as ExamFormat)}
                className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              >
                <option value="mcq">Multiple Choice</option>
                <option value="identification">Identification</option>
                <option value="mixed">Both</option>
              </select>
              <p className="text-xs text-slate-600 leading-relaxed">
                {FORMAT_META[format].desc}
              </p>
            </div>

            {/* Difficulty Tier Dropdown */}
            <div className="space-y-2">
              <label htmlFor="difficulty-tier-select" className="block text-sm font-semibold text-slate-900">
                Difficulty Tier
              </label>
              <select
                id="difficulty-tier-select"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              >
                <option value="normal">Normal — Foundational Recall</option>
                <option value="medium">Medium — Applied Reasoning</option>
                <option value="hard">Hard — Abstract Synthesis</option>
              </select>
              <p className="text-xs text-slate-600 leading-relaxed">
                {DIFFICULTY_META[difficulty].abstractDepth}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2 border-t border-slate-100">
            {/* Custom Question Count Input Box */}
            <div className="space-y-2">
              <label htmlFor="question-count-input" className="block text-xs font-semibold text-slate-600">
                Number of Questions (1–30)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="question-count-input"
                  type="number"
                  min={1}
                  max={30}
                  step={1}
                  value={questionCountInput}
                  onChange={(e) => setQuestionCountInput(e.target.value)}
                  className="w-28 px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                />
                <span className="text-xs text-slate-500">questions</span>
              </div>
            </div>

            {/* Topic Focus */}
            <div className="space-y-2">
              <label htmlFor="practice-topic-select" className="block text-xs font-semibold text-slate-600">
                Topic Scope
              </label>
              <select
                id="practice-topic-select"
                value={focusSectionId}
                onChange={(e) => setFocusSectionId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              >
                <option value="">All Topics ({document.sections.length})</option>
                <option value={WEAK_TOPICS_SCOPE} disabled={weakTopics.length === 0}>
                  Focus on my weak topics ({weakTopics.length} under 60%)
                </option>
                {document.sections.map((sec, idx) => (
                  <option key={sec.id} value={sec.id}>
                    {idx + 1}. {sec.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Feedback Mode */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-600">Feedback Timing</span>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setImmediateFeedback(true)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    immediateFeedback
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Per Question
                </button>
                <button
                  type="button"
                  onClick={() => setImmediateFeedback(false)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    !immediateFeedback
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  End Review
                </button>
              </div>
            </div>
          </div>

          {/* Weak Topics Focus Toggle */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <label
              htmlFor="focus-weak-topics-checkbox"
              className={`inline-flex items-center gap-2.5 text-sm font-medium ${
                weakTopics.length === 0
                  ? 'text-slate-400 cursor-not-allowed'
                  : 'text-slate-900 cursor-pointer'
              }`}
            >
              <input
                id="focus-weak-topics-checkbox"
                type="checkbox"
                checked={focusSectionId === WEAK_TOPICS_SCOPE && weakTopics.length > 0}
                disabled={weakTopics.length === 0}
                onChange={(e) =>
                  setFocusSectionId(e.target.checked ? WEAK_TOPICS_SCOPE : '')
                }
                className="w-4 h-4 rounded border-slate-300 text-[#C5192D] focus:ring-[#0284C7] disabled:opacity-50"
              />
              <span>Focus on my weak topics</span>
              <span className="text-xs font-normal text-slate-500">
                · Targets topics under 60% accuracy
              </span>
            </label>

            {weakTopics.length > 0 ? (
              <p className="text-xs text-slate-600 leading-relaxed pl-6.5">
                Under 60% right now:{' '}
                <span className="text-slate-800 font-medium">
                  {weakTopics
                    .map(
                      (w) =>
                        `${w.section.title} (${w.right}/${w.right + w.wrong} · ${w.accuracyPct}%)`
                    )
                    .join(' · ')}
                </span>
              </p>
            ) : (
              <p className="text-xs text-slate-500 pl-6.5">
                No weak topics under 60% recorded yet for this document. Topic scores save
                automatically after each completed exam.
              </p>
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

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <p className="text-xs text-slate-500 tabular-nums">
              {FORMAT_META[format].label} · {DIFFICULTY_META[difficulty].label} tier ·{' '}
              {focusSectionId === WEAK_TOPICS_SCOPE
                ? `Weak topics (${weakTopics.length})`
                : focusSectionId
                ? '1 focused topic'
                : `All topics (${document.sections.length})`}{' '}
              · {isCountValid ? `${parsedCount} questions` : 'Enter 1–30 questions'}
            </p>
            <button
              type="button"
              disabled={isGenerating || cooldownSeconds > 0}
              onClick={() => handleGenerate()}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Generating Exam...</span>
                </>
              ) : cooldownSeconds > 0 ? (
                <span>Wait {cooldownSeconds}s</span>
              ) : (
                <>
                  <span>Generate Practice Exam</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Results Summary View
  if (isSubmitted) {
    const score = items.reduce((sum, item) => {
      if (item.type === 'mcq') {
        return sum + (mcqAnswers[item.id] === item.correctIndex ? 1 : 0);
      }
      return sum + (idGraded[item.id]?.result.isCorrect ? 1 : 0);
    }, 0);
    const ratio = items.length > 0 ? score / items.length : 0;
    const pct = Math.round(ratio * 100);
    const isGoUp = ratio >= 0.8;
    const isGoDown = ratio < 0.4;

    const nextTier: DifficultyLevel | null =
      difficulty === 'normal' ? 'medium' : difficulty === 'medium' ? 'hard' : null;
    const prevTier: DifficultyLevel | null =
      difficulty === 'hard' ? 'medium' : difficulty === 'medium' ? 'normal' : null;

    const missedItems = items.filter((item) =>
      item.type === 'mcq'
        ? mcqAnswers[item.id] !== item.correctIndex
        : !idGraded[item.id]?.result.isCorrect
    );

    const fallbackSectionId =
      focusSectionId && focusSectionId !== WEAK_TOPICS_SCOPE ? focusSectionId : undefined;

    const missedTopicsMap = new Map<
      string,
      {
        key: string;
        sectionId?: string;
        sectionNumber?: number;
        title: string;
        missedCount: number;
        savedRight?: number;
        savedWrong?: number;
      }
    >();

    for (const item of missedItems) {
      const matchedSection = matchSectionForTopic(
        item.topicTitle,
        document.sections,
        fallbackSectionId
      );
      const key = matchedSection
        ? getSectionStatKey(matchedSection.id)
        : getTopicFallbackStatKey(item.topicTitle);
      const existing = missedTopicsMap.get(key);
      if (existing) {
        existing.missedCount += 1;
      } else {
        const stat = docTopicStats[key];
        const secIndex = matchedSection
          ? document.sections.findIndex((s) => s.id === matchedSection.id)
          : -1;
        missedTopicsMap.set(key, {
          key,
          sectionId: matchedSection?.id,
          sectionNumber: secIndex >= 0 ? secIndex + 1 : undefined,
          title: matchedSection?.title ?? item.topicTitle,
          missedCount: 1,
          savedRight: stat?.right,
          savedWrong: stat?.wrong,
        });
      }
    }
    const missedTopicsList = Array.from(missedTopicsMap.values());

    return (
      <div className="max-w-[1000px] mx-auto px-4 sm:px-8 py-10 space-y-8">
        <div className="p-6 sm:p-8 rounded-xl bg-white border border-slate-200 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">
                Practice Exam Complete · {FORMAT_META[format].label} ·{' '}
                {DIFFICULTY_META[difficulty].label} Tier · {formatDuration(elapsedSeconds)}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
                Score: <span className="tabular-nums">{score}</span> /{' '}
                <span className="tabular-nums">{items.length}</span> ({pct}%)
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={resetExamState}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>New Configuration</span>
              </button>
              {missedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleGenerate(undefined, missedItems)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Retry {missedItems.length} Missed</span>
                </button>
              )}
              {isGoDown ? (
                prevTier ? (
                  <button
                    type="button"
                    disabled={isGenerating || cooldownSeconds > 0}
                    onClick={() => handleGenerate(prevTier)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <TrendingDown className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {cooldownSeconds > 0
                        ? `Wait ${cooldownSeconds}s`
                        : `Go down to ${DIFFICULTY_META[prevTier].label}`}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenStudySection?.(missedTopicsList[0]?.sectionId)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    <span>Review Study Notes</span>
                  </button>
                )
              ) : (
                nextTier && (
                  <button
                    type="button"
                    disabled={isGenerating || cooldownSeconds > 0}
                    onClick={() => handleGenerate(nextTier)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <TrendingUp className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {cooldownSeconds > 0
                        ? `Wait ${cooldownSeconds}s`
                        : isGoUp
                        ? `Go up to ${DIFFICULTY_META[nextTier].label}`
                        : `Escalate to ${DIFFICULTY_META[nextTier].label}`}
                    </span>
                  </button>
                )
              )}
            </div>
          </div>

          {/* Tier Recommendation Callout */}
          <div
            className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isGoUp
                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                : isGoDown
                ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {isGoUp ? (
                <TrendingUp className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : isGoDown ? (
                <TrendingDown className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#0F4C81]" aria-hidden="true" />
              )}
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">
                  {isGoUp
                    ? nextTier
                      ? `Recommended: Go up a tier to ${DIFFICULTY_META[nextTier].label}`
                      : `Strong mastery at ${DIFFICULTY_META[difficulty].label} tier`
                    : isGoDown
                    ? prevTier
                      ? `Recommended: Go down a tier to ${DIFFICULTY_META[prevTier].label}`
                      : 'Recommended: Review Study Notes before retrying Normal tier'
                    : `Recommended: Stay at ${DIFFICULTY_META[difficulty].label} tier`}
                </p>
                <p className="text-xs opacity-85">
                  {isGoUp
                    ? nextTier
                      ? `You scored ${pct}% (80% or higher), showing strong command of ${DIFFICULTY_META[difficulty].label} concepts.`
                      : `You scored ${pct}% (80% or higher) at the highest difficulty tier.`
                    : isGoDown
                    ? prevTier
                      ? `You scored ${pct}% (under 40%). Stepping down to ${DIFFICULTY_META[prevTier].label} will help rebuild core foundations.`
                      : `You scored ${pct}% (under 40%). Revisit the missed sections in Study Notes, then try again.`
                    : `You scored ${pct}%. Aim for 80% or higher to move up a tier, or review any missed topics below.`}
                </p>
              </div>
            </div>
          </div>

          {/* Missed Topics with Study Notes Links */}
          {missedTopicsList.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-display text-base font-semibold text-slate-950">
                  Topics Missed ({missedTopicsList.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Jump directly to the section in Study Notes to review
                </span>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50/40">
                {missedTopicsList.map((entry) => {
                  const totalSaved = (entry.savedRight ?? 0) + (entry.savedWrong ?? 0);
                  const savedPct =
                    totalSaved > 0
                      ? Math.round(((entry.savedRight ?? 0) / totalSaved) * 100)
                      : null;

                  return (
                    <div
                      key={entry.key}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {entry.sectionNumber !== undefined && (
                            <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                              {String(entry.sectionNumber).padStart(2, '0')}
                            </span>
                          )}
                          {entry.title}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {entry.missedCount} missed in this exam
                          {savedPct !== null &&
                            ` · Overall accuracy: ${entry.savedRight}/${totalSaved} (${savedPct}%)`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenStudySection?.(entry.sectionId)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C81] hover:text-[#0284C7] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Open in Study Notes</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-5">
            {items.map((item, idx) => {
              if (item.type === 'mcq') {
                const userChoice = mcqAnswers[item.id];
                const isCorrect = userChoice === item.correctIndex;
                return (
                  <div
                    key={item.id}
                    className="p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Question {String(idx + 1).padStart(2, '0')} · Multiple Choice ·{' '}
                        {item.topicTitle} · Concept: {item.abstractConcept}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          isCorrect ? 'text-emerald-700' : 'text-[#C5192D]'
                        }`}
                      >
                        {isCorrect ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            <span>Correct</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4" aria-hidden="true" />
                            <span>Incorrect</span>
                          </>
                        )}
                      </span>
                    </div>

                    <p className="text-base font-semibold text-slate-900 leading-snug">
                      {item.question}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                      <div className="p-3 rounded-lg bg-white border border-slate-200">
                        <span className="block text-xs text-slate-500">Your Answer</span>
                        <span className="font-medium text-slate-900">
                          {userChoice !== undefined ? item.options[userChoice] : 'Not answered'}
                        </span>
                      </div>
                      <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200">
                        <span className="block text-xs text-emerald-700">Correct Answer</span>
                        <span className="font-medium text-slate-900">
                          {item.options[item.correctIndex]}
                        </span>
                      </div>
                    </div>

                    <div className="text-sm text-slate-700 space-y-1.5 pt-1">
                      <p>
                        <span className="font-semibold text-slate-900">Rationale: </span>
                        {item.explanation}
                      </p>
                      <p className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-700">Why distractors fail: </span>
                        {item.distractorAnalysis}
                      </p>
                    </div>
                  </div>
                );
              }

              // Identification item in results
              const entry = idGraded[item.id];
              const isOk = entry?.result.isCorrect;
              return (
                <div
                  key={item.id}
                  className="p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      Question {String(idx + 1).padStart(2, '0')} · Identification · {item.topicTitle}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        isOk ? 'text-emerald-700' : 'text-[#C5192D]'
                      }`}
                    >
                      {isOk ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>Accepted</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          <span>Missed</span>
                        </>
                      )}
                    </span>
                  </div>

                  <p className="text-base font-semibold text-slate-900 leading-snug">
                    {item.prompt}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                    <div className="p-3 rounded-lg bg-white border border-slate-200">
                      <span className="block text-xs text-slate-500">Your Input</span>
                      <span className="font-medium text-slate-900">
                        {entry?.userAnswer || 'Not answered'}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200">
                      <span className="block text-xs text-emerald-700">Expected Answer</span>
                      <span className="font-semibold text-slate-900">{item.expectedAnswer}</span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700">{item.explanation}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Active Exam Runner
  const answeredCount = items.reduce((cnt, item) => {
    if (item.type === 'mcq') {
      return cnt + (mcqAnswers[item.id] !== undefined ? 1 : 0);
    }
    const hasVal = immediateFeedback
      ? Boolean(idGraded[item.id])
      : Boolean((idInputs[item.id] ?? '').trim());
    return cnt + (hasVal ? 1 : 0);
  }, 0);

  const isCurrentAnswered =
    currentItem.type === 'mcq'
      ? mcqAnswers[currentItem.id] !== undefined
      : immediateFeedback
      ? Boolean(idGraded[currentItem.id])
      : Boolean((idInputs[currentItem.id] ?? '').trim());

  return (
    <div className="max-w-[900px] mx-auto px-4 sm:px-8 py-10 space-y-6">
      {/* Progress & Meta Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-slate-500">
            {DIFFICULTY_META[difficulty].label} Tier ·{' '}
            {currentItem.type === 'mcq' ? 'Multiple Choice' : 'Identification'} ·{' '}
            {currentItem.topicTitle}
          </p>
          <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
            Question {String(currentIndex + 1).padStart(2, '0')} /{' '}
            {String(items.length).padStart(2, '0')}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {formatDuration(elapsedSeconds)}
          </span>
          <button
            type="button"
            onClick={resetExamState}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            Exit Exam
          </button>
        </div>
      </div>

      {/* Hairline Progress Track */}
      <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
        <div
          className="h-full bg-[#C5192D] transition-[width] duration-200"
          style={{ width: `${((currentIndex + 1) / items.length) * 100}%` }}
        />
      </div>

      {/* Question Card */}
      <div className="p-6 sm:p-8 rounded-xl bg-white border border-slate-200 space-y-6">
        {currentItem.type === 'mcq' ? (
          <>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-950 leading-snug">
              {currentItem.question}
            </h2>

            <div className="space-y-3">
              {currentItem.options.map((opt, idx) => {
                const letter = String.fromCharCode(65 + idx);
                const selectedOption = mcqAnswers[currentItem.id];
                const isSelected = selectedOption === idx;
                const isCorrectOption = idx === currentItem.correctIndex;
                const showInlineFeedback = immediateFeedback && selectedOption !== undefined;

                let optionClasses =
                  'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50';
                let statusLabel: string | null = null;

                if (showInlineFeedback) {
                  if (isCorrectOption) {
                    optionClasses = 'border-emerald-500 bg-emerald-50/70 text-slate-950';
                    statusLabel = 'Correct Answer';
                  } else if (isSelected) {
                    optionClasses = 'border-[#C5192D] bg-red-50/60 text-slate-950';
                    statusLabel = 'Your Selection';
                  } else {
                    optionClasses = 'border-slate-200 bg-slate-50/50 text-slate-500';
                  }
                } else if (isSelected) {
                  optionClasses = 'border-[#0284C7] bg-sky-50/60 text-slate-950';
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={showInlineFeedback}
                    onClick={() => handleSelectMcqOption(idx)}
                    className={`w-full min-h-[48px] px-4 py-3.5 rounded-xl border text-left flex items-start justify-between gap-4 transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] ${optionClasses}`}
                  >
                    <div className="flex items-start gap-3.5">
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 mt-0.5 shrink-0">
                        {letter}
                      </span>
                      <span className="text-[15px] leading-relaxed">{opt}</span>
                    </div>
                    {statusLabel && (
                      <span
                        className={`text-xs font-semibold whitespace-nowrap shrink-0 mt-0.5 ${
                          isCorrectOption ? 'text-emerald-700' : 'text-[#C5192D]'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {immediateFeedback && mcqAnswers[currentItem.id] !== undefined && (
              <div
                className={`p-5 rounded-lg border space-y-2 ${
                  mcqAnswers[currentItem.id] === currentItem.correctIndex
                    ? 'bg-emerald-50/50 border-emerald-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-4">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                      mcqAnswers[currentItem.id] === currentItem.correctIndex
                        ? 'text-emerald-700'
                        : 'text-[#C5192D]'
                    }`}
                  >
                    {mcqAnswers[currentItem.id] === currentItem.correctIndex ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Correct</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4" aria-hidden="true" />
                        <span>Incorrect</span>
                      </>
                    )}
                  </span>
                  <span className="text-xs text-slate-500">
                    Abstract Concept: {currentItem.abstractConcept}
                  </span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{currentItem.explanation}</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold">Distractor Analysis: </span>
                  {currentItem.distractorAnalysis}
                </p>
              </div>
            )}
          </>
        ) : (
          /* Identification Item Inside Unified Exam */
          <>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500">
                Identification · Type the specific answer asked for
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-950 leading-snug">
                {currentItem.prompt}
              </h2>
            </div>

            {(() => {
              const currentGraded = idGraded[currentItem.id];
              const currentInput = idInputs[currentItem.id] ?? '';
              const showHint = Boolean(idHintsOpen[currentItem.id]);
              const wordCount = currentItem.expectedAnswer.trim().split(/\s+/).length;
              const firstChar = currentItem.expectedAnswer.trim().charAt(0).toUpperCase();

              return (
                <>
                  <form onSubmit={handleCheckCurrentIdentification} className="space-y-4">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={currentInput}
                        disabled={Boolean(currentGraded) || isCheckingId}
                        onChange={(e) =>
                          setIdInputs((prev) => ({ ...prev, [currentItem.id]: e.target.value }))
                        }
                        placeholder="Type exact term, concept, or name..."
                        className="flex-1 min-h-[48px] px-4 py-3 text-base bg-white border border-slate-300 rounded-xl text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284C7] disabled:bg-slate-50 disabled:text-slate-700"
                      />
                      {immediateFeedback && !currentGraded && (
                        <button
                          type="submit"
                          disabled={
                            isCheckingId ||
                            isSubmittingEnd ||
                            cooldownSeconds > 0 ||
                            !currentInput.trim()
                          }
                          className="min-h-[48px] px-6 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {isCheckingId
                            ? 'Verifying...'
                            : cooldownSeconds > 0
                            ? `Wait ${cooldownSeconds}s`
                            : 'Check Answer'}
                        </button>
                      )}
                    </div>

                    {!currentGraded && (
                      <div className="flex items-center justify-between gap-4">
                        <button
                          type="button"
                          onClick={() =>
                            setIdHintsOpen((prev) => ({
                              ...prev,
                              [currentItem.id]: !prev[currentItem.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F4C81] hover:text-[#0284C7] cursor-pointer"
                        >
                          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{showHint ? 'Hide Hint' : 'Need a Hint?'}</span>
                        </button>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          {wordCount} {wordCount === 1 ? 'word' : 'words'}
                        </span>
                      </div>
                    )}

                    {showHint && !currentGraded && (
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700">
                        <span className="font-semibold text-slate-900">Hint: </span>
                        {currentItem.hint} (Starts with{' '}
                        <span className="font-mono font-semibold">{firstChar}</span>, {wordCount}{' '}
                        {wordCount === 1 ? 'word' : 'words'})
                      </div>
                    )}
                  </form>

                  {currentGraded && (
                    <div
                      className={`p-5 rounded-xl border space-y-2.5 ${
                        currentGraded.result.isCorrect
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-red-50/40 border-red-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                            currentGraded.result.isCorrect ? 'text-emerald-700' : 'text-[#C5192D]'
                          }`}
                        >
                          {currentGraded.result.isCorrect ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                              <span>
                                {currentGraded.result.matchType === 'exact'
                                  ? 'Exact Match'
                                  : 'Accepted Equivalent'}
                              </span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-4 h-4" aria-hidden="true" />
                              <span>Incorrect</span>
                            </>
                          )}
                        </span>

                        <span className="text-xs font-medium text-slate-600">
                          Expected Answer:{' '}
                          <strong className="text-slate-950">{currentItem.expectedAnswer}</strong>
                        </span>
                      </div>

                      <p className="text-sm text-slate-800">{currentGraded.result.feedback}</p>
                      <p className="text-xs text-slate-600 leading-relaxed pt-1 border-t border-slate-200/70">
                        {currentItem.explanation}
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
          </>
        )}

        {displayedError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#C5192D]" aria-hidden="true" />
            <span>{displayedError}</span>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Previous
          </button>

          <div className="flex items-center gap-3">
            {!immediateFeedback && answeredCount === items.length && (
              <button
                type="button"
                disabled={isSubmittingEnd || isCheckingId || cooldownSeconds > 0}
                onClick={() => void handleFinishExam()}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {isSubmittingEnd
                  ? 'Grading...'
                  : cooldownSeconds > 0
                  ? `Wait ${cooldownSeconds}s`
                  : 'Submit All Answers'}
              </button>
            )}
            <button
              type="button"
              disabled={
                (!isCurrentAnswered && immediateFeedback) ||
                isSubmittingEnd ||
                isCheckingId ||
                (currentIndex === items.length - 1 && cooldownSeconds > 0)
              }
              onClick={handleNextOrFinish}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <span>
                {isSubmittingEnd
                  ? 'Grading...'
                  : currentIndex < items.length - 1
                  ? 'Next Question'
                  : cooldownSeconds > 0
                  ? `Wait ${cooldownSeconds}s`
                  : 'Finish Exam'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
