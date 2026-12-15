// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { Task } from '@shared/schema';
import { useEditTaskForm } from './use-edit-task-form';

const updateMutate = vi.fn();
vi.mock('@/hooks/use-tasks', () => ({
  useUpdateTask: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteTask: () => ({ mutate: vi.fn() }),
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

const task = {
  id: 3,
  title: 'Old title',
  description: '<p>Old</p>',
  stageId: 1,
  priority: 'normal',
  type: 'goal',
  goalTaskId: null,
  effort: null,
  dueDate: null,
  tags: [],
  recurrence: 'none',
  ownerId: null,
  projectId: null,
} as unknown as Task;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useEditTaskForm', () => {
  it('takes the goal wording the planner saved, so the form shows it and stays clean (GA-22)', () => {
    const { result } = renderHook(() =>
      useEditTaskForm({ task, open: true, onOpenChange: vi.fn() }),
    );
    act(() => {
      result.current.takeSavedFields({ title: 'New title', description: '<p>New</p>' });
    });
    expect(result.current.form.getValues('title')).toBe('New title');
    expect(result.current.form.getValues('description')).toBe('<p>New</p>');
    expect(result.current.form.formState.isDirty).toBe(false);
  });

  it('takes the type Ask AI saved, so the next Save does not put the old one back (GA-7)', async () => {
    const block = { ...task, type: 'building-block', goalTaskId: 9 } as Task;
    const { result } = renderHook(() =>
      useEditTaskForm({ task: block, open: true, onOpenChange: vi.fn() }),
    );
    act(() => {
      result.current.takeSavedFields({ type: 'goal', goalTaskId: null });
    });
    expect(result.current.form.formState.isDirty).toBe(false);
    act(() => {
      result.current.saveAndContinue(vi.fn());
    });
    await waitFor(() => {
      expect(updateMutate).toHaveBeenCalled();
    });
    expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ type: 'goal', goalTaskId: null });
  });

  it('Save and continue saves, keeps the dialog open and hands on what was saved (GA-2)', async () => {
    updateMutate.mockImplementation((_: unknown, opts: { onSuccess: () => void }) => {
      opts.onSuccess();
    });
    const onOpenChange = vi.fn();
    const onSaved = vi.fn();
    const { result } = renderHook(() => useEditTaskForm({ task, open: true, onOpenChange }));
    act(() => {
      result.current.form.setValue('title', 'Edited', { shouldDirty: true });
    });
    act(() => {
      result.current.saveAndContinue(onSaved);
    });
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ id: 3, title: 'Edited' });
    expect(onSaved.mock.calls[0]?.[0]).toMatchObject({ title: 'Edited', type: 'goal' });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(result.current.form.formState.isDirty).toBe(false);
  });
});
