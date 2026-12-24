import { Attempt, AttemptDetail, AttemptQuestion, AttemptResult, CreateAttemptPayload, SaveAnswerPayload } from "./types"
import { attemptClient } from "@/lib/api/api-client"


export const attemptApi = {
    create: async (data: CreateAttemptPayload): Promise<Attempt> => {
        const response = await attemptClient.post<Attempt>(`/attempts`, data)
        return response.data
    },
    getAttempt: async (attemptId: string): Promise<AttemptDetail> => {
        const response = await attemptClient.get<AttemptDetail>(`/attempts/${attemptId}`)
        return response.data
    },
    getResult: async (attemptId: string): Promise<AttemptResult> => {
        const response = await attemptClient.get<AttemptResult>(`/attempts/${attemptId}/result`)
        return response.data
    },
    getQuestions: async (attemptId: string): Promise<AttemptQuestion[]> => {
        const response = await attemptClient.get<AttemptQuestion[]>(`/attempts/${attemptId}/questions`)
        return response.data
    },
    getAnswers: async (attemptId: string): Promise<Record<string, string>> => {
        const response = await attemptClient.get<Record<string, string>>(`/attempts/${attemptId}/answers`)
        return response.data
    },
    saveAnswer: async (attemptId: string, data: SaveAnswerPayload): Promise<void> => {
        await attemptClient.patch(`/attempts/${attemptId}/answers`, data)
    },
    bulkSaveAnswers: async (attemptId: string, answers: SaveAnswerPayload[]): Promise<void> => {
        await attemptClient.patch(`/attempts/${attemptId}/answers/bulk`, { answers })
    },
    submit: async (attemptId: string): Promise<Attempt> => {
        const response = await attemptClient.post<Attempt>(`/attempts/${attemptId}/submit`)
        return response.data
    },
}
