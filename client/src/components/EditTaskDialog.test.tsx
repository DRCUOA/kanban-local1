// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import type { Control } from 'react-hook-form';
import type { InsertTask, Task } from '@shared/schema';
import { EditTaskDialog } from './EditTaskDialog';

// Only the Ask AI path is under test: the form's fields, the two AI dialogs
// and the rest of the footer's dialogs are stand-ins.
vi.mock('@/hooks/use-stages', () => ({
  useStages: () => ({ data: [] }),
  useSubStages: () => ({ data: [] }),
}));
const updateMutate = vi.fn();
vi.mock('@/hooks/use-tasks', () => ({
  useMarkTaskViewed: () => ({ mutate: vi.fn() }),
  useUpdateTask: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteTask: () => ({ mutate: vi.fn() }),
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/use-project-scope', () => ({
  useProjectScope: () => ({ projectById: () => undefined }),
}));
vi.mock('@/hooks/use-zen-doing', () => ({ useZenDoing: () => ({ open: false }) }));
vi.mock('@/components/zen/ZenDoingButton', () => ({ ZenDoingButton: () => null }));
vi.mock('@/components/zen/ZenDoingView', () => ({ ZenDoingView: () => null }));
vi.mock('@/components/ShareDialog', () => ({ ShareDialog: () => null }));
vi.mock('@/components/EditTaskFormFields', () => ({
  EditTaskFormFields: ({ control }: { control: Control<InsertTask> }) => (
    <input aria-label="Title" {...control.register('title')} />
  ),
}));
vi.mock('@/components/AskAiDialog', () => ({
  AskAiDialog: ({ open, onPlan }: { open: boolean; onPlan: () => void }) =>
    open ? <button onClick={onPlan}>assessing</button> : null,
}));
vi.mock('@/components/GoalPlanDialog', () => ({
  GoalPlanDialog: ({ open }: { open: boolean }) => (open ? <p>planning</p> : null),
}));

const task = { id: 3, title: 'Plain', type: null, stageId: 1, viewedAt: 'x' } as unknown as Task;

const askAi = () => {
  fireEvent.click(screen.getByTestId('button-task-more'));
  fireEvent.click(screen.getByTestId('button-ask-ai'));
};

beforeEach(() => {
  vi.clearAllMocks();
  render(<EditTaskDialog task={task} open onOpenChange={vi.fn()} />);
});
afterEach(cleanup);

describe('EditTaskDialog: Ask AI', () => {
  it('starts with the assessment on a task that is not a goal, then plans (GA-1, GA-4)', () => {
    askAi();
    expect(screen.queryByText('planning')).toBeNull();
    fireEvent.click(screen.getByText('assessing'));
    expect(screen.getByText('planning')).toBeDefined();
    expect(screen.queryByText('assessing')).toBeNull();
  });

  it('saves unsaved edits before it asks (GA-2)', async () => {
    updateMutate.mockImplementation((_: unknown, o: { onSuccess: () => void }) => {
      o.onSuccess();
    });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Edited' } });
    askAi();
    expect(screen.queryByText('assessing')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByTestId('button-save-and-ask'));
      await Promise.resolve();
    });
    expect(await screen.findByText('assessing')).toBeDefined();
    expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ id: 3, title: 'Edited' });
  });
});
