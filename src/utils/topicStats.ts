import type {
  ExamItem,
  StudyDocument,
  StudyNoteSection,
  TopicPerformanceStat,
} from '../types/study';

const STORAGE_TOPIC_STATS_KEY = 'aje_scholar_topic_stats_v1';

export const WEAK_TOPIC_THRESHOLD = 0.6;

type StoredTopicStatsByDoc = Record<string, Record<string, TopicPerformanceStat>>;

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'that',
  'this',
  'are',
  'was',
  'were',
  'over',
  'under',
  'about',
  'between',
]);

function normalizeTitle(input: string): string {
  return input
    .toLowerCase()
    .replace(/^(?:topic|section|part|chapter)?\s*\d+\s*[:.\-–—]\s*/i, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeTitle(input: string): Set<string> {
  const words = normalizeTitle(input)
    .split(' ')
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(words);
}

export function matchSectionForTopic(
  topicTitle: string,
  sections: StudyNoteSection[],
  fallbackSectionId?: string
): StudyNoteSection | undefined {
  if (sections.length === 0) return undefined;

  const rawLower = topicTitle.trim().toLowerCase();
  const normalized = normalizeTitle(topicTitle);

  if (rawLower) {
    const exact = sections.find((s) => s.title.trim().toLowerCase() === rawLower);
    if (exact) return exact;
  }

  if (normalized) {
    const normalizedExact = sections.find((s) => normalizeTitle(s.title) === normalized);
    if (normalizedExact) return normalizedExact;

    const substringMatch = sections.find((s) => {
      const secNorm = normalizeTitle(s.title);
      return secNorm.length > 0 && (secNorm.includes(normalized) || normalized.includes(secNorm));
    });
    if (substringMatch) return substringMatch;

    const queryTokens = tokenizeTitle(topicTitle);
    if (queryTokens.size > 0) {
      let bestSection: StudyNoteSection | undefined;
      let bestScore = 0;

      for (const sec of sections) {
        const secTokens = tokenizeTitle(sec.title);
        if (secTokens.size === 0) continue;

        let shared = 0;
        for (const token of queryTokens) {
          if (secTokens.has(token)) shared += 1;
        }
        if (shared === 0) continue;

        const minSize = Math.min(queryTokens.size, secTokens.size);
        const ratio = shared / minSize;
        if ((shared >= 2 || ratio >= 0.5) && ratio > bestScore) {
          bestScore = ratio;
          bestSection = sec;
        }
      }

      if (bestSection) return bestSection;
    }
  }

  if (fallbackSectionId) {
    return sections.find((s) => s.id === fallbackSectionId);
  }

  return undefined;
}

export function getSectionStatKey(sectionId: string): string {
  return `sec:${sectionId}`;
}

export function getTopicFallbackStatKey(topicTitle: string): string {
  const norm = normalizeTitle(topicTitle) || topicTitle.trim().toLowerCase() || 'general';
  return `title:${norm}`;
}

export function loadAllTopicStats(): StoredTopicStatsByDoc {
  try {
    const raw = localStorage.getItem(STORAGE_TOPIC_STATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as StoredTopicStatsByDoc) : {};
  } catch {
    return {};
  }
}

export function loadDocumentTopicStats(documentId: string): Record<string, TopicPerformanceStat> {
  const all = loadAllTopicStats();
  const docMap = all[documentId];
  return docMap && typeof docMap === 'object' ? docMap : {};
}

export function recordExamTopicStats(
  document: StudyDocument,
  outcomes: Array<{ item: ExamItem; isCorrect: boolean }>,
  fallbackSectionId?: string
): Record<string, TopicPerformanceStat> {
  const all = loadAllTopicStats();
  const currentDocStats: Record<string, TopicPerformanceStat> = {
    ...(all[document.id] ?? {}),
  };
  const now = new Date().toISOString();

  for (const { item, isCorrect } of outcomes) {
    const matchedSection = matchSectionForTopic(
      item.topicTitle,
      document.sections,
      fallbackSectionId
    );
    const key = matchedSection
      ? getSectionStatKey(matchedSection.id)
      : getTopicFallbackStatKey(item.topicTitle);
    const existing = currentDocStats[key];

    currentDocStats[key] = {
      sectionId: matchedSection?.id ?? existing?.sectionId,
      topicTitle: matchedSection?.title ?? item.topicTitle ?? existing?.topicTitle ?? 'General',
      right: (existing?.right ?? 0) + (isCorrect ? 1 : 0),
      wrong: (existing?.wrong ?? 0) + (isCorrect ? 0 : 1),
      updatedAt: now,
    };
  }

  const nextAll: StoredTopicStatsByDoc = {
    ...all,
    [document.id]: currentDocStats,
  };

  try {
    localStorage.setItem(STORAGE_TOPIC_STATS_KEY, JSON.stringify(nextAll));
  } catch {
    // Ignore storage quota issues gracefully
  }

  return currentDocStats;
}

export interface WeakTopicSummary {
  section: StudyNoteSection;
  right: number;
  wrong: number;
  accuracyPct: number;
}

export function getWeakTopicsForDocument(
  document: StudyDocument,
  docStats: Record<string, TopicPerformanceStat>
): WeakTopicSummary[] {
  const results: WeakTopicSummary[] = [];

  for (const section of document.sections) {
    const stat = docStats[getSectionStatKey(section.id)];
    if (!stat) continue;
    const total = stat.right + stat.wrong;
    if (total === 0) continue;
    const accuracy = stat.right / total;
    if (accuracy < WEAK_TOPIC_THRESHOLD) {
      results.push({
        section,
        right: stat.right,
        wrong: stat.wrong,
        accuracyPct: Math.round(accuracy * 100),
      });
    }
  }

  return results;
}
