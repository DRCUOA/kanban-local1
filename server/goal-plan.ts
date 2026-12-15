import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { format } from 'date-fns';
import {
  buildGoalPlanInstructions,
  buildGoalPlanUserPrompt,
  descriptionToPlainText,
  goalPlanReplySchema,
  normaliseGoalPlan,
  type GoalPlanContext,
  type GoalPlanOptions,
  type GoalPlanSuggestion,
} from '@shared/goal-plan';
import { TASK_TYPE } from '@shared/constants';
import { allowedLinks } from '@shared/goal-links';
import { isClosedTaskByStage } from '@shared/stage-state';
import type { Task } from '@shared/schema';
import { storage } from './storage';
import { getAiConfig } from './settings';
import { logger } from '@shared/logger';

/** Web search makes a plan slower; it still has to finish while the person waits. */
const TIMEOUT_MS = 60_000;
const TIMEOUT_WITH_SEARCH_MS = 150_000;

/** A request the user can fix (wrong type, no key): answered 400 with the message. */
export class GoalPlanRequestError extends Error {}

/** Everything the prompt says about the goal, read fresh from the database. */
async function goalContext(goal: Task): Promise<GoalPlanContext> {
  const [stages, tasks, edges, owners] = await Promise.all([
    storage.getStages(),
    storage.getTasks(),
    storage.getTaskDependencies(),
    storage.getOwners(),
  ]);
  const project = goal.projectId ? await storage.getProjectById(goal.projectId) : undefined;
  const goalOf = (t: Task) => {
    const parent = tasks.find((g) => g.id === t.goalTaskId);
    return parent ? { id: parent.id, title: parent.title } : null;
  };
  const stageName = (t: Task) => stages.find((s) => s.id === t.stageId)?.name.trim() ?? null;
  const blocks = tasks.filter(
    (t) => t.type === TASK_TYPE.BUILDING_BLOCK && t.goalTaskId === goal.id && !t.archived,
  );
  return {
    id: goal.id,
    title: goal.title,
    description: descriptionToPlainText(goal.description),
    priority: goal.priority,
    dueDate: goal.dueDate ? format(new Date(goal.dueDate), 'yyyy-MM-dd') : null,
    stage: stageName(goal),
    project: project?.name ?? null,
    owner: owners.find((o) => o.id === goal.ownerId)?.name ?? null,
    effort: goal.effort,
    today: format(new Date(), 'yyyy-MM-dd'),
    existingBlocks: blocks.map((b) => ({
      id: b.id,
      title: b.title,
      done: isClosedTaskByStage(b, stages),
      dependsOn: edges.filter((e) => e.successorId === b.id).map((e) => e.predecessorId),
    })),
    // Open work in the goal's project and with no project, and never another
    // project's (GA-13). `getTasks` leaves out archived and binned tasks.
    openWork: tasks
      .filter(
        (t) =>
          t.id !== goal.id &&
          t.goalTaskId !== goal.id &&
          (t.projectId === null || t.projectId === goal.projectId) &&
          !isClosedTaskByStage(t, stages),
      )
      .map((t) => ({
        id: t.id,
        title: t.title,
        type: t.type,
        goal: goalOf(t),
        project: t.projectId === null ? null : (project?.name ?? null),
        stage: stageName(t),
        allowed: allowedLinks(t, goal),
      })),
    partOf: goalOf(goal),
  };
}

/** A goal that passed the checks, with what the AI call needs. */
export interface PreparedGoalPlan {
  goalId: number;
  ctx: GoalPlanContext;
  apiKey: string;
  model: string;
}

/**
 * What both AI steps need from a saved task: that it exists, that a key is
 * set, and its context. `mustBeGoal` is the planner's extra check; the
 * assessment takes a task of any type (GA-1).
 */
export async function prepareTaskForAi(
  taskId: number,
  { mustBeGoal = false }: { mustBeGoal?: boolean } = {},
): Promise<PreparedGoalPlan> {
  const task = await storage.getTaskById(taskId);
  if (!task || task.deletedAt) throw new GoalPlanRequestError('Task not found');
  if (mustBeGoal && task.type !== TASK_TYPE.GOAL) {
    throw new GoalPlanRequestError('Set the task type to Goal and save before planning it');
  }
  const config = await getAiConfig();
  if (!config.apiKey) {
    throw new GoalPlanRequestError(
      'No OpenAI API key is set. Add one on the Admin page (AI assistant).',
    );
  }
  return {
    goalId: taskId,
    ctx: await goalContext(task),
    apiKey: config.apiKey,
    model: config.model,
  };
}

/**
 * The checks the form runs (saved, type goal, key set), repeated here because
 * the endpoint can be called directly. Done before the answer starts, so a
 * request the user can fix is still a plain 400.
 */
export function prepareGoalPlan(goalId: number): Promise<PreparedGoalPlan> {
  return prepareTaskForAi(goalId, { mustBeGoal: true });
}

/**
 * Asks the configured OpenAI model to break a prepared goal into
 * building-blocks. `signal` stops the call (and its cost) when the person
 * goes away before it ends.
 */
export async function runGoalPlan(
  prepared: PreparedGoalPlan,
  options: GoalPlanOptions = { how: false, whoWhere: false },
  signal?: AbortSignal,
): Promise<GoalPlanSuggestion> {
  const { goalId, ctx, model } = prepared;
  // One Responses API call: structured output pins the JSON shape, and "who
  // and where" adds the web search tool so contact details are current and
  // come with the page they were read from.
  const client = new OpenAI({
    apiKey: prepared.apiKey,
    timeout: options.whoWhere ? TIMEOUT_WITH_SEARCH_MS : TIMEOUT_MS,
    maxRetries: 1,
  });
  const started = Date.now();
  const response = await client.responses.parse(
    {
      model,
      instructions: buildGoalPlanInstructions(options),
      input: buildGoalPlanUserPrompt(ctx),
      text: { format: zodTextFormat(goalPlanReplySchema, 'goal_plan') },
      ...(options.whoWhere ? { tools: [{ type: 'web_search' as const }] } : {}),
    },
    { signal },
  );
  const raw = response.output_parsed;
  if (!raw) throw new Error('The model returned no plan');
  logger.info('goal-plan suggestion', {
    goalId,
    model,
    how: options.how,
    whoWhere: options.whoWhere,
    ms: Date.now() - started,
    subtasks: raw.subtasks.length,
    links: raw.links.length,
    openWork: ctx.openWork.length,
    contacts: raw.subtasks.reduce((n, st) => n + st.contacts.length, 0),
  });
  return normaliseGoalPlan(raw, ctx);
}
