import { useEffect } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { TASK_TYPE } from '@shared/constants';
import { GOAL_VERDICT } from '@shared/goal-assessment';
import type { InsertTask, Task } from '@shared/schema';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useTasks, useUpdateTask } from '@/hooks/use-tasks';
import { useAssessTask } from '@/hooks/use-goal-plan';
import { ApiError } from '@/lib/api';

function errorText(error: Error): string {
  return error instanceof ApiError ? error.body || error.statusText : error.message;
}

/**
 * The first step of Ask AI: the AI says whether the task merits being a goal,
 * and why (GA-4). Both choices are offered whatever it says, because the
 * operator decides (GA-6). Choosing the goal sets the type and saves it
 * (GA-7), then `onPlan` opens the planner; nothing else is stored here.
 */
export function AskAiDialog({
  task: openedTask,
  open,
  onOpenChange,
  onBecameGoal,
  onPlan,
}: {
  task: Task;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The fields the server changed, so the open form does not put the old ones back. */
  onBecameGoal: (fields: Pick<InsertTask, 'type' | 'goalTaskId'>) => void;
  onPlan: () => void;
}) {
  const { toast } = useToast();
  const assess = useAssessTask();
  const updateTask = useUpdateTask();
  const { data: tasks = [] } = useTasks();
  // The task as saved now: the prop is the task as the form first opened it.
  const task = tasks.find((t) => t.id === openedTask.id) ?? openedTask;

  // Each opening asks afresh. Reset on close drops an answer still on its way,
  // so it cannot show up under another task or an edited one.
  useEffect(() => {
    if (!open) return;
    assess.mutate(openedTask.id);
    return () => {
      assess.reset();
    };
  }, [open, openedTask.id]);

  const isGoal = task.type === TASK_TYPE.GOAL;
  const parentId = task.type === TASK_TYPE.BUILDING_BLOCK ? task.goalTaskId : null;
  const parentTitle = tasks.find((t) => t.id === parentId)?.title;

  const planAsGoal = () => {
    if (isGoal) {
      onPlan();
      return;
    }
    updateTask.mutate(
      { id: task.id, type: TASK_TYPE.GOAL },
      {
        onSuccess: () => {
          // Only a building-block belongs to a goal, so the server cleared the link too.
          onBecameGoal({ type: TASK_TYPE.GOAL, goalTaskId: null });
          onPlan();
        },
        onError: (error) => {
          toast({ title: 'Not saved', description: errorText(error), variant: 'destructive' });
        },
      },
    );
  };

  const answer = assess.data;
  const related = (answer?.related ?? []).map((r) => ({
    ...r,
    title: tasks.find((t) => t.id === r.taskId)?.title ?? '',
  }));
  const merits = answer?.verdict === GOAL_VERDICT.GOAL;
  const goalLabel = isGoal
    ? merits
      ? 'Plan this goal'
      : 'Plan it anyway'
    : merits
      ? 'Make it a goal'
      : 'Make it a goal anyway';

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // The type is being saved; what happens next depends on the answer.
        if (!next && updateTask.isPending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-[calc(100vw-2rem)] rounded-lg lg:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden />
            Ask AI
          </DialogTitle>
          <DialogDescription className="text-xs">
            Is “{task.title}” big enough to be a goal? The AI recommends and you decide.
          </DialogDescription>
        </DialogHeader>

        <div aria-live="polite" className="min-h-20 space-y-2 text-sm">
          {assess.isPending && (
            <p className="flex items-center gap-2 text-muted-foreground" data-testid="ask-ai-busy">
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
              Reading the task…
            </p>
          )}
          {assess.isError && (
            <p className="text-danger" data-testid="ask-ai-error">
              {errorText(assess.error)}
            </p>
          )}
          {answer && (
            <>
              <p className="text-base font-semibold" data-testid="ask-ai-verdict">
                {merits ? 'This looks like a goal' : 'This looks like a single task'}
              </p>
              <p data-testid="ask-ai-reason">{answer.reason}</p>
              {!merits && (
                <p className="text-xs text-muted-foreground">
                  To make the wording clearer instead, use the Polish button (the sparkles) on the
                  description.
                </p>
              )}
              {related.length > 0 && (
                <div
                  className="space-y-1 rounded-md border p-2 text-xs"
                  data-testid="ask-ai-related"
                >
                  <p className="font-medium">Already on the board</p>
                  <ul className="space-y-1">
                    {related.map((r) => (
                      <li key={r.taskId}>
                        {r.duplicate && <strong>Possible duplicate: </strong>}#{r.taskId} {r.title}
                        {r.reason && <span className="text-muted-foreground"> {r.reason}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {parentId != null && (
                <p className="rounded-md border p-2 text-xs" data-testid="ask-ai-leaves-goal">
                  This task is a building-block of “{parentTitle ?? `#${parentId}`}”. Making it a
                  goal takes it out of that goal.
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end">
          <Button
            type="button"
            variant={answer && !merits ? 'default' : 'outline'}
            disabled={updateTask.isPending}
            onClick={() => {
              onOpenChange(false);
            }}
            data-testid="ask-ai-keep"
          >
            {answer && !isGoal ? 'Keep it as a task' : 'Close'}
          </Button>
          {assess.isError && (
            <Button
              type="button"
              onClick={() => {
                assess.mutate(task.id);
              }}
              data-testid="ask-ai-retry"
            >
              Try again
            </Button>
          )}
          {answer && (
            <Button
              type="button"
              variant={merits ? 'default' : 'outline'}
              disabled={updateTask.isPending}
              onClick={planAsGoal}
              data-testid="ask-ai-make-goal"
            >
              {updateTask.isPending ? 'Saving…' : goalLabel}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
