import { apiClient } from "@/lib/api"
import { AssessmentInput } from "@treevia/validation"
import { Assessment } from "./types"

export interface AssessmentLookup {
    id: string;
    title: string;
    description: string | null;
    durationMinutes: number;
    questionCount: number;
    totalPoints: number;
    joinCode: string;
}

export interface AssessmentResult {
    id: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
    status: string;
    score: number;
    maxScore: number;
    percentage: number;
    letterGrade: string;
    startedAt: string;
    submittedAt: string | null;
    timeTakenMs: number;
}

export interface ScoreBucket {
    range: string;
    count: number;
    pct: number;
}

export interface QuestionPerformance {
    questionId: string;
    qNum: string;
    questionType: string;
    questionText: string;
    correctCount: number;
    totalGraded: number;
    correctRate: number;
    flag: string;
}

export interface AssessmentAnalytics {
    assessmentId: string;
    title: string;
    totalGraded: number;
    averageScore: number;
    highestScore: number;
    lowestScore: number;
    passRate: number;
    distribution: ScoreBucket[];
    questions: QuestionPerformance[];
}

export interface DashboardRecentAttempt {
    id: string;
    studentName: string;
    assessmentId: string;
    assessmentTitle: string;
    status: string;
    percentage: number | null;
    createdAt: string;
    submittedAt: string | null;
}

export interface DashboardStats {
    totalAssessments: number;
    totalParticipants: number;
    totalSubmissions: number;
    averageScore: number | null;
    countsByAssessment: Record<string, { participants: number; submissions: number }>;
    recentAttempts: DashboardRecentAttempt[];
}

export const assessmentApi = {
    getAll: async () => {
        const response = await apiClient.get<Assessment[]>('/assessments/')
        return response.data
    },
    getById: async (id: string) => {
        const response = await apiClient.get<Assessment>(`/assessments/${id}`)
        return response.data
    },
    create: async (data: AssessmentInput): Promise<Assessment> => {
        const response = await apiClient.post<Assessment>('/assessments/', data)
        return response.data
    },
    update: async (id: string, data: AssessmentInput): Promise<Assessment> => {
        const response = await apiClient.put<Assessment>(`/assessments/${id}`, data)
        return response.data
    },
    delete: async (id: string): Promise<void> => {
        await apiClient.delete(`/assessments/${id}`)
    },
    publish: async (id: string): Promise<Assessment> => {
        const response = await apiClient.patch<Assessment>(`/assessments/${id}/publish`)
        return response.data
    },
    unpublish: async (id: string): Promise<Assessment> => {
        const response = await apiClient.patch<Assessment>(`/assessments/${id}/unpublish`)
        return response.data
    },
    close: async (id: string): Promise<Assessment> => {
        const response = await apiClient.patch<Assessment>(`/assessments/${id}/close`)
        return response.data
    },
    lookupByJoinCode: async (joinCode: string): Promise<AssessmentLookup> => {
        const response = await apiClient.get<AssessmentLookup>(`/assessments/join/${encodeURIComponent(joinCode)}`)
        return response.data
    },
    getParticipants: async (id: string): Promise<Participant[]> => {
        const response = await apiClient.get<Participant[]>(`/assessments/${id}/participants`)
        return response.data
    },
    getResults: async (id: string): Promise<AssessmentResult[]> => {
        const response = await apiClient.get<AssessmentResult[]>(`/assessments/${id}/results`)
        return response.data
    },
    getAnalytics: async (id: string): Promise<AssessmentAnalytics> => {
        const response = await apiClient.get<AssessmentAnalytics>(`/assessments/${id}/analytics`)
        return response.data
    },
    getDashboardStats: async (): Promise<DashboardStats> => {
        const response = await apiClient.get<DashboardStats>('/assessments/stats')
        return response.data
    }
}

export interface Participant {
    id: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
    status: string;
    startedAt: string;
    submittedAt: string | null;
}
