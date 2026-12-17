import { format } from 'date-fns';
import {
  EFFORT_MAX,
  STAGE_KIND,
  TASK_PRIORITY_LABEL,
  type TaskPriorityValue,
} from '@shared/constants';
import type { OutsideWait } from '@shared/goal-view';
import type { Schedule } from '@shared/schedule';
import type { Stage, Task } from '@shared/schema';
import { taskStageKind } from '@shared/stage-state';
import { isRichTextEmpty, richTextToMarkdown } from '@/lib/rich-text';

export interface TaskPromptInput {
  /** The building-block to be done. */
  task: Task;
  goal: Task;
  /** All of the goal's building-blocks, this one included. */
  blocks: Task[];
  /** The goal's schedule, which gives the order and the links between its blocks. */
  plan: Schedule;
  /** Work outside the goal this task waits for. */
  waits: OutsideWait[];
  stages: Stage[];
  projectName: string | null;
  now: Date;
  /** Host put in front of attachment links (same-origin paths). */
  origin: string;
}

/** True when the description links files, which a text prompt cannot carry. */
export function hasAttachedFiles(task: Task): boolean {
  return task.description?.includes('data-file-chip') ?? false;
}

const day = (value: Date | string): string => format(new Date(value), 'd MMM yyyy');

/** Board text, fenced off so its own headings and wording do not read as the prompt's. */
function quoted(tag: string, task: Task, origin: string): string[] {
  if (isRichTextEmpty(task.description)) return [];
  return [`<${tag}>`, richTextToMarkdown(task.description, origin), `</${tag}>`];
}

/**
 * One building-block as a prompt an LLM agent can work from with nothing else
 * to hand: the task, the goal it serves, what it waits for and what waits for
 * it, how to work and what to report back. Built only from what the board
 * holds; anything missing is said to be missing rather than filled in.
 */
export function buildTaskPrompt(input: TaskPromptInput): string {
  const { task, goal, blocks, plan, waits, stages, projectName, now, origin } = input;
  const byId = new Map(blocks.map((b) => [b.id, b]));

  const state = (t: Task): string => {
    const kind = taskStageKind(t, stages);
    if (kind === STAGE_KIND.DONE) return 'done';
    if (kind === STAGE_KIND.ABANDONED) return 'abandoned, so its result may not exist';
    const stage = stages.find((s) => s.id === t.stageId)?.name.trim();
    return stage ? `not done, stage: ${stage}` : 'not done';
  };
  const named = (t: Task): string => `#${t.id} ${t.title} (${state(t)})`;
  const ownBlocks = (ids: number[] = []): Task[] => ids.flatMap((id) => byId.get(id) ?? []);

  const step = plan.order.findIndex((item) => item.id === task.id) + 1;
  const links = plan.byId.get(task.id);
  const before = [
    ...ownBlocks(links?.predecessors).map((t) => ({ task: t, from: '' })),
    ...waits.map((w) => ({
      task: w.task,
      from: w.goal ? `, part of another goal: ${w.goal.title}` : ', outside this goal',
    })),
  ];
  const after = ownBlocks(links?.successors);

  const facts: [string, string | null | undefined][] = [
    ['Task', `#${task.id}, step ${step} of ${blocks.length} in the goal`],
    ['Project', projectName],
    ['Owner', task.owner],
    ['Priority', TASK_PRIORITY_LABEL[(task.priority ?? 'normal') as TaskPriorityValue]],
    ['Effort', task.effort ? `${task.effort} of ${EFFORT_MAX}` : null],
    ['Due', task.dueDate ? day(task.dueDate) : null],
    ['Tags', task.tags?.join(', ')],
  ];

  const description = quoted('task_description', task, origin);
  const outcome = quoted('goal_outcome', goal, origin);
  const hasFiles = [task, goal, ...before.map((b) => b.task)].some(hasAttachedFiles);

  const lines = [
    `# Your task: ${task.title}`,
    '',
    'You are an autonomous agent. Complete the one task described here, then report back. ' +
      `This is everything the Kanban board holds about it, as of ${day(now)}.`,
    '',
    ...facts.filter(([, value]) => value).map(([label, value]) => `- ${label}: ${value ?? ''}`),
    '',
    ...(description.length > 0
      ? description
      : [
          'The task has no description. Work out what it needs from its title, the goal and ' +
            'the plan below, and list what you assumed in your report.',
        ]),
    '',
    '## The goal it serves',
    '',
    `#${goal.id} ${goal.title}${goal.dueDate ? ` (due ${day(goal.dueDate)})` : ''}`,
    ...(outcome.length > 0 ? ['', ...outcome] : []),
    '',
    '## What has to come first',
    '',
  ];

  if (before.length === 0) {
    lines.push('Nothing on the board. You can start now.');
  } else {
    lines.push(
      'This task builds on the work below. Find and read its results before you start. If ' +
        'something you need from it does not exist yet, stop and say so rather than inventing it.',
      '',
    );
    for (const { task: t, from } of before) {
      lines.push(`- ${named(t)}${from}`);
      const notes = quoted('earlier_task_description', t, origin);
      if (notes.length > 0) lines.push('', ...notes, '');
    }
  }

  lines.push(
    '',
    '## The whole plan, for context',
    '',
    'Only the marked task is yours. Leave the others alone.',
    '',
    ...plan.order.flatMap((item, i) => {
      const t = byId.get(item.id);
      return t ? [`${i + 1}. ${named(t)}${t.id === task.id ? ' <- your task' : ''}`] : [];
    }),
  );
  if (after.length > 0) {
    lines.push(
      '',
      `These wait for your result, so leave it where they can use it: ${after
        .map((t) => `#${t.id} ${t.title}`)
        .join('; ')}.`,
    );
  }

  lines.push(
    '',
    '## How to work',
    '',
    '1. Write down what "done" means for this task as a short list you can check.',
    '2. Look at what already exists (files, code, documents, earlier results) before you change or make anything.',
    '3. Do the work, keeping to this task.',
    '4. If a detail is missing, take the most reasonable reading and note it. Stop and ask only if a wrong guess would waste the work.',
    '5. Get approval before anything that is hard to undo or that other people will see: deleting, deploying, publishing, sending, paying.',
    '6. Never put passwords, keys or other secrets in your output.',
    '7. Check the result against your list from step 1.',
    ...(hasFiles
      ? [
          '',
          'Files attached on the board are linked above, not included. The links may need a ' +
            'signed-in browser; if you cannot open one you need, ask for the file.',
        ]
      : []),
    '',
    '## Report back',
    '',
    '- Result: done, partly done or blocked, and why.',
    '- What you made or changed, with full paths or links.',
    '- Decisions and assumptions.',
    '- How you checked each item on your list, and anything you could not check.',
    `- What ${after.length > 0 ? 'the tasks waiting on this one need' : 'the rest of the goal needs'} to know.`,
  );

  // One blank line at a time. Board text is a single entry, so its own spacing is kept.
  return `${lines.filter((line, i) => line !== '' || lines[i - 1] !== '').join('\n')}\n`;
}
