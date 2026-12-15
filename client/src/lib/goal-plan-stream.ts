import { parseSse, type GoalPlanOptions, type GoalPlanSuggestion } from '@shared/goal-plan';
import { api } from '@shared/routes';
import { apiPostStream } from './api';

/**
 * Asks for a goal plan and reads the streamed answer (GA-27): `onProgress`
 * gets the time the server has been working, and the promise settles with the
 * plan, or with the server's message when the AI call fails. A stream that
 * ends with neither was cut off on the way (a proxy or the network).
 */
export async function streamGoalPlan(
  goalId: number,
  options: GoalPlanOptions,
  onProgress: (elapsedMs: number) => void,
  signal?: AbortSignal,
): Promise<GoalPlanSuggestion> {
  let buffer = '';
  let plan: GoalPlanSuggestion | undefined;
  let failed: string | undefined;
  await apiPostStream(
    api.goalPlan.suggest.path.replace(':id', String(goalId)),
    options,
    (text) => {
      const parsed = parseSse(buffer + text);
      buffer = parsed.rest;
      for (const e of parsed.events) {
        if (e.event === 'progress') onProgress(e.data.elapsedMs);
        else if (e.event === 'result') plan = e.data;
        else failed = e.data.error;
      }
    },
    signal,
  );
  if (failed !== undefined) throw new Error(failed);
  if (plan === undefined) {
    throw new Error('The connection closed before the plan arrived. Try again.');
  }
  return plan;
}
