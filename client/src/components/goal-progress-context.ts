import { createContext, useContext } from 'react';
import type { Task } from '@shared/schema';
import type { GoalProgress } from '@shared/goal-view';

/**
 * Each goal's building-blocks done and in total, by goal id. The board hides
 * the blocks behind their goal, so a goal's card cannot count them itself.
 */
export const GoalProgressContext = createContext<ReadonlyMap<number, GoalProgress>>(new Map());

/** The progress a goal's card shows; undefined for any other task. */
export function useGoalProgress(task: Task): GoalProgress | undefined {
  return useContext(GoalProgressContext).get(task.id);
}
