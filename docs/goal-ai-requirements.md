# Goal and AI assistant: task statement and requirements (v3, approved)

Status: approved by Rich on 15 Dec 2026. v1 written 15 Dec 2026 from a reading of the code;
v2 the same day after Rich set the overall requirement (section 2); v3 after
his answers to Q-9 to Q-16 (section 7). Nothing here was checked in the
running app.

## 1. Task statement (STE)

The goal workflow and the AI assistant have many defects. Do these steps:

1. Write the requirements for the AI assistant and the goal workflow.
2. Get approval of the requirements from Rich.
3. Compare the app to the requirements. Make a list of the differences.
4. Repair each difference. Use one change for each difference, or for a small group of related differences.
5. Write a test for each repair.
6. Do not add functions that are not in the requirements.

## 2. Overall requirement (Rich, 15 Dec 2026, in STE)

The AI assistant must do two things:

- **A. Define a task.** The AI helps the operator write a clear task.
- **B. Make a task into a goal.**
  1. The AI examines the task. The AI tells the operator if the task is complex enough to be a goal.
  2. The operator decides. If the operator confirms, the AI proposes the building-blocks.
  3. Each building-block must be a real unit of work. The AI must not add tasks only to make the list longer.
  4. The AI must examine the existing tasks and goals. Where existing work already does a step, the AI must recommend a link to it. The AI must not make a new task that repeats that work.

## 3. Rules in the data model that limit links (from the code)

- A building-block belongs to 0 or 1 goal. It cannot belong to two goals.
- A goal with a project takes blocks only from that project. A goal with no project takes blocks from any project.
- A dependency ("waits for") joins two tasks in the same project only. "No project" counts as a project.
- Dependencies cannot make a loop.

So the AI can recommend three kinds of link:

| Kind | What the app does | Allowed when |
|---|---|---|
| **Adopt** | Makes an existing task a block of this goal. A task in another goal moves to this goal | The project rule holds. A move out of another goal needs the operator's explicit confirmation |
| **Wait for** | Adds a dependency from a new block to an existing task | Same project, no loop |
| **Note** | Mentions related work in the block description only | Always (for example, work in another project) |

## 4. Proposed workflow

1. The operator opens a saved task and pushes **Ask AI** (one button for B; A stays the Polish button).
2. **Assess.** The AI returns a verdict: *goal* or *single task*, a short reason, and the related existing work it found.
3. If the verdict is *single task*, the app offers to improve the task wording (A). The operator can still choose to make it a goal.
4. If the operator confirms *goal*, the app sets the type to Goal and saves the task.
5. **Plan.** The AI proposes the fewest building-blocks that complete the goal, and the links from section 3.
6. The operator edits, removes or accepts each block and each link.
7. The operator saves. The app saves the blocks, the adopted tasks and the dependencies in one transaction.

## 5. Requirements (STE)

### Start
- **GA-1** The operator must be able to start the AI assistant from any saved task, of any type.
- **GA-2** If the task has unsaved changes, the app must offer **Save and continue**. The app must not plan from old data.
- **GA-3** The Create Task form must not show an AI planner button that cannot work.

### Assess (B1)
- **GA-4** Before the AI proposes blocks, the AI must give a verdict: *goal* or *single task*, and a reason of one to three sentences.
- **GA-5** The verdict must use these criteria: more than one distinct unit of work, more than one person or organisation, or more than about one week of effort.
- **GA-6** The operator must make the decision. The verdict is a recommendation only.
- **GA-7** If the operator confirms *goal*, the app must set the type to Goal and save it. The operator must not have to do this by hand.

### Plan (B2, B3)
- **GA-8** The AI must propose the fewest blocks that complete the goal. The app must not require a minimum number of blocks.
- **GA-9** Each block must have one clear result that a person can check. The AI must not propose blocks for planning, review, kick-off or tracking unless that work has its own result.
- **GA-10** The default maximum must be 7 blocks.
- **GA-11** "Help me on the how" must put step-by-step detail in the block descriptions. It must not make more blocks.
- **GA-12** The AI must not repeat a block that exists on the goal.

### Existing work (B4)
- **GA-13** The app must send the AI the open (not done, not archived, not binned) tasks and goals in the goal's project, and the open tasks with no project: id, title, type, goal, project and state. If the goal has no project, the app must send the open tasks with no project only. The app must not send other projects' tasks.
- **GA-14** Where an existing task does a step, the AI must recommend **Adopt**, **Wait for** or **Note** (section 3), not a new block.
- **GA-15** The app must offer only links that the data rules allow. The app must say why a link is not allowed.
- **GA-15a** An **Adopt** that moves a task out of another goal must show the other goal's name. The operator must confirm that move on its own, separately from the rest of the save.
- **GA-16** The AI must flag a probable duplicate of the goal itself (another goal or task with the same result).

### Review and edit
- **GA-17** The operator must be able to edit each block (title, description, effort, waits for) and accept or reject each link before saving.
- **GA-18** The app must keep the unsaved plan until the operator discards it. **Close** and **Plan again** must ask before they discard it.

### Save
- **GA-19** One save must be one transaction: all rows and links in it save, or none.
- **GA-20** If a row waits for an unsaved row, the save must include that row too, and the app must say so.
- **GA-21** New goal wording must apply only if the operator selects it.
- **GA-22** When the goal wording applies, the Edit Task form must show it at once. A later save of the form must not change it back.
- **GA-23** The goal wording must not remove the existing description. The app must keep the old text below the new text.
- **GA-24** After a save, the board, the Goals page and the Projects page must show the change without a page reload.

### Define a task (A)
- **GA-25** Part A is the existing Polish button on the description. This work does not change it.

### Who and where
- **GA-26** The app must show the source of each contact. The AI must not invent a contact detail.

### Reliability and cost
- **GA-27** Production is behind Cloudflare, which stops a request when no data comes for about 100 s. The AI planner request must send data to the browser at least every 15 s while the AI works (a stream with progress messages), so that Cloudflare does not stop it. The server time limit stays 150 s with web search. A failure must show a clear reason.
- **GA-28** The app must limit AI planner requests to 10 a minute.
- **GA-29** The server must not log task text or the AI answer.

## 6. Defects found in the current code (not verified in the running app)

| # | Defect | Where | Requirement |
|---|---|---|---|
| L1 | "Make this a goal" refuses a task that is not already a goal | `client/src/components/EditTaskDialog.tsx:69` | GA-1, GA-7 |
| L2 | Create Task shows a planner button that only shows an error | `client/src/components/CreateTaskDialog.tsx:402` | GA-3 |
| L3 | After the goal wording applies, the Edit Task form keeps the old wording; a later Save puts it back | `client/src/hooks/use-edit-task-form.ts:82` | GA-22 |
| L4 | Goal wording replaces a rich description with plain text; attachment links are not updated | `server/storage.ts:250` | GA-23 |
| L5 | Close and Plan again discard unsaved rows with no warning | `client/src/components/GoalPlanDialog.tsx:77`, `:92` | GA-18 |
| L6 | Saving one row drops its link to an unsaved earlier row, for good | `client/src/components/GoalPlanDialog.tsx:137` | GA-20 |
| L7 | Web search can run 150 s; Cloudflare usually stops at about 100 s (unverified for this deployment) | `server/goal-plan.ts:23` | GA-27 |
| L8 | No rate limit on the planner | `server/routes.ts:277` | GA-28 |
| L9 | The prompt demands 3 to 12 blocks, and "how" raises it to 20 | `shared/goal-plan.ts` (`GOAL_PLAN_SYSTEM_PROMPT`, `HOW_INSTRUCTIONS`) | GA-8, GA-10, GA-11 |
| L10 | The AI sees only the goal's own blocks, not the rest of the board | `server/goal-plan.ts:29` | GA-13, GA-14 |
| L11 | No assessment step: the AI always plans | `server/goal-plan.ts` | GA-4 |

## 7. Decisions (Rich, 15 Dec 2026)

| Q | Decision |
|---|---|
| Q-1 | One **Ask AI** button on any saved task; it assesses first, then sets the type to Goal on confirmation (GA-1, GA-4 to GA-7) |
| Q-2 | **Save and continue** when the form has unsaved changes (GA-2) |
| Q-3 | Remove the button from Create Task (GA-3) |
| Q-5 | Keep the unsaved plan; ask before discarding (GA-18) |
| Q-6 | Save the row it waits for too, and say so (GA-20) |
| Q-7 | New wording first, original description kept below (GA-23) |
| Q-8 | 10 planner requests a minute (GA-28) |
| Q-9 | Part A is the Polish button only (GA-25) |
| Q-10 | Context = open tasks in the goal's project plus open tasks with no project (GA-13) |
| Q-11 | One button |
| Q-12 | Goal criteria accepted (GA-5) |
| Q-13 | Maximum 7 blocks (GA-10) |
| Q-14 | Do what Cloudflare needs: stream with heartbeats (GA-27) |
| Q-15 | Adopt may move a task out of another goal, with confirmation (GA-15a) |
| Q-16 | Rich retests manually after the defects in section 6 are fixed |

## 8. Notes

- Q-1 to Q-8 were not answered one by one. They are recorded as recommended in the reply of 15 Dec 2026 and are confirmed by the approval of this document.
- The number of Railway instances was not checked. The stream in GA-27 keeps no state on the server, so it works with one instance or many.
- Part 3: a task that is already a goal is assessed too, because GA-4 and Q-1 make no exception. It costs one short AI call before the planner opens.
- Part 3: the related work named in section 4, step 2 came with the board context in part 4 (GA-13 to GA-16): the verdict lists it and marks a probable duplicate.
- Part 3: GA-27 is met for the verdict by a time limit (40 s, one retry) rather than a stream, as the answer ends before Cloudflare's limit.
- Part 3: making a task a goal leaves its own predecessor and successor links stored, as a change of type by hand does; a goal does not use them.
- Part 4: the maximum of 7 counts new blocks. Adopted tasks are extra. If the AI sends more than 7, the app keeps the first 7 and says how many it left out.
- Part 4: a goal with a project can only **Note** a task with no project, because of the project rule in section 3. The planner shows any other suggestion for it as not allowed, with the reason.
- Part 4: a **Wait for** on a task outside the goal is stored and shows on the task, but the goal's own schedule and critical path use only the goal's blocks, so they do not count it.
- Part 4: links are tick boxes: ticked is accepted. An allowed link starts ticked, as a new block does, except a move out of another goal, which needs its own yes. The operator can edit a block's words after saving to change a note.

## 9. Delivery

| Part | Covers | Defects closed |
|---|---|---|
| 1. Quick fixes | GA-2, GA-3, GA-18, GA-20, GA-22, GA-23, GA-28 | L2, L3, L4, L5, L6, L8 |
| 2. Cloudflare stream | GA-27 | L7 |
| 3. Ask AI and the verdict | GA-1, GA-4 to GA-7 | L1, L11 |
| 4. Fewer blocks, board context, links | GA-8 to GA-17, GA-15a | L9, L10 |
