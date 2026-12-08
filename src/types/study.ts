export type DifficultyLevel = 'normal' | 'medium' | 'hard';
export type ExamFormat = 'mcq' | 'identification' | 'mixed';

export interface StudyNoteSection {
  id: string;
  title: string;
  summary: string;
  keyPoints: string[];
  abstractPrinciple: string;
  examplesOrContext: string[];
}

export interface GlossaryTerm {
  term: string;
  definition: string;
  category: string;
  sectionRef: string;
}

export interface FormulaOrFramework {
  name: string;
  expression: string;
  explanation: string;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  meta?: string;
}

export interface StudyDocumentOriginal {
  title: string;
  subjectArea: string;
  sdg4Relevance: string;
  estimatedReadMinutes: number;
  executiveSummary: string;
  coreThesis: string;
  sections: StudyNoteSection[];
  glossary: GlossaryTerm[];
  frameworks: FormulaOrFramework[];
}

export interface StudyDocument {
  id: string;
  fileName: string;
  fileHash?: string;
  title: string;
  subjectArea: string;
  sdg4Relevance: string;
  estimatedReadMinutes: number;
  executiveSummary: string;
  coreThesis: string;
  sections: StudyNoteSection[];
  glossary: GlossaryTerm[];
  frameworks: FormulaOrFramework[];
  flashcards?: FlashcardItem[];
  original?: StudyDocumentOriginal;
  createdAt: string;
}

export interface McqExamItem {
  id: string;
  type: 'mcq';
  difficulty: DifficultyLevel;
  topicTitle: string;
  abstractConcept: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  distractorAnalysis: string;
}

export interface IdentificationExamItem {
  id: string;
  type: 'identification';
  difficulty: DifficultyLevel;
  topicTitle: string;
  prompt: string;
  expectedAnswer: string;
  acceptedAliases: string[];
  hint: string;
  explanation: string;
}

export type ExamItem = McqExamItem | IdentificationExamItem;

export interface IdentificationCheckResult {
  isCorrect: boolean;
  matchType: 'exact' | 'normalized' | 'semantic' | 'incorrect';
  feedback: string;
}

export interface StudySessionAttempt {
  id: string;
  documentId: string;
  documentTitle: string;
  mode: ExamFormat;
  difficulty: DifficultyLevel;
  score: number;
  total: number;
  timestamp: string;
}

export interface TopicPerformanceStat {
  sectionId?: string;
  topicTitle: string;
  right: number;
  wrong: number;
  updatedAt: string;
}

