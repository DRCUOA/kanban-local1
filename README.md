# kanban-local1

A local-first Kanban board application for task management with drag-and-drop, stage/sub-stage organisation, archiving, task history, and an admin panel. Built as a single-process Express + Vite + React monolith backed by PostgreSQL.

**Current version:** 1.2.1  
**Target version:** 2.0.0 (R2 Refactor — see [Refactor Context](#r2-refactor-context) below)

---

## Quick Start

```bash
# 1. Start Postgres (via Docker or use an existing instance)
docker compose up -d

# 2. Set environment variable
export DATABASE_URL="postgresql://kanban:kanban@localhost:5432/kanban"

# 3. Install dependencies
npm install

# 4. Push schema to database
npm run db:push

# 5. Start dev server (Express + Vite HMR on port 5000)
npm run dev
```



### Available Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Development server with Vite HMR |
| `npm run build` | Production build (client → `dist/public/`, server → `dist/index.cjs`) |
| `npm start` | Run production build |
| `npm run check` | The pre-merge gate: lint, type-check, format check, then the full test suite |
| `npm run typecheck` | TypeScript type-check alone (`tsc --noEmit`) |
| `npm run db:push` | Push Drizzle schema to database (handy for local dev) |
| `npm run db:migrate` | Apply versioned SQL migrations (`migrations/`) — use for production and CI |
| `npm run db:add-color` | Migration: add color column to stages |
| `npm run db:enhance-tasks` | Migration: add enhanced task fields |
| `npm run db:add-sub-stages` | Migration: add sub_stages table |

### Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `CODE_HASH_KEY` | **Production** | 32+ random characters. Keys the hash access codes and tokens are stored under. Without it the access gate is off (local development only); production refuses to start |
| `DEVELOPER_SECRET` | **Production** | 16+ random characters. Opens the developer console at `/console`, where access codes and export tokens are issued and revoked. Production refuses to start without it |
| `SETTINGS_SECRET` | **Production** | 16+ random characters. Encrypts secrets saved on the Admin page (the OpenAI key). Production refuses to start without it; in development a key derived from `DATABASE_URL` stands in. A key saved under that derived key is re-saved under `SETTINGS_SECRET` the first time it is read |
| `PORT` | No | Server port (default: `5000`) |
| `HOST` | No | Interface to listen on. Default `0.0.0.0` in production and `127.0.0.1` in development. While the address is a loopback one, requests must also name a loopback host (against DNS rebinding). `HOST=0.0.0.0` opens development to the network, with no access gate unless `CODE_HASH_KEY` is set |
| `NODE_ENV` | No | `development` or `production` |
| `INBOX_ALLOWED_SENDERS` | **Production, for mail** | Addresses and domains mail posted to `POST /api/inbox` may come from (`rich@example.com, @work.test`). In production, while it is empty, any message that names a sender is refused; in development empty allows every sender. A raw email with no From is always refused. See [INBOX_SETUP.md](INBOX_SETUP.md) |
| `INBOX_EXTRACTION` | No | `plain` (subject → title, text → description) or `llm` (the OpenAI extraction, needs `OPENAI_API_KEY`) for every inbound message; unset, `llm` when a key is set, else `plain` |
| `GMAIL_INBOUND_WORKER_DISABLED` | No | Set to `true` in production if you use neither the inbox nor the Gmail pipeline (avoids background polling) |
| `GMAIL_INBOUND_TRACE` | No | Set to `true` temporarily to emit stage-by-stage inbound trace logs in production |
| Inbox (mail → tasks, no provider) | No | [INBOX_SETUP.md](INBOX_SETUP.md): an inbox token, `POST /api/inbox`, and a Cloudflare email worker |
| Gmail / Pub/Sub / OpenAI | No | Plain steps: [GMAIL_SETUP_SIMPLE.md](GMAIL_SETUP_SIMPLE.md); technical detail: [GMAIL_PUBSUB_SETUP.md](GMAIL_PUBSUB_SETUP.md) |

### Production on Railway

Production is the Railway project **Kanbando**, environment `production`: the app is the service **`kanban-local1`**, next to a **Postgres** service. Set **`DATABASE_URL`** on the app from the database service (reference the variable Railway provides). Set **`NODE_ENV=production`**. Railway injects **`PORT`** automatically; the server reads it.

The app's build and deploy settings are in [`.railway/railway.ts`](.railway/railway.ts), Railway's Infrastructure as Code: the GitHub source (`DRCUOA/kanban-local1`, branch `main`), Dockerfile builder, start command `node dist/index.cjs`, health check on `/api/health` with a 120-second timeout, and restart on failure at most once. Declare every setting the service should keep: `railway config plan` showed that leaving the source out disconnects GitHub and leaving the restart retries out clears them. The file is a named partial (`partial = 'kanban-local1'`), so it manages that one service and cannot change or delete the Postgres service. It also sets `variables: { managed: false }`, so it never reads or writes the service's variables, which stay in the dashboard. Keep that line: without it the CLI treats the file as owning every variable, and none are declared in it. Railway does not read the file during a deploy. `railway config plan` previews it against the linked environment, and `railway config apply` writes it into the service's settings, which every later deploy uses. Both commands need `npm install` (the `railway` SDK is a dev dependency) and the CLI linked to Kanbando.

These settings used to come from `railway.json`, Railway's older Config as Code, which Railway stops reading on 1 December 2026. The file above was applied on 7 Nov 2026 and `railway.json` was deleted. The deploy that apply started recorded no config file, built from the root `Dockerfile` (`node:24-slim`), passed the `/api/health` check and went live. One setting did not take: the service's builder still reads Railpack, so every `railway config plan` lists `build.builder → "DOCKERFILE"` as a change. Railway uses the root Dockerfile anyway, so the build is unaffected. There is no pre-deploy command; keep it that way, because a dashboard `npm run db:push` pre-deploy once broke every deploy ([BUGLOG.md](BUGLOG.md)).

**Changing a setting.** Edit `.railway/railway.ts`, then run these from the repo root, never from your home folder. The CLI looks for `.railway/railway.ts` from the current folder upward, and a folder with no link of its own uses the nearest linked parent's project. Do not run `railway config migrate`: the file is already written, and the migrate command makes variables managed unless you pass `--variables unmanaged`.

1. `railway status` must name project **Kanbando**, environment `production`, service `kanban-local1`. If it names anything else, run `railway link --project Kanbando --environment production --service kanban-local1` and check again.
2. `railway config plan` must show `variables: unmanaged`, `0 to destroy`, and only your change plus the builder line. If it shows anything else, stop and do not apply.
3. `railway config apply` shows the same plan, asks for confirmation, writes it and **starts a production deploy**, which goes live only once `/api/health` answers.

**Access (before the first deploy with it):** set `CODE_HASH_KEY` and `DEVELOPER_SECRET` on the service. After deploying, open `/console`, enter the developer secret, issue an **access code** per browser you use (shown once), and enter it on the board's access-code screen; each browser stays trusted for 90 days. Issue an **export token** for the briefing agent and have it send `Authorization: Bearer <token>` to `GET /api/export`, and an **inbox token** for whatever forwards mail to `POST /api/inbox` ([INBOX_SETUP.md](INBOX_SETUP.md)); each token opens its one route and nothing else. Revoke any of them from the console. `/api/health` and the Gmail Pub/Sub webhook stay open (the webhook checks Google's signed token).

On **deploy**, the production server runs SQL migrations from `migrations/` before starting (using Drizzle’s migrator). You can also run `npm run db:migrate` locally or in CI when `DATABASE_URL` points at your database (uses `drizzle-kit migrate`).

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Runtime** | Node.js (ESM) via `tsx` |
| **Server** | Express 4 |
| **Client** | React 18 + Vite 7 |
| **Routing (client)** | Wouter |
| **State / data fetching** | TanStack React Query v5 |
| **Drag & drop** | @dnd-kit/core + @dnd-kit/sortable |
| **Forms** | react-hook-form + @hookform/resolvers (Zod) |
| **UI primitives** | shadcn/ui (Radix + Tailwind + CVA) |
| **Animation** | Framer Motion |
| **Styling** | Tailwind CSS 3 + tailwindcss-animate |
| **Database** | PostgreSQL 16 |
| **ORM** | Drizzle ORM + drizzle-zod |
| **Validation** | Zod |
| **Build** | esbuild (server bundle), Vite (client bundle) |

---

## Architecture

Three source directories — `client/src/`, `server/`, and `shared/` — with path aliases `@/*` and `@shared/*`. The shared module owns all types, constants, API contracts, and the structured logger. The client uses `apiRequest<T>` for all API calls and React Query for caching. The server uses centralised error handling (`AppError` + `errorHandler` middleware) and `parseIdParam` for route validation.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full system diagram, request lifecycle, module tables, database schema, error handling flow, and directory tree.

---

## API Endpoints

All routes are defined declaratively in `shared/routes.ts` and registered in `server/routes.ts`.

### Health
| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Liveness check (`{ "ok": true }`) — used by Railway and load balancers |

### Tasks
| Method | Path | Description |
|---|---|---|
| GET | `/api/tasks` | List active (non-archived) tasks. `?projectId=<id>` scopes to one project, `?projectId=none` to tasks with no project |
| POST | `/api/tasks` | Create task |
| PATCH | `/api/tasks/:id` | Update task |
| DELETE | `/api/tasks/:id` | Delete task |
| GET | `/api/tasks/archived` | List archived tasks. Accepts the same `?projectId=` scope |
| POST | `/api/tasks/:id/archive` | Archive a task |
| POST | `/api/tasks/:id/unarchive` | Unarchive a task |
| GET | `/api/tasks/:id/history` | Get task status history |

### Stages
| Method | Path | Description |
|---|---|---|
| GET | `/api/stages` | List all stages |
| POST | `/api/stages` | Create stage |
| PATCH | `/api/stages/:id` | Update stage |
| DELETE | `/api/stages/:id` | Delete stage |

### Sub-stages
| Method | Path | Description |
|---|---|---|
| GET | `/api/sub-stages` | List all sub-stages |
| GET | `/api/stages/:stageId/sub-stages` | List sub-stages for a stage |
| POST | `/api/sub-stages` | Create sub-stage |
| PATCH | `/api/sub-stages/:id` | Update sub-stage |
| DELETE | `/api/sub-stages/:id` | Delete sub-stage |

### Projects
| Method | Path | Description |
|---|---|---|
| GET | `/api/projects` | List all projects (active first), each with its live task count |
| POST | `/api/projects` | Create project (`name`, optional `key`, `color`, `archived`, `order`); 409 on a duplicate name |
| PATCH | `/api/projects/:id` | Update project (rename, recolour, archive) |
| DELETE | `/api/projects/:id` | Delete project; its tasks stay, with no project |

### Export
| Method | Path | Description |
|---|---|---|
| GET | `/api/export` | Self-contained JSON bundle: tasks, stages, sub-stages, projects. Accepts `?includeArchived=true` |
| GET | `/api/export?projectId=3` | Tasks scoped to one project (`scope.projectIds: [3]`); `projects` is still complete so the file resolves every `projectId` |
| GET | `/api/export?view=briefing` | Digest only (~4 KB vs ~540 KB): the `briefing` object plus envelope metadata. For consumers whose fetch tools truncate large responses (LLM agents) |
| GET | `/api/export?tz=Pacific/Auckland` | IANA zone the calendar day is cut in. Defaults to `Pacific/Auckland`; an unknown zone is a 400 |
| GET | `/api/export?includeAttachments=true` | Embed each attachment's bytes (base64) in `attachments[].data`, making the file a complete backup an import can restore files from. Off by default: the bundle always lists attachments (`id`, `taskId`, `filename`, `mimeType`, `byteSize`, `url`) but the metadata alone keeps it small |

Every response carries `Cache-Control: no-store, no-cache, must-revalidate` (plus `CDN-Cache-Control: no-store`) — the board changes all day, so nothing in front of the route may hold a snapshot. A CDN that ignores those headers needs a cache-bypass rule for `/api/export*`.

### Inbox
| Method | Path | Description |
|---|---|---|
| POST | `/api/inbox` | A message for the board, queued for the inbound worker and answered at once (`202 { id, duplicate }`). Body: a raw email (`message/rfc822`), a note (`text/plain`, first line the subject) or JSON (`subject`, `text`, `from`, `to`, `messageId`, all optional but one of the first two). Opened by an inbox token (`Authorization: Bearer`); senders may be limited by `INBOX_ALLOWED_SENDERS`. See [INBOX_SETUP.md](INBOX_SETUP.md) |

### Attachments
| Method | Path | Description |
|---|---|---|
| POST | `/api/attachments` | Upload a file: the raw bytes as an `application/octet-stream` body (≤ 10 MB), the file's type in `x-attachment-type` and its URL-encoded name in `x-attachment-name`. Returns the row (`id`, `filename`, `mimeType`, `byteSize`, …) plus the `url` a description chip references it by. 415 for a type that can't be attached (anything a browser would run), 413 over the limit |
| GET | `/api/attachments/:id` | The file, with `Content-Disposition` (inline for images, PDF, audio, video and plain text; a download for everything else and for SVG), `nosniff`, a locked-down CSP and immutable caching. `?download=1` forces a download |

A file is attached to a task by saving a description whose chip points at its `url`: the task's create and update routes bind the rows a description references and release the ones it dropped. Rows no saved description has referenced for a day are swept. There is no delete endpoint — remove the chip and save. Deleting a task forever deletes its files. Allow-list, size limit and chip helpers: `shared/attachments.ts`.

Alongside the stored data the bundle carries two derived, read-only views, built in `shared/briefing.ts` for the scheduled briefing agent:

- **`tasks[].urgency`** — `dueDay`, `isOverdue`, `daysOverdue`, `dueBucket`, `briefingRank`, `mustSurface`
- **`briefing`** — `overdue` / `dueToday` / `inProgress` / `blocked` / `backlog`, pre-sorted most-urgent-first, with the reference instant, timezone, and overdue rule declared inline

Both are cut against `exportedAt` in `tz` (New Zealand by default, not the server's UTC — cutting in UTC put every NZ morning a day behind), and the overdue rule matches the board's own highlight, so export and UI always agree. Stored task fields are unmodified, so the file round-trips through import unchanged.

**Read `dueDay`, not `dueDate`.** A due date is a date wearing a timestamp's clothes: the picker stores the chosen day at local midnight, so the `dueDate` instant's own UTC date part is the day *before* the label — a card labeled 13 August is stored as `2026-08-12T12:00:00.000Z`. `dueDay` is the labeled calendar date (YYYY-MM-DD) in `tz`, and is what the card face shows. Deriving a date from `dueDate` reads every card a day early.

---

## Client Pages & Components

Four routes: Dashboard (`/`), Admin (`/admin`), Archive (`/archive`), and a 404 fallback. Dashboard and Admin are decomposed into co-located subcomponents (e.g. `DashboardHeader`, `StageSection`). 19 feature components in `components/`, 7 shared hooks in `hooks/`, and 3 API layer modules in `lib/`.

See [COMPONENT_INDEX.md](COMPONENT_INDEX.md) for the full breakdown of every component, hook, utility, shared module, and server module with exports and responsibilities.

### Projects

A project is a body of work, like a client or a job. It is not the same as a goal: a goal is a task inside a project that names an outcome, and its building-blocks are the tasks that lead to it. Projects scope *which tasks the board shows*; they never change the stages, so one shared workflow serves every project (see [docs/epics/EPIC-01-project-layer.md](docs/epics/EPIC-01-project-layer.md)).

- **Admin → Projects** creates, renames, recolours, archives and deletes projects. Deleting one releases its tasks (they stay on the board with no project).
- As soon as one project exists the strip above the board offers a **Project** filter: each active project with its live task count, and "No project" for unassigned work. Several can be ticked. Archived projects drop out of it. A **Goal** filter beside it offers the open goals inside the projects ticked. One project chosen there is the board's project scope, filtered server-side; it applies to the board, Filing and Archive (not Admin), and is remembered per browser (`localStorage`) and mirrored into `?project=` so a scoped view can be shared by link. There are no accounts yet, so each person's scope is a preference their own browser keeps, not a permission boundary.
- New tasks land in the project being viewed. The create and edit forms carry a **Project** field (hidden until a project exists).
- Under "All projects", cards show a colour-dot **project chip** (the short key when the project has one); it disappears once the board is scoped to one project.

### Voice dictation

Every free-text field on the create/edit task forms — title, description, owner — carries a mic button (`DictationButton`). Clicking it starts the browser's Web Speech API (`useSpeechDictation`); on macOS Safari that is Apple's own recogniser, the same engine behind System Settings → Keyboard → Dictation, and the browser prompts for microphone access the first time. The icon becomes an animated sound wave while listening, interim words appear under the field as feedback, and only finalised phrases are written in — spaced and sentence-capitalised by `lib/dictation.ts`.

Browsers without the API (Firefox) still show the button: it focuses the field and points at macOS Dictation (Fn Fn), which types into the focused field directly.

### Share a task as an email

The task view has a **Share** button that copies the task to the clipboard as a ready-to-paste email — subject line, detail block (stage, status, priority, owner, effort, due date, tags, dates) and description. `lib/task-email.ts` builds both a plain-text and an HTML flavour and `lib/clipboard.ts` puts both on the clipboard, so a rich compose window keeps the layout and a plain one still reads well.

This is clipboard-only by design: no mail client is launched, no `mailto:` link is produced, and nothing is sent. The user pastes it wherever they like.

---

## R2 Refactor Context

> **Epic:** `development/01-R2-REFACTOR/CNE (EPICS)/r2-codebase-refactor.json`
>
> R2 is a **structural-only** refactor. No new features, no schema changes, no framework migrations, no visual changes. The goal is to transform the MVP codebase into a clean, typed, tested, pattern-driven foundation for all future work.

### Why R2 exists

The V1 codebase was built incrementally by humans and AI assistants during MVP development. The result works but has significant technical debt:

- **Weak typing** — `any` annotations throughout (`updateData: any`, `catch(err: any)`, `Record<string, any>`)
- **DRY violations** — inline `useQuery` calls duplicated 7+ times for stages/sub-stages; `parseInt(req.params.id)` + `isNaN` pattern repeated 11+ times in routes
- **Oversized components** — Admin.tsx (595 LOC), Dashboard.tsx (473 LOC), KanbanBoard.tsx (394 LOC), EditTaskDialog.tsx (387 LOC)
- **No tests** — zero automated test coverage
- **No linting/formatting** — no ESLint, no Prettier, no pre-commit hooks
- **Debug logging in production** — 15+ `console.log` statements in `storage.ts` alone (e.g. `[DAO] [CREATE_STAGE]`)
- **Broken error handler** — `server/index.ts` line 71 does `throw err` after `res.status(status).json()`, which crashes the process on any error
- **Unused dependencies** — `passport`, `passport-local`, `express-session`, `connect-pg-simple`, `ws` are installed but never imported in application code
- **Replit coupling** — `@replit/vite-plugin-*` packages are loaded unconditionally (only partially gated by `REPL_ID`)
- **No shared fetch layer** — every mutation in `use-tasks.ts` duplicates the same fetch/error-handling/network-check pattern (~15 lines each)

### R2 Phases (7 phases, 28 child issues)

| Phase | Focus | Key deliverables |
|---|---|---|
| **P1** | Tooling & guardrails | ESLint (strict TS), Prettier, Husky + lint-staged, Vitest + coverage |
| **P2** | Type safety & contracts | Remove all `any`, define interfaces for all entities/props/storage/API shapes |
| **P3** | DRY extraction | `useStages` + `useSubStages` hooks, `apiRequest<T>` wrapper, constants module, `parseIdParam` helper |
| **P4** | Component decomposition | Split Admin → 3 modules, Dashboard → 3, KanbanBoard → 3, EditTaskDialog → subcomponents (all ≤200 LOC) |
| **P5** | Error handling & logging | Express error middleware, React ErrorBoundary, structured logger, fix rethrow bug |
| **P6** | Test coverage | Unit/integration/component/API tests, ≥70% line coverage |
| **P7** | Cleanup & docs | Remove unused deps, gate Replit plugins, update docs, tag v2.0.0 |

### Acceptance Criteria (must all pass)

- Zero `any` types (`tsc --strict --noImplicitAny`)
- ESLint zero errors (`npm run lint`)
- Prettier zero violations (`npm run format --check`)
- Vitest ≥70% line coverage (`npm run test`)
- No component file >200 LOC (excluding `components/ui/`)
- All stage/sub-stage fetching via shared hooks (no inline `useQuery`)
- All API calls via `apiRequest<T>` wrapper
- Zero `console.log`/`console.error` outside logger module
- Server errors return `{ error, message, status }` JSON shape
- React ErrorBoundary at app root
- Docs updated, repo tagged v2.0.0

### Known Bugs & Gotchas

| Issue | Location | Status |
|---|---|---|
| Archive DnD bug | `bugs/archive-drag-drop-not-working.json` | Open — tracked bug with drag-to-archive |

Previous V1 issues (rethrow after response, debug logging in prod, `any` types, request logger leaking bodies, seed data in routes, unconditional Replit plugins) have been resolved by R2.

### Agent Guidelines

When working on R2 child issues:

1. **Read the epic first** — `development/01-R2-REFACTOR/CNE (EPICS)/r2-codebase-refactor.json` is the source of truth for scope and acceptance.
2. **Respect phase boundaries** — P1 must land before P2 (linting catches regressions), P2 before P3 (types guide extraction), etc.
3. **Do not add features** — R2 is structural only. If you spot a feature gap, note it for a future epic.
4. **Do not change the database schema** — tables, columns, and migrations are frozen for R2.
5. **Preserve all existing behaviour** — every user-facing flow must work identically after refactoring.
6. **`components/ui/` is off-limits** — these are vendored shadcn/ui primitives; do not refactor or lint-fix them.
7. **Use the shared module** — `shared/schema.ts` owns all types; `shared/routes.ts` owns all API contracts. Import from there, don't redefine.
8. **Test against the IStorage interface** — `server/storage.ts` exports `IStorage`; integration tests should target the contract, not the implementation.
9. **Check LOC after decomposition** — run `wc -l` on any component you refactor; the ceiling is 200 lines.
10. **Run `npm run check` before committing** — type errors must not be introduced.
