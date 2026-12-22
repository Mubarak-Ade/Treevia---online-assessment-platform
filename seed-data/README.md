# Treevia seed data

Two plain-JSON files that describe a complete demo dataset. They are loaded by
`apps/api/src/scripts/seed-from-json.ts`, so you can edit the data without
touching TypeScript.

| File               | Contains                                                       |
| ------------------ | -------------------------------------------------------------- |
| `users.json`       | Accounts (1 admin + 6 educators) with their passwords          |
| `assessments.json` | 6 assessments: questions, answer options, and student attempts |

## Load it

```bash
pnpm db:seed:json          # development database  (apps/api/.env)
pnpm db:seed:json:test     # test database         (apps/api/.env.test)
```

Or point it at any directory of files shaped the same way:

```bash
TREEVIA_SEED_DIR=/path/to/data pnpm db:seed:json
```

The loader refuses to run when `NODE_ENV=production`.

## What you get

|             |                                                                                        |
| ----------- | -------------------------------------------------------------------------------------- |
| Users       | `admin@seed.treevia.local`, `educator1…6@seed.treevia.local` — password `SeedPass123!` |
| Assessments | 3 published, 2 closed, 1 draft                                                         |
| Questions   | 36 (26 multiple-choice, 10 true/false), 124 options                                    |
| Attempts    | 34 (24 submitted/graded, 3 in progress)                                                |
| Join codes  | `DBMS42`, `DSTRQ1`, `OSUNIT`, `SWENG9`, `QATST2` (draft uses `NETPRE`)                 |

Re-running is safe: only rows created by this seed (users on the
`@seed.treevia.local` domain and the assessments they own) are deleted and
rebuilt. Data you create by hand in the app is never touched, and IDs are
derived from the `key` fields so repeated runs are stable.

## File format

### `users.json`

```json
{
    "users": [
        {
            "key": "educator-1",
            "name": "Dr. Chinedu Okafor",
            "email": "educator1@seed.treevia.local",
            "password": "SeedPass123!",
            "role": "educator"
        }
    ]
}
```

| Field      | Rules                                                     |
| ---------- | --------------------------------------------------------- |
| `key`      | Unique. Referenced by assessments as `creator`.           |
| `role`     | `educator` or `admin`                                     |
| `password` | Minimum 8 characters — hashed with argon2id before insert |

### `assessments.json`

```json
{
    "assessments": [
        {
            "key": "dbms-midterm",
            "title": "Database Management Systems — Midterm",
            "description": "Normalisation, keys, constraints and SQL aggregation.",
            "status": "published",
            "durationMinutes": 45,
            "joinCode": "DBMS42",
            "creator": "educator-1",
            "createdDaysAgo": 40,
            "questions": [
                {
                    "type": "MULTIPLE_CHOICE",
                    "text": "Which normal form removes partial dependencies?",
                    "points": 2,
                    "options": [
                        { "text": "First normal form", "correct": false },
                        { "text": "Second normal form", "correct": true }
                    ]
                }
            ],
            "attempts": [
                {
                    "studentName": "Amina Bello",
                    "studentId": "CST/22/SWE/00825",
                    "studentEmail": "a.bello@student.buk.edu.ng",
                    "status": "GRADED",
                    "startedDaysAgo": 20,
                    "submittedDaysAgo": 20,
                    "answers": [1]
                }
            ]
        }
    ]
}
```

| Field                         | Rules                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `key`                         | Unique. IDs are derived from it — rename only to create a new row.                                                                         |
| `status`                      | `draft`, `published` or `closed`                                                                                                           |
| `joinCode`                    | Optional, exactly 6 uppercase letters/digits. Omitted or already taken → the loader invents a free `JS…` code.                             |
| `creator`                     | A `key` from `users.json`                                                                                                                  |
| `createdDaysAgo`              | Age of the assessment in days (timestamps are relative to seed time)                                                                       |
| `questions[].type`            | `MULTIPLE_CHOICE` or `TRUE_FALSE`                                                                                                          |
| `questions[].points`          | Optional, defaults to `1`                                                                                                                  |
| `questions[].options`         | **Exactly one** entry must have `"correct": true`. `TRUE_FALSE` questions must have exactly 2 options.                                     |
| `attempts[].status`           | `IN_PROGRESS`, `SUBMITTED` or `GRADED`                                                                                                     |
| `attempts[].answers`          | One entry per question: the **index of the chosen option** (0-based) or `null` for unanswered. For true/false, `0` = True and `1` = False. |
| `attempts[].submittedDaysAgo` | Required for `SUBMITTED`/`GRADED`, must be absent for `IN_PROGRESS`                                                                        |

Validation is strict and fails loudly: duplicate keys, a `creator` that does
not exist, zero or multiple correct options, an answer index out of range, or a
finished attempt with unanswered questions all stop the run before any insert.

## Editing the data

1. Change `users.json` / `assessments.json`.
2. `pnpm db:seed:json`
3. Refresh the app.

Keep the `@seed.treevia.local` domain on seeded accounts — it is the marker the
loader uses to recognise its own rows.
