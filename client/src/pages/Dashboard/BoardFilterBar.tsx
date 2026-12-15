import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, FolderKanban, Target, X } from 'lucide-react';
import type { Task } from '@shared/schema';
import { DEFAULT_PROJECT_COLOR } from '@shared/constants';
import { useProjectScope } from '@/hooks/use-project-scope';
import { useBoardFilters } from '@/hooks/use-board-filters';
import { FILTER_NONE, boardFiltersActive, toggleInList, type FilterId } from '@/lib/board-filters';
import { MenuPanel } from '@/components/MenuPanel';
import { cn } from '@/lib/utils';

/** The project's colour; a dashed ring for work with no project. */
function ProjectDot({ color, none = false }: { color?: string | null; none?: boolean }) {
  return (
    <span
      className={cn(
        'h-2.5 w-2.5 shrink-0 rounded-full',
        none && 'border border-dashed border-muted-foreground',
      )}
      style={none ? undefined : { backgroundColor: color ?? DEFAULT_PROJECT_COLOR }}
      aria-hidden
    />
  );
}

/** One row of a filter menu: a tick when chosen, a mark, the name, and an optional count. */
function FilterRow({
  checked,
  onSelect,
  mark,
  trailing,
  testId,
  children,
}: {
  checked: boolean;
  onSelect: () => void;
  mark?: ReactNode;
  trailing?: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      className={cn(
        'flex min-h-[2.75rem] w-full items-center gap-3 rounded-lg p-3 text-left text-sm transition-colors',
        checked
          ? 'bg-primary/10 font-semibold text-foreground'
          : 'hover:bg-muted/40 active:bg-muted/50',
      )}
      onClick={onSelect}
      data-testid={testId}
    >
      <Check className={cn('h-4 w-4 shrink-0 text-primary', !checked && 'invisible')} aria-hidden />
      {mark}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </button>
  );
}

/**
 * A filter button and the menu it opens. The button names the choice itself,
 * so the board never needs a second line saying what narrows it. The menu
 * stays open while rows are ticked: several can be chosen in one visit.
 */
function FilterMenu({
  name,
  value,
  active,
  icon,
  className,
  testId,
  children,
}: {
  name: string;
  value: string;
  active: boolean;
  icon: ReactNode;
  className?: string;
  testId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn('relative min-w-0', className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name} filter: ${value}`}
        className={cn(
          'flex h-11 w-full items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors lg:h-9 lg:max-w-[16rem]',
          active
            ? 'border-primary bg-primary/10 text-foreground'
            : 'border-border text-fg-secondary hover:border-border-strong hover:text-foreground',
        )}
        onClick={() => {
          setOpen(!open);
        }}
        data-testid={`${testId}-trigger`}
      >
        {icon}
        <span className="min-w-0 truncate">{value}</span>
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 opacity-60" aria-hidden />
      </button>
      <MenuPanel
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        anchor="below-start"
        widthClass="lg:w-72"
        label={`${name} filter`}
        testId={`${testId}-menu`}
      >
        {children}
      </MenuPanel>
    </div>
  );
}

/**
 * The board's filters: which projects, and which goals inside them. A filter
 * with nothing ticked shows everything, which its "All" row says. A choice
 * applies at once and is remembered by this browser (see useBoardFilters).
 *
 * `goals` is what can be chosen (`goalsOnOffer`). `anyGoals` is whether the
 * board has a goal at all: the Goal button stays put when the projects ticked
 * happen to hold none, and its menu says so.
 */
export function BoardFilterBar({
  goals,
  anyGoals,
  showing,
  className,
}: {
  goals: Task[];
  anyGoals: boolean;
  /** How many tasks the board is showing, told to a screen reader as it changes. */
  showing: number;
  className?: string;
}) {
  const { projects, activeProjects, projectById } = useProjectScope();
  const { filters, setProjects, update, clear } = useBoardFilters();
  const showProjects = projects.length > 0;
  const showGoals = anyGoals || filters.goals.length > 0;
  if (!showProjects && !showGoals) return null;

  // An archived project stays listed while it is chosen, so it can be unticked.
  const offered = [
    ...activeProjects,
    ...projects.filter((p) => p.archived && filters.projects.includes(p.id)),
  ];
  const projectName = (id: FilterId) =>
    id === FILTER_NONE ? 'No project' : (projectById(id)?.name ?? 'Unknown project');

  const [firstProject] = filters.projects;
  const projectValue =
    firstProject === undefined
      ? 'All projects'
      : filters.projects.length === 1
        ? projectName(firstProject)
        : `${filters.projects.length} projects`;
  const [firstGoal] = filters.goals;
  const goalValue =
    firstGoal === undefined
      ? 'All goals'
      : filters.goals.length === 1
        ? (goals.find((g) => g.id === firstGoal)?.title ?? '1 goal')
        : `${filters.goals.length} goals`;

  const toggleProject = (id: FilterId) => () => {
    setProjects(toggleInList(filters.projects, id));
  };

  return (
    <div
      role="group"
      aria-label="Filter the board"
      className={cn('flex min-w-0 items-center gap-2', className)}
      data-testid="board-filter-bar"
    >
      <p role="status" className="sr-only">
        Showing {showing} {showing === 1 ? 'task' : 'tasks'}, {projectValue}, {goalValue}
      </p>
      {showProjects && (
        <FilterMenu
          name="Project"
          value={projectValue}
          active={filters.projects.length > 0}
          icon={<FolderKanban className="h-4 w-4 shrink-0" aria-hidden />}
          // On a phone a goal's long name gives way first, up to half the row.
          className="max-w-[50%] shrink-0 lg:max-w-none lg:shrink"
          testId="project-filter"
        >
          <FilterRow
            checked={filters.projects.length === 0}
            onSelect={() => {
              setProjects([]);
            }}
            testId="project-filter-all"
          >
            All projects
          </FilterRow>
          <div className="my-1 border-t border-border-subtle" />
          {offered.map((project) => (
            <FilterRow
              key={project.id}
              checked={filters.projects.includes(project.id)}
              onSelect={toggleProject(project.id)}
              mark={<ProjectDot color={project.color} />}
              trailing={
                <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                  {project.taskCount}
                  <span className="sr-only"> tasks</span>
                </span>
              }
              testId={`project-filter-${project.id}`}
            >
              {project.name}
              {project.archived && ' (archived)'}
            </FilterRow>
          ))}
          <FilterRow
            checked={filters.projects.includes(FILTER_NONE)}
            onSelect={toggleProject(FILTER_NONE)}
            mark={<ProjectDot none />}
            testId="project-filter-none"
          >
            No project
          </FilterRow>
        </FilterMenu>
      )}

      {showGoals && (
        <FilterMenu
          name="Goal"
          value={goalValue}
          active={filters.goals.length > 0}
          icon={<Target className="h-4 w-4 shrink-0" aria-hidden />}
          testId="goal-filter"
        >
          <FilterRow
            checked={filters.goals.length === 0}
            onSelect={() => {
              update({ goals: [] });
            }}
            testId="goal-filter-all"
          >
            All goals
          </FilterRow>
          <div className="my-1 border-t border-border-subtle" />
          {goals.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground" data-testid="goal-filter-empty">
              No open goals in the projects you ticked.
            </p>
          )}
          {goals.map((goal) => {
            const project = projectById(goal.projectId);
            return (
              <FilterRow
                key={goal.id}
                checked={filters.goals.includes(goal.id)}
                onSelect={() => {
                  update({ goals: toggleInList(filters.goals, goal.id) });
                }}
                mark={
                  showProjects && (
                    <>
                      <ProjectDot color={project?.color} none={!project} />
                      <span className="sr-only">{project?.name ?? 'No project'}: </span>
                    </>
                  )
                }
                testId={`goal-filter-${goal.id}`}
              >
                {goal.title}
              </FilterRow>
            );
          })}
        </FilterMenu>
      )}

      {boardFiltersActive(filters) && (
        <button
          type="button"
          aria-label="Clear filters"
          title="Clear filters"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-fg-secondary transition-colors hover:text-foreground lg:h-9 lg:w-9"
          onClick={clear}
          data-testid="button-clear-filters"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
