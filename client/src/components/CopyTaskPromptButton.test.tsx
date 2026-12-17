// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import type { Task } from '@shared/schema';
import { GoalPlanPanels } from '@/pages/Goals/GoalPlanPanels';

const toastMock = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: toastMock }) }));

const copyMock = vi.fn();
vi.mock('@/lib/clipboard', () => ({
  copyToClipboard: (payload: unknown) => copyMock(payload) as Promise<boolean>,
}));

vi.mock('@/hooks/use-stages', () => ({
  useStages: () => ({
    data: [
      { id: 1, name: 'Backlog', order: 0, kind: 'backlog' },
      { id: 2, name: 'Done', order: 1, kind: 'done' },
    ],
  }),
}));
vi.mock('@/hooks/use-tasks', () => ({ useTaskDependencies: () => ({ data: [] }) }));

const task = (o: Partial<Task>): Task =>
  ({ stageId: 1, type: 'building-block', goalTaskId: 100, description: null, ...o }) as Task;
const goal = task({ id: 100, title: 'Goal', type: 'goal', goalTaskId: null });
const blocks = [
  task({ id: 1, title: 'Inspect', description: '<p>Look</p>' }),
  task({ id: 2, title: 'Choose' }),
  task({ id: 3, title: 'Over', stageId: 2 }),
];

const onTaskClick = vi.fn();
const renderPlan = () =>
  render(
    <GoalPlanPanels
      goal={goal}
      blocks={blocks}
      tasks={[goal, ...blocks]}
      onTaskClick={onTaskClick}
      onOpenGoal={vi.fn()}
    />,
  );

describe('CopyTaskPromptButton in a goal’s task list', () => {
  beforeEach(() => {
    toastMock.mockClear();
    onTaskClick.mockClear();
    copyMock.mockReset();
    copyMock.mockResolvedValue(true);
  });

  it('is on every open task, named for it, and not on finished ones', () => {
    renderPlan();
    expect(screen.getByRole('button', { name: 'Copy agent prompt for #1 Inspect' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy agent prompt for #2 Choose' })).toBeTruthy();
    expect(screen.queryByTestId('task-prompt-3')).toBeNull();
  });

  it('copies that task’s prompt without opening the task', async () => {
    renderPlan();
    fireEvent.click(screen.getByTestId('task-prompt-1'));
    await waitFor(() => {
      expect(toastMock).toHaveBeenCalledWith({
        title: 'Agent prompt copied',
        description: 'Paste it into an agent to start task #1.',
      });
    });
    const [payload] = copyMock.mock.calls[0] as [{ text: string }];
    expect(payload.text).toContain('# Your task: Inspect');
    expect(onTaskClick).not.toHaveBeenCalled();
  });

  it('warns when the task has no description to go on', async () => {
    renderPlan();
    fireEvent.click(screen.getByTestId('task-prompt-2'));
    await waitFor(() => {
      expect(toastMock).toHaveBeenCalledWith({
        title: 'Agent prompt copied',
        description: expect.stringContaining('has no description') as string,
      });
    });
  });

  it('reports a blocked clipboard rather than claiming success', async () => {
    copyMock.mockResolvedValue(false);
    renderPlan();
    fireEvent.click(screen.getByTestId('task-prompt-1'));
    await waitFor(() => {
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Copy failed', variant: 'destructive' }),
      );
    });
    expect(toastMock).toHaveBeenCalledTimes(1);
  });

  it('still opens a task from the rest of its row', () => {
    renderPlan();
    fireEvent.click(screen.getByText('Inspect'));
    expect(onTaskClick).toHaveBeenCalledWith(blocks[0]);
  });
});
