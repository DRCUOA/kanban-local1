import { describe, expect, it } from 'vitest';
import type { Stage, Task } from '@shared/schema';
import {
  EMPTY_BOARD_FILTERS,
  boardColumnStages,
  boardFiltersActive,
  goalsOnOffer,
  matchesBoardFilters,
  parseBoardFilters,
  toggleInList,
  type BoardFilters,
} from './board-filters';

const stage = (id: number, kind: string, order: number): Stage => ({
  id,
  name: `S${id}`,
  order,
  kind,
  color: null,
  createdAt: new Date(),
});
const stages = [stage(1, 'backlog', 1), stage(2, 'in_progress', 2), stage(3, 'done', 3)];

const task = (overrides: Partial<Task>): Task =>
  ({
    id: 1,
    title: 'Task',
    stageId: 1,
    archived: false,
    projectId: null,
    ownerId: null,
    goalTaskId: null,
    dueDate: null,
    viewedAt: new Date(),
    ...overrides,
  }) as Task;

const filters = (patch: Partial<BoardFilters>): BoardFilters => ({
  ...EMPTY_BOARD_FILTERS,
  ...patch,
});

describe('board columns', () => {
  it('draws the open columns; finished work is behind Filing', () => {
    expect(boardColumnStages(stages).map((s) => s.id)).toEqual([1, 2]);
  });
});

describe('matchesBoardFilters', () => {
  it('lets a task through only when it passes both filters, and never an archived one', () => {
    const block = task({ id: 2, projectId: 1, goalTaskId: 9 });
    expect(matchesBoardFilters(block, EMPTY_BOARD_FILTERS)).toBe(true);
    expect(matchesBoardFilters(block, filters({ projects: [1], goals: [9] }))).toBe(true);
    expect(matchesBoardFilters(block, filters({ projects: [2], goals: [9] }))).toBe(false);
    expect(matchesBoardFilters(block, filters({ projects: [1], goals: [8] }))).toBe(false);
    expect(matchesBoardFilters(task({ archived: true }), EMPTY_BOARD_FILTERS)).toBe(false);
  });
});

describe('goalsOnOffer', () => {
  const goal = (id: number, overrides: Partial<Task> = {}) =>
    task({ id, title: `Goal ${id}`, type: 'goal', ...overrides });
  const tasks = [
    goal(1, { projectId: 1 }),
    goal(2, { projectId: 2 }),
    // Done: closed, so it drops out of the Goal row.
    goal(3, { projectId: 1, stageId: 3 }),
    goal(4, { projectId: 1, archived: true }),
    task({ id: 5, projectId: 1 }),
  ];
  const ids = (projects: BoardFilters['projects'], chosen: number[] = []) =>
    goalsOnOffer(tasks, stages, projects, chosen).map((t) => t.id);

  it('offers the open goals inside the chosen projects', () => {
    expect(ids([])).toEqual([1, 2]);
    expect(ids([1])).toEqual([1]);
    expect(ids(['none'])).toEqual([]);
  });

  it('keeps a closed goal while it is chosen, so it can be unticked, but never an archived one', () => {
    expect(ids([1], [3])).toEqual([1, 3]);
    expect(ids([1], [4])).toEqual([1]);
  });
});

describe('the helpers', () => {
  it('is active only while a filter narrows', () => {
    expect(boardFiltersActive(EMPTY_BOARD_FILTERS)).toBe(false);
    expect(boardFiltersActive(filters({ projects: ['none'] }))).toBe(true);
    expect(boardFiltersActive(filters({ goals: [3] }))).toBe(true);
  });

  it('toggles an id in and out of a list', () => {
    expect(toggleInList([1, 2], 3)).toEqual([1, 2, 3]);
    expect(toggleInList([1, 2], 1)).toEqual([2]);
  });

  it('keeps only the well-formed parts of a stored value, and lets go of retired rows', () => {
    expect(parseBoardFilters(null)).toEqual(EMPTY_BOARD_FILTERS);
    expect(
      parseBoardFilters({
        projects: [1, 'none', 'x', -2, 1],
        goals: [7, '3'],
        tasks: [6, 'x', 6],
        owners: [4],
        stages: [5, 0],
        // Rows from older builds, with nothing on the board to untick them.
        due: 'open',
        dueDate: '2026-10-31',
        onlyNew: true,
      }),
    ).toEqual({
      ...EMPTY_BOARD_FILTERS,
      projects: [1, 'none'],
      goals: [7],
    });
  });
});
