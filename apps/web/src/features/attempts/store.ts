import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AttemptStatus {
    token: string | null;
    setToken: (token: string) => void;
    clearToken: () => void;
}

export const attemptStore = create<AttemptStatus>()(
    persist(
        (set) => ({
            token: null,
            setToken: (token) => set({ token }),
            clearToken: () => set({ token: null }),
        }),
        {
            name: 'attempt_storage',
        },
    ),
);
