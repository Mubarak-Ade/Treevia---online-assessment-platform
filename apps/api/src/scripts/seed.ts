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
 * Development seed data.
 *
 *   pnpm db:seed          -> development database (apps/api/.env)
 *   pnpm db:seed:test     -> test database       (apps/api/.env.test)
 *
 * Behaviour:
 * - Refuses to run when NODE_ENV=production.
 * - Refuses test seeds when the database name does not contain "test".
 * - Replaces only previously seeded rows: users ending in @seed.treevia.local
 *   and assessments whose title starts with "[Seed] ", plus their questions,
 *   options, attempts, and answers. Manually created data is left untouched.
 * - Uses deterministic UUIDs and content, so re-running is stable.
 *
 * Every seeded account uses the password printed at the end of the run.
 * Sessions are intentionally not seeded: refresh tokens are opaque secrets and
 * fake session rows would not be usable.
 */

const SEED_NAMESPACE = 'e7a3b6c0-5f4d-4c2a-9b1e-3d8f7a6c5b40';
const SEED_TITLE_PREFIX = '[Seed] ';
const SEED_EMAIL_DOMAIN = 'seed.treevia.local';
const SEED_PASSWORD = 'SeedPass123!';

const COUNTS = {
    educators: 11,
    assessments: 60,
    drafts: 14,
    published: 36,
    closed: 10,
    minQuestions: 5,
    maxQuestions: 12,
    minAttemptsPerAssessment: 10,
    maxAttemptsPerAssessment: 40,
};

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const requestedNodeEnv = process.env.NODE_ENV;
const isTest = requestedNodeEnv === 'test';
const envFile = isTest ? '.env.test' : '.env';
const localEnvFile = isTest ? '.env.test.local' : '.env.local';

dotenv.config({ path: path.join(apiRoot, envFile), override: true, quiet: true });
dotenv.config({ path: path.join(apiRoot, localEnvFile), override: true, quiet: true });

// Check the value from the command line too: dotenv uses `override`, so a
// NODE_ENV inside the env file would otherwise mask an explicit production run.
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

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type AssessmentStatus = 'draft' | 'published' | 'closed';
type QuestionType = 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED';

interface SeedOption {
    id: string;
    questionId: string;
    optionText: string;
    position: number;
    isCorrect: boolean;
    createdAt: Date;
    updatedAt: Date;
}

interface SeedQuestion {
    id: string;
    assessmentId: string;
    questionType: QuestionType;
    questionText: string;
    points: number;
    position: number;
    createdAt: Date;
    updatedAt: Date;
    options: SeedOption[];
}

interface SeedAssessment {
    row: NewAssessment;
    subject: string;
    status: AssessmentStatus;
    durationMinutes: number;
    questions: SeedQuestion[];
}

/* ------------------------------------------------------------------ */
/* Deterministic helpers                                               */
/* ------------------------------------------------------------------ */

function createRng(seed: number) {
    let state = seed >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const rng = createRng(0x5eed2026);

const randInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const chance = (probability: number) => rng() < probability;
const pick = <T>(items: readonly T[]): T => items[randInt(0, items.length - 1)];

function shuffled<T>(items: T[]): T[] {
    const copy = [...items];

    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = randInt(0, i);
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    return copy;
}

const seedId = (kind: string, key: string | number) => uuidv5(`${kind}:${key}`, SEED_NAMESPACE);

const now = new Date();
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

/* ------------------------------------------------------------------ */
/* Reference data                                                      */
/* ------------------------------------------------------------------ */

const educatorNames = [
    'Dr. Maya Chen',
    'Prof. Daniel Okafor',
    'Dr. Priya Raghavan',
    'Prof. Liam O’Connor',
    'Dr. Sofia Almeida',
    'Prof. Noah Bergström',
    'Dr. Amara Nwosu',
    'Prof. Kenji Watanabe',
    'Dr. Elena Petrova',
    'Prof. Marcus Reid',
    'Dr. Leila Haddad',
];

const studentNames = [
    'Aarav Sharma',
    'Aisha Bello',
    'Amelia Foster',
    'Andrés García',
    'Anika Patel',
    'Benjamin Kim',
    'Camila Rojas',
    'Chloe Martin',
    'Daniel Mwangi',
    'Emma Johansson',
    'Ethan Wright',
    'Fatima Zahra',
    'Gabriel Silva',
    'Grace Osei',
    'Haruto Sato',
    'Isabella Rossi',
    'Jacob Cohen',
    'Jasmine Singh',
    'Jonas Weber',
    'Layla Hassan',
    'Lucas Dubois',
    'Mia Novak',
    'Nathan Brooks',
    'Nina Kovač',
    'Omar Farouk',
    'Priya Desai',
    'Rafael Costa',
    'Sara Lindqvist',
    'Tariq Rahman',
    'Zoe Mitchell',
];

const subjects = [
    'Introduction to Databases',
    'Data Structures',
    'Operating Systems',
    'Computer Networks',
    'Software Engineering',
    'Discrete Mathematics',
    'Web Development',
    'Design and Analysis of Algorithms',
    'Cybersecurity Fundamentals',
    'Machine Learning Basics',
    'Cloud Computing',
    'Human-Computer Interaction',
    'Digital Logic',
    'Compiler Design',
    'Distributed Systems',
];

const qualifiers = [
    'Midterm Exam',
    'Final Exam',
    'Quiz 1',
    'Quiz 2',
    'Practice Test',
    'Unit Assessment',
];

interface McqTemplate {
    text: string;
    options: string[];
    correctIndex: number;
}

const mcqTemplates: McqTemplate[] = [
    {
        text: 'Which data structure follows first-in, first-out (FIFO) order?',
        options: ['Queue', 'Stack', 'Binary tree', 'Hash table'],
        correctIndex: 0,
    },
    {
        text: 'What is the average time complexity of binary search on a sorted array?',
        options: ['O(log n)', 'O(n)', 'O(n log n)', 'O(1)'],
        correctIndex: 0,
    },
    {
        text: 'Which HTTP status code means "Not Found"?',
        options: ['200', '301', '404', '500'],
        correctIndex: 2,
    },
    {
        text: 'Which SQL clause filters rows after grouping?',
        options: ['WHERE', 'HAVING', 'ORDER BY', 'GROUP BY'],
        correctIndex: 1,
    },
    {
        text: 'Which normal form removes partial dependencies on a composite key?',
        options: ['First normal form', 'Second normal form', 'Third normal form', 'BCNF'],
        correctIndex: 1,
    },
    {
        text: 'What does a primary key guarantee?',
        options: [
            'Uniqueness and non-nullness',
            'Uniqueness only',
            'Non-nullness only',
            'Index-free lookups',
        ],
        correctIndex: 0,
    },
    {
        text: 'Which transport protocol is connection-oriented?',
        options: ['UDP', 'TCP', 'ICMP', 'ARP'],
        correctIndex: 1,
    },
    {
        text: 'Which of these is a document-oriented NoSQL database?',
        options: ['PostgreSQL', 'MongoDB', 'MySQL', 'SQLite'],
        correctIndex: 1,
    },
    {
        text: 'What is the time complexity of reading an array element by index?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'],
        correctIndex: 0,
    },
    {
        text: 'Which OSI layer is responsible for routing between networks?',
        options: ['Data link', 'Network', 'Transport', 'Application'],
        correctIndex: 1,
    },
    {
        text: 'Which statement best describes a deadlock?',
        options: [
            'Processes wait on each other indefinitely',
            'A process finishes before its deadline',
            'A cache entry expires',
            'A query returns too many rows',
        ],
        correctIndex: 0,
    },
    {
        text: 'Which Git command creates a new branch and switches to it?',
        options: ['git branch', 'git checkout -b', 'git merge', 'git rebase'],
        correctIndex: 1,
    },
    {
        text: 'Which of these is a symmetric encryption algorithm?',
        options: ['RSA', 'AES', 'ECDSA', 'Diffie–Hellman'],
        correctIndex: 1,
    },
    {
        text: 'What does CSS `display: flex` enable?',
        options: ['Flexbox layout', 'Grid layout', 'Absolute positioning', '3D transforms'],
        correctIndex: 0,
    },
    {
        text: 'Which React hook is used to run side effects after rendering?',
        options: ['useState', 'useEffect', 'useMemo', 'useRef'],
        correctIndex: 1,
    },
    {
        text: 'Which HTTP method is idempotent by definition?',
        options: ['POST', 'PATCH', 'PUT', 'TRACE'],
        correctIndex: 2,
    },
    {
        text: 'What does indexing a database column primarily improve?',
        options: ['Read performance', 'Write performance', 'Storage usage', 'Backup speed'],
        correctIndex: 0,
    },
    {
        text: 'Which of these is a valid IPv4 address?',
        options: ['192.168.1.1', '256.1.1.1', '192.168.1', '10.0.0.256'],
        correctIndex: 0,
    },
    {
        text: 'What is encapsulation in object-oriented programming?',
        options: [
            'Bundling data and behavior while hiding internals',
            'Inheriting from multiple classes',
            'Converting objects to JSON',
            'Running code in parallel',
        ],
        correctIndex: 0,
    },
    {
        text: 'Which testing level validates individual functions in isolation?',
        options: ['Unit testing', 'Integration testing', 'System testing', 'Acceptance testing'],
        correctIndex: 0,
    },
    {
        text: 'What is the main purpose of a load balancer?',
        options: [
            'Distribute traffic across servers',
            'Encrypt stored data',
            'Collect application logs',
            'Compile source code',
        ],
        correctIndex: 0,
    },
    {
        text: 'Which of these is a distributed version control system?',
        options: ['Docker', 'Git', 'Kubernetes', 'Jenkins'],
        correctIndex: 1,
    },
    {
        text: 'Which data structure uses a hash function to map keys to buckets?',
        options: ['Linked list', 'Hash table', 'Heap', 'Trie'],
        correctIndex: 1,
    },
    {
        text: 'What does ACID stand for in databases?',
        options: [
            'Atomicity, Consistency, Isolation, Durability',
            'Access, Control, Index, Data',
            'Aggregation, Caching, Integrity, Distribution',
            'Atomicity, Concurrency, Indexing, Durability',
        ],
        correctIndex: 0,
    },
];

interface TfTemplate {
    text: string;
    answer: boolean;
}

const tfTemplates: TfTemplate[] = [
    { text: 'A stack follows last-in, first-out (LIFO) order.', answer: true },
    { text: 'TCP is a connectionless protocol.', answer: false },
    { text: 'A foreign key column may contain NULL values.', answer: true },
    { text: 'Adding an index always speeds up writes.', answer: false },
    { text: 'HTTP is stateless by design.', answer: true },
    { text: 'REST APIs must use XML payloads.', answer: false },
    { text: 'A hash table offers average O(1) key lookup.', answer: true },
    { text: 'The SQL DELETE statement removes the table definition.', answer: false },
    { text: 'TLS provides encryption for data in transit.', answer: true },
    { text: 'Unit tests typically run against the production database.', answer: false },
    { text: 'Docker containers share the host operating system kernel.', answer: true },
    { text: 'A primary key may contain duplicate values.', answer: false },
];

const durations = [15, 20, 30, 45, 60, 90, 120];

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

const pool = new Pool({ connectionString: databaseUrl });
const db = drizzle(pool);

let exitCode = 0;

try {
    const hasLocalEnvFile = fs.existsSync(path.join(apiRoot, localEnvFile));

    console.log('Treevia seed');
    console.log(`  environment : ${isTest ? 'test' : 'development'}`);
    console.log(
        `  env file    : apps/api/${hasLocalEnvFile ? `${envFile} + ${localEnvFile}` : envFile}`,
    );
    console.log(
        `  database    : ${targetDatabase} @ ${targetUrl.hostname}:${targetUrl.port || '5432'}`,
    );
    console.log('');

    await clearPreviousSeed();

    const passwordHash = await argon2.hash(SEED_PASSWORD, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 4,
    });

    const seedUsers = buildUsers(passwordHash);
    const usedJoinCodes = await loadExistingJoinCodes();
    const seedAssessments = buildAssessments(seedUsers, usedJoinCodes);

    const questionRows = seedAssessments.flatMap((assessment) =>
        assessment.questions.map(toQuestionRow),
    );
    const optionRows = seedAssessments.flatMap((assessment) =>
        assessment.questions.flatMap((question) => question.options.map(toOptionRow)),
    );
    const { attemptRows, answerRows } = buildAttempts(seedAssessments);

    console.log('Generated:');
    console.log(`  users            ${seedUsers.length}`);
    console.log(`  assessments      ${seedAssessments.length}`);
    console.log(`  questions        ${questionRows.length}`);
    console.log(`  question_options ${optionRows.length}`);
    console.log(`  attempts         ${attemptRows.length}`);
    console.log(`  attempt_answers  ${answerRows.length}`);
    console.log('');
    console.log('Inserting...');

    await insertAll(seedUsers, (batch) => db.insert(users).values(batch));
    await insertAll(
        seedAssessments.map((assessment) => assessment.row),
        (batch) => db.insert(assessments).values(batch),
    );
    await insertAll(questionRows, (batch) => db.insert(questions).values(batch));
    await insertAll(optionRows, (batch) => db.insert(questionOptions).values(batch));
    await insertAll(attemptRows, (batch) => db.insert(attempts).values(batch));
    await insertAll(answerRows, (batch) => db.insert(attemptAnswers).values(batch));

    const statusCounts = countBy(seedAssessments, (assessment) => assessment.status);
    const attemptCounts = countBy(attemptRows, (attempt) => attempt.status ?? 'IN_PROGRESS');

    console.log('');
    console.log('Seed complete.');
    console.log('');
    console.log(
        `  assessments      ${seedAssessments.length}  ` +
            `(draft ${statusCounts.draft ?? 0}, published ${statusCounts.published ?? 0}, closed ${statusCounts.closed ?? 0})`,
    );
    console.log(
        `  attempts         ${attemptRows.length}  ` +
            `(in progress ${attemptCounts.IN_PROGRESS ?? 0}, submitted ${attemptCounts.SUBMITTED ?? 0}, graded ${attemptCounts.GRADED ?? 0})`,
    );
    console.log('');
    console.log('Sign in with:');
    console.log(`  admin@${SEED_EMAIL_DOMAIN}       / ${SEED_PASSWORD}`);
    console.log(`  educator1@${SEED_EMAIL_DOMAIN}   / ${SEED_PASSWORD}`);
    console.log(`  educator2@${SEED_EMAIL_DOMAIN}   / ${SEED_PASSWORD}`);
    console.log('');
    console.log(
        `Seeded assessments are titled "${SEED_TITLE_PREFIX}…" and are replaced on the next seed run.`,
    );
} catch (error) {
    console.error('\nSeed failed\n');

    if (error instanceof Error) {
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
/* Builders                                                            */
/* ------------------------------------------------------------------ */

function buildUsers(passwordHash: string): NewUser[] {
    const rows: NewUser[] = [
        {
            id: seedId('user', 'admin'),
            name: 'Seed Administrator',
            email: `admin@${SEED_EMAIL_DOMAIN}`,
            passwordHash,
            role: 'admin',
        },
    ];

    for (let i = 0; i < COUNTS.educators; i += 1) {
        rows.push({
            id: seedId('user', `educator-${i + 1}`),
            name: educatorNames[i % educatorNames.length],
            email: `educator${i + 1}@${SEED_EMAIL_DOMAIN}`,
            passwordHash,
            role: 'educator',
        });
    }

    return rows;
}

async function loadExistingJoinCodes(): Promise<Set<string>> {
    const rows = await db.select({ joinCode: assessments.joinCode }).from(assessments);
    return new Set(rows.map((row) => row.joinCode));
}

function buildAssessments(seedUsers: NewUser[], usedJoinCodes: Set<string>): SeedAssessment[] {
    const statusPlan: AssessmentStatus[] = shuffled([
        ...Array<AssessmentStatus>(COUNTS.drafts).fill('draft'),
        ...Array<AssessmentStatus>(COUNTS.published).fill('published'),
        ...Array<AssessmentStatus>(COUNTS.closed).fill('closed'),
    ]);

    const generated: SeedAssessment[] = [];
    const educators = seedUsers.filter((user) => user.role === 'educator');

    for (let i = 0; i < COUNTS.assessments; i += 1) {
        const status = statusPlan[i] ?? 'draft';
        const subject = subjects[i % subjects.length];
        const qualifier = qualifiers[Math.floor(i / subjects.length) % qualifiers.length];
        const durationMinutes = pick(durations);
        const id = seedId('assessment', i + 1);
        const creator = educators[i % educators.length];
        const createdAt = minutesAgo(randInt(2 * 24 * 60, 180 * 24 * 60));
        const updatedAt = clampDate(
            new Date(createdAt.getTime() + randInt(60, 30 * 24 * 60) * 60_000),
        );
        const publishedAt =
            status === 'draft'
                ? null
                : clampDate(
                      new Date(createdAt.getTime() + randInt(60, 7 * 24 * 60) * 60_000),
                  );
        const row: NewAssessment = {
            id,
            creator_id: creator.id,
            title: `${SEED_TITLE_PREFIX}${subject} — ${qualifier}`,
            description: `${qualifier} for ${subject}. Seeded demo data for local development.`,
            status,
            durationMinutes,
            joinCode: nextJoinCode(i, usedJoinCodes),
            publishedAt,
            createdAt,
            updatedAt,
        };

        const assessment: SeedAssessment = {
            row,
            subject,
            status,
            durationMinutes,
            questions: [],
        };

        const questionCount = randInt(COUNTS.minQuestions, COUNTS.maxQuestions);

        for (let q = 0; q < questionCount; q += 1) {
            assessment.questions.push(
                buildQuestion(assessment, q, i, createdAt, updatedAt),
            );
        }

        generated.push(assessment);
    }

    return generated;
}

function buildQuestion(
    assessment: SeedAssessment,
    index: number,
    assessmentIndex: number,
    createdAt: Date,
    updatedAt: Date,
): SeedQuestion {
    const id = seedId('question', `${assessmentIndex + 1}:${index + 1}`);
    const useTrueFalse = chance(0.3);

    let questionType: QuestionType;
    let questionText: string;
    let optionTexts: string[];
    let correctIndex: number;
    let points: number;

    if (useTrueFalse) {
        const template = tfTemplates[(assessmentIndex * 7 + index) % tfTemplates.length];
        questionType = 'TRUE_FALSE';
        questionText = `${assessment.subject}: ${template.text}`;
        optionTexts = ['True', 'False'];
        correctIndex = template.answer ? 0 : 1;
        points = 1;
    } else {
        const template = mcqTemplates[(assessmentIndex * 11 + index) % mcqTemplates.length];
        questionType = 'MULTIPLE_CHOICE';
        questionText = `${assessment.subject}: ${template.text}`;

        // Rotate options so repeated templates do not always look identical.
        const shift = randInt(0, template.options.length - 1);
        optionTexts = template.options.map(
            (_option, optionIndex) =>
                template.options[(optionIndex + shift) % template.options.length],
        );
        correctIndex =
            (template.correctIndex - shift + template.options.length) % template.options.length;
        points = pick([1, 2, 3, 5]);
    }

    const options: SeedOption[] = optionTexts.map((optionText, optionIndex) => ({
        id: seedId('option', `${assessmentIndex + 1}:${index + 1}:${optionIndex + 1}`),
        questionId: id,
        optionText,
        position: optionIndex,
        isCorrect: optionIndex === correctIndex,
        createdAt,
        updatedAt,
    }));

    return {
        id,
        assessmentId: assessment.row.id,
        questionType,
        questionText,
        points,
        position: index,
        createdAt,
        updatedAt,
        options,
    };
}

function toQuestionRow(question: SeedQuestion): NewQuestion {
    return {
        id: question.id,
        assessmentId: question.assessmentId,
        questionType: question.questionType,
        questionText: question.questionText,
        points: question.points,
        position: question.position,
        createdAt: question.createdAt,
        updatedAt: question.updatedAt,
    };
}

function toOptionRow(option: SeedOption): NewQuestionOption {
    return {
        id: option.id,
        questionId: option.questionId,
        optionText: option.optionText,
        position: option.position,
        isCorrect: option.isCorrect,
        createdAt: option.createdAt,
        updatedAt: option.updatedAt,
    };
}

function buildAttempts(seedAssessments: SeedAssessment[]): {
    attemptRows: NewAttempt[];
    answerRows: NewAttemptAnswer[];
} {
    const attemptRows: NewAttempt[] = [];
    const answerRows: NewAttemptAnswer[] = [];

    seedAssessments.forEach((assessment, assessmentIndex) => {
        if (assessment.status === 'draft') {
            return;
        }

        const attemptCount = randInt(
            COUNTS.minAttemptsPerAssessment,
            COUNTS.maxAttemptsPerAssessment,
        );

        for (let n = 0; n < attemptCount; n += 1) {
            const status: AttemptStatus =
                assessment.status === 'closed'
                    ? chance(0.65)
                        ? 'GRADED'
                        : 'SUBMITTED'
                    : chance(0.1)
                      ? 'IN_PROGRESS'
                      : chance(0.35)
                        ? 'GRADED'
                        : 'SUBMITTED';

            const startedAt =
                status === 'IN_PROGRESS'
                    ? minutesAgo(
                          randInt(1, Math.max(2, Math.floor(assessment.durationMinutes * 0.7))),
                      )
                    : minutesAgo(randInt(assessment.durationMinutes + 30, 45 * 24 * 60));

            const submittedAt =
                status === 'IN_PROGRESS'
                    ? null
                    : clampDate(
                          new Date(
                              startedAt.getTime() +
                                  randInt(
                                      Math.max(3, Math.floor(assessment.durationMinutes * 0.25)),
                                      assessment.durationMinutes,
                                  ) *
                                      60_000,
                          ),
                      );

            const attemptId = seedId('attempt', `${assessmentIndex + 1}:${n + 1}`);
            const studentNumber = String(n + 1).padStart(3, '0');
            const assessmentNumber = String(assessmentIndex + 1).padStart(2, '0');

            attemptRows.push({
                id: attemptId,
                assessmentId: assessment.row.id,
                studentName: studentNames[(assessmentIndex * 5 + n) % studentNames.length],
                studentId: `STU-${assessmentNumber}-${studentNumber}`,
                studentEmail: `student${studentNumber}.a${assessmentNumber}@${SEED_EMAIL_DOMAIN}`,
                status,
                token: createHash('sha256')
                    .update(`seed-attempt-token-${assessmentIndex + 1}-${n + 1}`)
                    .digest('hex'),
                startedAt,
                submittedAt,
                createdAt: startedAt,
                updatedAt: submittedAt ?? startedAt,
            });

            if (status === 'IN_PROGRESS' || !submittedAt) {
                continue;
            }

            const coverage = status === 'GRADED' ? 1 : 0.7 + rng() * 0.3;

            assessment.questions.forEach((question, questionIndex) => {
                if (status !== 'GRADED' && rng() > coverage) {
                    return;
                }

                const correctOption =
                    question.options.find((option) => option.isCorrect) ?? question.options[0];
                const selectedOption =
                    status === 'GRADED' && chance(0.72) ? correctOption : pick(question.options);
                const elapsedMs = submittedAt.getTime() - startedAt.getTime();
                const answeredAt = new Date(
                    startedAt.getTime() + Math.floor(rng() * Math.max(1, elapsedMs)),
                );

                answerRows.push({
                    id: seedId('answer', `${assessmentIndex + 1}:${n + 1}:${questionIndex + 1}`),
                    attemptId,
                    questionId: question.id,
                    selectedOptionId: selectedOption.id,
                    createdAt: answeredAt,
                    updatedAt: answeredAt,
                });
            });
        }
    });

    return { attemptRows, answerRows };
}

/* ------------------------------------------------------------------ */
/* Database helpers                                                    */
/* ------------------------------------------------------------------ */

async function clearPreviousSeed(): Promise<void> {
    const titlePattern = `${SEED_TITLE_PREFIX}%`;
    const emailPattern = `%@${SEED_EMAIL_DOMAIN}`;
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

async function insertAll<T>(rows: T[], insert: (batch: T[]) => Promise<unknown>): Promise<void> {
    const batchSize = 500;

    for (let i = 0; i < rows.length; i += batchSize) {
        await insert(rows.slice(i, i + batchSize));
    }
}

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

function nextJoinCode(index: number, used: Set<string>): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let offset = 0;

    while (true) {
        let value = index + offset;
        let suffix = '';

        for (let i = 0; i < 4; i += 1) {
            suffix = alphabet[value % alphabet.length] + suffix;
            value = Math.floor(value / alphabet.length);
        }

        const code = `SD${suffix}`;

        if (!used.has(code)) {
            used.add(code);
            return code;
        }

        offset += 1;
    }
}

function clampDate(date: Date): Date {
    return date.getTime() > now.getTime() ? now : date;
}

function countBy<T, K extends string>(
    items: T[],
    key: (item: T) => K,
): Partial<Record<K, number>> {
    return items.reduce<Partial<Record<K, number>>>((counts, item) => {
        const value = key(item);
        counts[value] = (counts[value] ?? 0) + 1;
        return counts;
    }, {});
}

function fail(message: string): never {
    console.error(`\nSeed setup error\n\n  ${message}\n`);
    process.exit(1);
}
