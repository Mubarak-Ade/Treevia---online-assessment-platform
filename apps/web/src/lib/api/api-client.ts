import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';

import type { RefreshResponse } from '@/features/auth/types';
import { useAuthStore } from '@/stores/auth';
import { tokenStore } from '../utils/token';
import { attemptStore } from '@/features/attempts/store';

const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly details?: unknown;

    constructor(init: { status: number; code: string; message: string; details?: unknown }) {
        super(init.message);
        this.name = 'ApiError';
        this.status = init.status;
        this.code = init.code;
        this.details = init.details;
    }
}

/**
 * Main API client.
 */
export const apiClient = axios.create({
    baseURL: API_URL,
    withCredentials: true,
    headers: {
        'Content-Type': 'application/json',
    },
});

/**
 * Separate client for authentication operations.
 *
 * It deliberately has no response interceptor: a failed refresh must not try
 * to refresh itself.
 */
export const authClient = axios.create({
    baseURL: API_URL,
    withCredentials: true,
    headers: {
        'Content-Type': 'application/json',
    },
});

export const attemptClient = axios.create({
    baseURL: API_URL,
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
});

/**
 * The interceptor runs outside React, so AuthProvider injects SPA navigation.
 * The fallback is a hard navigation for the window before React mounts.
 */
let redirectHandler: (to: string) => void = (to) => {
    window.location.href = to;
};

export const setRedirectHandler = (handler: (to: string) => void) => {
    redirectHandler = handler;
};

/**
 * A refresh really failed: clear both the in-memory token and the auth store,
 * then send the user to the login screen. Keeping `status: 'authenticated'`
 * here is what previously left the app rendering protected pages with no token.
 */
function handleAuthFailure(): void {
    tokenStore.clear();
    useAuthStore.getState().logout();

    if (window.location.pathname !== '/login') {
        redirectHandler('/login');
    }
}

export function normalizeError(error: unknown): ApiError {
    if (error instanceof ApiError) return error;

    if (axios.isAxiosError(error)) {
        const status = error.response?.status ?? 0;
        const body = error.response?.data as
            | { error?: { code?: string; message?: string; details?: unknown }; message?: string }
            | undefined;
        const envelope = body?.error;

        return new ApiError({
            status,
            code: envelope?.code ?? (status > 0 ? `HTTP_${status}` : 'NETWORK_ERROR'),
            message: envelope?.message ?? body?.message ?? error.message,
            details: envelope?.details,
        });
    }

    return new ApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: error instanceof Error ? error.message : 'Network error',
    });
}

attemptClient.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        const token = attemptStore.getState().token;

        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(normalizeError(error)),
);

attemptClient.interceptors.response.use(
    (response) => response,
    (error) => Promise.reject(normalizeError(error)),
);

/**
 * Attach access token to every normal API request.
 */
apiClient.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        const token = tokenStore.get();

        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error) => Promise.reject(normalizeError(error)),
);

/**
 * Ensures that only one refresh request happens
 * when multiple requests receive 401 simultaneously.
 */
let refreshPromise: Promise<string> | null = null;

const refreshAccessToken = async (): Promise<string> => {
    if (refreshPromise) {
        return refreshPromise;
    }

    refreshPromise = authClient
        .post<RefreshResponse>('/auth/refresh')
        .then((response) => {
            const newAccessToken = response.data.accessToken;

            tokenStore.set(newAccessToken);

            return newAccessToken;
        })
        .finally(() => {
            refreshPromise = null;
        });

    return refreshPromise;
};

/**
 * Handle expired access tokens.
 */
apiClient.interceptors.response.use(
    (response) => response,

    async (error: AxiosError) => {
        const originalRequest = error.config as
            | (InternalAxiosRequestConfig & {
                  _retry?: boolean;
              })
            | undefined;

        if (error.response?.status !== 401 || !originalRequest) {
            return Promise.reject(error);
        }

        const url = originalRequest.url ?? '';
        const isAuthCall =
            url.endsWith('/auth/refresh') ||
            url.endsWith('/auth/login') ||
            url.endsWith('/auth/register');

        // A login failure belongs inline in the form, and the refresh call itself
        // must never recurse into the refresh queue.
        if (isAuthCall) {
            return Promise.reject(normalizeError(error));
        }

        if (originalRequest._retry) {
            handleAuthFailure();
            return Promise.reject(normalizeError(error));
        }

        originalRequest._retry = true;

        try {
            const newAccessToken = await refreshAccessToken();

            originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;

            return apiClient(originalRequest);
        } catch (refreshError) {
            handleAuthFailure();

            return Promise.reject(normalizeError(refreshError));
        }
    },
);
