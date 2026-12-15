import { TASK_TYPE } from './constants';

/**
 * How a plan may use work already on the board instead of repeating it
 * (docs/goal-ai-requirements.md, section 3):
 * - `adopt`: the task becomes a building-block of this goal;
 * - `wait-for`: a new building-block depends on it;
 * - `note`: a new building-block's description mentions it.
 */
export const GOAL_LINK = { ADOPT: 'adopt', WAIT_FOR: 'wait-for', NOTE: 'note' } as const;
export type GoalLinkKind = (typeof GOAL_LINK)[keyof typeof GOAL_LINK];

/** The fields of a task the rules read. */
export interface LinkableTask {
  id: number;
  type: string | null;
  goalTaskId: number | null;
  projectId: number | null;
}

/**
 * Why the data rules refuse a link from `goal`'s plan to `task`, or null when
 * it is allowed (GA-15). The one statement of the rules: the prompt, the
 * planner and the save all ask here, and the database triggers (migrations
 * 0019 and 0020) still enforce them underneath.
 */
export function linkProblem(
  kind: GoalLinkKind,
  task: LinkableTask,
  goal: Pick<LinkableTask, 'id' | 'projectId'>,
): string | null {
  if (kind === GOAL_LINK.NOTE) return null;
  if (task.id === goal.id) return 'it is this goal';
  if (kind === GOAL_LINK.ADOPT) {
    if (task.type === TASK_TYPE.GOAL) return 'it is a goal, and a goal cannot be a building-block';
    if (task.goalTaskId === goal.id) return 'it is already a building-block of this goal';
    // A goal with no project takes blocks from any project.
    if (goal.projectId !== null && task.projectId !== goal.projectId) {
      return task.projectId === null
        ? 'it has no project, and a block must be in the same project as its goal'
        : 'it is in a different project from this goal';
    }
    return null;
  }
  if (task.type === TASK_TYPE.GOAL) return 'it is a goal, and only tasks can be waited for';
  if (task.projectId !== goal.projectId) {
    return 'it is in a different project, and only tasks in the same project can be linked';
  }
  return null;
}

/** The links the rules allow, for telling the AI what it may suggest. */
export function allowedLinks(
  task: LinkableTask,
  goal: Pick<LinkableTask, 'id' | 'projectId'>,
): GoalLinkKind[] {
  return Object.values(GOAL_LINK).filter((kind) => linkProblem(kind, task, goal) === null);
}
