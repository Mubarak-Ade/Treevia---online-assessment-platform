import 'dotenv/config';
import { env } from './config/env.js';
import { app } from './app/app.js';
import { pool } from './shared/db/index.js';

const server = app.listen(env.PORT, () => {
    console.log('API listening on http://localhost:' + env.PORT);
});

let shuttingDown = false;

function shutdown(signal: string): void {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`${signal} received, shutting down gracefully...`);

    const forceExit = setTimeout(() => {
        console.error('Graceful shutdown timed out, forcing exit.');
        process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close(async (error) => {
        if (error) {
            console.error('Error while closing HTTP server:', error.message);
        }
        try {
            await pool.end();
        } catch (poolError) {
            console.error(
                'Error while closing PostgreSQL pool:',
                poolError instanceof Error ? poolError.message : poolError,
            );
        }
        process.exit(error ? 1 : 0);
    });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
