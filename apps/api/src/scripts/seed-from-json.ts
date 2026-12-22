import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

import argon2 from 'argon2';
import dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { v5 as uuidv5 } from 'uuid';
import { z } from 'zod';

import { users, type NewUser } from '../shared/db/schema/users.js';
import { assessments, type NewAssessment } from '../shared/db/schema/assessment.js';
import {
    questions,
    questionOptions,
    type NewQuestion,
    type NewQuestionOption,
} from '../shared/db/schema/questions.js';
import {
    attempts,
    attemptAnswers,
    type NewAttempt,
    type NewAttemptAnswer,
} from '../shared/db/schema/attempts.js';

/**
 * Loads the JSON data files in `seed-data/` into the database.
 *
 *   pnpm db:seed:json            -> development database (apps/api/.env)
 *   pnpm db:seed:json:test       -> test database        (apps/api/.env.test)
 *   TREEVIA_SEED_DIR=/path pnpm db:seed:json
 *
 * The files are plain JSON so they can be edited, diffed, reviewed or replaced
 * without touching TypeScript:
 *
 *   seed-data/users.json        accounts (admin + educators)
 *   seed-data/assessments.json  assessments, their questions/options and attempts
 *
 * Behaviour (mirrors `seed.ts`):
 * - Refuses to run when NODE_ENV=production.
 * - Refuses test seeds when the database name does not contain "test".
 * - Replaces only previously seeded rows: users ending in @seed.treevia.local
 *   and the assessments they own, plus their questions, options, attempts and
 *   answers. Manually created data is left untouched.
 * - Deterministic UUIDs, so re-running is stable and the files stay small.
 * - Every seeded account uses the password from `users.json`.
 *
 * IDs are derived from the `key` fields, so rename a key only when you intend
 * to create a brand new row.
 */

const SEED_EMAIL_DOMAIN = 'seed.treevia.local';
const SEED_NAMESPACE = '7c2f1a44-5b6e-4d8a-9f31-2e6c8b0a1d55';
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const JOIN_CODE_PREFIX = 'JS';

/* ------------------------------------------------------------------ */
/* File shapes                                                         */
/* ------------------------------------------------------------------ */

const isEmail = (value: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);

const UserFile = z.object({
    $comment: z.string().optional(),
    namespace: z.string().optional(),
    users: z
        .array(
            z.object({
                key: z.string().min(1),
                name: z.string().min(1).max(100),
                email: z.string().min(3).max(255).refine(isEmail, 'must be an email address'),
                password: z.string().min(8),
                role: z.enum(['educator', 'admin']),
            }),
        )
        .min(1),
});

const OptionFile = z.object({
    text: z.string().min(1).max(1000),
    correct: z.boolean(),
});

const QuestionFile = z.object({
    type: z.enum(['MULTIPLE_CHOICE', 'TRUE_FALSE']),
    text: z.string().min(1).max(2000),
    points: z.number().int().min(1).max(100).optional(),
    options: z.array(OptionFile).min(2),
});

const AttemptFile = z.object({
    studentName: z.string().min(1).max(255),
    studentId: z.string().min(1).max(100),
    studentEmail: z.string().min(3).max(255),
    status: z.enum(['IN_PROGRESS', 'SUBMITTED', 'GRADED']).default('IN_PROGRESS'),
    startedDaysAgo: z.number().int().min(0).default(0),
    submittedDaysAgo: z.number().int().min(0).optional(),
    answers: z.array(z.number().int().min(0).nullable()).optional(),
});

const AssessmentFile = z.object({
    key: z.string().min(1),
    title: z.string().min(1).max(255),
    description: z.string().max(255).nullable().optional(),
    status: z.enum(['draft', 'published', 'closed']).default('draft'),
    durationMinutes: z.number().int().min(1).max(600),
    joinCode: z
        .string()
        .regex(/^[A-Z0-9]{6}$/, 'must be 6 uppercase letters/digits')
        .optional(),
    creator: z.string().min(1),
    createdDaysAgo: z.number().int().min(0).default(30),
    questions: z.array(QuestionFile).min(1),
    attempts: z.array(AttemptFile).default([]),
});

const AssessmentDataFile = z.object({
    $comment: z.string().optional(),
    assessments: z.array(AssessmentFile).min(1),
});

type UserFileShape = z.infer<typeof UserFile>;
type AssessmentFileShape = z.infer<typeof AssessmentDataFile>;

/* ------------------------------------------------------------------ */
/* Environment                                                         */
/* ------------------------------------------------------------------ */

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const requestedNodeEnv = process.env.NODE_ENV;
const isTest = requestedNodeEnv === 'test';
const envFile = isTest ? '.env.test' : '.env';
const localEnvFile = isTest ? '.env.test.local' : '.env.local';

dotenv.config({ path: path.join(apiRoot, envFile), override: true, quiet: true });
dotenv.config({ path: path.join(apiRoot, localEnvFile), override: true, quiet: true });

if (requestedNodeEnv === 'production' || process.env.NODE_ENV === 'production') {
    fail('Refusing to seed a production environment. Unset NODE_ENV or use development/test.');
}

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    fail(`DATABASE_URL is not set. Create apps/api/${envFile} with a DATABASE_URL before seeding.`);
}

const targetUrl = new URL(databaseUrl);
const targetDatabase = targetUrl.pathname.replace(/^\//, '') || '(default)';

if (isTest && !targetDatabase.includes('test')) {
    fail(
        `Refusing to seed test data into "${targetDatabase}". ` +
            `Set DATABASE_URL in apps/api/${envFile} to a dedicated test database (e.g. treevia_test_db).`,
    );
}

const seedDir = process.env.TREEVIA_SEED_DIR?.trim() || path.resolve(apiRoot, '../../seed-data');

if (!fs.existsSync(seedDir)) {
    fail(`Seed data directory not found: ${seedDir}`);
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

const pool = new Pool({ connectionString: databaseUrl });
const db = drizzle(pool);

let exitCode = 0;

try {
    const userFile = readJson(path.join(seedDir, 'users.json'));
    const assessmentFile = readJson(path.join(seedDir, 'assessments.json'));

    const parsedUsers = UserFile.parse(userFile);
    const parsedAssessments = AssessmentDataFile.parse(assessmentFile);

    validate(parsedUsers, parsedAssessments);

    console.log('Treevia JSON seed');
    console.log(`  environment : ${isTest ? 'test' : 'development'}`);
    console.log(`  data dir    : ${seedDir}`);
    console.log(
        `  database    : ${targetDatabase} @ ${targetUrl.hostname}:${targetUrl.port || '5432'}`,
    );
    console.log('');

    await clearPreviousSeed();

    const passwordHashes = new Map<string, string>();
    const seedUsers: NewUser[] = [];

    for (const user of parsedUsers.users) {
        let hash = passwordHashes.get(user.password);
        if (!hash) {
            hash = await argon2.hash(user.password, {
                type: argon2.argon2id,
                memoryCost: 65536,
                timeCost: 3,
                parallelism: 4,
            });
            passwordHashes.set(user.password, hash);
        }

        seedUsers.push({
            id: seedId('user', user.key),
            name: user.name,
            email: user.email,
            passwordHash: hash,
            role: user.role,
        });
    }

    const userIdByKey = new Map(
        seedUsers.map((row, index) => [parsedUsers.users[index]!.key, row.id!]),
    );
    const usedJoinCodes = await loadExistingJoinCodes();

    const assessmentRows: NewAssessment[] = [];
    const questionRows: NewQuestion[] = [];
    const optionRows: NewQuestionOption[] = [];
    const attemptRows: NewAttempt[] = [];
    const answerRows: NewAttemptAnswer[] = [];

    for (const assessment of parsedAssessments.assessments) {
        const creatorId = userIdByKey.get(assessment.creator);
        if (!creatorId) {
            throw new Error(
                `Assessment "${assessment.key}" references unknown creator "${assessment.creator}".`,
            );
        }

        const createdAt = daysAgo(assessment.createdDaysAgo);
        const publishedAt =
            assessment.status === 'draft'
                ? null
                : clampDate(new Date(createdAt.getTime() + 24 * 60 * 60 * 1000));

        const assessmentId = seedId('assessment', assessment.key);

        assessmentRows.push({
            id: assessmentId,
            creator_id: creatorId,
            title: assessment.title,
            description: assessment.description ?? null,
            status: assessment.status,
            durationMinutes: assessment.durationMinutes,
            joinCode: resolveJoinCode(assessment.joinCode, usedJoinCodes, assessment.key),
            publishedAt,
            createdAt,
            updatedAt: clampDate(new Date(createdAt.getTime() + 60 * 60 * 1000)),
        });

        assessment.questions.forEach((question, questionIndex) => {
            const questionId = seedId('question', `${assessment.key}:${questionIndex + 1}`);

            questionRows.push({
                id: questionId,
                assessmentId,
                questionType: question.type,
                questionText: question.text,
                points: question.points ?? 1,
                position: questionIndex,
                createdAt,
                updatedAt: createdAt,
            });

            question.options.forEach((option, optionIndex) => {
                const optionId = seedId(
                    'option',
                    `${assessment.key}:${questionIndex + 1}:${optionIndex + 1}`,
                );
                optionRows.push({
                    id: optionId,
                    questionId,
                    optionText: option.text,
                    position: optionIndex,
                    isCorrect: option.correct,
                    createdAt,
                    updatedAt: createdAt,
                });
            });
        });

        assessment.attempts.forEach((attempt, attemptIndex) => {
            const startedAt = daysAgo(attempt.startedDaysAgo);
            const submittedAt =
                attempt.status === 'IN_PROGRESS' || attempt.submittedDaysAgo === undefined
                    ? null
                    : clampDate(daysAgo(attempt.submittedDaysAgo), startedAt);

            const attemptId = seedId('attempt', `${assessment.key}:${attemptIndex + 1}`);

            attemptRows.push({
                id: attemptId,
                assessmentId,
                studentName: attempt.studentName,
                studentId: attempt.studentId,
                studentEmail: attempt.studentEmail,
                status: attempt.status,
                token: tokenFor(`${assessment.key}:${attemptIndex + 1}`),
                startedAt,
                submittedAt,
                createdAt: startedAt,
                updatedAt: submittedAt ?? startedAt,
            });

            (attempt.answers ?? []).forEach((optionIndex, questionIndex) => {
                if (optionIndex === null) return;

                const questionId = seedId('question', `${assessment.key}:${questionIndex + 1}`);
                const optionId = seedId(
                    'option',
                    `${assessment.key}:${questionIndex + 1}:${optionIndex + 1}`,
                );

                answerRows.push({
                    id: seedId(
                        'answer',
                        `${assessment.key}:${attemptIndex + 1}:${questionIndex + 1}`,
                    ),
                    attemptId,
                    questionId,
                    selectedOptionId: optionId,
                    createdAt: submittedAt ?? startedAt,
                    updatedAt: submittedAt ?? startedAt,
                });
            });
        });
    }

    console.log('Inserting:');
    console.log(`  users            ${seedUsers.length}`);
    console.log(`  assessments      ${assessmentRows.length}`);
    console.log(`  questions        ${questionRows.length}`);
    console.log(`  question_options ${optionRows.length}`);
    console.log(`  attempts         ${attemptRows.length}`);
    console.log(`  attempt_answers  ${answerRows.length}`);
    console.log('');

    await insertAll(seedUsers, (batch) => db.insert(users).values(batch));
    await insertAll(assessmentRows, (batch) => db.insert(assessments).values(batch));
    await insertAll(questionRows, (batch) => db.insert(questions).values(batch));
    await insertAll(optionRows, (batch) => db.insert(questionOptions).values(batch));
    await insertAll(attemptRows, (batch) => db.insert(attempts).values(batch));
    await insertAll(answerRows, (batch) => db.insert(attemptAnswers).values(batch));

    console.log('Seed complete.');
    console.log('');
    console.log('Sign in with:');
    for (const user of parsedUsers.users.slice(0, 3)) {
        console.log(`  ${user.email.padEnd(32)} ${user.password}`);
    }
    if (parsedUsers.users.length > 3) {
        console.log(`  … and ${parsedUsers.users.length - 3} more from users.json`);
    }
    console.log('');
    console.log('Join codes (published/closed assessments):');
    for (const row of assessmentRows) {
        if (row.status === 'draft') continue;
        console.log(`  ${row.joinCode}  ${row.title}`);
    }
} catch (error) {
    console.error('\nJSON seed failed\n');

    if (error instanceof z.ZodError) {
        for (const issue of error.issues) {
            console.error(`  ${issue.path.join('.') || '(root)'}: ${issue.message}`);
        }
    } else if (error instanceof Error) {
        console.error(`  ${error.message}`);
        const cause = error.cause as { code?: string; detail?: string; hint?: string } | undefined;
        if (cause?.code) console.error(`  code   : ${cause.code}`);
        if (cause?.detail) console.error(`  detail : ${cause.detail}`);
        if (cause?.hint) console.error(`  hint   : ${cause.hint}`);
    } else {
        console.error(`  ${String(error)}`);
    }

    console.error('');
    exitCode = 1;
} finally {
    await pool.end();
}

process.exitCode = exitCode;

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

function validate(usersFile: UserFileShape, assessmentFile: AssessmentFileShape): void {
    const keys = new Set<string>();

    for (const user of usersFile.users) {
        if (keys.has(user.key)) throw new Error(`Duplicate key "${user.key}" in users.json.`);
        keys.add(user.key);
    }

    const assessmentKeys = new Set<string>();

    for (const assessment of assessmentFile.assessments) {
        if (assessmentKeys.has(assessment.key)) {
            throw new Error(`Duplicate key "${assessment.key}" in assessments.json.`);
        }
        assessmentKeys.add(assessment.key);

        for (const [index, question] of assessment.questions.entries()) {
            const correctCount = question.options.filter((option) => option.correct).length;

            if (correctCount !== 1) {
                throw new Error(
                    `Assessment "${assessment.key}" question ${index + 1} has ${correctCount} correct options; exactly 1 is required.`,
                );
            }

            if (question.type === 'TRUE_FALSE' && question.options.length !== 2) {
                throw new Error(
                    `Assessment "${assessment.key}" question ${index + 1} is TRUE_FALSE and must have exactly 2 options.`,
                );
            }
        }

        for (const [index, attempt] of assessment.attempts.entries()) {
            const answers = attempt.answers ?? [];
            const finished = attempt.status !== 'IN_PROGRESS';

            if (finished && answers.length !== assessment.questions.length) {
                throw new Error(
                    `Assessment "${assessment.key}" attempt ${index + 1} (${attempt.status}) needs ` +
                        `${assessment.questions.length} answers, got ${answers.length}.`,
                );
            }

            if (finished && answers.some((answer) => answer === null)) {
                throw new Error(
                    `Assessment "${assessment.key}" attempt ${index + 1} (${attempt.status}) has unanswered questions; ` +
                        `use status IN_PROGRESS instead.`,
                );
            }

            if (attempt.status === 'IN_PROGRESS' && attempt.submittedDaysAgo !== undefined) {
                throw new Error(
                    `Assessment "${assessment.key}" attempt ${index + 1} is IN_PROGRESS but has submittedDaysAgo.`,
                );
            }

            answers.forEach((answer, questionIndex) => {
                if (answer === null) return;
                const optionCount = assessment.questions[questionIndex]?.options.length ?? 0;
                if (answer >= optionCount) {
                    throw new Error(
                        `Assessment "${assessment.key}" attempt ${index + 1}: answer ${answer} for question ` +
                            `${questionIndex + 1} is out of range (0-${optionCount - 1}).`,
                    );
                }
            });
        }
    }
}

/* ------------------------------------------------------------------ */
/* Database helpers                                                    */
/* ------------------------------------------------------------------ */

async function clearPreviousSeed(): Promise<void> {
    const emailPattern = `%@${SEED_EMAIL_DOMAIN}`;
    const titlePattern = '[Seed]%';
    const seedAssessmentFilter = sql`(
        s.title like ${titlePattern}
        or s.creator_id in (select id from users where email like ${emailPattern})
    )`;

    await db.execute(sql`
        delete from attempt_answers
        where attempt_id in (
            select a.id
            from attempts a
            join assessments s on s.id = a.assessment_id
            where ${seedAssessmentFilter}
        )
    `);

    await db.execute(sql`
        delete from attempts
        where assessment_id in (
            select s.id
            from assessments s
            where ${seedAssessmentFilter}
        )
    `);

    await db.execute(sql`
        delete from question_options
        where question_id in (
            select q.id
            from questions q
            join assessments s on s.id = q.assessment_id
            where ${seedAssessmentFilter}
        )
    `);

    await db.execute(sql`
        delete from questions
        where assessment_id in (
            select s.id
            from assessments s
            where ${seedAssessmentFilter}
        )
    `);

    await db.execute(sql`
        delete from assessments s
        where ${seedAssessmentFilter}
    `);

    await db.execute(sql`
        delete from sessions
        where user_id in (select id from users where email like ${emailPattern})
    `);

    await db.execute(sql`
        delete from users
        where email like ${emailPattern}
    `);
}

async function loadExistingJoinCodes(): Promise<Set<string>> {
    const rows = await db.select({ joinCode: assessments.joinCode }).from(assessments);
    return new Set(rows.map((row) => row.joinCode));
}

async function insertAll<T>(rows: T[], insert: (batch: T[]) => Promise<unknown>): Promise<void> {
    const batchSize = 500;

    for (let i = 0; i < rows.length; i += batchSize) {
        await insert(rows.slice(i, i + batchSize));
    }
}

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

function readJson(filePath: string): unknown {
    if (!fs.existsSync(filePath)) {
        fail(`Missing seed file: ${filePath}`);
    }

    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
        fail(`${filePath} is not valid JSON: ${(error as Error).message}`);
    }
}

function seedId(kind: string, key: string): string {
    return uuidv5(`${kind}:${key}`, SEED_NAMESPACE);
}

function tokenFor(key: string): string {
    return createHash('sha256').update(`treevia-attempt:${key}`).digest('hex');
}

function daysAgo(days: number): Date {
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function clampDate(date: Date, floor?: Date): Date {
    const now = new Date();
    const clamped = date.getTime() > now.getTime() ? now : date;
    if (floor && clamped.getTime() < floor.getTime()) return floor;
    return clamped;
}

function resolveJoinCode(requested: string | undefined, used: Set<string>, key: string): string {
    if (requested && !used.has(requested)) {
        used.add(requested);
        return requested;
    }

    let offset = 0;

    for (;;) {
        const seed = `${key}:${offset}`;
        let value = 0;
        for (let i = 0; i < seed.length; i += 1) value = (value * 31 + seed.charCodeAt(i)) >>> 0;

        let suffix = '';
        for (let i = 0; i < 6 - JOIN_CODE_PREFIX.length; i += 1) {
            suffix = JOIN_CODE_ALPHABET[value % JOIN_CODE_ALPHABET.length] + suffix;
            value = Math.floor(value / JOIN_CODE_ALPHABET.length) + 1;
        }

        const code = `${JOIN_CODE_PREFIX}${suffix}`;

        if (!used.has(code)) {
            used.add(code);
            return code;
        }

        offset += 1;
    }
}

function fail(message: string): never {
    console.error(`\nJSON seed setup error\n\n  ${message}\n`);
    process.exit(1);
}
