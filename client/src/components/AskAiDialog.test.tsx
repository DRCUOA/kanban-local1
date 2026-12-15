// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import type { Task } from '@shared/schema';
import type { GoalAssessment } from '@shared/goal-assessment';
import { AskAiDialog } from './AskAiDialog';

const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

const task = { id: 5, title: 'Shed', type: null, goalTaskId: null } as unknown as Task;
const parent = { id: 9, title: 'Tidy the section', type: 'goal' } as unknown as Task;
let tasks: Task[] = [];
const updateMutate = vi.fn();
vi.mock('@/hooks/use-tasks', () => ({
  useTasks: () => ({ data: tasks }),
  useUpdateTask: () => ({ mutate: updateMutate, isPending: false }),
}));

const assessState = {
  data: undefined as GoalAssessment | undefined,
  isPending: false,
  isError: false,
  error: null as Error | null,
};
const assessMutate = vi.fn();
const assessReset = vi.fn();
vi.mock('@/hooks/use-goal-plan', () => ({
  useAssessTask: () => ({ mutate: assessMutate, reset: assessReset, ...assessState }),
}));

const props = { onOpenChange: vi.fn(), onBecameGoal: vi.fn(), onPlan: vi.fn() };
const show = (open = true) => <AskAiDialog task={task} open={open} {...props} />;

beforeEach(() => {
  vi.clearAllMocks();
  tasks = [task];
  Object.assign(assessState, { data: undefined, isPending: false, isError: false, error: null });
});
afterEach(cleanup);

describe('AskAiDialog', () => {
  it('asks on opening, offers no plan before the verdict (GA-4), and drops the answer on close', () => {
    assessState.isPending = true;
    const { rerender } = render(show());
    expect(assessMutate).toHaveBeenCalledWith(5);
    expect(screen.queryByTestId('ask-ai-make-goal')).toBeNull();
    expect(assessReset).not.toHaveBeenCalled();
    rerender(show(false));
    expect(assessReset).toHaveBeenCalled();
    expect(assessMutate).toHaveBeenCalledTimes(1);
  });

  it('on confirmation saves the type, tells the form, then plans (GA-7)', () => {
    assessState.data = { verdict: 'goal', reason: 'Two trades.', related: [] };
    render(show());
    expect(screen.getByTestId('ask-ai-reason').textContent).toBe('Two trades.');
    fireEvent.click(screen.getByText('Make it a goal'));
    const [change, options] = updateMutate.mock.calls[0] as [
      unknown,
      { onSuccess: () => void; onError: (e: Error) => void },
    ];
    expect(change).toEqual({ id: 5, type: 'goal' });
    expect(props.onPlan).not.toHaveBeenCalled();
    options.onSuccess();
    expect(props.onBecameGoal).toHaveBeenCalledWith({ type: 'goal', goalTaskId: null });
    expect(props.onPlan).toHaveBeenCalledOnce();
  });

  it('does not plan when the type could not be saved', () => {
    assessState.data = { verdict: 'goal', reason: 'r', related: [] };
    updateMutate.mockImplementation((_: unknown, o: { onError: (e: Error) => void }) => {
      o.onError(new Error('refused'));
    });
    render(show());
    fireEvent.click(screen.getByTestId('ask-ai-make-goal'));
    expect(props.onPlan).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'refused' }));
  });

  it('lets the operator overrule a single-task verdict, or keep the task (GA-6)', () => {
    assessState.data = { verdict: 'single-task', reason: 'One call.', related: [] };
    render(show());
    expect(screen.getByText('Make it a goal anyway')).toBeDefined();
    fireEvent.click(screen.getByText('Keep it as a task'));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(updateMutate).not.toHaveBeenCalled();
  });

  it('plans a task that is already a goal without saving its type again', () => {
    tasks = [{ ...task, type: 'goal' }];
    assessState.data = { verdict: 'goal', reason: 'r', related: [] };
    render(show());
    fireEvent.click(screen.getByText('Plan this goal'));
    expect(props.onPlan).toHaveBeenCalledOnce();
    expect(updateMutate).not.toHaveBeenCalled();
  });

  it('shows work already on the board, and marks a probable duplicate (GA-16)', () => {
    tasks = [task, parent];
    assessState.data = {
      verdict: 'goal',
      reason: 'r',
      related: [{ taskId: 9, duplicate: true, reason: 'Same result.' }],
    };
    render(show());
    const text = screen.getByTestId('ask-ai-related').textContent;
    expect(text).toContain('Possible duplicate: #9 Tidy the section');
    expect(text).toContain('Same result.');
  });

  it('names the goal a building-block would leave', () => {
    tasks = [{ ...task, type: 'building-block', goalTaskId: 9 }, parent];
    assessState.data = { verdict: 'goal', reason: 'r', related: [] };
    render(show());
    expect(screen.getByTestId('ask-ai-leaves-goal').textContent).toContain('Tidy the section');
  });

  it('says why it failed and asks again on Try again', () => {
    Object.assign(assessState, { isError: true, error: new Error('quota exceeded') });
    render(show());
    expect(screen.getByTestId('ask-ai-error').textContent).toBe('quota exceeded');
    expect(screen.queryByTestId('ask-ai-make-goal')).toBeNull();
    fireEvent.click(screen.getByTestId('ask-ai-retry'));
    expect(assessMutate).toHaveBeenCalledTimes(2);
  });
});
