import { useEffect, type ReactNode } from 'react';
import { addDays, differenceInCalendarDays, format, startOfToday } from 'date-fns';
import { Columns3, SquarePen, Target } from 'lucide-react';
import { TASK_PRIORITY_LABEL, type TaskPriorityValue } from '@shared/constants';
import { blocksOfGoal, goalProgress, planGoal } from '@shared/goal-view';
import type { Task } from '@shared/schema';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useOwnerById } from '@/hooks/use-owners';
import { useProjectScope } from '@/hooks/use-project-scope';
import { useStages } from '@/hooks/use-stages';
import { useMarkTaskViewed, useTaskDependencies } from '@/hooks/use-tasks';
import { isRichTextEmpty } from '@/lib/rich-text';
import { cn } from '@/lib/utils';
import { GoalPlanPanels } from '@/pages/Goals/GoalPlanPanels';
import { RichTextContent } from './RichTextContent';

export interface GoalDetailDialogProps {
  /** The goal to show. Kept while the dialog closes, so it does not empty as it fades. */
  goal: Task | null;
  open: boolean;
  /** Every live task, whatever the board is filtered to. */
  tasks: Task[];
  onClose: () => void;
  /** Opens the task form for the goal itself or one of its tasks. */
  onEditTask: (task: Task) => void;
  /** Moves the dialog on to another goal. */
  onOpenGoal: (goal: Task) => void;
  /** Filters the board to this goal, which breaks it down into its tasks. */
  onShowOnBoard: (goal: Task) => void;
}

/**
 * What a goal's card opens on the board: the goal as a small project plan. Its
 * facts and outcome, how far along it is and when the work left would finish,
 * then its building-blocks in order, as a critical path or as a Gantt chart.
 * Any task in it opens in the task form on top, and closing that comes back
 * here.
 */
export function GoalDetailDialog({ goal, open, onClose, ...rest }: GoalDetailDialogProps) {
  // Opening a goal is seeing it, as with the task form: one that mail made
  // leaves the inbox.
  const { mutate: markViewed } = useMarkTaskViewed();
  const unseenId = open && goal?.viewedAt === null ? goal.id : null;
  useEffect(() => {
    if (unseenId !== null) markViewed(unseenId);
  }, [unseenId, markViewed]);

  return (
    <Dialog
      open={open && goal !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        className="flex h-full max-h-full max-w-full flex-col gap-0 rounded-none p-0 lg:h-[88dvh] lg:max-w-5xl lg:rounded-lg"
        data-testid="goal-detail-dialog"
      >
        {/* Keyed so another goal starts at the top, on its task list. */}
        {goal && <GoalDetail key={goal.id} goal={goal} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-medium">{children}</dd>
    </div>
  );
}

function GoalDetail({
  goal,
  tasks,
  onEditTask,
  onOpenGoal,
  onShowOnBoard,
}: Omit<GoalDetailDialogProps, 'goal' | 'open' | 'onClose'> & { goal: Task }) {
  const { data: stages = [] } = useStages();
  const { data: edges = [] } = useTaskDependencies();
  const { projectById } = useProjectScope();
  const owner = useOwnerById()(goal.ownerId);

  const blocks = blocksOfGoal(tasks, goal.id);
  const progress = goalProgress(blocks, stages);
  const plan = planGoal(blocks, edges, stages);
  const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  const today = startOfToday();
  const hasWorkLeft = !plan.cyclic && plan.length > 0;
  const finish = hasWorkLeft ? addDays(today, plan.length) : null;
  const due = goal.dueDate ? new Date(goal.dueDate) : null;
  const daysLate = finish && due ? differenceInCalendarDays(finish, due) : 0;

  return (
    <>
      <DialogHeader className="shrink-0 border-b px-4 py-4 pr-14 text-left lg:px-6">
        <DialogTitle className="flex items-start gap-2 text-lg leading-snug">
          <Target className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 break-words">{goal.title}</span>
        </DialogTitle>
        <DialogDescription>Goal #{goal.id} and the work that gets it done</DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 lg:px-6">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
          <Fact label="Project">{projectById(goal.projectId)?.name ?? 'No project'}</Fact>
          <Fact label="Owner">{owner?.name ?? goal.owner ?? 'Unassigned'}</Fact>
          <Fact label="Stage">{stages.find((s) => s.id === goal.stageId)?.name.trim()}</Fact>
          <Fact label="Priority">
            {TASK_PRIORITY_LABEL[(goal.priority ?? 'normal') as TaskPriorityValue]}
          </Fact>
          <Fact label="Due">{due ? format(due, 'd MMM yyyy') : 'No date'}</Fact>
          <Fact label="Work would finish">
            <span className={cn(daysLate > 0 && 'text-danger')} data-testid="goal-detail-finish">
              {finish ? format(finish, 'd MMM yyyy') : 'Nothing scheduled'}
            </span>
          </Fact>
        </dl>

        {daysLate > 0 && (
          <p className="text-sm text-danger" data-testid="goal-detail-late">
            Starting today, the work left finishes {daysLate} {daysLate === 1 ? 'day' : 'days'}{' '}
            after the due date.
          </p>
        )}

        {progress.total > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium" data-testid="goal-detail-progress">
              {progress.done} of {progress.total} building-blocks done
            </p>
            <div
              role="progressbar"
              aria-label="Building-blocks done"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}

        {!isRichTextEmpty(goal.description) && (
          <section className="space-y-1.5">
            <h3 className="text-sm font-semibold">Outcome</h3>
            <RichTextContent value={goal.description} className="max-w-prose text-sm" />
          </section>
        )}

        <section>
          <h3 className="mb-2 text-sm font-semibold">Plan</h3>
          <GoalPlanPanels
            goal={goal}
            blocks={blocks}
            tasks={tasks}
            onTaskClick={onEditTask}
            onOpenGoal={onOpenGoal}
          />
        </section>
      </div>

      <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t px-4 py-3 lg:px-6">
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2 lg:h-10"
          onClick={() => {
            onEditTask(goal);
          }}
          data-testid="goal-detail-edit"
        >
          <SquarePen className="h-4 w-4" aria-hidden />
          Edit goal
        </Button>
        <Button
          type="button"
          className="h-11 gap-2 lg:h-10"
          onClick={() => {
            onShowOnBoard(goal);
          }}
          data-testid="goal-detail-show-on-board"
        >
          <Columns3 className="h-4 w-4" aria-hidden />
          Show tasks on board
        </Button>
      </div>
    </>
  );
}
