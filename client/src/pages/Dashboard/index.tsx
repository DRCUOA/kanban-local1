/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/no-empty-function, @typescript-eslint/no-misused-promises -- R2 baseline: strict fixes deferred to follow-up tasks */
import { useMemo, useState } from 'react';
import { projectViewPath } from '@shared/constants';
import { useTasks, useArchivedTasks } from '@/hooks/use-tasks';
import { EditTaskDialog } from '@/components/EditTaskDialog';
import { ShareDialog } from '@/components/ShareDialog';
import { TaskHistoryModal } from '@/components/TaskHistoryModal';
import { TaskWarnings } from '@/components/TaskWarnings';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { useBoardLayout } from '@/hooks/use-board-layout';
import { useProjectScope } from '@/hooks/use-project-scope';
import { type Task } from '@shared/schema';
import { ROUTES } from '@shared/constants';
import { Loader2 } from 'lucide-react';
import { useStages, useSubStages } from '@/hooks/use-stages';
import { usePrintDaySheet } from '@/components/day-sheet/use-print-day-sheet';
import { describeDaySheetScope } from '@/components/day-sheet/scope';
import { NavDropSlotsProvider } from '@/components/nav-drop-slots';
import { DashboardHeader } from './DashboardHeader';
import { DashboardContent } from './DashboardContent';
import { DashboardBottomNav } from './DashboardBottomNav';
import { useFilteredTasks } from './use-filtered-tasks';
import { BoardFilterBar } from './BoardFilterBar';
import { InboxButton } from './InboxButton';
import { describeActiveFilters } from './active-filters';
import { useBoardFilters, usePruneChosenGoals } from '@/hooks/use-board-filters';
import { inboxTasks } from '@/lib/inbox';
import {
  FILTER_NONE,
  boardColumnStages,
  boardFiltersActive,
  goalsOnOffer,
} from '@/lib/board-filters';
import { useTaskImportExport } from './use-task-import-export';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- page component; props will grow during Phase 5 decomposition
export interface DashboardProps {}

export default function Dashboard(_props: DashboardProps) {
  // The board is scoped server-side when the filter bar has one project chosen;
  // stages, sub-stages and every control stay exactly as they are unscoped.
  const { scope } = useProjectScope();
  const { data: tasks, isLoading, error } = useTasks(scope);
  // Every project's tasks, whatever is chosen: the inbox counts them all, and
  // the Goal filter offers goals from whichever projects are ticked next. The
  // same cached query as above while nothing is scoped.
  const { data: allTasks } = useTasks('all');
  // Only used by the search-by-ID path, so a slow/failed fetch never blocks the board.
  const { data: archivedTasks } = useArchivedTasks(scope);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'detail' | 'summary'>('summary');
  const [focusMode, setFocusMode] = useState(false);
  // Persisted: Archive/Admin are full navigations, so plain state would reset
  // the layout on every return to the board.
  const { boardLayout, toggleBoardLayout } = useBoardLayout();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [isShareBoardOpen, setIsShareBoardOpen] = useState(false);
  // Whether cards are ordered by owner (EPIC-06).
  const [sortByOwner, setSortByOwner] = useState(false);
  const { filters: boardFilters, clear: clearFilters } = useBoardFilters();

  const { data: stages = [] } = useStages();
  const { currentProject, projectById } = useProjectScope();
  // The goals the filter bar offers. A chosen goal that leaves the chosen
  // projects, or is archived, stops filtering; one that is merely done keeps
  // filtering until it is unticked.
  const goals = useMemo(
    () =>
      allTasks
        ? goalsOnOffer(allTasks, stages, boardFilters.projects, boardFilters.goals)
        : undefined,
    [allTasks, stages, boardFilters.projects, boardFilters.goals],
  );
  usePruneChosenGoals(goals);
  const anyGoals = useMemo(
    () => goalsOnOffer(allTasks ?? [], stages, []).length > 0,
    [allTasks, stages],
  );
  const inbox = useMemo(() => inboxTasks(allTasks ?? []), [allTasks]);

  const sortedStages = useMemo(() => [...stages].sort((a, b) => a.order - b.order), [stages]);

  // Named on the printed day sheet.
  const activeFilters = describeActiveFilters({
    scope,
    projectName: currentProject?.name ?? null,
    projectNames: boardFilters.projects.map((id) =>
      id === FILTER_NONE ? 'No project' : (projectById(id)?.name ?? 'Unknown project'),
    ),
    searchQuery,
    focusMode,
    goalNames: boardFilters.goals.map(
      (id) => goals?.find((g) => g.id === id)?.title ?? 'Unknown goal',
    ),
  });

  const filteredTasks = useFilteredTasks({
    tasks,
    archivedTasks,
    searchQuery,
    focusMode,
    viewMode,
    stages,
    boardFilters,
  });

  const columnStages = useMemo(() => boardColumnStages(sortedStages), [sortedStages]);
  // Finished tasks are live but behind Filing, so they are not counted.
  const showing = useMemo(
    () => filteredTasks.filter((t) => columnStages.some((s) => s.id === t.stageId)).length,
    [filteredTasks, columnStages],
  );
  const { handleExport, handleImport } = useTaskImportExport({ tasks, stages });

  // The day sheet prints exactly what the board is showing: the same filtered
  // tasks, in the same columns, split by the same lanes.
  const { data: subStages = [] } = useSubStages();
  const { printDaySheet, daySheetPortal } = usePrintDaySheet({
    tasks: filteredTasks,
    columnStages,
    stages,
    subStages,
    scopeLabel: describeDaySheetScope(activeFilters),
    projectById,
  });

  useKeyboardShortcuts({
    onNewTask: () => {
      setCreateDialogOpen(true);
    },
    onSave: () => {},
    onCancel: () => {
      setIsEditDialogOpen(false);
      setIsHistoryModalOpen(false);
    },
  });

  const handleTaskClick = (task: Task) => {
    setSelectedTask(task);
    setIsEditDialogOpen(true);
  };

  if (isLoading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4 animate-pulse">
          <Loader2 className="h-8 w-8 text-primary animate-spin" />
          <p className="text-muted-foreground font-medium text-sm">Loading your board...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-background px-6">
        <div className="text-center space-y-4 w-full">
          <div className="text-destructive font-bold text-lg">Error loading tasks</div>
          <p className="text-muted-foreground text-sm">{error.message}</p>
          <button
            onClick={() => {
              window.location.reload();
            }}
            className="text-primary font-medium text-sm py-3 px-6 neo-raised rounded-md active:scale-95 transition-transform"
          >
            Try Refreshing
          </button>
        </div>
      </div>
    );
  }

  // The goals view of whatever the board is scoped to — one project, "No
  // project" or every project — so the button is always there. The header
  // offers it from lg, the bottom nav on a phone.
  const goalsHref = projectViewPath(scope);

  const moreActions = {
    viewMode,
    focusMode,
    boardLayout,
    sortByOwner,
    onToggleSortByOwner: () => {
      setSortByOwner(!sortByOwner);
    },
    onSetViewMode: setViewMode,
    onToggleFocusMode: () => {
      setFocusMode(!focusMode);
    },
    onToggleBoardLayout: toggleBoardLayout,
    onArchive: () => (window.location.href = ROUTES.ARCHIVE),
    onAdmin: () => (window.location.href = ROUTES.ADMIN),
    onShareBoard: () => {
      setIsShareBoardOpen(true);
    },
    onExport: handleExport,
    onImport: handleImport,
    onPrintDaySheet: printDaySheet,
  };

  return (
    // App shell: pin to the viewport (dvh keeps mobile browser chrome honest)
    // with the header at the top and the nav at the bottom, both in the flow,
    // so <main> is exactly the space between them and scrolls inside itself
    // instead of running under the nav.
    // NavDropSlotsProvider spans header→nav so the board can portal its Filing
    // and Bin drop targets onto the nav buttons without leaving its DndContext.
    <NavDropSlotsProvider>
      {daySheetPortal}
      <div className="flex h-dvh flex-col overflow-hidden bg-background">
        <DashboardHeader
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onClearSearch={() => {
            setSearchQuery('');
          }}
          goalsHref={goalsHref}
          inbox={<InboxButton tasks={inbox} onOpenTask={handleTaskClick} />}
          {...moreActions}
        />

        {/* The filters, then the warning icons: one row from the tablet
            breakpoint, two on a phone, where the icons scroll sideways rather
            than wrap. Drawn whatever the board holds, so a project with no
            tasks can always be unticked. */}
        <div
          className="flex flex-col gap-1.5 px-3 pt-2 lg:flex-row lg:items-center lg:gap-3"
          data-testid="board-strip"
        >
          <BoardFilterBar
            goals={goals ?? []}
            anyGoals={anyGoals}
            showing={showing}
            className="lg:flex-1"
          />
          {tasks && tasks.length > 0 && (
            <div className="-mx-3 overflow-x-auto px-3 pb-1 lg:mx-0 lg:ml-auto lg:overflow-visible lg:p-0">
              {/* Counted against every task in scope, not what the goals leave. */}
              <TaskWarnings tasks={tasks} className="mx-auto w-max flex-nowrap" />
            </div>
          )}
        </div>

        <DashboardContent
          filteredTasks={filteredTasks}
          focusMode={focusMode}
          viewMode={viewMode}
          boardLayout={boardLayout}
          sortByOwner={sortByOwner}
          filtered={boardFiltersActive(boardFilters)}
          onClearFilters={clearFilters}
          searchQuery={searchQuery}
          onTaskClick={handleTaskClick}
        />

        {/* On a phone the nav also carries Goals and More. */}
        <DashboardBottomNav goalsHref={goalsHref} moreActions={moreActions} />

        <ShareDialog
          source={{ type: 'board', tasks, stages }}
          open={isShareBoardOpen}
          onOpenChange={setIsShareBoardOpen}
        />

        <EditTaskDialog
          task={selectedTask}
          open={isEditDialogOpen}
          onOpenChange={setIsEditDialogOpen}
          onViewHistory={() => {
            setIsEditDialogOpen(false);
            setIsHistoryModalOpen(true);
          }}
        />

        <TaskHistoryModal
          task={selectedTask}
          open={isHistoryModalOpen}
          onOpenChange={setIsHistoryModalOpen}
        />
      </div>
    </NavDropSlotsProvider>
  );
}
