import { describe, it, expect } from 'vitest';
import type { Stage, Task } from '@shared/schema';
import { progressByGoal } from '@shared/goal-view';
import { EMPTY_BOARD_FILTERS, foldBlocksIntoGoals } from './board-filters';

const stage = (id: number, kind: Stage['kind']): Stage => ({
  id,
  name: kind,
  order: id,
  kind,
  color: null,
  createdAt: new Date(),
});
const stages = [stage(1, 'backlog'), stage(2, 'in_progress'), stage(3, 'done')];

const task = (o: Partial<Task>): Task =>
  ({
    id: 1,
    title: 't',
    stageId: 1,
    archived: false,
    deletedAt: null,
    projectId: null,
    type: null,
    goalTaskId: null,
    ...o,
  }) as Task;

const goal = task({ id: 10, type: 'goal', projectId: 7 });
const blockA = task({ id: 11, type: 'building-block', goalTaskId: 10, projectId: 7, stageId: 2 });
const blockB = task({ id: 12, type: 'building-block', goalTaskId: 10, projectId: 7, stageId: 3 });
const loose = task({ id: 13, type: 'building-block' });
const plain = task({ id: 14 });
const all = [goal, blockA, blockB, loose, plain];

const fold = (shown: Task[], tasks = all, filters = EMPTY_BOARD_FILTERS) =>
  foldBlocksIntoGoals(shown, tasks, stages, filters).map((t) => t.id);

describe('foldBlocksIntoGoals', () => {
  it('shows a goal and its building-blocks as the one goal', () => {
    expect(fold(all)).toEqual([10, 13, 14]);
  });

  it('breaks goals down when the goal filter is on', () => {
    expect(fold([goal, blockA, blockB], all, { projects: [], goals: [10] })).toEqual([10, 11, 12]);
  });

  it('brings in the goal of a block that matched when the goal did not', () => {
    expect(fold([plain, blockA])).toEqual([14, 10]);
  });

  it.each([
    ['done', { stageId: 3 }],
    ['archived', { archived: true }],
    ['binned', { deletedAt: new Date() }],
  ])('keeps the blocks of a goal that is %s', (_name, change) => {
    const gone = { ...goal, ...change };
    expect(fold([blockA], [gone, blockA])).toEqual([11]);
  });

  it('keeps a block whose goal is outside the chosen projects, or not loaded', () => {
    const crossCutting = { ...goal, projectId: null };
    const filters = { projects: [7, 8], goals: [] };
    expect(fold([blockA], [crossCutting, blockA], filters)).toEqual([11]);
    expect(fold([blockA], [blockA])).toEqual([11]);
  });
});

describe('progressByGoal', () => {
  it('counts live blocks, done and in total', () => {
    const binned = { ...blockA, id: 15, deletedAt: new Date() };
    expect(progressByGoal([...all, binned], stages)).toEqual(
      new Map([[10, { done: 1, total: 2 }]]),
    );
  });
});
