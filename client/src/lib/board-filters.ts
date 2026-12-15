import type { Stage, Task } from '@shared/schema';
import { TASK_TYPE, isClosedStageKind } from '@shared/constants';
import { isClosedTaskByStage, stageKind } from '@shared/stage-state';

/**
 * What the board's filter bar chooses: projects, and goals inside them.
 *
 * A list that is empty does not filter: nothing ticked shows everything. The
 * lists narrow together: a task is on the board only when it passes every
 * list that has a selection.
 *
 * `none` stands for "no project", the same token the project scope uses, so
 * it can sit in a list beside real ids.
 */
export const FILTER_NONE = 'none';
export type FilterId = number | typeof FILTER_NONE;

export interface BoardFilters {
  projects: FilterId[];
  goals: number[];
}

export const EMPTY_BOARD_FILTERS: BoardFilters = {
  projects: [],
  goals: [],
};

/** True when a filter is narrowing the board. */
export function boardFiltersActive(filters: BoardFilters): boolean {
  return filters.projects.length > 0 || filters.goals.length > 0;
}

/** Whether a filter with this selection lets a task through. */
function listAllows<T>(list: readonly T[], test: (entry: T) => boolean): boolean {
  return list.length === 0 || list.some(test);
}

/** True when a live `task` passes every filter. Archived work is never on the board. */
export function matchesBoardFilters(task: Task, filters: BoardFilters): boolean {
  if (task.archived) return false;
  if (
    !listAllows(filters.projects, (p) =>
      p === FILTER_NONE ? task.projectId == null : task.projectId === p,
    )
  )
    return false;
  return listAllows(filters.goals, (g) => task.id === g || task.goalTaskId === g);
}

/** The columns the board draws: the open ones, with finished work behind Filing. */
export function boardColumnStages(sortedStages: Stage[]): Stage[] {
  return sortedStages.filter((s) => !isClosedStageKind(stageKind(s)));
}

/**
 * The goals the Goal filter offers, by title: live goals inside the chosen
 * projects (every project when none is chosen) that are still open. A goal
 * that is done, abandoned or archived is closed and drops out, the way an
 * archived project or owner does, unless it is still chosen: then it stays so
 * it can be unticked.
 */
export function goalsOnOffer(
  tasks: Task[],
  stages: Stage[],
  projectSelection: FilterId[],
  chosen: readonly number[] = [],
): Task[] {
  return tasks
    .filter(
      (t) =>
        t.type === TASK_TYPE.GOAL &&
        !t.archived &&
        (projectSelection.length === 0 || projectSelection.includes(t.projectId ?? FILTER_NONE)) &&
        (!isClosedTaskByStage(t, stages) || chosen.includes(t.id)),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Adds `id` to the list, or takes it out if it is there. */
export function toggleInList<T>(list: readonly T[], id: T): T[] {
  return list.includes(id) ? list.filter((entry) => entry !== id) : [...list, id];
}

// --- Persistence -------------------------------------------------------------

function isFilterId(value: unknown): value is FilterId {
  return value === FILTER_NONE || (Number.isSafeInteger(value) && (value as number) > 0);
}

function isId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

/**
 * Reads stored filters back, keeping only what is well-formed: a value from an
 * older build or edited by hand falls
 * back to "no filter" rather than breaking the board. The rows the board no
 * longer offers (single tasks, owners, stages) are dropped here, or one left
 * in storage would narrow the board with nothing on screen to untick.
 */
export function parseBoardFilters(raw: unknown): BoardFilters {
  if (!raw || typeof raw !== 'object') return EMPTY_BOARD_FILTERS;
  const value = raw as Record<string, unknown>;
  const list = <T>(key: string, guard: (v: unknown) => v is T): T[] =>
    Array.isArray(value[key]) ? [...new Set((value[key] as unknown[]).filter(guard))] : [];
  return {
    projects: list('projects', isFilterId),
    goals: list('goals', isId),
  };
}
