// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import React from 'react';
import type { Task } from '@shared/schema';
import { ProjectScopeProvider } from '@/hooks/use-project-scope';
import { BoardFiltersProvider } from '@/hooks/use-board-filters';
import Dashboard from './index';

const { markViewed, tasks } = vi.hoisted(() => {
  const task = (o: Partial<Task>): Task =>
    ({
      id: 1,
      title: 't',
      description: null,
      stageId: 1,
      archived: false,
      deletedAt: null,
      viewedAt: new Date(),
      priority: 'normal',
      projectId: null,
      ownerId: null,
      owner: null,
      type: null,
      goalTaskId: null,
      effort: 2,
      dueDate: null,
      tags: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...o,
    }) as Task;
  return {
    markViewed: vi.fn(),
    tasks: [
      task({ id: 10, title: 'Build a shed', type: 'goal', viewedAt: null }),
      task({ id: 11, title: 'Buy timber', type: 'building-block', goalTaskId: 10 }),
      task({ id: 12, title: 'Pour the slab', type: 'building-block', goalTaskId: 10, stageId: 2 }),
      task({ id: 13, title: 'Water the plants' }),
    ],
  };
});

vi.mock('@/hooks/use-tasks', () => ({
  useTasks: () => ({ data: tasks, isLoading: false, error: null }),
  useArchivedTasks: () => ({ data: [] }),
  useTaskDependencies: () => ({ data: [] }),
  useMarkTaskViewed: () => ({ mutate: markViewed }),
}));
vi.mock('@/hooks/use-stages', () => {
  const stages = [
    { id: 1, name: 'Backlog', order: 0, kind: 'backlog', color: null, createdAt: new Date() },
    { id: 2, name: 'Done', order: 1, kind: 'done', color: null, createdAt: new Date() },
  ];
  return {
    useStages: () => ({ data: stages }),
    useSubStages: () => ({ data: [] }),
  };
});
vi.mock('@/hooks/use-projects', () => ({ useProjects: () => ({ data: [] }) }));
vi.mock('@/hooks/use-owners', () => ({
  useOwners: () => ({ data: [] }),
  useOwnerById: () => () => null,
}));
vi.mock('./use-task-import-export', () => ({ useTaskImportExport: () => ({}) }));
vi.mock('./DashboardHeader', () => ({
  DashboardHeader: ({ onSearchChange }: { onSearchChange: (v: string) => void }) =>
    React.createElement('input', {
      'aria-label': 'Search',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        onSearchChange(e.target.value);
      },
    }),
}));
vi.mock('./DashboardBottomNav', () => ({ DashboardBottomNav: () => null }));
vi.mock('@/components/ShareDialog', () => ({ ShareDialog: () => null }));
vi.mock('@/components/TaskHistoryModal', () => ({ TaskHistoryModal: () => null }));
vi.mock('@/components/EditTaskDialog', () => ({
  EditTaskDialog: ({ task, open }: { task: Task | null; open: boolean }) =>
    open ? React.createElement('div', { 'data-testid': 'task-form' }, task?.title) : null,
}));
// The cards as plain buttons: what is on the board is the point here.
vi.mock('@/components/KanbanBoard', () => ({
  KanbanBoard: ({ tasks: shown, onTaskClick }: { tasks: Task[]; onTaskClick: (t: Task) => void }) =>
    shown.map((t) =>
      React.createElement(
        'button',
        {
          key: t.id,
          'data-testid': 'card',
          onClick: () => {
            onTaskClick(t);
          },
        },
        t.title,
      ),
    ),
}));

const cards = () => screen.getAllByTestId('card').map((c) => c.textContent);
const card = (title: string): HTMLElement => {
  const found = screen.getAllByTestId('card').find((c) => c.textContent === title);
  if (!found) throw new Error(`No card ${title}`);
  return found;
};

beforeEach(() => {
  localStorage.clear();
  markViewed.mockClear();
  render(
    <ProjectScopeProvider>
      <BoardFiltersProvider>
        <Dashboard />
      </BoardFiltersProvider>
    </ProjectScopeProvider>,
  );
});
afterEach(cleanup);

describe('goals on the board', () => {
  it('shows a goal as one card until it is broken down', () => {
    expect(cards()).toEqual(['Build a shed', 'Water the plants']);
  });

  it('opens the goal plan, not the task form, and marks the goal seen', () => {
    fireEvent.click(card('Build a shed'));
    const dialog = screen.getByTestId('goal-detail-dialog');
    expect(within(dialog).getByTestId('goal-detail-progress').textContent).toBe(
      '1 of 2 building-blocks done',
    );
    expect(within(dialog).getByText('Buy timber')).toBeTruthy();
    expect(screen.queryByTestId('task-form')).toBeNull();
    expect(markViewed).toHaveBeenCalledWith(10);
  });

  it('opens an ordinary task in the task form', () => {
    fireEvent.click(card('Water the plants'));
    expect(screen.getByTestId('task-form').textContent).toBe('Water the plants');
    expect(screen.queryByTestId('goal-detail-dialog')).toBeNull();
  });

  it('opens a building-block in the task form with the plan still behind it', () => {
    fireEvent.click(card('Build a shed'));
    fireEvent.click(screen.getByText('Buy timber'));
    expect(screen.getByTestId('task-form').textContent).toBe('Buy timber');
    expect(screen.getByTestId('goal-detail-dialog')).toBeTruthy();
  });

  it('breaks the goal down on the board, where its card opens the task form', () => {
    fireEvent.click(card('Build a shed'));
    fireEvent.click(screen.getByTestId('goal-detail-show-on-board'));
    expect(screen.queryByTestId('goal-detail-dialog')).toBeNull();
    expect(cards()).toEqual(['Build a shed', 'Buy timber', 'Pour the slab']);
    fireEvent.click(card('Build a shed'));
    expect(screen.getByTestId('task-form').textContent).toBe('Build a shed');
  });

  it('answers a search for a block with its goal, and for a number with that task', () => {
    const search = screen.getByLabelText('Search');
    fireEvent.change(search, { target: { value: 'timber' } });
    expect(cards()).toEqual(['Build a shed']);
    fireEvent.change(search, { target: { value: '#11' } });
    expect(cards()).toEqual(['Buy timber']);
  });
});
