import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@shared/routes';
import type {
  AiSettingsResponse,
  ApplyGoalPlan,
  ApplyGoalPlanResult,
  GoalPlanOptions,
  UpdateAiSettings,
} from '@shared/goal-plan';
import type { GoalAssessment } from '@shared/goal-assessment';
import { apiGet, apiPost, apiRequest } from '@/lib/api';
import { streamGoalPlan } from '@/lib/goal-plan-stream';

export function useAiSettings() {
  return useQuery({
    queryKey: [api.aiSettings.get.path],
    queryFn: () => apiGet<AiSettingsResponse>(api.aiSettings.get.path),
  });
}

export function useUpdateAiSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (update: UpdateAiSettings) =>
      apiRequest<AiSettingsResponse>(api.aiSettings.update.path, { method: 'PUT', body: update }),
    onSuccess: (data) => {
      queryClient.setQueryData([api.aiSettings.get.path], data);
    },
  });
}

/** Asks the AI whether a saved task merits being a goal. Nothing is saved. */
export function useAssessTask() {
  return useMutation({
    mutationFn: (taskId: number) =>
      apiPost<GoalAssessment>(api.goalPlan.assess.path.replace(':id', String(taskId))),
  });
}

/**
 * Asks the AI for a plan. Nothing is saved. The answer streams (GA-27), so
 * `elapsedMs` says how long the server has been working; `cancel` stops the
 * request, and the server then stops the AI call.
 */
export function useSuggestGoalPlan() {
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mutation = useMutation({
    mutationFn: ({ goalId, options }: { goalId: number; options: GoalPlanOptions }) => {
      controller.current?.abort();
      const own = new AbortController();
      controller.current = own;
      setElapsedMs(0);
      return streamGoalPlan(goalId, options, setElapsedMs, own.signal).finally(() => {
        if (controller.current === own) controller.current = null;
        setElapsedMs(null);
      });
    },
  });
  const cancel = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
  }, []);
  // Leaving the page stops the call too.
  useEffect(() => cancel, [cancel]);
  return { ...mutation, elapsedMs, cancel };
}

/** Saves the kept suggestions (and optionally the goal text) in one transaction. */
export function useApplyGoalPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goalId, plan }: { goalId: number; plan: ApplyGoalPlan }) =>
      apiPost<ApplyGoalPlanResult>(api.goalPlan.apply.path.replace(':id', String(goalId)), plan),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      void queryClient.invalidateQueries({ queryKey: [api.taskDependencies.list.path] });
    },
  });
}
