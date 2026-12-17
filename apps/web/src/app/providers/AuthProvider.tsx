import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';

import { authApi } from '@/features/auth/auth.api';
import { authKeys } from '@/features/auth/queries';
import { tokenStore } from '@/lib/utils/token';
import { setRedirectHandler } from '@/lib/api/api-client';
import { useAuthStore } from '@/stores/auth';

/**
 * One restore attempt per page load. The refresh token is single-use, so
 * letting React.StrictMode's double-mounted effect fire it twice can rotate
 * the token out from under the first request and leave the user logged out.
 */
let bootPromise: Promise<void> | null = null;

async function boot(): Promise<void> {
    try {
        // `authApi.refresh` uses `authClient`, so a 401 here cannot recurse
        // through the response interceptor.
        const { accessToken } = await authApi.refresh();
        tokenStore.set(accessToken);

        const user = await authApi.me();
        useAuthStore.getState().setAuthenticatedUser(user, accessToken);
    } catch {
        tokenStore.clear();
        useAuthStore.getState().logout();
    }
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    useEffect(() => {
        // The axios interceptor lives outside the React tree; give it SPA
        // navigation so an expired session lands on /login without a reload.
        setRedirectHandler((to) => navigate(to, { replace: true }));
    }, [navigate]);

    useEffect(() => {
        bootPromise ??= boot().then(() => {
            const user = useAuthStore.getState().user;
            if (user) {
                queryClient.setQueryData(authKeys.me(), user);
            } else {
                queryClient.removeQueries({ queryKey: authKeys.all });
            }
        });
    }, [queryClient]);

    return <>{children}</>;
}
