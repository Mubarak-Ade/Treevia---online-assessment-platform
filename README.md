# Treevia

Treevia is an online assessment platform for educators and students. Educators build
assessments from multiple-choice and true/false questions, publish them behind a short
join code, and track participants. Students join from a link, take a timed attempt, and
submit their answers.

The project is a pnpm-workspaces monorepo: a React single-page app, a modular Express
API, a PostgreSQL database managed with Drizzle ORM, and shared TypeScript packages for
contracts and validation.

## Features

**Educator**
- Register / log in with JWT access tokens and rotating refresh-token sessions.
- Create, edit, publish, unpublish, and close assessments.
- Build, edit, and reorder questions in the assessment builder (react-hook-form + Zod).
- Share a six-character join code; view participants per assessment.

**Student**
- Join with a code, confirm the assessment, and enter participant details.
- Take a timed attempt with per-answer and bulk autosave.
- Submit once; expired attempts are auto-submitted and further submissions are rejected.

**Platform**
- Role-aware accounts (`educator`, `admin`) and per-attempt bearer tokens for students.
- Request validation with shared Zod schemas, consistent error envelopes, rate limiting,
  security headers, request logging, and typed API clients.
- Dedicated test database with guard rails, plus a migration runner with readable errors.

> Status: authentication, assessments, questions, and the attempt/submit flow are
> implemented end to end. The grading and analytics API modules and their screens are
> still scaffolds/previews and are not wired to real data yet.

## Tech stack

| Layer | Tools |
| --- | --- |
| Web | React 19, Vite 6, React Router 8, TanStack Query, react-hook-form, Zod, Tailwind CSS 4, Radix UI, Zustand, Axios, Recharts |
| API | Node.js, Express 5, TypeScript (ESM), Drizzle ORM, `pg`, Zod, argon2, jose (JWT), pino, Helmet, express-rate-limit, Nodemailer |
| Database | PostgreSQL 14+, Drizzle Kit migrations |
| Testing | Vitest, Supertest (integration tests against a real test database) |
| Tooling | pnpm 10 workspaces, Prettier, TypeScript project references |

## Repository layout

```
.
├── apps/
│   ├── api/                  Express API
│   │   ├── drizzle/          SQL migrations + journal/snapshots
│   │   └── src/
│   │       ├── app/          Express app, routes, middleware wiring
│   │       ├── config/       Environment validation (envalid)
│   │       ├── modules/      auth, assessments, questions, attempts, grading, analytics
│   │       ├── scripts/      Migration runner with error reporting + seed script
│   │       ├── shared/       DB schema, errors, logger, mail, middleware, utils
│   │       └── tests/        Vitest integration tests
│   └── web/                  React SPA
│       └── src/
│           ├── app/          Router and providers
│           ├── features/     Auth, assessments, questions, attempts, results
│           ├── pages/        Public, educator, and student screens
│           ├── components/   UI primitives and shared components
│           ├── layouts/      Public, educator, assessment workspace
│           ├── lib/          API client, query config, utilities
│           └── stores/       Zustand stores
├── packages/
│   ├── shared/               Error classes and shared DTO types
│   ├── validation/           Zod schemas shared by API and web
│   └── config/               Runtime-neutral defaults
├── package.json              Root scripts and workspace tooling
├── pnpm-workspace.yaml
└── README.md
```

## Prerequisites

- **Node.js 20+**
- **pnpm 10** (`corepack enable` uses the version pinned in `package.json`)
- **PostgreSQL 14+**, either installed locally or in Docker

Docker is optional. The root `db:up` / `db:down` / `db:logs` scripts wrap
`docker compose` and expect a `docker-compose.yml` at the repository root, which is not
included in this checkout. With a local PostgreSQL server, skip them and follow the
manual database steps below.

## Getting started

### 1. Install dependencies

```bash
corepack enable
pnpm install
```

### 2. Create the development database

Run as a PostgreSQL superuser and skip the statements whose objects already exist:

```bash
psql -U postgres -d postgres <<'SQL'
CREATE USER treevia WITH PASSWORD 'treevia_dev_password';
CREATE DATABASE treevia OWNER treevia;
SQL
```

The connection string used below is:

```
postgresql://treevia:treevia_dev_password@localhost:5432/treevia
```

### 3. Create the environment files

Each app loads its own `.env` from its directory (they are git-ignored).

`apps/api/.env`:

```dotenv
NODE_ENV=development
PORT=3001
DATABASE_URL=postgresql://treevia:treevia_dev_password@localhost:5432/treevia
WEB_ORIGIN=http://localhost:5173

# Auth / JWT — replace both secrets outside local development
JWT_ACCESS_SECRET=dev_jwt_access_secret_change_in_production_32_chars_min
JWT_ACCESS_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_DAYS=7
COOKIE_SECRET=dev_cookie_secret_change_in_production

# Optional: only needed when email sending is enabled
SMTP_HOST=localhost
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
EMAIL_FROM=Treevia <noreply@treevia.local>
```

`apps/web/.env`:

```dotenv
# Must include the /api/v1 prefix — the client uses this value as its base URL.
VITE_API_URL=http://localhost:3001/api/v1
WEB_PORT=5173
```

### 4. Apply the migrations

```bash
pnpm db:migrate
```

### 5. (Optional) Load demo data

```bash
pnpm db:seed
```

This adds educators, assessments, questions, attempts, and answers to the development
database. See [Seed data](#seed-data) for the credentials and exact behaviour.

### 6. Start both apps

```bash
pnpm dev
```

- Web: http://localhost:5173
- API health: http://localhost:3001/api/v1/health
- PostgreSQL: `localhost:5432`

`pnpm dev` runs Vite and nodemon (tsx) in parallel. The API restarts on changes under
`apps/api/src`; Vite hot-reloads the web app.

## Environment variables

### API (`apps/api/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `3001` | HTTP port for the API |
| `DATABASE_URL` | — (required) | PostgreSQL connection string |
| `WEB_ORIGIN` | `http://localhost:5173` | Exact CORS origin of the web app |
| `JWT_ACCESS_SECRET` | dev fallback | Access-token signing secret |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access-token lifetime |
| `REFRESH_TOKEN_EXPIRES_DAYS` | `7` | Refresh-session lifetime |
| `COOKIE_SECRET` | dev fallback | Cookie-signing secret |
| `SMTP_*`, `EMAIL_FROM` | localhost / placeholder | Nodemailer configuration (currently unused by the app flows) |

### Web (`apps/web/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | `/api/v1` | API base URL; **must include `/api/v1`** |
| `WEB_PORT` | `5173` | Vite dev-server port; when set, the port is pinned (strict) |

There is no Vite dev proxy. The relative `/api/v1` default targets the Vite server
itself, so set an absolute URL in `apps/web/.env` during local development.

### Ports and CORS

The web origin and API URL must agree. If the default ports are already in use, change
all four values together:

```dotenv
# apps/api/.env
PORT=3002
WEB_ORIGIN=http://localhost:5174

# apps/web/.env
WEB_PORT=5174
VITE_API_URL=http://localhost:3002/api/v1
```

`WEB_ORIGIN` is checked by CORS, and the refresh cookie is scoped to
`/api/v1/auth`, so mismatched ports produce CORS errors and failed session refreshes.
Env files are machine-local: your checkout may already use different ports than the
defaults above, so check `apps/api/.env` and `apps/web/.env` before opening the app.

## Scripts

Run from the repository root:

| Command | Description |
| --- | --- |
| `pnpm dev` | Start API and web dev servers in parallel |
| `pnpm build` | Build both apps |
| `pnpm start` | Run the built API (`node dist/server.js`) |
| `pnpm typecheck` | Type-check every workspace package |
| `pnpm test` | Run the API test suite |
| `pnpm format` | Format the repository with Prettier |
| `pnpm db:generate` | Generate a migration from the Drizzle schema |
| `pnpm db:migrate` | Apply migrations to the development database |
| `pnpm db:migrate:test` | Apply migrations to the test database |
| `pnpm db:seed` | Load demo data into the development database |
| `pnpm db:seed:test` | Load demo data into the test database |
| `pnpm db:seed:json` | Load the editable JSON files in `seed-data/` |
| `pnpm db:seed:json:test` | Load `seed-data/` into the test database |
| `pnpm db:up` / `db:down` / `db:logs` | Docker Compose helpers (require a compose file) |

API-local extras:

```bash
pnpm --filter @treevia/api test:watch
pnpm --filter @treevia/api db:studio
```

## Database and migrations

The schema lives in `apps/api/src/shared/db/schema/` and is applied through SQL
migrations in `apps/api/drizzle/`. Tables:

| Table | Purpose |
| --- | --- |
| `users` | Educators/admins (argon2 password hashes, role) |
| `sessions` | Refresh-token sessions (hashed token, user agent, IP, expiry, revocation) |
| `assessments` | Title, description, duration, join code, `draft` / `published` / `closed` |
| `questions` | Assessment questions with type, points, and position |
| `question_options` | Answer options and the `is_correct` flag |
| `attempts` | Student attempts, hashed attempt token, status, timestamps |
| `attempt_answers` | Selected option per question with a foreign key to `question_options` |

Typical workflow:

```bash
# 1. Edit the Drizzle schema
# 2. Generate a new SQL migration
pnpm db:generate

# 3. Review the generated file under apps/api/drizzle/
# 4. Apply it
pnpm db:migrate
```

`db:migrate` and `db:migrate:test` run `apps/api/src/scripts/migrate.ts`, which:

- prints the environment, env file, and target database before touching anything;
- refuses test migrations when the database name does not contain `test`;
- lists applied and pending migrations;
- on failure, reports the migration file and statement, the PostgreSQL error
  (`message`, `code`, `detail`, `hint`), and a suggested fix.

Migrations execute in one transaction per run, so a failed run leaves the database
unchanged. Do not edit a migration after it has been applied — generate a new one.
The runner warns when an applied file's hash no longer matches the database.

## Seed data

`pnpm db:seed` preloads a realistic demo dataset into the development database:

| Table | Rows |
| --- | --- |
| `users` | 12 (1 admin + 11 educators) |
| `assessments` | 60 (14 draft, 36 published, 10 closed) |
| `questions` | ~520 (MCQ + true/false, positions ordered) |
| `question_options` | ~1,800 (exactly one correct option per question) |
| `attempts` | ~1,150 (in progress, submitted, graded) |
| `attempt_answers` | ~8,300 (always matching an option of the same question) |

Sign in with any seeded account:

```
admin@seed.treevia.local      / SeedPass123!
educator1@seed.treevia.local  / SeedPass123!
…through educator11@seed.treevia.local
```

How it behaves:

- It replaces **only its own data**: users whose email ends in `@seed.treevia.local`
  and assessments titled `[Seed] …`, plus their questions, options, attempts, and
  answers. Manually created records are never deleted.
- IDs and content are deterministic, so running it twice produces the same rows instead
  of duplicates.
- It refuses to run with `NODE_ENV=production`, and refuses test seeds when the target
  database name does not contain `test`.
- `pnpm db:seed:test` loads the same dataset into `treevia_test_db`, which is useful for
  exercising the UI against realistic data.
- Row counts live in the `COUNTS` object at the top of `apps/api/src/scripts/seed.ts`.

### JSON seed files

`pnpm db:seed:json` loads the editable data files in [`seed-data/`](seed-data/) instead of a
generated dataset — the same tables, but written by hand as JSON so you can change names,
questions and join codes without editing TypeScript:

| File | Contents |
| --- | --- |
| `seed-data/users.json` | 1 admin + 6 educators |
| `seed-data/assessments.json` | 6 assessments, 36 questions, 124 options, 34 attempts |

```bash
pnpm db:seed:json                                    # development database
TREEVIA_SEED_DIR=/path/to/data pnpm db:seed:json     # any directory of files
```

Sign in with `admin@seed.treevia.local` / `SeedPass123!`, or join an assessment with
`DBMS42`, `DSTRQ1`, `OSUNIT`, `SWENG9` or `QATST2`. The loader validates every file before
inserting (one correct option per question, answer indexes in range, creators that exist),
replaces only rows it owns, and refuses to run with `NODE_ENV=production`.
See [`seed-data/README.md`](seed-data/README.md) for the full file format.

## Testing

Integration tests use Supertest against the real Express app and a **dedicated test
database**, never the development one.

### One-time setup

```bash
# 1. Create the test database (as a PostgreSQL superuser)
psql -U postgres -d postgres -c "CREATE DATABASE treevia_test_db OWNER treevia;"

# 2. Apply all migrations to the test database
pnpm db:migrate:test
```

Step 2 reads the connection string from `apps/api/.env.test`:

```dotenv
DATABASE_URL=postgresql://treevia:treevia_dev_password@localhost:5432/treevia_test_db
```

### Run

```bash
pnpm test
# or
pnpm --filter @treevia/api test:watch
```

How the test environment is wired:

- `apps/api/src/tests/setups.ts` loads `.env.test`, then an optional git-ignored
  `.env.test.local` override, and forces `NODE_ENV=test`.
- It throws if `DATABASE_URL` is missing or the database name does not contain `test`,
  so a misconfiguration cannot wipe development data.
- Vitest picks up `src/**/*.test.ts` automatically; files live in
  `apps/api/src/tests/` (for example `health.test.ts`, `modules/auth.test.ts`, and
  `assessment-submit.test.ts`).

After a schema change, run `pnpm db:migrate:test` before the suite so the test database
matches the migrations.

## API overview

Base URL: `/api/v1`. Most resources return the resource object directly; errors use a
consistent envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request body",
    "details": [{ "field": "email", "message": "Invalid email address" }]
  }
}
```

Validation failures return **422**; other status codes follow the usual semantics
(`400`, `401`, `403`, `404`, `409`, `410`).

### Authentication

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Public | Create an educator account; returns user + access token, sets refresh cookie |
| `POST` | `/auth/login` | Public | Email/password login |
| `POST` | `/auth/refresh` | Refresh cookie | Rotate the session and issue a new access token |
| `POST` | `/auth/logout` | Refresh cookie | Revoke the session and clear the cookie |
| `GET` | `/auth/me` | Bearer JWT | Current user |

Educator endpoints use `Authorization: Bearer <accessToken>`. Student endpoints use
`Authorization: Bearer <attemptToken>`, the raw token returned when the attempt is
created.

### Assessments and questions

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/assessments` | Create an assessment (educator/admin) |
| `GET` | `/assessments` | List assessments |
| `GET` | `/assessments/:id` | Get one assessment |
| `PUT` | `/assessments/:id` | Update title, description, duration |
| `DELETE` | `/assessments/:id` | Delete an assessment |
| `PATCH` | `/assessments/:id/publish` | Publish and make joinable |
| `PATCH` | `/assessments/:id/unpublish` | Return to draft |
| `PATCH` | `/assessments/:id/close` | Stop accepting attempts |
| `GET` | `/assessments/:id/participants` | Participant list |
| `GET` | `/assessments/join/:joinCode` | Public lookup by join code |
| `GET` / `POST` | `/assessments/:assessmentId/questions` | List / create questions |
| `GET` / `PUT` / `DELETE` | `/assessments/:assessmentId/questions/:questionId` | Read / update / delete |
| `PATCH` | `/assessments/:assessmentId/questions/reorder` | Persist question order |

### Attempts

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/attempts` | Start an attempt (`assessmentId`, student name/id/email); returns the raw token once |
| `GET` | `/attempts/:attemptId` | Attempt status and remaining time |
| `GET` | `/attempts/:attemptId/questions` | Questions without correctness flags |
| `GET` | `/attempts/:attemptId/answers` | Saved answers keyed by question |
| `PATCH` | `/attempts/:attemptId/answers` | Save one answer |
| `PATCH` | `/attempts/:attemptId/answers/bulk` | Save several answers |
| `POST` | `/attempts/:attemptId/submit` | Submit once; repeated or expired submissions return `409` |

`GET /health` returns `{ "status": "ok" }` and requires no authentication.

## Conventions

- The API is ESM with NodeNext resolution — relative imports use the `.js` extension.
- Validate request bodies and params with schemas from `@treevia/validation`; keep the
  schema there so the web app can reuse it (for example `questionFormSchema`).
- Throw subclasses of `AppError` (`@treevia/shared`) instead of shaping error responses
  by hand; the global handler maps them to status codes and the error envelope.
- Database access goes through a module repository; business rules live in the service.
- Before opening a pull request: `pnpm typecheck && pnpm test`.

## Troubleshooting

- **`EADDRINUSE` on start** — another process owns the port. Change `PORT` / `WEB_PORT`
  and update `WEB_ORIGIN` / `VITE_API_URL` as described above.
- **CORS or refresh-cookie failures** — `WEB_ORIGIN` must exactly match the URL in the
  browser, including the port.
- **`DATABASE_URL is not set`** — the API reads `apps/api/.env`; run commands from the
  workspace (the root scripts do) or create the file.
- **Tests refuse to start** — the test `DATABASE_URL` must point at a database whose
  name contains `test` (for example `treevia_test_db`).
- **Migration fails** — read the reported file/statement and PostgreSQL error; fix the
  SQL or the data, then re-run. The failed run applied nothing.
- **Web calls `/api/v1/...` on the wrong host** — `VITE_API_URL` must be the full base
  URL including `/api/v1`, for example `http://localhost:3002/api/v1`.
