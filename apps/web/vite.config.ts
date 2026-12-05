import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    // Optional override (apps/web/.env -> WEB_PORT) so this project can run on a
    // different port when another dev server already owns the default one.
    const env = loadEnv(mode, process.cwd(), '');
    const port = Number(env.WEB_PORT) || 5173;

    return {
        plugins: [react(), tailwindcss()],
        resolve: {
            alias: {
                '@': path.resolve(__dirname, './src'),
            },
        },
        server: {
            port,
            // Pin the port when it is configured explicitly: the API allow-lists
            // this origin (WEB_ORIGIN), so silently moving to another port
            // would break CORS instead of failing loudly.
            strictPort: Boolean(env.WEB_PORT),
        },
    };
});
