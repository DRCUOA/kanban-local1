// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import type { ProjectSummary, Stage, Task } from '@shared/schema';
import { ProjectScopeContext, type ProjectScopeContextValue } from '@/hooks/use-project-scope';
import {
  BOARD_FILTERS_STORAGE_KEY,
  BoardFiltersProvider,
  useBoardFilters,
  usePruneChosenGoals,
} from '@/hooks/use-board-filters';
import { goalsOnOffer } from '@/lib/board-filters';
import { BoardFilterBar } from './BoardFilterBar';

const stages = [{ id: 1, name: 'Backlog', order: 1, kind: 'backlog' }] as Stage[];
const goal = (id: number, title: string, projectId: number) =>
  ({ id, title, projectId, type: 'goal', stageId: 1, archived: false }) as Task;
const tasks = [goal(11, 'Launch', 1), goal(12, 'Move in', 2)];

const projects = [
  { id: 1, name: 'WasteCo', color: '#2F5D3A', archived: false, taskCount: 4 },
  { id: 2, name: 'Moving House', color: null, archived: false, taskCount: 2 },
  { id: 3, name: 'Empty one', color: null, archived: false, taskCount: 0 },
  { id: 4, name: 'Old job', color: null, archived: true, taskCount: 1 },
] as ProjectSummary[];

/** Wires the bar as the board does: the goals on offer follow the projects, and stale ones go. */
function Bar({ live }: { live: Task[] }) {
  const { filters } = useBoardFilters();
  const goals = React.useMemo(
    () => goalsOnOffer(live, stages, filters.projects, filters.goals),
    [live, filters.projects, filters.goals],
  );
  usePruneChosenGoals(goals);
  return (
    <>
      <BoardFilterBar goals={goals} anyGoals={live.length > 0} showing={1} />
      <div data-testid="filters">{JSON.stringify(filters)}</div>
    </>
  );
}

function Harness({ list, live }: { list: ProjectSummary[]; live: Task[] }) {
  const [scope, setScope] = React.useState<ProjectScopeContextValue['scope']>('all');
  const projectById = (id: number | null | undefined) => list.find((p) => p.id === id) ?? null;
  return (
    <ProjectScopeContext.Provider
      value={{
        scope,
        setScope,
        projects: list,
        activeProjects: list.filter((p) => !p.archived),
        currentProject: typeof scope === 'number' ? projectById(scope) : null,
        showProjectOnCards: scope === 'all',
        projectById,
      }}
    >
      <BoardFiltersProvider>
        <Bar live={live} />
      </BoardFiltersProvider>
    </ProjectScopeContext.Provider>
  );
}

const show = (list = projects, live = tasks) => render(<Harness list={list} live={live} />);
const press = (id: string) => {
  fireEvent.click(screen.getByTestId(id));
};
const label = (id: string) => screen.getByTestId(`${id}-trigger`).textContent;
const filters = (): unknown => JSON.parse(screen.getByTestId('filters').textContent ?? '{}');

describe('BoardFilterBar', () => {
  beforeEach(() => {
    window.localStorage.removeItem(BOARD_FILTERS_STORAGE_KEY);
  });

  it('starts at everything, with nothing to clear', () => {
    show();
    expect(label('project-filter')).toBe('All projects');
    expect(label('goal-filter')).toBe('All goals');
    expect(screen.queryByTestId('button-clear-filters')).toBeNull();
  });

  it('ticks several projects in one visit, and the button says what is chosen', () => {
    show();
    press('project-filter-trigger');
    expect(screen.queryByTestId('project-filter-4')).toBeNull();
    press('project-filter-1');
    expect(label('project-filter')).toBe('WasteCo');
    press('project-filter-2');
    expect(label('project-filter')).toBe('2 projects');
    expect(screen.getByTestId('project-filter-2').getAttribute('aria-checked')).toBe('true');
    expect(filters()).toEqual({ projects: [1, 2], goals: [] });

    press('project-filter-all');
    expect(filters()).toEqual({ projects: [], goals: [] });
  });

  it('offers only the goals inside the projects ticked, and lets go of one left outside', () => {
    show();
    press('goal-filter-trigger');
    press('goal-filter-11');
    expect(label('goal-filter')).toBe('Launch');
    press('menu-panel-backdrop');

    press('project-filter-trigger');
    press('project-filter-2');
    press('menu-panel-backdrop');
    expect(filters()).toEqual({ projects: [2], goals: [] });

    press('goal-filter-trigger');
    expect(screen.queryByTestId('goal-filter-11')).toBeNull();
    expect(screen.getByTestId('goal-filter-12')).toBeDefined();
  });

  it('says so when the projects ticked hold no goals', () => {
    show();
    press('project-filter-trigger');
    press('project-filter-3');
    press('menu-panel-backdrop');
    press('goal-filter-trigger');
    expect(screen.getByTestId('goal-filter-empty')).toBeDefined();
  });

  it('tells a screen reader what the board shows as the filters change', () => {
    show();
    expect(screen.getByRole('status').textContent).toBe('Showing 1 task, All projects, All goals');
    press('project-filter-trigger');
    press('project-filter-1');
    expect(screen.getByText('Showing 1 task, WasteCo, All goals')).toBeDefined();
  });

  it('clears both filters at once', () => {
    show();
    press('project-filter-trigger');
    press('project-filter-none');
    expect(label('project-filter')).toBe('No project');
    press('button-clear-filters');
    expect(filters()).toEqual({ projects: [], goals: [] });
  });

  it('lets go of what the wizard stored and the board cannot untick', () => {
    window.localStorage.setItem(
      BOARD_FILTERS_STORAGE_KEY,
      JSON.stringify({ projects: [], goals: [11], tasks: [5], owners: [2], stages: [3] }),
    );
    show();
    expect(filters()).toEqual({ projects: [], goals: [11] });
  });

  it('leaves out a filter with nothing to choose from', () => {
    show([], tasks);
    expect(screen.queryByTestId('project-filter-trigger')).toBeNull();
    expect(screen.getByTestId('goal-filter-trigger')).toBeDefined();
  });

  it('is not drawn at all with no projects and no goals', () => {
    show([], []);
    expect(screen.queryByTestId('board-filter-bar')).toBeNull();
  });
});
