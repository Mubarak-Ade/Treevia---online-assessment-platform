import path from 'node:path';
import dotenv from 'dotenv';

/**
 * Test environment bootstrap.
 *
 * Runs before any test module is imported, so `src/config/env.ts` sees the
 * test values instead of falling back to the development ones.
 *
 * Load order:
 *   1. apps/api/.env.test        -> shared test defaults (dedicated test DB)
 *   2. apps/api/.env.test.local  -> machine-local overrides (optional)
 */
const apiRoot = process.cwd();

dotenv.config({ path: path.resolve(apiRoot, '.env.test'), override: true, quiet: true });
dotenv.config({
    path: path.resolve(apiRoot, '.env.test.local'),
    override: true,
    quiet: true,
});

process.env.NODE_ENV = 'test';

// config/env.ts deliberately has no default secret (that is a production
// forgery risk), so tests provide their own fixed value.
process.env.JWT_ACCESS_SECRET ??= 'test_jwt_access_secret_at_least_32_chars_long';

if (!process.env.DATABASE_URL) {
    throw new Error(
        'DATABASE_URL is not set for tests. Create apps/api/.env.test with a DATABASE_URL that points at a dedicated test database (e.g. treevia_test_db).',
    );
}

/**
 * Guard rail: the integration tests write real rows, so refusing to run
 * against the development database prevents accidental data loss.
 */
const testDatabaseName = new URL(process.env.DATABASE_URL).pathname.replace(/^\//, '');

if (!testDatabaseName.includes('test')) {
    throw new Error(
        `Refusing to run tests against "${testDatabaseName}". Point DATABASE_URL in apps/api/.env.test at a dedicated test database (e.g. treevia_test_db).`,
    );
}
