import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { Pool } from 'pg';

/**
 * Migration runner with readable failure reporting.
 *
 * `drizzle-kit migrate` hides the underlying Postgres error behind a spinner
 * and exits with code 1, which makes a failed migration look like nothing
 * happened. This wrapper:
 *
 *   - targets the same database as drizzle-kit (`.env` or `.env.test`)
 *   - refuses to run test migrations against a non-test database
 *   - lists applied / pending migrations before running
 *   - on failure names the migration file, the failing statement and the
 *     Postgres error (code, detail, hint) plus a concrete fix suggestion.
 */

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationsFolder = path.join(apiRoot, 'drizzle');

const isTest = process.env.NODE_ENV === 'test';

// drizzle-kit auto-loads `.env`; `override` makes the NODE_ENV-selected file win.
const envFile = isTest ? '.env.test' : '.env';
const localEnvFile = isTest ? '.env.test.local' : '.env.local';

dotenv.config({ path: path.join(apiRoot, envFile), override: true, quiet: true });
dotenv.config({ path: path.join(apiRoot, localEnvFile), override: true, quiet: true });

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    fail(
        `DATABASE_URL is not set. Create apps/api/${envFile} with a DATABASE_URL before running migrations.`,
    );
}

const target = parseDatabaseTarget(databaseUrl);

if (isTest && !target.database.includes('test')) {
    fail(
        `Refusing to run test migrations against "${target.database}". ` +
            `Set DATABASE_URL in apps/api/${envFile} to a dedicated test database (e.g. treevia_test_db).`,
    );
}

const hasLocalEnvFile = fs.existsSync(path.join(apiRoot, localEnvFile));
const envFileLabel = hasLocalEnvFile ? `${envFile} + ${localEnvFile}` : envFile;

interface JournalEntry {
    idx: number;
    tag: string;
    when: number;
}

interface AppliedMigration {
    hash: string;
    created_at: string | number;
}

const journal = readJournal();
const migrations = readMigrationFiles({ migrationsFolder });

console.log('Treevia migrations');
console.log(`  environment : ${isTest ? 'test' : 'development'}`);
console.log(`  env file    : apps/api/${envFileLabel}`);
console.log(`  database    : ${target.database} @ ${target.host}:${target.port} (user ${target.user})`);
console.log(`  folder      : apps/api/drizzle`);
console.log('');

const pool = new Pool({ connectionString: databaseUrl });
const db = drizzle(pool);

try {
    const applied = await readAppliedMigrations(pool);

    warnAboutChangedMigrations(applied, migrations);

    const lastAppliedAt = applied.reduce(
        (latest, row) => Math.max(latest, Number(row.created_at)),
        0,
    );
    const pending = migrations
        .map((migration, index) => ({ migration, entry: journal[index], index }))
        .filter(({ migration }) => migration.folderMillis > lastAppliedAt);

    console.log(`  applied     : ${applied.length}`);
    console.log(`  pending     : ${pending.length}`);

    if (pending.length === 0) {
        console.log('\nAlready up to date. Nothing to apply.');
        process.exitCode = 0;
    } else {
        for (const { entry } of pending) {
            console.log(`    - ${entry.tag}`);
        }

        console.log('');
        await migrate(db, { migrationsFolder });

        console.log(`\nApplied ${pending.length} migration(s) successfully.`);
    }
} catch (error) {
    reportFailure(error);
    process.exitCode = 1;
} finally {
    await pool.end();
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function fail(message: string): never {
    console.error(`\nMigration setup error\n\n  ${message}\n`);
    process.exit(1);
}

function parseDatabaseTarget(connectionString: string) {
    const url = new URL(connectionString);

    return {
        database: url.pathname.replace(/^\//, '') || '(default)',
        host: url.hostname,
        port: url.port || '5432',
        user: decodeURIComponent(url.username || '(default)'),
    };
}

function readJournal(): JournalEntry[] {
    const journalPath = path.join(migrationsFolder, 'meta', '_journal.json');

    if (!fs.existsSync(journalPath)) {
        fail(`Migration journal not found at ${journalPath}. Run "pnpm db:generate" first.`);
    }

    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
        entries: JournalEntry[];
    };

    return journal.entries;
}

async function readAppliedMigrations(pool: Pool): Promise<AppliedMigration[]> {
    const exists = await pool.query<{ exists: boolean }>(
        `select to_regclass('drizzle.__drizzle_migrations') is not null as exists`,
    );

    if (!exists.rows[0]?.exists) {
        return [];
    }

    const result = await pool.query<AppliedMigration>(
        `select hash, created_at from drizzle.__drizzle_migrations order by created_at asc`,
    );

    return result.rows;
}

/**
 * Detect a migration file that was edited after it was applied. Drizzle only
 * compares timestamps, so a changed file is silently ignored at runtime.
 */
function warnAboutChangedMigrations(
    applied: AppliedMigration[],
    migrations: ReturnType<typeof readMigrationFiles>,
) {
    for (const row of applied) {
        const appliedAt = Number(row.created_at);
        const migration = migrations.find((entry) => entry.folderMillis === appliedAt);

        if (!migration) {
            console.warn(
                `  warning     : a migration recorded at ${appliedAt} is no longer present in drizzle/meta/_journal.json`,
            );
            continue;
        }

        if (migration.hash !== row.hash) {
            const index = migrations.indexOf(migration);
            const tag = journal[index]?.tag ?? `migration #${index}`;

            console.warn(
                `  warning     : ${tag} was modified after it was applied. ` +
                    `The database keeps the old version; create a new migration instead of editing applied files.`,
            );
        }
    }
}

function reportFailure(error: unknown) {
    const chain = collectErrorChain(error);
    const pgError = chain.find((entry) => typeof entry.code === 'string' && /^[0-9A-Z]{5}$/.test(entry.code));
    const failingQuery = findFailingQuery(chain);
    const location = locateStatement(failingQuery);
    const isMigrationFailure = Boolean(location || failingQuery);

    console.error('\nMigration failed\n');

    if (location) {
        console.error(`  file      : drizzle/${location.file}`);
        console.error(`  statement : ${location.index + 1} of ${location.total}`);
        if (location.sql !== failingQuery) {
            console.error('');
            console.error('  failing SQL:');
            console.error(indent(location.sql));
        }
    } else if (failingQuery) {
        console.error('  file      : could not be determined from the error');
        console.error('');
        console.error('  failing SQL:');
        console.error(indent(failingQuery));
    }

    if (isMigrationFailure) {
        console.error('');
    }

    console.error(`  database  : ${target.database} @ ${target.host}:${target.port}`);

    if (pgError) {
        console.error('');
        console.error('  PostgreSQL error');
        console.error(`    message   : ${pgError.message ?? '(no message)'}`);
        if (pgError.code) console.error(`    code      : ${pgError.code}`);
        if (pgError.detail) console.error(`    detail    : ${pgError.detail}`);
        if (pgError.hint) console.error(`    hint      : ${pgError.hint}`);
        if (pgError.where) console.error(`    where     : ${pgError.where}`);
        if (pgError.schema) console.error(`    schema    : ${pgError.schema}`);
        if (pgError.table) console.error(`    table     : ${pgError.table}`);
        if (pgError.column) console.error(`    column    : ${pgError.column}`);
        if (pgError.constraint) console.error(`    constraint: ${pgError.constraint}`);
    } else {
        const message = chain[0]?.message ?? String(error);
        console.error('');
        console.error(`  error     : ${message}`);
    }

    const suggestion = suggestFix(pgError, chain);

    if (suggestion) {
        console.error('');
        console.error('  What to do');
        for (const line of suggestion) {
            console.error(`    - ${line}`);
        }
    }

    console.error('');
    if (isMigrationFailure) {
        console.error(
            '  Note: pending migrations run in a single transaction, so nothing from this run was applied.',
        );
        console.error('  Fix the migration file, then re-run the command.\n');
    } else {
        console.error('  Fix the connection/setup issue above, then re-run the command.\n');
    }
}

function collectErrorChain(error: unknown): Array<Record<string, any>> {
    const chain: Array<Record<string, any>> = [];
    const seen = new Set<unknown>();
    let current: unknown = error;

    while (current && typeof current === 'object' && !seen.has(current)) {
        seen.add(current);
        chain.push(current as Record<string, any>);
        current = (current as { cause?: unknown }).cause;
    }

    return chain;
}

function findFailingQuery(chain: Array<Record<string, any>>): string | undefined {
    for (const entry of chain) {
        if (typeof entry.query === 'string' && entry.query.trim()) {
            return normalizeSql(entry.query);
        }

        if (typeof entry.message === 'string') {
            const match = entry.message.match(/Failed query:\s*([\s\S]*?)(?:\nparams:|$)/);
            if (match?.[1]?.trim()) {
                return normalizeSql(match[1]);
            }
        }
    }

    return undefined;
}

function normalizeSql(sql: string): string {
    return sql.trim().replace(/\s+/g, ' ').replace(/;$/, '');
}

function locateStatement(failingQuery: string | undefined) {
    if (!failingQuery) {
        return undefined;
    }

    const normalized = normalizeSql(failingQuery);

    for (let index = 0; index < migrations.length; index += 1) {
        const statements = migrations[index].sql;

        for (let statementIndex = 0; statementIndex < statements.length; statementIndex += 1) {
            const candidate = normalizeSql(statements[statementIndex]);

            if (candidate === normalized) {
                return {
                    file: journal[index]?.tag ? `${journal[index].tag}.sql` : `migration #${index}`,
                    index: statementIndex,
                    total: statements.length,
                    sql: statements[statementIndex].trim(),
                };
            }
        }
    }

    // Fallback: the driver may have altered the SQL slightly (e.g. parameter
    // placeholders); match on a distinctive prefix instead.
    for (let index = 0; index < migrations.length; index += 1) {
        const statements = migrations[index].sql;

        for (let statementIndex = 0; statementIndex < statements.length; statementIndex += 1) {
            const candidate = normalizeSql(statements[statementIndex]);
            const probe = candidate.slice(0, 120);

            if (probe.length > 20 && normalized.includes(probe)) {
                return {
                    file: journal[index]?.tag ? `${journal[index].tag}.sql` : `migration #${index}`,
                    index: statementIndex,
                    total: statements.length,
                    sql: statements[statementIndex].trim(),
                };
            }
        }
    }

    return undefined;
}

function indent(text: string): string {
    return text
        .split('\n')
        .map((line) => `    ${line}`)
        .join('\n');
}

function suggestFix(
    pgError: Record<string, any> | undefined,
    chain: Array<Record<string, any>>,
): string[] | undefined {
    const code = pgError?.code;

    switch (code) {
        case '42804':
            return [
                'Postgres cannot convert the existing column values automatically.',
                'Add an explicit cast to the migration, for example:',
                '  ALTER TABLE "table" ALTER COLUMN "column" SET DATA TYPE uuid USING "column"::uuid;',
            ];
        case '22P02':
            return [
                'Existing rows contain values that cannot be converted to the new type.',
                'Clean up or update the offending rows before the conversion, or cast with a safe expression.',
            ];
        case '42703':
            return [
                'The SQL references a column that does not exist at this point.',
                'Check the column name/typo and the order of migrations (an earlier migration may have been changed).',
            ];
        case '42P01':
            return [
                'The SQL references a table that does not exist at this point.',
                'Check migration order and schema-qualified names; earlier pending migrations run in the same transaction.',
            ];
        case '42P07':
        case '42710':
            return [
                'The object already exists in this database.',
                'The database state has drifted from the migration history. Inspect it with "pnpm --filter @treevia/api db:studio"',
                'or re-create the database and re-apply all migrations from scratch.',
            ];
        case '23505':
            return [
                'Existing rows violate the new unique constraint or index.',
                'Remove/merge the duplicate rows first, then re-run the migration.',
            ];
        case '23503':
            return [
                'Existing rows reference a parent row that does not exist.',
                'Fix or delete the orphaned rows before adding the foreign key.',
            ];
        case '23502':
            return [
                'Existing rows have NULL in a column that is now NOT NULL.',
                'Backfill the column (or add a DEFAULT) before applying the constraint.',
            ];
        case '42501':
            return [
                'The database role lacks the required privilege.',
                'Make the role the database owner, or grant the missing privilege (e.g. CREATE on schema public).',
            ];
        case '3D000':
            return [
                'The target database does not exist.',
                'Create it first, e.g.: psql -U postgres -d postgres -c \'CREATE DATABASE treevia_test_db OWNER treevia;\'',
            ];
        case '28P01':
        case '28000':
            return [
                'Authentication failed.',
                'Check the username/password in the DATABASE_URL of the env file shown above.',
            ];
        case '3F000':
            return [
                'The referenced schema does not exist.',
                'Create it in an earlier migration or correct the schema name.',
            ];
        case '40001':
        case '40P01':
            return ['The statement conflicted with another transaction. Re-run the migration.'];
        case '53300':
            return ['Too many open connections. Stop other clients and re-run the migration.'];
        default:
            break;
    }

    const message = chain.map((entry) => entry.message).filter(Boolean).join(' ');

    if (/ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|connect ETIMEDOUT/i.test(message)) {
        return [
            `Could not reach PostgreSQL at ${target.host}:${target.port}.`,
            'Make sure the database is running and the host/port in DATABASE_URL are correct.',
        ];
    }

    return undefined;
}
