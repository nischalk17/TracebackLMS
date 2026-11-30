import { isAxiosError } from 'axios';
import api from './api';

/** When students may see the right answers and explanations after an attempt. */
export type RevealPolicy = 'after_attempt' | 'after_pass' | 'never';

export interface QuizQuestion {
  id?: string;
  text: string;
  options: string[];
  /** Topic the question tests. */
  skill?: string | null;
  /** Only present for the course's instructor. */
  correctIndex?: number;
  /** Why the right answer is right. Only present for the course's instructor. */
  explanation?: string | null;
}

export interface Quiz {
  id: string;
  courseId: string;
  title: string;
  passingScore: number;
  revealAnswers?: RevealPolicy;
  questions: QuizQuestion[];
}

export interface QuizDraft {
  title: string;
  passingScore: number;
  revealAnswers: RevealPolicy;
  questions: {
    /** Present for existing questions so their answer history is kept. */
    id?: string;
    text: string;
    options: string[];
    correctIndex: number;
    skill?: string;
    /** Empty clears it. */
    explanation?: string;
  }[];
}

/** One question of an attempt. The right answer and explanation are present only when allowed. */
export interface ReviewItem {
  questionId: string;
  selectedIndex: number;
  correct: boolean;
  correctIndex?: number;
  explanation?: string | null;
}

export interface AttemptResult {
  id: string;
  score: number;
  passed: boolean;
  correct: number;
  total: number;
  passingScore: number;
  results: boolean[];
  /** Absent when talking to a server from before quiz feedback existed. */
  review?: ReviewItem[];
  answersRevealed?: boolean;
  revealPolicy?: RevealPolicy;
}

export interface AttemptSummary {
  id: string;
  score: number;
  passed: boolean;
  createdAt: string;
}

export const quizService = {
  /** Returns null when the course has no quiz yet (404). */
  async get(courseId: string): Promise<Quiz | null> {
    try {
      return (await api.get<Quiz>(`/courses/${courseId}/quiz`)).data;
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 404) return null;
      throw err;
    }
  },

  async save(courseId: string, draft: QuizDraft): Promise<Quiz> {
    return (await api.put<Quiz>(`/courses/${courseId}/quiz`, draft)).data;
  },

  async remove(courseId: string): Promise<void> {
    await api.delete(`/courses/${courseId}/quiz`);
  },

  async submit(courseId: string, answers: number[]): Promise<AttemptResult> {
    return (
      await api.post<AttemptResult>(`/courses/${courseId}/quiz/attempts`, {
        answers,
      })
    ).data;
  },

  async myAttempts(courseId: string): Promise<AttemptSummary[]> {
    return (
      await api.get<AttemptSummary[]>(`/courses/${courseId}/quiz/attempts/mine`)
    ).data;
  },
};
