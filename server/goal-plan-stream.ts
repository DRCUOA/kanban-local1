import type { Response } from 'express';
import { formatSse, GOAL_PLAN_HEARTBEAT_MS, type GoalPlanSuggestion } from '@shared/goal-plan';
import { logger } from '@shared/logger';
import { aiFailure } from './ai-errors';

/**
 * Answers a plan request as a stream of server-sent events (GA-27).
 * Cloudflare, in front of production, ends a request when the origin sends
 * nothing for about 100 s, and a plan with web search can take longer, so a
 * `progress` event goes out at once and then every `heartbeatMs` until the
 * plan (`result`) or the failure (`error`). When the browser goes away first,
 * `work`'s signal aborts, which stops the paid AI call.
 */
export async function sendGoalPlanStream(
  res: Response,
  work: (signal: AbortSignal) => Promise<GoalPlanSuggestion>,
  { goalId, heartbeatMs = GOAL_PLAN_HEARTBEAT_MS }: { goalId: number; heartbeatMs?: number },
): Promise<void> {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  // no-transform: no proxy may compress, and so hold back, the events.
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const started = Date.now();
  const progress = () => {
    res.write(formatSse({ event: 'progress', data: { elapsedMs: Date.now() - started } }));
  };
  progress();
  const heartbeat = setInterval(progress, heartbeatMs);

  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) abort.abort();
  });
  try {
    const plan = await work(abort.signal);
    if (!abort.signal.aborted) res.write(formatSse({ event: 'result', data: plan }));
  } catch (error) {
    if (abort.signal.aborted) {
      logger.info('goal-plan suggestion stopped: the browser went away', { goalId });
    } else {
      logger.error('goal-plan suggestion failed:', error);
      res.write(formatSse({ event: 'error', data: aiFailure(error).body }));
    }
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}
