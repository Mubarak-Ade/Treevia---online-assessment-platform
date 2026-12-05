import { User } from '@/features/auth/types';
import { create } from 'zustand';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
    user: User | null;
    status: AuthStatus;
    accessToken: string;
    setAuthenticatedUser: (user: User, accessToken: string) => void;
    logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
    user: null,
    status: 'loading',
    accessToken: '',
    setAuthenticatedUser: (user, accessToken) =>
        set({ user, status: 'authenticated', accessToken }),
    logout: () => set({ user: null, accessToken: '', status: 'unauthenticated' }),
}));
