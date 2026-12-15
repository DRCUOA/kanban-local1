// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import React from 'react';
import type { Task } from '@shared/schema';
import type { ApplyGoalPlan, ApplyGoalPlanResult, GoalPlanSuggestion } from '@shared/goal-plan';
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
let tasks: Task[] = [goal];
vi.mock('@/hooks/use-tasks', () => ({ useTasks: () => ({ data: tasks }) }));

const suggestion: GoalPlanSuggestion = {
  goal: { title: 'A shed that stands', description: 'Done when it stands.' },
  subtasks: [
    { key: 'S1', title: 'Pour the slab', description: '', effort: 2, dependsOn: [], contacts: [] },
    { key: 'S2', title: 'Frame it', description: '', effort: 3, dependsOn: ['S1'], contacts: [] },
  ],
  links: [],
  leftOut: 0,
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

function renderPlanned(plan: GoalPlanSuggestion = suggestion) {
  suggestMutate.mockImplementation(
    (_: unknown, opts: { onSuccess: (p: GoalPlanSuggestion) => void }) => {
      opts.onSuccess(plan);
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
  tasks = [goal];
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
      (_: unknown, opts: { onSuccess: (r: ApplyGoalPlanResult) => void }) => {
        opts.onSuccess({ created: { S1: 101, S2: 102 }, adopted: [] });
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
      (_: unknown, opts: { onSuccess: (r: ApplyGoalPlanResult) => void }) => {
        opts.onSuccess({ created: {}, adopted: [] });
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

describe('GoalPlanDialog with work already on the board', () => {
  const other = (id: number, title: string, over = {}) =>
    ({
      ...goal,
      id,
      title,
      type: null,
      goalTaskId: null,
      projectId: null,
      ...over,
    }) as unknown as Task;
  const sentPlan = () =>
    (applyMutate.mock.calls.at(-1) as [{ plan: ApplyGoalPlan }] | undefined)?.[0].plan;
  const linked: GoalPlanSuggestion = {
    ...suggestion,
    links: [
      { taskId: 20, kind: 'adopt', block: null, reason: 'Already the consent step.' },
      { taskId: 21, kind: 'adopt', block: null, reason: 'Does the frame.' },
      { taskId: 22, kind: 'wait-for', block: 'S1', reason: 'Needs the survey.' },
      { taskId: 23, kind: 'note', block: 'S1', reason: 'Same supplier.' },
      { taskId: 23, kind: 'adopt', block: null, reason: 'r' },
    ],
  };
  const box = (id: string) =>
    within(screen.getByTestId(`goal-plan-link-${id}`)).getByRole<HTMLInputElement>('checkbox');

  beforeEach(() => {
    tasks = [
      { ...goal, projectId: null } as Task,
      other(20, 'Get consent'),
      other(21, 'Build the frame', { type: 'building-block', goalTaskId: 30 }),
      other(22, 'Survey'),
      other(23, 'Order timber', { type: 'goal' }),
      other(30, 'Workshop', { type: 'goal' }),
    ];
  });

  it('sends accepted links: adopt on its own, wait for and note with their block (GA-14)', () => {
    renderPlanned(linked);
    fireEvent.click(screen.getByTestId('goal-plan-save-all'));
    const plan = sentPlan();
    expect(plan?.adopt).toEqual([{ taskId: 20, fromGoalId: null }]);
    expect(plan?.subtasks[0]?.dependsOn).toEqual(['#22']);
    expect(plan?.subtasks[0]?.description).toContain('#23 Order timber. Same supplier.');
  });

  it('leaves out a link the operator rejects (GA-17)', () => {
    renderPlanned(linked);
    fireEvent.click(box('adopt-20'));
    fireEvent.click(box('wait-for-22'));
    fireEvent.click(box('note-23'));
    fireEvent.click(screen.getByTestId('goal-plan-save-all'));
    expect(sentPlan()?.adopt).toEqual([]);
    expect(sentPlan()?.subtasks[0]).toMatchObject({ dependsOn: [], description: '' });
  });

  it('shows a link that is not allowed, with the reason, and cannot tick it (GA-15)', () => {
    renderPlanned(linked);
    expect(box('adopt-23').disabled).toBe(true);
    expect(screen.getByTestId('goal-plan-link-adopt-23').textContent).toContain(
      'Cannot be adopted: it is a goal',
    );
  });

  it('moves a task out of another goal only after its own yes (GA-15a)', () => {
    renderPlanned(linked);
    expect(box('adopt-21').checked).toBe(false);
    fireEvent.click(box('adopt-21'));
    expect(screen.getByRole('alertdialog').textContent).toContain('Workshop');
    fireEvent.click(screen.getByTestId('goal-plan-move-no'));
    expect(box('adopt-21').checked).toBe(false);
    fireEvent.click(box('adopt-21'));
    fireEvent.click(screen.getByTestId('goal-plan-move-yes'));
    expect(box('adopt-21').checked).toBe(true);
    fireEvent.click(screen.getByTestId('goal-plan-save-all'));
    expect(sentPlan()?.adopt).toContainEqual({ taskId: 21, fromGoalId: 30 });
  });

  it('can save adopted tasks when the AI suggests no new blocks (GA-8)', () => {
    renderPlanned({ ...linked, subtasks: [], links: linked.links.slice(0, 1) });
    expect(screen.getByTestId('goal-plan-no-rows')).toBeDefined();
    // Closing would lose it, so it asks (GA-18).
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('goal-plan-keep'));
    fireEvent.click(screen.getByTestId('goal-plan-save-all'));
    expect(sentPlan()).toMatchObject({ subtasks: [], adopt: [{ taskId: 20, fromGoalId: null }] });
  });

  it('closes without asking when all that is left is a link the operator did not tick', () => {
    renderPlanned({ ...linked, subtasks: [], links: linked.links.slice(1, 2) });
    expect(box('adopt-21').checked).toBe(false);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('says how many suggestions went over the limit (GA-10)', () => {
    renderPlanned({ ...suggestion, leftOut: 2 });
    expect(screen.getByTestId('goal-plan-left-out').textContent).toContain('2 more than the limit');
  });
});
