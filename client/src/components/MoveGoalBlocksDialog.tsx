import { useRef } from 'react';
import type { GoalMoveConflict } from '@shared/goal-move';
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
import { buttonVariants } from '@/components/ui/button';
import { useProjectScope } from '@/hooks/use-project-scope';

/**
 * Offered when a goal cannot change project because its building-blocks sit in
 * others: move them all to the project the goal is going to, or cancel and
 * leave everything where it is. Names every block that would move and every
 * dependency the move would remove.
 */
export function MoveGoalBlocksDialog({
  conflict,
  onConfirm,
  onCancel,
}: {
  conflict: GoalMoveConflict | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { projectById } = useProjectScope();
  // Keeps the words on screen while the dialog fades out.
  const shown = useRef<GoalMoveConflict | null>(conflict);
  if (conflict) shown.current = conflict;
  const { goals = [], blocks = [], droppedLinks = [], projectId = null } = shown.current ?? {};

  const nameOf = (id: number | null) =>
    id === null ? 'No project' : (projectById(id)?.name ?? `Project ${id}`);
  const target = nameOf(projectId);
  const many = blocks.length !== 1;
  const blockCount = `${blocks.length} building-block${many ? 's' : ''}`;

  return (
    <AlertDialog
      open={conflict !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent
        className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto]"
        data-testid="move-goal-blocks-dialog"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Move all building-blocks to {target}?</AlertDialogTitle>
          <AlertDialogDescription>
            {goals.length === 1
              ? `“${goals[0]?.title ?? ''}” has ${blockCount} outside ${target}.`
              : `These ${goals.length} goals have ${blockCount} outside ${target}.`}{' '}
            A goal and its building-blocks must share a project, so{' '}
            {many ? 'they move' : 'it moves'} with the goal.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="min-h-0 space-y-4 overflow-y-auto text-sm">
          <ul className="divide-y rounded-md border" aria-label="Building-blocks that will move">
            {blocks.map((b) => (
              <li key={b.id} className="flex items-baseline gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 break-words">
                  <span className="text-muted-foreground">#{b.id}</span> {b.title}
                </span>
                <span className="max-w-[45%] text-right text-xs text-muted-foreground">
                  {nameOf(b.projectId)}
                  {b.binned ? ', in the Bin' : b.archived ? ', archived' : ''}
                </span>
              </li>
            ))}
          </ul>
          {droppedLinks.length > 0 && (
            <div>
              <p>
                {droppedLinks.length === 1
                  ? 'This dependency will be removed, because its other task stays in another project:'
                  : 'These dependencies will be removed, because their other tasks stay in another project:'}
              </p>
              <ul
                className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground"
                aria-label="Dependencies that will be removed"
              >
                {droppedLinks.map(({ predecessor, successor }) => (
                  <li key={`${predecessor.id}-${successor.id}`}>
                    #{successor.id} {successor.title} waits for #{predecessor.id}{' '}
                    {predecessor.title}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            // A move, not a deletion: the default confirm is the destructive red.
            className={buttonVariants()}
            onClick={onConfirm}
            data-testid="button-move-goal-blocks"
          >
            Move all and save
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
