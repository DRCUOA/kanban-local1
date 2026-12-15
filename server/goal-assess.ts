import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { buildGoalPlanUserPrompt } from '@shared/goal-plan';
import {
  GOAL_ASSESSMENT_SYSTEM_PROMPT,
  goalAssessmentSchema,
  normaliseGoalAssessment,
  type GoalAssessment,
} from '@shared/goal-assessment';
import { logger } from '@shared/logger';
import { prepareTaskForAi } from './goal-plan';

/**
 * With the one retry this ends inside the 100 s or so that Cloudflare waits
 * for a silent origin, so the answer needs no stream (GA-27).
 */
const TIMEOUT_MS = 40_000;

/**
 * Asks the configured model whether a saved task, of any type, merits being a
 * goal. Nothing is saved, and only sizes and timings are logged (GA-29).
 */
export async function assessTask(taskId: number): Promise<GoalAssessment> {
  const { ctx, apiKey, model } = await prepareTaskForAi(taskId);
  const client = new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  const started = Date.now();
  const response = await client.responses.parse({
    model,
    instructions: GOAL_ASSESSMENT_SYSTEM_PROMPT,
    input: buildGoalPlanUserPrompt(ctx),
    text: { format: zodTextFormat(goalAssessmentSchema, 'goal_assessment') },
  });
  const raw = response.output_parsed;
  if (!raw) throw new Error('The model returned no verdict');
  const assessment = normaliseGoalAssessment(
    raw,
    // The goal it is already part of overlaps by nature, so it is not news.
    ctx.openWork.map((t) => t.id).filter((id) => id !== ctx.partOf?.id),
  );
  logger.info('goal assessment', {
    taskId,
    model,
    ms: Date.now() - started,
    verdict: assessment.verdict,
    related: assessment.related.length,
  });
  return assessment;
}
