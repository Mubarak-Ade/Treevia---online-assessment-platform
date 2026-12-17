import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { tokenStore } from '@/lib/utils/token';
import { authApi } from './auth.api';
import { LoginInput, RegisterInput } from './types';
import { authKeys } from './queries';
import { useAuth } from './auth.hook';

export function useLogin() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { setAuthenticatedUser } = useAuth();

    return useMutation({
        mutationFn: (input: LoginInput) => authApi.login(input),

        onSuccess: (data) => {
            tokenStore.set(data.accessToken);

            setAuthenticatedUser(data.user, data.accessToken);

            queryClient.setQueryData(authKeys.me(), data.user);

            // Navigate only after the credentials are accepted; navigating
            // from the submit handler sent failed logins to /dashboard too.
            navigate('/dashboard', { replace: true });
        },
    });
}

export function useRegister() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { setAuthenticatedUser } = useAuth();

    return useMutation({
        mutationFn: (input: RegisterInput) => authApi.register(input),

        onSuccess: (data) => {
            /**
             * Store access token ONLY in memory.
             */
            tokenStore.set(data.accessToken);

            /**
             * Registration signs the new educator in, exactly like login.
             */
            setAuthenticatedUser(data.user, data.accessToken);

            /**
             * Put the authenticated user into
             * TanStack Query immediately.
             */
            queryClient.setQueryData(authKeys.me(), data.user);

            navigate('/dashboard', { replace: true });
        },
    });
}

export function useLogout() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { logout: resetAuth } = useAuth();

    const clearLocalSession = () => {
        tokenStore.clear();
        resetAuth();
        queryClient.clear();
        navigate('/login', { replace: true });
    };

    return useMutation({
        mutationFn: authApi.logout,

        // Signing out is local-first: a dead/expired cookie must not strand the
        // user in an authenticated-looking shell.
        onSuccess: clearLocalSession,
        onError: clearLocalSession,
    });
}
