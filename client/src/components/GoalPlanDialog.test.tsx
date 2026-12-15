// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import React from 'react';
import type { Task } from '@shared/schema';
import type { ApplyGoalPlan, GoalPlanSuggestion } from '@shared/goal-plan';
import { GoalPlanDialog } from './GoalPlanDialog';

const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

const goal = {
  id: 5,
  title: 'Build a shed',
  description: '<p>My own <strong>notes</strong></p>',
  type: 'goal',
  stageId: 1,
  archived: false,
  deletedAt: null,
} as unknown as Task;
vi.mock('@/hooks/use-tasks', () => ({ useTasks: () => ({ data: [goal] }) }));

const suggestion: GoalPlanSuggestion = {
  goal: { title: 'A shed that stands', description: 'Done when it stands.' },
  subtasks: [
    { key: 'S1', title: 'Pour the slab', description: '', effort: 2, dependsOn: [], contacts: [] },
    { key: 'S2', title: 'Frame it', description: '', effort: 3, dependsOn: ['S1'], contacts: [] },
  ],
};
const suggestMutate = vi.fn();
const applyMutate = vi.fn();
const cancel = vi.fn();
/** What the suggest hook reports; a test may set the AI as still working. */
const suggestState = { isPending: false, elapsedMs: null as number | null };
vi.mock('@/hooks/use-goal-plan', () => ({
  useSuggestGoalPlan: () => ({
    mutate: suggestMutate,
    reset: vi.fn(),
    cancel,
    isError: false,
    ...suggestState,
  }),
  useApplyGoalPlan: () => ({ mutate: applyMutate, isPending: false }),
}));

const onOpenChange = vi.fn();
const onGoalWordingApplied = vi.fn();

function renderPlanned() {
  suggestMutate.mockImplementation(
    (_: unknown, opts: { onSuccess: (p: GoalPlanSuggestion) => void }) => {
      opts.onSuccess(suggestion);
    },
  );
  render(
    <GoalPlanDialog
      goal={goal}
      open
      onOpenChange={onOpenChange}
      onGoalWordingApplied={onGoalWordingApplied}
    />,
  );
  fireEvent.click(screen.getByTestId('goal-plan-run'));
}

beforeEach(() => {
  vi.clearAllMocks();
  suggestState.isPending = false;
  suggestState.elapsedMs = null;
});
afterEach(cleanup);

describe('GoalPlanDialog', () => {
  it('shows how long the AI has been working (GA-27)', () => {
    suggestState.isPending = true;
    suggestState.elapsedMs = 45_000;
    render(<GoalPlanDialog goal={goal} open onOpenChange={onOpenChange} />);
    expect(screen.getByTestId('goal-plan-elapsed').textContent).toBe('Still working: 45 s');
  });

  it('stops the request when the planner closes while the AI works', () => {
    suggestState.isPending = true;
    const { rerender } = render(<GoalPlanDialog goal={goal} open onOpenChange={onOpenChange} />);
    expect(cancel).not.toHaveBeenCalled();
    rerender(<GoalPlanDialog goal={goal} open={false} onOpenChange={onOpenChange} />);
    expect(cancel).toHaveBeenCalled();
  });

  it('asks before Close discards unsaved suggestions, and keeps them on "Keep them" (GA-18)', () => {
    renderPlanned();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('goal-plan-keep'));
    expect(screen.getByLabelText('Sub-task 1 title')).toHaveProperty('value', 'Pour the slab');
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('closes after the discard is confirmed', () => {
    renderPlanned();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('goal-plan-discard'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('asks before Plan again replaces unsaved suggestions (GA-18)', () => {
    renderPlanned();
    expect(suggestMutate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('goal-plan-run'));
    expect(suggestMutate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('goal-plan-discard'));
    expect(suggestMutate).toHaveBeenCalledTimes(2);
  });

  it('saving a row also saves the unsaved row it waits for, and says so (GA-20)', () => {
    applyMutate.mockImplementation(
      (_: unknown, opts: { onSuccess: (r: { created: Record<string, number> }) => void }) => {
        opts.onSuccess({ created: { S1: 101, S2: 102 } });
      },
    );
    renderPlanned();
    const row2 = screen.getByTestId('goal-plan-row-2');
    fireEvent.click(within(row2).getByRole('button', { name: 'Save' }));
    const plan = (applyMutate.mock.calls[0] as [{ plan: ApplyGoalPlan }])[0].plan;
    expect(plan.subtasks.map((s) => s.key)).toEqual(['S1', 'S2']);
    expect(plan.subtasks[1]?.dependsOn).toEqual(['S1']);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringMatching(/^Also saved 1:/) as string }),
    );
  });

  it('applies the wording above the old description and tells the form (GA-22, GA-23)', () => {
    applyMutate.mockImplementation(
      (_: unknown, opts: { onSuccess: (r: { created: Record<string, number> }) => void }) => {
        opts.onSuccess({ created: {} });
      },
    );
    renderPlanned();
    fireEvent.click(screen.getByLabelText('Also apply this wording to the goal'));
    // Save with no rows ticked: only the wording goes.
    for (const box of screen.getAllByLabelText(/^Include /)) fireEvent.click(box);
    fireEvent.click(screen.getByTestId('goal-plan-save-all'));
    const plan = (applyMutate.mock.calls[0] as [{ plan: ApplyGoalPlan }])[0].plan;
    expect(plan.goal?.title).toBe('A shed that stands');
    const description = plan.goal?.description ?? '';
    expect(description.indexOf('Done when it stands.')).toBeLessThan(
      description.indexOf('<strong>notes</strong>'),
    );
    expect(onGoalWordingApplied).toHaveBeenCalledWith(plan.goal);
  });
});
