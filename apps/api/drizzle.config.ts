import dotenv from 'dotenv';
import { defineConfig } from 'drizzle-kit';

/**
 * Drizzle Kit must be able to target both databases:
 *
 *   pnpm db:migrate               -> .env       (development database)
 *   pnpm db:migrate:test          -> .env.test  (test database)
 *
 * NODE_ENV=test is set by the db:migrate:test script.
 */
const isTest = process.env.NODE_ENV === 'test';

// drizzle-kit loads `.env` itself, so `override` is required here: the file
// selected by NODE_ENV must win over that ambient default.
dotenv.config({ path: isTest ? '.env.test' : '.env', override: true, quiet: true });
dotenv.config({
    path: isTest ? '.env.test.local' : '.env.local',
    override: true,
    quiet: true,
});

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    throw new Error(
        `DATABASE_URL is not set. Create ${isTest ? 'apps/api/.env.test' : 'apps/api/.env'} with a DATABASE_URL before running migrations.`,
    );
}

if (isTest) {
    const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '');

    if (!databaseName.includes('test')) {
        throw new Error(
            `Refusing to run test migrations against "${databaseName}". Set DATABASE_URL in apps/api/.env.test to a dedicated test database (e.g. treevia_test_db).`,
        );
    }
}

export default defineConfig({
    schema: './src/shared/db/schema/*.ts',
    out: './drizzle',
    dialect: 'postgresql',
    dbCredentials: {
        url: databaseUrl,
    },
});
