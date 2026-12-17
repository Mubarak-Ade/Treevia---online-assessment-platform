import { useAuthStore } from '@/stores/auth';

/**
 * Single source of truth for auth state. Kept as a hook so screens do not
 * depend on the store implementation directly.
 */
export function useAuth() {
    return useAuthStore();
}
