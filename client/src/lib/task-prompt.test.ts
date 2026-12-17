// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { outsideWaits, planGoal } from '@shared/goal-view';
import type { Stage, Task } from '@shared/schema';
import { buildTaskPrompt } from './task-prompt';

const stages = [
  { id: 1, name: 'Backlog ', order: 0, kind: 'backlog' },
  { id: 2, name: 'Finished', order: 1, kind: 'done' },
  { id: 3, name: 'Dropped', order: 2, kind: 'abandoned' },
] as unknown as Stage[];

const task = (o: Partial<Task>): Task =>
  ({
    title: 't',
    description: null,
    stageId: 1,
    archived: false,
    deletedAt: null,
    projectId: 7,
    type: 'building-block',
    goalTaskId: 100,
    priority: 'normal',
    effort: null,
    dueDate: null,
    owner: null,
    tags: null,
    ...o,
  }) as Task;

const goal = task({
  id: 100,
  title: 'Connect LLMs',
  type: 'goal',
  goalTaskId: null,
  description: '<p>Add an MCP server</p>',
  dueDate: new Date(2026, 11, 22),
});
const inspect = task({
  id: 1,
  title: 'Inspect permissions',
  stageId: 2,
  description: '<p>Tokens are read-only</p>',
});
const choose = task({
  id: 2,
  title: 'Choose sign-in',
  effort: 2,
  owner: 'Sam',
  description:
    '<h2>Options</h2><ul><li><p>OAuth</p></li><li><p>Token</p></li></ul><pre><code>a\n\n\n\nb</code></pre>',
});
const build = task({ id: 3, title: 'Build server' });
const other = task({ id: 50, title: 'Other goal', type: 'goal', goalTaskId: null });
const outside = task({ id: 51, title: 'Rotate keys', goalTaskId: 50 });

const prompt = (t: Task, blocks = [inspect, choose, build]): string => {
  const edges = [
    { predecessorId: 1, successorId: 2 },
    { predecessorId: 2, successorId: 3 },
    { predecessorId: 51, successorId: 2 },
  ];
  const tasks = [goal, other, outside, ...blocks];
  return buildTaskPrompt({
    task: t,
    goal,
    blocks,
    plan: planGoal(blocks, edges, stages),
    waits: outsideWaits(blocks, edges, tasks, stages).get(t.id) ?? [],
    stages,
    projectName: 'Personal Apps',
    now: new Date(2026, 11, 18),
    origin: 'https://board.example',
  });
};

describe('buildTaskPrompt', () => {
  it('gives the task, its facts and its description', () => {
    const text = prompt(choose);
    expect(text).toContain('# Your task: Choose sign-in\n');
    expect(text).toContain('as of 18 Dec 2026');
    expect(text).toContain('- Task: #2, step 2 of 3 in the goal');
    expect(text).toContain('- Project: Personal Apps');
    expect(text).toContain('- Owner: Sam');
    expect(text).toContain('- Effort: 2 of 5');
    expect(text).not.toContain('- Due:');
    expect(text).toContain(
      '<task_description>\n## Options\n\n- OAuth\n- Token\n\n```\na\n\n\n\nb\n```\n</task_description>',
    );
  });

  it('gives the goal and its outcome', () => {
    const text = prompt(choose);
    expect(text).toContain('#100 Connect LLMs (due 22 Dec 2026)');
    expect(text).toContain('<goal_outcome>\nAdd an MCP server\n</goal_outcome>');
  });

  it('names what the task waits for, in and outside the goal, with its notes', () => {
    const text = prompt(choose);
    expect(text).toContain('- #1 Inspect permissions (done)\n');
    expect(text).toContain(
      '<earlier_task_description>\nTokens are read-only\n</earlier_task_description>',
    );
    expect(text).toContain(
      '- #51 Rotate keys (not done, stage: Backlog), part of another goal: Other goal',
    );
  });

  it('marks the task in the plan and names what waits for it', () => {
    const text = prompt(choose);
    expect(text).toContain('2. #2 Choose sign-in (not done, stage: Backlog) <- your task');
    expect(text.match(/<- your task/g)).toHaveLength(1);
    expect(text).toContain('These wait for your result, so leave it where they can use it: #3');
  });

  it('does not call abandoned work done', () => {
    const text = prompt(choose, [{ ...inspect, stageId: 3 }, choose, build]);
    expect(text).toContain('#1 Inspect permissions (abandoned, so its result may not exist)');
  });

  it('says so when there is no description and nothing to wait for', () => {
    const text = prompt(build, [build]);
    expect(text).toContain('The task has no description.');
    expect(text).not.toContain('<task_description>');
    expect(text).toContain('Nothing on the board. You can start now.');
    expect(text).not.toContain('These wait for your result');
    expect(text).not.toContain('Files attached');
  });

  it('links attached files and says they are not included', () => {
    const description =
      '<p><a data-file-chip="" data-file-name="plan.pdf" href="/api/attachments/9">plan.pdf</a></p>';
    const withFile = { ...build, description };
    const text = prompt(withFile, [withFile]);
    expect(text).toContain('[plan.pdf](https://board.example/api/attachments/9)');
    expect(text).toContain('Files attached on the board are linked above, not included.');
  });
});
