import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  RefreshCw,
  Layers,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import type { FlashcardItem, GlossaryTerm } from '../types/study';

interface FlashcardsDeckProps {
  cards: FlashcardItem[];
  glossary: GlossaryTerm[];
  documentId: string;
  documentTitle: string;
  onChangeCards: (nextCards: FlashcardItem[]) => void;
  onBackToNotes: () => void;
}

export const FlashcardsDeck: React.FC<FlashcardsDeckProps> = ({
  cards,
  glossary,
  documentId,
  documentTitle,
  onChangeCards,
  onBackToNotes,
}) => {
  const [queue, setQueue] = useState<string[]>(() => cards.map((c) => c.id));
  const [cursor, setCursor] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [reviewCounts, setReviewCounts] = useState<Record<string, number>>({});
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);

  // Add / Edit card form state
  const [isAdding, setIsAdding] = useState(false);
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [newMeta, setNewMeta] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [isEditingCard, setIsEditingCard] = useState(false);
  const [editFront, setEditFront] = useState('');
  const [editBack, setEditBack] = useState('');
  const [editMeta, setEditMeta] = useState('');

  // Reset study session only when switching documents
  useEffect(() => {
    setQueue(cards.map((c) => c.id));
    setCursor(0);
    setIsFlipped(false);
    setMasteredIds([]);
    setReviewCounts({});
    setLastActionNote(null);
    setIsAdding(false);
    setIsEditingCard(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);

  const cardById = new Map(cards.map((c) => [c.id, c]));
  const totalCount = cards.length;
  const activeQueue = queue.filter((id) => cardById.has(id));
  const safeCursor =
    activeQueue.length === 0 ? 0 : Math.min(cursor, activeQueue.length - 1);
  const isComplete = totalCount > 0 && activeQueue.length === 0;
  const currentCardId = !isComplete ? activeQueue[safeCursor] : undefined;
  const currentCard = currentCardId ? cardById.get(currentCardId) : undefined;

  const handleRestart = useCallback(() => {
    setQueue(cards.map((c) => c.id));
    setCursor(0);
    setIsFlipped(false);
    setMasteredIds([]);
    setReviewCounts({});
    setLastActionNote(null);
    setIsEditingCard(false);
  }, [cards]);

  const handlePrev = useCallback(() => {
    if (isComplete || safeCursor <= 0 || isEditingCard || isAdding) return;
    setCursor(Math.max(0, safeCursor - 1));
    setIsFlipped(false);
    setLastActionNote(null);
  }, [isAdding, isComplete, isEditingCard, safeCursor]);

  const handleNext = useCallback(() => {
    if (isComplete || safeCursor >= activeQueue.length - 1 || isEditingCard || isAdding) return;
    setCursor(Math.min(activeQueue.length - 1, safeCursor + 1));
    setIsFlipped(false);
    setLastActionNote(null);
  }, [activeQueue.length, isAdding, isComplete, isEditingCard, safeCursor]);

  const handleFlip = useCallback(() => {
    if (isComplete || isEditingCard || isAdding) return;
    setIsFlipped((prev) => !prev);
  }, [isAdding, isComplete, isEditingCard]);

  const handleGotIt = useCallback(() => {
    if (!currentCard || isEditingCard || isAdding) return;
    const cardId = currentCard.id;
    setMasteredIds((prev) => (prev.includes(cardId) ? prev : [...prev, cardId]));
    setQueue((prevQueue) => {
      const nextQueue = prevQueue.filter((id) => id !== cardId);
      setCursor((prevCursor) =>
        nextQueue.length === 0 ? 0 : Math.min(prevCursor, nextQueue.length - 1)
      );
      return nextQueue;
    });
    setIsFlipped(false);
    setLastActionNote(null);
  }, [currentCard, isAdding, isEditingCard]);

  const handleReviewAgain = useCallback(() => {
    if (!currentCard || isEditingCard || isAdding) return;
    const cardId = currentCard.id;
    const termLabel = currentCard.front;
    setReviewCounts((prev) => ({
      ...prev,
      [cardId]: (prev[cardId] ?? 0) + 1,
    }));
    setQueue((prevQueue) => {
      const filtered = prevQueue.filter((id) => cardById.has(id));
      if (filtered.length <= 1) {
        return filtered;
      }
      const idx = filtered.indexOf(cardId);
      if (idx === -1) return filtered;
      const nextQueue = [...filtered];
      const [removed] = nextQueue.splice(idx, 1);
      nextQueue.push(removed);
      setCursor((prevCursor) => Math.min(prevCursor, nextQueue.length - 1));
      return nextQueue;
    });
    setIsFlipped(false);
    setLastActionNote(`"${termLabel}" queued to review again later.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCard, isAdding, isEditingCard]);

  const handleOpenAdd = () => {
    setFormError(null);
    setIsEditingCard(false);
    setNewFront('');
    setNewBack('');
    setNewMeta('Custom');
    setIsAdding(true);
  };

  const handleSaveNewCard = (e: React.FormEvent) => {
    e.preventDefault();
    const front = newFront.trim();
    const back = newBack.trim();
    if (!front || !back) {
      setFormError('Please enter both the front (term/prompt) and back (definition/answer).');
      return;
    }

    const created: FlashcardItem = {
      id: `fc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      front,
      back,
      meta: newMeta.trim() || 'Custom',
    };

    const nextCards = [...cards, created];
    onChangeCards(nextCards);

    setQueue((prevQueue) => {
      const clean = prevQueue.filter((id) => cardById.has(id));
      const nextQueue = [...clean, created.id];
      setCursor(nextQueue.length - 1);
      return nextQueue;
    });
    setIsAdding(false);
    setIsFlipped(false);
    setFormError(null);
    setLastActionNote(`Added "${front}" to your flashcards.`);
  };

  const handleStartEditCurrent = () => {
    if (!currentCard) return;
    setFormError(null);
    setIsAdding(false);
    setEditFront(currentCard.front);
    setEditBack(currentCard.back);
    setEditMeta(currentCard.meta ?? '');
    setIsEditingCard(true);
  };

  const handleSaveEditCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCard) return;
    const front = editFront.trim();
    const back = editBack.trim();
    if (!front || !back) {
      setFormError('Both front and back fields are required.');
      return;
    }

    const nextCards = cards.map((c) =>
      c.id === currentCard.id
        ? { ...c, front, back, meta: editMeta.trim() || undefined }
        : c
    );
    onChangeCards(nextCards);
    setIsEditingCard(false);
    setFormError(null);
  };

  const handleDeleteCurrent = () => {
    if (!currentCard) return;
    const deletedId = currentCard.id;
    const deletedTitle = currentCard.front;
    const nextCards = cards.filter((c) => c.id !== deletedId);
    onChangeCards(nextCards);

    setMasteredIds((prev) => prev.filter((id) => id !== deletedId));
    setQueue((prevQueue) => {
      const nextQueue = prevQueue.filter((id) => id !== deletedId);
      setCursor((prevCursor) =>
        nextQueue.length === 0 ? 0 : Math.min(prevCursor, nextQueue.length - 1)
      );
      return nextQueue;
    });
    setIsEditingCard(false);
    setIsFlipped(false);
    setLastActionNote(`Deleted "${deletedTitle}".`);
  };

  const handleImportGlossary = () => {
    const existingFronts = new Set(cards.map((c) => c.front.trim().toLowerCase()));
    const additions: FlashcardItem[] = glossary
      .filter((g) => !existingFronts.has(g.term.trim().toLowerCase()))
      .map((g, idx) => ({
        id: `fc_gl_${Date.now()}_${idx}`,
        front: g.term,
        back: g.definition,
        meta: [g.category, g.sectionRef].filter(Boolean).join(' · '),
      }));

    if (additions.length === 0) {
      setLastActionNote('All glossary terms are already in your flashcard deck.');
      return;
    }

    const nextCards = [...cards, ...additions];
    onChangeCards(nextCards);
    setQueue((prev) => [...prev, ...additions.map((a) => a.id)]);
    setLastActionNote(`Imported ${additions.length} glossary cards.`);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        isAdding ||
        isEditingCard ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        if (!isComplete) {
          e.preventDefault();
          handleFlip();
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFlip, handleNext, handlePrev, isAdding, isComplete, isEditingCard]);

  const masteredCount = masteredIds.filter((id) => cardById.has(id)).length;
  const progressPct = totalCount > 0 ? Math.round((masteredCount / totalCount) * 100) : 0;

  return (
    <div className="max-w-[780px] mx-auto py-4 space-y-6">
      {/* Progress & Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#C5192D]" aria-hidden="true" />
            <span>Flashcards · {activeQueue.length} remaining</span>
          </p>
          <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
            {totalCount === 0
              ? '0 cards in deck'
              : isComplete
              ? `${masteredCount} / ${totalCount} got it`
              : `Card ${String(safeCursor + 1).padStart(2, '0')} / ${String(
                  activeQueue.length
                ).padStart(2, '0')} · ${masteredCount} of ${totalCount} got it`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              handleOpenAdd();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Card</span>
          </button>
          {totalCount > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                handleRestart();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Deck</span>
            </button>
          )}
        </div>
      </div>

      {/* Add Card Form */}
      {isAdding && (
        <form
          onSubmit={handleSaveNewCard}
          className="p-6 rounded-xl bg-white border border-slate-200 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-slate-950">
              Create New Flashcard
            </h2>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setFormError(null);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Close new card form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="new-fc-front" className="block text-xs font-semibold text-slate-600">
                Front (Term or Question)
              </label>
              <input
                id="new-fc-front"
                type="text"
                value={newFront}
                onChange={(e) => setNewFront(e.target.value)}
                placeholder="Enter term or prompt..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-fc-back" className="block text-xs font-semibold text-slate-600">
                Back (Definition or Answer)
              </label>
              <textarea
                id="new-fc-back"
                rows={3}
                value={newBack}
                onChange={(e) => setNewBack(e.target.value)}
                placeholder="Enter definition or explanation..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-fc-meta" className="block text-xs font-semibold text-slate-600">
                Category / Tag (optional)
              </label>
              <input
                id="new-fc-meta"
                type="text"
                value={newMeta}
                onChange={(e) => setNewMeta(e.target.value)}
                placeholder="e.g. Core Concept"
                className="w-full sm:w-64 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              />
            </div>
          </div>

          {formError && <p className="text-xs text-[#C5192D] font-medium">{formError}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setFormError(null);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Card</span>
            </button>
          </div>
        </form>
      )}

      {/* Empty Deck State */}
      {totalCount === 0 && !isAdding && (
        <div className="p-8 rounded-xl bg-white border border-slate-200 text-center space-y-4">
          <p className="text-sm text-slate-600">
            No flashcards in this deck yet. Create your own cards or import terms from the
            glossary.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleOpenAdd}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Your First Card</span>
            </button>
            {glossary.length > 0 && (
              <button
                type="button"
                onClick={handleImportGlossary}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <Layers className="w-4 h-4" aria-hidden="true" />
                <span>Import Glossary Terms ({glossary.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToNotes}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Study Notes</span>
            </button>
          </div>
        </div>
      )}

      {/* Mastery Progress Bar */}
      {totalCount > 0 && (
        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#C5192D] transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Deck Complete State */}
      {isComplete && (
        <div className="p-8 sm:p-10 rounded-xl bg-white border border-slate-200 text-center space-y-6">
          <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
              {masteredCount} / {totalCount} CARDS MASTERED
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950">
              All flashcards completed.
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              You worked through every card in {documentTitle}, including cards queued for extra
              review.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#C5192D] hover:bg-[#A61324] rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Restart Flashcards</span>
            </button>
            <button
              type="button"
              onClick={onBackToNotes}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Return to Study Notes</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Flashcard */}
      {!isComplete && currentCard && (
        <>
          {isEditingCard ? (
            <form
              onSubmit={handleSaveEditCurrent}
              className="min-h-[300px] sm:min-h-[340px] p-6 sm:p-8 rounded-xl bg-white border border-slate-300 space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#0F4C81]">
                    Editing Flashcard
                  </span>
                  <button
                    type="button"
                    onClick={handleDeleteCurrent}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#C5192D] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete Card</span>
                  </button>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="edit-fc-front"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Front (Term or Question)
                  </label>
                  <input
                    id="edit-fc-front"
                    type="text"
                    value={editFront}
                    onChange={(e) => setEditFront(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="edit-fc-back"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Back (Definition or Answer)
                  </label>
                  <textarea
                    id="edit-fc-back"
                    rows={3}
                    value={editBack}
                    onChange={(e) => setEditBack(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="edit-fc-meta"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Category / Tag
                  </label>
                  <input
                    id="edit-fc-meta"
                    type="text"
                    value={editMeta}
                    onChange={(e) => setEditMeta(e.target.value)}
                    className="w-full sm:w-64 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                  />
                </div>

                {formError && <p className="text-xs text-[#C5192D] font-medium">{formError}</p>}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingCard(false);
                    setFormError(null);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-2">
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isFlipped}
                aria-label={
                  isFlipped
                    ? `Back of card for ${currentCard.front}. Click or press Space to show front.`
                    : `Front of card: ${currentCard.front}. Click or press Space to flip.`
                }
                onClick={handleFlip}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleFlip();
                  }
                }}
                className={`min-h-[300px] sm:min-h-[340px] p-8 sm:p-10 rounded-xl border transition-colors flex flex-col justify-between cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] ${
                  isFlipped
                    ? 'bg-sky-50/40 border-sky-200'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-xs text-slate-500">
                  <span className="font-semibold uppercase tracking-wide text-[#0F4C81]">
                    {isFlipped ? 'Back' : 'Front'}
                  </span>

                  <div className="flex items-center gap-3">
                    <span>
                      {currentCard.meta || 'Flashcard'}
                      {(reviewCounts[currentCard.id] ?? 0) > 0 &&
                        ` · Review #${(reviewCounts[currentCard.id] ?? 0) + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        handleStartEditCurrent();
                      }}
                      aria-label="Edit this flashcard"
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        handleDeleteCurrent();
                      }}
                      aria-label="Delete this flashcard"
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-500 hover:text-[#C5192D] bg-slate-100 hover:bg-red-50 rounded transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                <div className="py-8 text-center space-y-3">
                  {!isFlipped ? (
                    <h2 className="font-display text-2xl sm:text-4xl font-bold text-slate-950 leading-tight text-balance">
                      {currentCard.front}
                    </h2>
                  ) : (
                    <div className="space-y-3 max-w-xl mx-auto">
                      <p className="text-xs font-semibold text-slate-500">{currentCard.front}</p>
                      <p className="text-lg sm:text-xl text-slate-900 leading-relaxed font-medium text-balance">
                        {currentCard.back}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 text-xs text-slate-400">
                  <span>Click card or press Space to flip</span>
                  <span>← / → arrow keys to browse</span>
                </div>
              </div>
            </div>
          )}

          {lastActionNote && (
            <p className="text-xs text-slate-600 text-center">{lastActionNote}</p>
          )}

          {/* Action Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeCursor === 0 || isEditingCard || isAdding}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handlePrev();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={safeCursor >= activeQueue.length - 1 || isEditingCard || isAdding}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleNext();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
              <button
                type="button"
                disabled={isEditingCard || isAdding}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleReviewAgain();
                }}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Review again</span>
              </button>
              <button
                type="button"
                disabled={isEditingCard || isAdding}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleGotIt();
                }}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Got it</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
