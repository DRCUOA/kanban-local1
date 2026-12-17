import { useMemo, useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import { Target } from 'lucide-react';
import { ROUTES, goalViewPath, projectViewPath } from '@shared/constants';
import { blocksOfGoal, goalProgress } from '@shared/goal-view';
import type { Task } from '@shared/schema';
import { EditTaskDialog } from '@/components/EditTaskDialog';
import { PageHeader } from '@/components/PageHeader';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Button } from '@/components/ui/button';
import { useProjectScope } from '@/hooks/use-project-scope';
import { useStages } from '@/hooks/use-stages';
import { useTasks } from '@/hooks/use-tasks';
import { GoalPlanPanels } from './GoalPlanPanels';
import { PageLoading, PageMessage } from './PageState';

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * One goal and everything that feeds it: its building-blocks in the order they
 * can be done, with the critical path or a Gantt chart a button press away.
 * The path and chart are worked out only when asked for.
 */
export default function GoalView() {
  const [, navigate] = useLocation();
  const [, params] = useRoute(ROUTES.GOAL_VIEW);
  const goalId = Number(params?.goalId);
  const { projectById } = useProjectScope();
  const { data: tasks = [], isLoading, error } = useTasks();
  const { data: stages = [] } = useStages();
  const [editing, setEditing] = useState<Task | null>(null);

  const goal = tasks.find((t) => t.id === goalId && t.type === 'goal');
  const blocks = useMemo(() => blocksOfGoal(tasks, goalId), [tasks, goalId]);

  const back = () => {
    if (goal) navigate(projectViewPath(goal.projectId ?? 'none'));
    else navigate(ROUTES.DASHBOARD);
  };

  if (isLoading) return <PageLoading label="Loading goal..." />;
  if (error) {
    return (
      <PageMessage
        title="Error loading goal"
        detail={error.message}
        actionLabel="Back to the board"
        onAction={() => {
          navigate(ROUTES.DASHBOARD);
        }}
      />
    );
  }
  if (!goal) {
    return (
      <PageMessage
        title="Goal not found"
        detail="It may have been deleted, archived, or is not a goal."
        actionLabel="Back to the board"
        onAction={() => {
          navigate(ROUTES.DASHBOARD);
        }}
      />
    );
  }

  const project = projectById(goal.projectId);
  const progress = goalProgress(blocks, stages);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PageHeader
        title={goal.title}
        subtitle={`${project ? `${project.name} · ` : ''}${progress.done} of ${plural(progress.total, 'task')} done`}
        icon={<Target className="h-5 w-5 text-primary" />}
        onBack={back}
        actions={
          <div className="hidden lg:block">
            <ThemeToggle />
          </div>
        }
      />
      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-4">
        <GoalPlanPanels
          goal={goal}
          blocks={blocks}
          tasks={tasks}
          onTaskClick={setEditing}
          onOpenGoal={(other) => {
            navigate(goalViewPath(other.id));
          }}
          actions={
            <Button
              type="button"
              variant="ghost"
              className="h-10"
              onClick={() => {
                setEditing(goal);
              }}
            >
              Edit goal
            </Button>
          }
        />
      </main>

      <EditTaskDialog
        task={editing}
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onViewHistory={() => {
          setEditing(null);
        }}
      />
    </div>
  );
}
