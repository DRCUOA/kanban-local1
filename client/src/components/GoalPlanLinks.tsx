import { useState } from 'react';
import { Check } from 'lucide-react';
import { GOAL_LINK, linkProblem } from '@shared/goal-links';
import type { GoalPlanLink } from '@shared/goal-plan';
import type { Task } from '@shared/schema';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';

/** A suggested link and what the operator decided about it (GA-17). */
export interface PlannedLink extends GoalPlanLink {
  accepted: boolean;
  /** For adopt: the goal the operator agreed to take the task out of (GA-15a). */
  fromGoalId: number | null;
  saved: boolean;
}

/** The live task a link points at, and why the link is not allowed (GA-15), or null. */
export function readLink(
  link: GoalPlanLink,
  tasks: Task[],
  goal: Task,
): { task: Task | undefined; problem: string | null } {
  const task = tasks.find((t) => t.id === link.taskId);
  return {
    task,
    problem: task ? linkProblem(link.kind, task, goal) : 'it is no longer on the board',
  };
}

/**
 * Whether the operator's yes still holds: the link is allowed, and a task to
 * adopt is in the goal (or none) it was in when they said so. One that has
 * moved since needs a new yes (GA-15a).
 */
export function isAccepted(link: PlannedLink, tasks: Task[], goal: Task): boolean {
  const { task, problem } = readLink(link, tasks, goal);
  if (!link.accepted || problem !== null) return false;
  return link.kind !== GOAL_LINK.ADOPT || (task?.goalTaskId ?? null) === link.fromGoalId;
}

/**
 * Suggested links start accepted, as suggested blocks do, except one that is
 * not allowed and one that would take a task out of another goal: that needs
 * its own yes (GA-15a).
 */
export function plannedLinks(links: GoalPlanLink[], tasks: Task[], goal: Task): PlannedLink[] {
  return links.map((link) => {
    const { task, problem } = readLink(link, tasks, goal);
    const moves = link.kind === GOAL_LINK.ADOPT && task?.goalTaskId != null;
    return { ...link, accepted: problem === null && !moves, fromGoalId: null, saved: false };
  });
}

const REFUSED: Record<GoalPlanLink['kind'], string> = {
  [GOAL_LINK.ADOPT]: 'Cannot be adopted',
  [GOAL_LINK.WAIT_FOR]: 'Cannot be waited for',
  [GOAL_LINK.NOTE]: 'Cannot be noted',
};

interface LinkListProps {
  links: PlannedLink[];
  tasks: Task[];
  goal: Task;
  onChange: (link: PlannedLink, change: Partial<PlannedLink>) => void;
}

/** Existing tasks the AI suggests making building-blocks of this goal. */
export function AdoptList({ links, tasks, goal, onChange }: LinkListProps) {
  const [moving, setMoving] = useState<{ link: PlannedLink; task: Task; from: Task | null } | null>(
    null,
  );
  if (links.length === 0) return null;
  return (
    <section className="space-y-2 rounded-md border p-3" data-testid="goal-plan-adopt">
      <h3 className="text-sm font-medium">Already on the board</h3>
      <p className="text-xs text-muted-foreground">
        These tasks already do a step. Tick one to make it a building-block of this goal instead of
        writing it again.
      </p>
      <ul className="space-y-2">
        {links.map((link) => {
          const { task, problem } = readLink(link, tasks, goal);
          const fromId = task?.goalTaskId ?? null;
          const from = tasks.find((t) => t.id === fromId) ?? null;
          const accepted = isAccepted(link, tasks, goal);
          const fromName = `“${from?.title ?? `#${fromId}`}”`;
          return (
            <LinkRow
              key={link.taskId}
              link={link}
              accepted={accepted}
              title={task?.title}
              problem={link.saved ? null : problem}
              savedText="Adopted"
              extra={
                !link.saved && problem === null && fromId !== null
                  ? accepted
                    ? `Moves out of the goal ${fromName} when you save.`
                    : `Belongs to the goal ${fromName} now. Ticking it asks you to confirm the move.`
                  : undefined
              }
              onToggle={(accepted) => {
                if (accepted && task && fromId !== null) setMoving({ link, task, from });
                else onChange(link, { accepted, fromGoalId: null });
              }}
            />
          );
        })}
      </ul>

      <AlertDialog
        open={moving !== null}
        onOpenChange={(next) => {
          if (!next) setMoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move this task to another goal?</AlertDialogTitle>
            <AlertDialogDescription>
              “{moving?.task.title}” is a building-block of “
              {moving?.from?.title ?? `#${moving?.task.goalTaskId}`}”. When you save, it leaves that
              goal and joins “{goal.title}”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="goal-plan-move-no">Leave it there</AlertDialogCancel>
            <AlertDialogAction
              data-testid="goal-plan-move-yes"
              onClick={() => {
                if (moving) {
                  onChange(moving.link, { accepted: true, fromGoalId: moving.task.goalTaskId });
                }
                setMoving(null);
              }}
            >
              Move it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Existing tasks one new building-block waits for or mentions; saved with that block. */
export function BlockLinks({ links, tasks, goal, onChange }: LinkListProps) {
  if (links.length === 0) return null;
  return (
    <ul className="space-y-1.5 rounded-md bg-muted/40 p-2.5" data-testid="goal-plan-block-links">
      {links.map((link) => {
        const { task, problem } = readLink(link, tasks, goal);
        return (
          <LinkRow
            key={`${link.kind}-${link.taskId}`}
            link={link}
            accepted={isAccepted(link, tasks, goal)}
            title={task?.title}
            problem={link.saved ? null : problem}
            lead={link.kind === GOAL_LINK.WAIT_FOR ? 'Waits for' : 'Mentions'}
            savedText="Saved"
            onToggle={(accepted) => {
              onChange(link, { accepted });
            }}
          />
        );
      })}
    </ul>
  );
}

function LinkRow({
  link,
  accepted,
  title,
  problem,
  lead,
  extra,
  savedText,
  onToggle,
}: {
  link: PlannedLink;
  accepted: boolean;
  title: string | undefined;
  problem: string | null;
  lead?: string;
  extra?: string;
  savedText: string;
  onToggle: (accepted: boolean) => void;
}) {
  return (
    <li>
      <label
        className={cn('flex items-start gap-2 text-sm', problem !== null && 'opacity-70')}
        data-testid={`goal-plan-link-${link.kind}-${link.taskId}`}
      >
        {link.saved && link.accepted ? (
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label={savedText} />
        ) : (
          <input
            type="checkbox"
            className="mt-1"
            checked={accepted}
            disabled={problem !== null || link.saved}
            onChange={(e) => {
              onToggle(e.target.checked);
            }}
          />
        )}
        <span className="min-w-0">
          {lead && <span className="text-muted-foreground">{lead} </span>}
          <span className="font-medium">
            #{link.taskId}
            {title !== undefined && ` ${title}`}
          </span>
          {link.reason && (
            <span className="block text-xs text-muted-foreground">{link.reason}</span>
          )}
          {extra && <span className="block text-xs">{extra}</span>}
          {problem !== null && (
            <span className="block text-xs text-danger">
              {REFUSED[link.kind]}: {problem}.
            </span>
          )}
        </span>
      </label>
    </li>
  );
}
