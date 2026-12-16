/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-misused-promises, @typescript-eslint/no-floating-promises, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/return-await, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-function, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-conversion, @typescript-eslint/no-unnecessary-boolean-literal-compare, @typescript-eslint/require-await, @typescript-eslint/no-unused-expressions, @typescript-eslint/no-non-null-assertion, @typescript-eslint/prefer-optional-chain -- R2 baseline: strict fixes deferred to follow-up tasks */
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  insertTaskSchema,
  type InsertTask,
  type Task,
  type TaskPriority,
  type TaskType,
  type TaskRecurrence,
} from '@shared/schema';
import { TASK_PRIORITY, TASK_RECURRENCE } from '@shared/constants';
import { useUpdateTask, useDeleteTask } from '@/hooks/use-tasks';
import { useToast } from '@/hooks/use-toast';
import { logger } from '@shared/logger';
import { goalMoveConflictOf, type GoalMoveConflict } from '@shared/goal-move';

export interface UseEditTaskFormOptions {
  task: Task | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function useEditTaskForm({ task, open, onOpenChange }: UseEditTaskFormOptions) {
  const { toast } = useToast();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  /** A save refused because the goal's building-blocks are in other projects, and how to redo it. */
  const [pendingMove, setPendingMove] = useState<{
    conflict: GoalMoveConflict;
    saveWithBlocks: () => void;
  } | null>(null);

  const form = useForm<InsertTask>({
    resolver: zodResolver(insertTaskSchema),
    defaultValues: {
      title: '',
      description: '',
      stageId: 1,
    },
  });

  useEffect(() => {
    if (task && open) {
      try {
        let parsedDueDate: Date | undefined = undefined;
        if (task.dueDate) {
          if (task.dueDate instanceof Date) parsedDueDate = task.dueDate;
          else {
            const date = new Date(task.dueDate);
            if (!isNaN(date.getTime())) parsedDueDate = date;
          }
        }

        form.reset({
          title: task.title,
          description: task.description || '',
          stageId: task.stageId,
          priority: (task.priority as TaskPriority) || TASK_PRIORITY.NORMAL,
          type: (task.type as TaskType | null) ?? null,
          goalTaskId: task.goalTaskId ?? null,
          effort: task.effort || undefined,
          dueDate: parsedDueDate,
          tags: Array.isArray(task.tags) ? task.tags : [],
          recurrence: (task.recurrence as TaskRecurrence) || TASK_RECURRENCE.NONE,
          ownerId: task.ownerId ?? null,
          projectId: task.projectId ?? null,
        });
      } catch (error) {
        logger.error('Error resetting form:', error);
        form.reset({
          title: task.title || '',
          description: task.description || '',
          stageId: task.stageId || 1,
          priority: (task.priority as TaskPriority) || TASK_PRIORITY.NORMAL,
          type: (task.type as TaskType | null) ?? null,
          goalTaskId: task.goalTaskId ?? null,
          effort: task.effort || undefined,
          dueDate: undefined,
          tags: [],
          recurrence: (task.recurrence as TaskRecurrence) || TASK_RECURRENCE.NONE,
          ownerId: task.ownerId ?? null,
          projectId: task.projectId ?? null,
        });
      }
    }
  }, [task?.id, open]);

  /** Saves the task. A goal that cannot move without its blocks is offered the move, not an error. */
  const save = (
    data: InsertTask,
    { onSaved, errorTitle }: { onSaved: () => void; errorTitle: string },
    moveBlocks = false,
  ) => {
    if (!task) return;

    updateTask.mutate(
      { id: task.id, ...data, ...(moveBlocks ? { moveBlocks } : {}) },
      {
        onSuccess: onSaved,
        onError: (error) => {
          const conflict = goalMoveConflictOf(error);
          if (conflict) {
            setPendingMove({
              conflict,
              saveWithBlocks: () => {
                save(data, { onSaved, errorTitle }, true);
              },
            });
            return;
          }
          toast({ title: errorTitle, description: error.message, variant: 'destructive' });
        },
      },
    );
  };

  const onSubmit = (data: InsertTask) => {
    save(data, {
      errorTitle: 'Error',
      onSaved: () => {
        if ('vibrate' in navigator) navigator.vibrate(10);
        toast({ title: 'Task updated', description: 'Changes saved.' });
        onOpenChange(false);
      },
    });
  };

  /**
   * Saves the form and keeps the dialog open ("Save and continue"): the form
   * then holds what was saved, so it is clean, and `onSaved` runs with it.
   */
  const saveAndContinue = (onSaved: (saved: InsertTask) => void) => {
    if (!task) return;
    void form.handleSubmit((data) => {
      save(data, {
        errorTitle: 'Not saved',
        onSaved: () => {
          form.reset(data);
          onSaved(data);
        },
      });
    })();
  };

  /**
   * Takes fields the server changed outside this form (the type Ask AI set, the
   * planner's goal wording) as the new saved values, so the form shows them and a later
   * Save does not put the old ones back.
   */
  // Ask AI opens only on a clean form, so the rest of the form is the
  // saved task too and resetting to it loses nothing.
  const takeSavedFields = (
    fields: Partial<Pick<InsertTask, 'title' | 'description' | 'type' | 'goalTaskId'>>,
  ) => {
    const changed = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined),
    ) as Partial<InsertTask>;
    form.reset({ ...form.getValues(), ...changed });
  };

  const handleDelete = () => {
    if (!task) return;

    deleteTask.mutate(task.id, {
      onSuccess: () => {
        if ('vibrate' in navigator) navigator.vibrate([10, 50, 10]);
        toast({ title: 'Task deleted', description: 'The task has been permanently removed.' });
        onOpenChange(false);
      },
    });
  };

  return {
    form,
    onSubmit,
    saveAndContinue,
    takeSavedFields,
    handleDelete,
    isSaving: updateTask.isPending,
    /** The building-blocks in the way of the last save; null when there is nothing to ask. */
    moveConflict: pendingMove?.conflict ?? null,
    confirmMove: () => {
      pendingMove?.saveWithBlocks();
      setPendingMove(null);
    },
    cancelMove: () => {
      setPendingMove(null);
    },
  };
}
