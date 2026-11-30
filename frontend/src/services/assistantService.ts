import api from "./api";

export interface AssistantStatus {
  available: boolean;
  indexedModules: number;
  skippedModules: number;
}

export interface AssistantSource {
  n: number;
  moduleId: string;
  moduleTitle: string;
  snippet: string;
  score: number;
  cited: boolean;
}

export interface AssistantAnswer {
  answer: string;
  sources: AssistantSource[];
}

export const assistantService = {
  async status(courseId: string): Promise<AssistantStatus> {
    return (
      await api.get<AssistantStatus>(`/courses/${courseId}/assistant/status`)
    ).data;
  },
  async ask(courseId: string, question: string): Promise<AssistantAnswer> {
    return (
      await api.post<AssistantAnswer>(`/courses/${courseId}/assistant`, {
        question,
      })
    ).data;
  },
};
