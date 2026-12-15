# Change control register

**Status:** Live — the record of every change merged to `main`, one row per pull request
**Established:** 21 October 2026, backfilled to PR #131 (12 Oct 2026), the first merge after
the last docs consolidation (`docs/BACKLOG.md`, amended 12–13 Oct)
**Convention:** the PR number is the change id. Nothing gets a second id, so a row, a commit
and a PR can never name one change two ways.

## What this is for

`CHANGELOG.md` says what changed for someone using the board or its API. This register says
how each change reached `main`: what authorised it, what it did to the schema, what has to
happen at deploy for it to work, and what its own PR said was left unchecked. Those are the
questions asked when something breaks after a deploy, and until this file existed the answers
were spread across the PR descriptions.

Rules:

1. **Every PR adds its row in the same PR**, the way it adds its `CHANGELOG.md` entry (a
   docs-only PR has a row and no changelog entry). A PR with no row is not finished.
2. **Rows are append-only.** When a later change reverses or repairs an earlier one, it gets
   its own row naming the one it supersedes; the earlier row is not edited. The reasoning is
   the ADR rule in `docs/WAYS-OF-WORKING.md`.
3. **Authority names the backlog item or epic that asked for the change.** "Not on backlog" is
   a valid answer and is written down rather than left blank. A run of them is the signal that
   `docs/BACKLOG.md` needs consolidating.
4. **Carried items stay open until a row closes them.** The *Carried* table is the only
   mutable part of this file.

## Register

Merged dates are `Pacific/Auckland`. A row written in its own PR carries the day the PR was
opened, since its merge date is not yet known. Schema names the migration file under
`migrations/`.

| PR | Merged | Type | Change | Authority | Schema | Deploy action |
|---|---|---|---|---|---|---|
| #131 | 12 Oct | feat | Owner becomes an entity: `owners` table, `tasks.owner_id`, person lanes bound to owners. Header warning pills filter the board. Restyle off neumorphism onto the Clinical register; TK Workflow IT credit | Owner: EPIC-06 / B-11. Pills, restyle: not on backlog | `0013_owners` (backfill, `owner_backfill_report`) | — |
| #132 | 12 Oct | fix | Admin project row's badges stay on one line (`<div>`, not `<p>`) | Not on backlog (defect) | — | — |
| #133 | 13 Oct | docs | EPIC-05 Task dependencies, v0.1 framing | EPIC-05 | — | — |
| #134 | 13 Oct | feat | One authoritative state per task: `stages.kind`, `tasks.status` dropped, export `formatVersion` 2 | EPIC-03 stories 1–2 / B-05 | `0014_stage_kind`, `0015_drop_task_status` (both with backfill reports) | Export consumers: `tasks[].status` is gone |
| #135 | 14 Oct | fix | Summary-circle hover preview no longer covers drop targets during a drag | Not on backlog (defect) | — | — |
| #136 | 16 Oct | feat | Optional task type: `goal` or `building-block` | Not on backlog | `0016_task_type` | — |
| #137 | 16 Oct | feat | Goal link (`tasks.goal_task_id`) and predecessor/successor dependencies (`task_dependencies`, acyclic by trigger). Merged into the stacked `feat/epic-03-one-state-per-task` branch; reached `main` through #139 | EPIC-05, built ahead of its B-01 gate at the owner's direction (epic header note) | `0017_task_goal_link`, `0018_task_dependencies` | — |
| #138 | 16 Oct | feat | A building-block must share its goal's project (DB trigger, mirrored for a 400) | Not on backlog | `0019_goal_project_consistency` | — |
| #139 | 16 Oct | merge | Lands #137 on `main`; no change of its own | As #137 | As #137 | — |
| #140 | 16 Oct | feat | Read-only strip naming what is narrowing the board (`describeActiveFilters`) | Not on backlog | — | — |
| #141 | 16 Oct | feat | A dependency must join two tasks in the same project (DB trigger, mirrored for a 400) | EPIC-05 | `0020_dependency_same_project` | — |
| #142 | 16 Oct | fix | Predecessor/successor picker scrolls inside the edit dialog | Not on backlog (defect) | — | — |
| #143 | 16 Oct | feat | Project goals view, goal view, critical path and Gantt chart (`shared/schedule.ts`, `shared/goal-view.ts`) | Not on backlog. EPIC-05 §6 lists critical path, slack and Gantt as **non-goals** | — | — |
| #144 | 16 Oct | feat | "Make this a goal": AI plans a goal into editable building-blocks; Admin AI settings with the key encrypted at rest | Not on backlog | `0021_app_settings` | `SETTINGS_SECRET` (optional from #145) |
| #145 | 16 Oct | fix | GPT-5+ model picker, Responses API, key checked against OpenAI and set in the UI | Not on backlog (follow-up to #144) | — | — |
| #146 | 16 Oct | feat | Access gate: per-browser access codes, export tokens, developer console at `/console` | Not on backlog | `0022_access_devices` | **Required.** `CODE_HASH_KEY` (32+) and `DEVELOPER_SECRET` (16+), or production will not start. Issue an access code per browser. Issue an export token for the briefing agent, whose `GET /api/export` answers 401 until it sends one |
| #147 | 16 Oct | feat | Predecessor/successor pickers disabled when the task is a goal (UI only) | Not on backlog | — | — |
| #148 | 16 Oct | feat | Starts-after markers, critical-path network diagram, plan write-up under both views (`shared/plan-summary.ts`) | Not on backlog. EPIC-05 §6 non-goals, as #143 | — | — |
| #149 | 16 Oct | fix | Start-up error names which access setting is missing, empty or too short | Not on backlog (fault after #146) | — | — |
| #150 | 16 Oct | feat | Drag to select, "Edit together" (`POST /api/tasks/bulk-update`), goal filter | Not on backlog | — | — |
| #151 | 16 Oct | feat | "Help me on the how" and "Help me on the who and where" (OpenAI web search) in the goal planner; LangChain replaced by the OpenAI SDK for this call | Not on backlog | — | — |
| #152 | 16 Oct | fix | Phone UI decluttered: tablet layouts moved to `lg`, 44px touch targets, Admin stage and sub-stage deletes confirm | Not on backlog | — | — |
| #154 | 19 Oct | fix | Dictation stops when its field loses focus or the page is hidden | Issue #153 | — | — |
| #155 | 20 Oct | feat | Phone top bar is the project selector; Goals and More move to the nav; stage-count chips removed; warnings become icons | Not on backlog | — | — |
| #156 | 20 Oct | fix | Goals button always present; `/projects/all` is the goals view across every project | Not on backlog | — | — |
| #157 | 20 Oct | fix | Horizontal layout's columns run down to the nav | Not on backlog | — | — |
| #158 | 21 Oct | feat | Inbox: `POST /api/inbox` turns mail and notes into tasks without a provider API; inbox tokens (`kbi_…`) | Not on backlog | `0023_inbox` (renames `gmail_message_id` to `message_key`) | Issue an inbox token from `/console`. Optional: `INBOX_ALLOWED_SENDERS`, `INBOX_EXTRACTION`. Set up the mail receiver (`INBOX_SETUP.md`) |
| #159 | 21 Oct | feat | Landing page chooses what the board shows; board moves to `/board`; `tasks.viewed_at` | Not on backlog | `0024_task_viewed` | — |
| #160 | 21 Oct | feat | Inbox at the top of the landing page replaces the New tasks row; the landing page's filters are Project, Goal, Owner and Stage (Due by gone); the board loses its own filters (project selector, goal picker, More-menu owner and goal rows, warning-icon filtering); done, abandoned and archived goals leave the filters (`goalsOnOffer`, `usePruneChosenGoals`); Admin Goals card. Its commit `513c95e` also carries the `CHANGELOG.md` backfill for #131–#154, which #161's author wrote in the same checkout and #160's author swept into the commit without saying so. Row added after the merge: the register was not on `main` when #160 merged | Not on backlog (asked for on 21 Oct) | — | — |
| #161 | 21 Oct (opened) | docs | This register, backfilled to #131; `docs/BACKLOG.md` 21 Oct amendment; `docs/WAYS-OF-WORKING.md` lists the register and makes a row part of every PR. Its `CHANGELOG.md` backfill for #131–#154 rides in #160 (`513c95e`), not here | Not on backlog (asked for on 21 Oct) | — | — |
| #162 | 21 Oct (opened) | fix | `createStage` stores the stage's `kind`. Since #134 every new stage, seeded or added in Admin, was stored as `backlog`, so on a fresh database Done drew as an ordinary column and its tasks counted as open | Not on backlog (defect in #134) | — | Production unchecked: run the query in #162 to list stages created since `0014` that are `backlog`, and correct any that should not be in Admin |
| #163 | 21 Oct (opened) | fix | Every database session runs in UTC (`server/pg-config.ts`; the migrator pins its own session after reading the server's zone). On a `Pacific/Auckland` server each `now()` default had been stored in local time and served 13 h in the future (`createdAt`, `viewedAt`), and inbound leases expired 13 h early. `copyAttachment` reads its raw `created_at` as UTC | Not on backlog (defect, found verifying #160) | `0025_utc_timestamps` (moves stored local-time values to UTC, `utc_timestamp_repair_report`; no-op on a UTC server) | None required. After deploy, the start-up log names the server's zone (`Database server TimeZone is …`); if it is not UTC, `utc_timestamp_repair_report` lists every value moved |
| #164 | 21 Oct (opened) | docs | #160's row, which #160 could not carry: it merged before the register reached `main` | Not on backlog (asked for on 21 Oct) | — | — |
| #165 | 21 Oct (opened) | fix | `npm run check` passes and runs the type-check (`typecheck`, `tsc --noEmit`). Fixture given its `urgency`; `logs.1774761325491.json` untracked and `logs.*.json` ignored; supertest apps served on 127.0.0.1 (`server/test-support/loopback.ts`: supertest's `::` bind let suites running side by side on macOS reach another process's server, be reset or hang); the LangGraph parallel test counts overlap instead of timing; Vitest excludes `.claude/`, which had collected every worktree's suite from the main checkout. Closes four Carried items: the `tsc` error, the `format:check` log file, the integration tests (the local database migrated with the owner's approval on 21 Oct; the one test still failing after that was the UTC defect #163 fixes), and the two parallel-run failures | Issue #18 (R2 epic), its first acceptance gate; asked for on 21 Oct | — | — |
| #166 | 21 Oct (opened) | docs | #164's row, which never reached `main`: it was written into a local merge commit (`63fcddf` on `docs/change-control-160`) after #164 merged, and never pushed | Not on backlog (asked for on 21 Oct) | — | — |
| #168 | 23 Oct (opened) | feat | The landing page becomes a three-stage filter wizard: projects, then goals inside them, then tasks under those, GO between stages and onto the board; islands, pins and circles mark the levels. `BoardFilters.tasks` (`tasksOnOffer`, `usePruneChosenTasks`) and a Tasks chip on the board. The Owner and Stage rows are retired: the board still honours them, and the landing page lets go of any left in a browser's storage. The inbox moves behind a header button. #167's row hints carry over as a line under each stage's heading | Not on backlog (asked for on 23 Oct, from that day's wireframe) | — | — |
| #169 | 23 Oct (opened) | style | App icon mark in `rgb(255 69 0)`: the favicon on a transparent ground (one colour in place of the light/dark blues), the home-screen icons on a solid black tile instead of blue on grey; manifest `background_color` black. PNGs regenerated from `script/icons/` | Not on backlog (asked for on 23 Oct) | — | None. Browsers and iOS cache icons, so a hard refresh or reinstall may be needed to see it |
| #170 | 23 Oct (opened) | fix | Header logo (`AppLogo`) paints `rgb(255 69 0)` itself instead of the teal accent, which #169's icon recolour did not reach; `AppLogo.test.ts` holds it, `favicon.svg` and the `script/icons/` sources to one colour | Not on backlog (defect in #169, reported 23 Oct) | — | — |
| #171 | 5 Nov (opened) | feat | A copy icon on the preview pane and in the Edit Task dialog (`CopyTaskJsonButton`) copies the saved task in the JSON format the `addtask` skill writes and Import Tasks reads (`buildTaskTransferBundle`): the export envelope with that one task, every stage and sub-stage, its own project, no briefing, dependencies or attachments. `copyToClipboard`'s `execCommand` fallback no longer reports success having copied nothing inside a dialog, which also repairs Share | Not on backlog (asked for on 5 Nov; the fallback is a defect found testing it) | — | — |
| #172 | 6 Nov (opened) | feat | **Print day sheet** in the More menu: the board's current tasks (same filters, scope, search, focus and columns) as one A4 page of tick lines under Do now, Next and Later, opened in the browser's print dialog. Each lane's section is a setting (Admin → Sub-Stages); unset follows the column kind; overdue and due-today print under Do now. 12pt down to 10pt, then each section cut with "+ N more on the board" (`shared/day-sheet.ts`, `components/day-sheet/`). The board's lane split moved to `shared/lanes.ts`, shared with the sheet. Closes Carried #171: Rich confirmed on 5 Nov 2026 that Copy JSON works on the live board (browser not recorded) | Not on backlog (asked for on 6 Nov) | `0026_sub_stage_day_sheet_section` (nullable, CHECK; no backfill) | None required. Then set each live lane's Day sheet section once in Admin; Later-Incubator sits in Backlog, so it prints under Next until set to Later |
| #173 | 6 Nov (opened) | feat | **Zen doing mode** for Everyday tasks: the project's own icon in the Edit Task header (shown only when the form's project is named Everyday) opens a full-screen, read-only view of the description with Cancel doing and Mark done. Mark done is one PATCH: the description with a stamped last paragraph ("… marked done via Zen doing mode on Friday the 11-26, go you!") and the move to the first Done column, dropping the old column's lane tags (`lib/stage-move.ts`, now shared with the Filing menu's move); the form is brought in step and other unsaved edits kept. Cancel doing and Escape write nothing; Zen keeps its Escape from the board's window-wide Esc shortcut, which closed Edit Task underneath (`components/zen/`, `hooks/use-zen-doing.ts`, `lib/zen-doing.ts`) | Not on backlog (asked for on 6 Nov) | — | None required. The icon shows only on a project named Everyday |
| #174 | 6 Nov (opened) | feat | **Zen doing mode on every task**, superseding #173's Everyday-only rule: the Zen icon shows in the Edit Task header on a task in any project, with the sun in that project's colour, and on a task with no project, in the default project colour. The name check (`zenProjectName`, `lib/zen-doing.ts`) is removed; `EverydayIcon` becomes `ZenIcon` (`components/zen/ZenIcon.tsx`), its drawing unchanged. Mark done and Cancel doing are as in #173 | Not on backlog (asked for on 6 Nov) | — | None required |
| #175 | 7 Nov (opened) | chore | Railway deploy settings move from `railway.json` (Config as Code, which Railway stops reading on 1 Dec 2026) to `.railway/railway.ts` (Infrastructure as Code): GitHub source `DRCUOA/kanban-local1` on `main`, the Dockerfile, `node dist/index.cjs`, health check `/api/health` with 120 s, restart on failure at most once. A named partial for `kanban-local1` (cannot touch Postgres) with variables unmanaged (`variables: { managed: false }`). `railway.json` deleted; `railway` SDK a dev dependency; `.railway/` type- and format-checked | Not on backlog (Railway's deprecation notice, seen 7 Nov) | — | **Done before merge.** Applied to production on 7 Nov (`railway config apply`), which started deploy `74920147`: no config file, built from the Dockerfile, `/api/health` check passed, live. Every later apply starts a deploy; how to change a setting is in README "Production on Railway" |
| #176 | 7 Nov (opened) | feat | **Polish** on the task description: a sparkles button in the Description editor's toolbar (Create Task and Edit Task only) applies a preset (Polish, Shorten, Elaborate, Fix spelling, Checklist) or a typed instruction with the AI assistant, shown as a suggestion with Replace (one undoable step), Try again and Discard; a further instruction refines the suggestion. `POST /api/ai/polish` is one OpenAI Responses API call (`store: false`, 20 a minute); file chips are sent as `[[file:N]]` tokens and restored, one the rewrite drops is put back at the end. New setting `ai.openai_polish_model` (Admin → AI assistant, **Model for Polish**, default `gpt-6-luna`) (`components/DescriptionPolishButton.tsx`, `shared/description-polish.ts`, `server/description-polish.ts`) | Not on backlog (asked for on 7 Nov) | — | None required. Uses the goal planner's key (Admin key, else `OPENAI_API_KEY`); without one the popover says so |
| #177 | 7 Nov (opened) | fix | **A failed AI request says why** instead of "body stream already read" (seen in Polish on production after #176). OpenAI turned down the Admin-page key; the route answered 502; Cloudflare, in front of production, swaps an origin 502 for its own HTML page; `apiRequest` then read the body twice (`json()`, then `text()`). `apiRequest` now reads a failed body once (`readErrorBody`: JSON `error`, else plain text, else "The server answered <status>", never HTML). `server/ai-errors.ts` answers a key OpenAI turns down with 400 and a pointer to Admin → AI assistant, any other AI failure with 503; Polish, the goal planner and the Admin key check no longer answer 502. Failure tests use real `Response` objects. BUG-005 in `BUGLOG.md` | Not on backlog (defect, reported 7 Nov) | — | **Replace the OpenAI key** on production's Admin page (AI assistant), or remove it so `OPENAI_API_KEY` is used. Until then Polish and "Make this a goal" fail, now with a message saying so |
| #179 | 15 Dec (opened) | fix | **"Make this a goal", part 1 of 4.** Applied goal wording is no longer undone by the Edit Task form's next Save, and keeps the old description below it; Close and Plan again ask before discarding unsaved suggestions; saving a suggestion saves the unsaved ones it waits for instead of dropping the link; Save and continue for a form with unsaved edits; the Create Task button that only showed an error is gone; the planner is limited to 10 calls a minute. Requirements: `docs/goal-ai-requirements.md` (approved 15 Dec) | `docs/goal-ai-requirements.md` GA-2, GA-3, GA-18, GA-20, GA-22, GA-23, GA-28 (defects reported by the owner, 15 Dec) | — | — |
| #180 | 15 Dec (opened) | fix | **"Make this a goal", part 2 of 4: no Cloudflare cut-off.** `POST /api/tasks/:id/goal-plan` answers as a `text/event-stream`: progress at once and every 10 s, then the plan or the error; checks the user can fix stay a JSON 400. The planner shows the seconds elapsed; closing it cancels the request and the server aborts the OpenAI call. Branched from #179 | `docs/goal-ai-requirements.md` GA-27 (defect L7) | — | — |
| #PR | 15 Dec (opened) | feat | **"Make this a goal", part 3 of 4: Ask AI and the verdict.** One **Ask AI** button on any saved task; `POST /api/tasks/:id/goal-assessment` says goal or single task and why, the operator decides, and choosing the goal saves the type and opens the planner. Also fixes #179: unsaved edits were missed on the first press. Branched from #180 | `docs/goal-ai-requirements.md` GA-1, GA-4 to GA-7 (defects L1, L11) | — | — |
| #183 | 15 Dec (opened) | feat | **One board, no wizard**, superseding #168 and the landing page of #159 and #160: `/` is the board (`/board` still opens it), with **Project** and **Goal** filters in a strip above the columns (`BoardFilterBar`), several of each at once. `pages/Landing/` deleted; its inbox moves to the board's header (`InboxButton`, `InboxList`). `BoardFilters` keeps projects and goals only: the Tasks stage goes, and stored task, owner and stage picks are dropped on read (`parseBoardFilters`). Closes Carried #168: the wizard it describes no longer exists | Not on backlog (asked for on 15 Dec) | — | — |

**In this window:** 28 PRs, 12 migrations (`0013`–`0024`), 2 changes with required deploy
actions (#146, #158). Of the 26 PRs that changed the app (all but #133, docs, and #139, a
merge), 5 trace to a backlog item, an epic or an issue: #131 in part, #134, #137, #141 and #154.

## Carried

Open items the PRs reported about themselves, plus what the 21 Oct review measured. A row
leaves this table only when a later PR's row closes it.

| Since | Item | Reported in | State on 21 Oct 2026 |
|---|---|---|---|
| #137 | Import does not restore goal links or dependency edges (ids are remapped) | #137 | Open |
| #143 | Schedules count effort as days, start today and do not skip weekends: "assumptions to confirm" | #143 | Unconfirmed |
| #145 | No real model response was checked ("no key here") | #145 | Not recorded since |
| #146 | Production stopped at start-up after #146 although both variables were set | #149 | #149 makes the log name the cause. Whether production now starts is not recorded here |
| #147 | A goal refuses dependencies in the UI only; the API still accepts them | #147 | Open: the PR asked whether to refuse server-side |
| #152 | Playwright mobile-first suite (`tests/uix/`, `playwright.config.ts`) kept out of the PR, uncommitted | #152 | Not in the repo (`tests/` holds `smoke.test.ts` only) |
| #163 | Production Postgres TimeZone not checked, so whether production stored local time is unknown. After deploy: the start-up line `Database server TimeZone is …`, and `SELECT count(*) FROM utc_timestamp_repair_report` | #163 | Open |
| #172 | Day sheet printed only through headless Chromium's PDF output and the built-in browser; not seen in Safari, on an iPhone or on a physical printer, and fitted to A4 only (US Letter is 18 mm shorter) | #172 | Open |
| #173 | Zen doing mode seen only in the built-in browser (800 px dark, 375 px light), not in Safari, on an iPhone or on the live board. The board's window-wide Esc shortcut probably also closes Edit Task under the other dialogs opened over it (Share and the rest), which do not stop their Escape: read from the code, not tested | #173 | Open |
| #174 | Zen on every project seen only in the built-in browser at 800 px, dark theme, on a Solar Install task and a task switched to No project; not at phone width, in the light theme, in Safari, on an iPhone or on the live board | #174 | Open |
| #175 | The service's builder field stays Railpack after the apply, so every `railway config plan` lists `build.builder → "DOCKERFILE"`; builds use the root Dockerfile regardless. Cause unknown; setting Builder → Dockerfile in the dashboard not tried | #175 | Open |
| #175 | No push-triggered deploy without `railway.json` seen yet (merging #175 is the first). The full test suite was not run with a database for #175: its worktree had no `.env`, and 8 DB-backed files failed on import | #175 | Open |
| #176 | No real model response was checked (no key locally): whether `gpt-6-luna` accepts `reasoning: low`, and whether it keeps the `[[file:N]]` tokens in place, are unknown. Whether production has an OpenAI key set was not checked | #176 | Open |
| #176 | Polish seen only in the built-in browser (desktop width and 375 px), with the AI reply stubbed; not in Safari, on an iPhone or on the live board | #176 | Open |
| #177 | Production's Admin-page OpenAI key is turned down by OpenAI (`401 Incorrect API key provided`, 7 Nov); `OPENAI_API_KEY` is set but is a different key and was not tried. Answers #176's question whether production has a key | #177 | Open: replace the key |
| #177 | Cloudflare's own 502 page was not captured in the browser (diagnosis from its docs, Railway's 320-byte log entry and a local reproduction), and whether Cloudflare passes an origin 503's body through is inferred from its docs; if not, the browser shows "The server answered 503" | #177 | Open |
| #179 | Seen only in unit and component tests: not run in a browser or against a database (the worktree has no settings file, by rule), and no real model response. The 4 integration test files need Postgres and were not run. Rich retests by hand after parts 1 to 4 | #179 | Open |
| #180 | Whether Cloudflare passes the event stream through unbuffered is taken from its documentation, not tested: only a plan with web search on production shows it. A stream Cloudflare holds back would still end at about 100 s, and the planner would then say the connection closed before the plan arrived | #180 | Open |
| #PR | The verdict was seen in the built-in browser (desktop width and 375 px) with a stand-in for OpenAI: how well a real model judges tasks, and whether it accepts the request, are unknown until Rich retests | #PR | Open |
| #183 | The board's filter strip was seen in the built-in browser only (1280 px dark, 375 px emulated light), not on a real phone or in Safari, and not walked by keyboard; the inbox was seen there empty, and with mail only in component tests | #183 | Open |

### Documents out of step on 21 Oct 2026

- `docs/epics/EPIC-06-owner-as-entity.md` says *Spec — awaiting refinement*; #131 implemented it.
- `docs/epics/EPIC-05-task-dependencies.md` says *Draft — gated on B-01*; #136–#148 built
  most of its relation and some of its §6 non-goals, and only the `0018` note records any of it.
- `README.md` says R2 freezes the schema and forbids new features, which 12 migrations and most
  of the rows above contradict; it points at `development/01-R2-REFACTOR/…` and
  `bugs/archive-drag-drop-not-working.json`, both deleted on 27 Mar 2026 (`a1e7cb2`); and it
  describes `npm run check` as `tsc --noEmit`, which is not what `package.json` runs.
