import { useMemo, useState, type ReactNode } from 'react';
import { format, startOfToday } from 'date-fns';
import { BarChart3, Check, Route } from 'lucide-react';
import { outsideWaits, planGoal } from '@shared/goal-view';
import type { Task } from '@shared/schema';
import { CopyTaskPromptButton } from '@/components/CopyTaskPromptButton';
import { Button } from '@/components/ui/button';
import { useProjectScope } from '@/hooks/use-project-scope';
import { useStages } from '@/hooks/use-stages';
import { useTaskDependencies } from '@/hooks/use-tasks';
import { cn } from '@/lib/utils';
import { CriticalPathDiagram } from './CriticalPathDiagram';
import { PlanWriteUp } from './PlanWriteUp';
import { GanttChart } from './GanttChart';

type Panel = 'tasks' | 'critical' | 'gantt';

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export interface GoalPlanPanelsProps {
  goal: Task;
  /** The goal's building-blocks. */
  blocks: Task[];
  /** Every task, to name the work outside the goal that a block waits for. */
  tasks: Task[];
  onTaskClick: (task: Task) => void;
  /** Another goal was picked: one of its tasks holds up a block of this one. */
  onOpenGoal: (goal: Task) => void;
  /** Buttons at the end of the view switcher. */
  actions?: ReactNode;
}

/**
 * A goal's building-blocks as a plan: in the order they can be done, with the
 * critical path or a Gantt chart a button press away. Shared by the goal page
 * and the board's goal dialog.
 */
export function GoalPlanPanels({
  goal,
  blocks,
  tasks,
  onTaskClick,
  onOpenGoal,
  actions,
}: GoalPlanPanelsProps) {
  const { data: stages = [] } = useStages();
  const { data: edges = [] } = useTaskDependencies();
  const { projectById } = useProjectScope();
  const [panel, setPanel] = useState<Panel>('tasks');
  const anchor = useMemo(() => startOfToday(), []);
  const plan = useMemo(() => planGoal(blocks, edges, stages), [blocks, edges, stages]);
  const waits = useMemo(
    () => outsideWaits(blocks, edges, tasks, stages),
    [blocks, edges, tasks, stages],
  );
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const stageName = (t: Task) => stages.find((s) => s.id === t.stageId)?.name.trim() ?? '';

  const tab = (id: Panel, label: string, icon: React.ReactNode) => (
    <Button
      type="button"
      variant={panel === id ? 'default' : 'outline'}
      aria-pressed={panel === id}
      onClick={() => {
        setPanel(id);
      }}
      className="h-10 gap-2"
      data-testid={`panel-${id}`}
    >
      {icon}
      {label}
    </Button>
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Goal view">
        {tab('tasks', 'Tasks in order', null)}
        {tab('critical', 'Critical path', <Route className="h-4 w-4" aria-hidden />)}
        {tab('gantt', 'Gantt chart', <BarChart3 className="h-4 w-4" aria-hidden />)}
        {actions && <div className="ml-auto flex gap-2">{actions}</div>}
      </div>

      {blocks.length === 0 ? (
        <div className="space-y-2 py-16 text-center" data-testid="no-blocks">
          <p className="font-semibold">No building-blocks yet</p>
          <p className="text-sm text-muted-foreground">
            Create a task, set its type to Building block and choose this goal.
          </p>
        </div>
      ) : plan.cyclic ? (
        <p className="text-sm text-danger">
          These tasks depend on each other in a loop, so no order exists. Remove one dependency.
        </p>
      ) : (
        <>
          {panel === 'tasks' && (
            <ol className="space-y-2" data-testid="ordered-tasks">
              {plan.order.map((item, i) => {
                const t = byId.get(item.id);
                if (!t) return null;
                return (
                  <li key={t.id}>
                    <div className="neo-raised flex items-center rounded-md">
                      <button
                        type="button"
                        onClick={() => {
                          onTaskClick(t);
                        }}
                        className="flex min-w-0 flex-1 items-start gap-3 rounded-md p-3 text-left"
                      >
                        <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">
                          {item.duration === 0 ? (
                            <Check className="ml-auto h-4 w-4 text-success" aria-label="Done" />
                          ) : (
                            `${i + 1}.`
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              'font-medium',
                              item.duration === 0 && 'text-muted-foreground line-through',
                            )}
                          >
                            {t.title}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            #{t.id} · {stageName(t)}
                            {t.dueDate ? ` · due ${format(new Date(t.dueDate), 'd MMM yyyy')}` : ''}
                            {item.duration > 0 ? ` · ${plural(item.duration, 'day')}` : ''}
                          </span>
                          {item.predecessors.length > 0 && (
                            <span className="mt-1 block text-xs">
                              Waits for:{' '}
                              {item.predecessors
                                .map((p) => `#${p} ${byId.get(p)?.title ?? ''}`.trim())
                                .join(', ')}
                            </span>
                          )}
                        </span>
                      </button>
                      {/* Finished work needs no agent. */}
                      {item.duration > 0 && (
                        <CopyTaskPromptButton
                          task={t}
                          goal={goal}
                          blocks={blocks}
                          plan={plan}
                          waits={waits.get(t.id) ?? []}
                          stages={stages}
                          projectName={projectById(t.projectId)?.name ?? null}
                          className="mr-2"
                        />
                      )}
                    </div>
                    {(waits.get(t.id) ?? []).length > 0 && (
                      <span
                        className="flex flex-wrap items-center gap-1 px-3 pb-2 pl-12 text-xs"
                        data-testid={`starts-after-${t.id}`}
                      >
                        Starts after (outside this goal):
                        {(waits.get(t.id) ?? []).map((w) => (
                          <button
                            type="button"
                            key={w.task.id}
                            title={w.goal ? `Open the goal “${w.goal.title}”` : 'Open this task'}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (w.goal) onOpenGoal(w.goal);
                              else onTaskClick(w.task);
                            }}
                            className={`rounded-full border px-2 py-0.5 underline-offset-2 hover:underline ${
                              w.done ? 'text-muted-foreground' : 'border-warning/60 text-warning'
                            }`}
                          >
                            {w.done ? '✓ ' : ''}#{w.task.id} {w.task.title}
                            {w.goal ? ` · ${w.goal.title}` : ''}
                          </button>
                        ))}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {panel === 'critical' && (
            <div className="space-y-6">
              <CriticalPathDiagram
                schedule={plan}
                tasks={blocks}
                anchor={anchor}
                onTaskClick={onTaskClick}
                waits={waits}
              />
              <PlanWriteUp
                schedule={plan}
                tasks={blocks}
                anchor={anchor}
                waits={waits}
                order="critical"
                onTaskClick={onTaskClick}
              />
            </div>
          )}
          {panel === 'gantt' && (
            <div className="space-y-6">
              <GanttChart
                schedule={plan}
                tasks={blocks}
                anchor={anchor}
                onTaskClick={onTaskClick}
                waits={waits}
              />
              <PlanWriteUp
                schedule={plan}
                tasks={blocks}
                anchor={anchor}
                waits={waits}
                order="gantt"
                onTaskClick={onTaskClick}
              />
            </div>
          )}
          {panel !== 'tasks' && (
            <p className="mt-4 text-xs text-muted-foreground">
              Effort counts as days (a task with no effort counts as 1 day, finished tasks as 0),
              and the plan starts today. Only dependencies between this goal's tasks set the dates;
              work outside the goal that a task starts after is marked (amber while still open) but
              does not move them.
            </p>
          )}
        </>
      )}
    </>
  );
}
