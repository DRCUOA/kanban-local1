/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any, @typescript-eslint/no-misused-promises, @typescript-eslint/no-floating-promises, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/return-await, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-function, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-conversion, @typescript-eslint/no-unnecessary-boolean-literal-compare, @typescript-eslint/require-await, @typescript-eslint/no-unused-expressions, @typescript-eslint/no-non-null-assertion, @typescript-eslint/prefer-optional-chain -- R2 baseline: strict fixes deferred to follow-up tasks */
import { Task } from '@shared/schema';
import { EFFORT_MAX, TASK_TYPE } from '@shared/constants';
import { getTaskWarningHighlight } from '@shared/task-warning-highlight';
import { TASK_WARNING_BORDER_COLOR } from '@/lib/task-warning-border';
import { useStages } from '@/hooks/use-stages';
import { useProjectScope } from '@/hooks/use-project-scope';
import { useState } from 'react';
import { Target } from 'lucide-react';
import { useDndContext } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn } from '@/lib/utils';
import { richTextToPlainText } from '@/lib/rich-text';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { useTaskSelection } from './task-selection-context';
import { useGoalProgress } from './goal-progress-context';

interface TaskCardSummaryProps {
  task: Task;
  onClick: (task: Task) => void;
  stageColor?: string;
}

/**
 * Summary-view card: an effort-sized, stage-tinted circle carrying the task id,
 * with title/owner/description in a hover card. Every stage renders the same
 * circle — in-progress stages used to get a title row instead, which read as
 * a stray detail view in the middle of a summary board.
 */
export function TaskCardSummary({ task, onClick, stageColor }: TaskCardSummaryProps) {
  const { data: stages = [] } = useStages();
  const { showProjectOnCards, projectById } = useProjectScope();
  const project = showProjectOnCards ? projectById(task.projectId) : null;
  const { selectedTaskIds, onTaskContextMenu } = useTaskSelection();
  const isSelected = selectedTaskIds.has(task.id);
  const isGoal = task.type === TASK_TYPE.GOAL;
  const progress = useGoalProgress(task);
  const warningHighlight = getTaskWarningHighlight(task, stages);
  const panelBorderColor =
    warningHighlight != null
      ? TASK_WARNING_BORDER_COLOR[warningHighlight]
      : stageColor || undefined;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: {
      type: 'Task',
      task,
    },
  });

  // Controlled so the preview never opens or lingers during a drag or press —
  // otherwise it floats over the nav drop targets and other cards.
  const { active: activeDrag } = useDndContext();
  const [hoverOpen, setHoverOpen] = useState(false);
  const previewOpen = hoverOpen && !activeDrag && !isDragging;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  /**
   * The circle in its stage's colour: a flat tint with a solid ring of the
   * same hue, and nothing else. It used to be a six-stop radial gradient
   * inside a bevel — a drop shadow, a white top edge and two inner glows —
   * which is what made a board of them look like moulded plastic. Size still
   * carries effort and the ring still carries the warning state, so no
   * information was in the bevel.
   */
  const getGradientStyle = (color: string): React.CSSProperties => {
    if (!color?.startsWith('#')) return {};

    const hexToRgba = (hex: string, alpha: number) => {
      let fullHex = hex;
      if (hex.length === 4) {
        fullHex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
      }
      const r = parseInt(fullHex.slice(1, 3), 16);
      const g = parseInt(fullHex.slice(3, 5), 16);
      const b = parseInt(fullHex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    return {
      background: hexToRgba(color, 0.12),
      border: `1px solid ${hexToRgba(color, 0.55)}`,
    };
  };

  // Haptic feedback
  const triggerHapticFeedback = () => {
    if ('vibrate' in navigator) navigator.vibrate(10);
  };

  const handleClick = () => {
    triggerHapticFeedback();
    onClick(task);
  };

  const blocksDone =
    progress && progress.total > 0
      ? `${progress.done} of ${progress.total} building-blocks done`
      : null;
  const effort = task.effort ?? 1;
  const circleSizePx = 48 + effort * 12;
  const circleFontSize = effort <= 2 ? 'text-sm' : effort <= 4 ? 'text-base' : 'text-lg';

  if (isDragging) {
    const dragStyle = stageColor?.startsWith('#') ? getGradientStyle(stageColor) : {};
    return (
      <div
        ref={setNodeRef}
        data-task-id={task.id}
        style={{
          ...style,
          ...dragStyle,
          width: circleSizePx,
          height: circleSizePx,
          ...(panelBorderColor
            ? { borderColor: panelBorderColor, borderWidth: '2px', borderStyle: 'dashed' }
            : {}),
          opacity: 0.5,
        }}
        className={cn(
          'rounded-full border-2 border-dashed',
          !panelBorderColor && 'border-muted-foreground/35',
        )}
      />
    );
  }

  const hasHexStageGradient = Boolean(stageColor?.startsWith('#'));
  const containerStyle = hasHexStageGradient
    ? { ...style, ...getGradientStyle(stageColor!) }
    : style;

  const triggerContent = (
    <div
      ref={setNodeRef}
      data-task-id={task.id}
      data-selected={isSelected || undefined}
      style={{
        ...containerStyle,
        touchAction: 'none',
        width: circleSizePx,
        height: circleSizePx,
        ...(panelBorderColor
          ? { borderColor: panelBorderColor, borderWidth: '2px', borderStyle: 'solid' }
          : {}),
      }}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        // Shift+click belongs to marquee selection, never opens the task.
        if (e.shiftKey) return;
        handleClick();
      }}
      onPointerDownCapture={() => setHoverOpen(false)}
      onTouchStart={triggerHapticFeedback}
      onContextMenu={(e) => onTaskContextMenu(task, e)}
      className={cn(
        'relative rounded-full flex items-center justify-center cursor-pointer transition-all duration-200 ease-out select-none',
        'active:scale-[0.88] focus-visible:scale-[1.03] task-summary-magnify',
        stageColor ? 'neo-beveled-circle-colored' : 'neo-beveled-circle',
        // Outline, not ring: the beveled circles set box-shadow inline, which
        // would swallow a ring-based highlight.
        isSelected && 'outline outline-2 outline-offset-2 outline-primary',
      )}
      aria-label={`${isGoal ? `Goal: ${task.title}, ${blocksDone ?? 'no building-blocks yet'}` : task.title} (effort: ${effort}/${EFFORT_MAX})`}
    >
      <span
        className={cn(circleFontSize, 'font-semibold text-foreground text-center relative z-10')}
      >
        {task.id}
      </span>
      {isGoal && (
        <span
          className="absolute -bottom-1.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full border border-primary/60 bg-background px-1.5 text-[11px] font-semibold leading-4 tabular-nums text-primary"
          data-testid="task-summary-goal"
          aria-hidden
        >
          <Target className="h-3 w-3" />
          {progress && progress.total > 0 && `${progress.done}/${progress.total}`}
        </span>
      )}
    </div>
  );

  return (
    <HoverCard openDelay={500} closeDelay={0} open={previewOpen} onOpenChange={setHoverOpen}>
      <HoverCardTrigger asChild>{triggerContent}</HoverCardTrigger>
      <HoverCardContent className="pointer-events-none" side="top" collisionPadding={8}>
        <div className="space-y-2">
          <p className="text-base font-semibold leading-tight text-foreground">{task.title}</p>
          {isGoal && (
            <p className="text-xs text-muted-foreground" data-testid="task-summary-progress">
              Goal: {blocksDone ?? 'no building-blocks yet'}
            </p>
          )}
          {project && (
            <p className="text-xs text-muted-foreground" data-testid="task-summary-project">
              Project: <span className="font-medium text-foreground">{project.name}</span>
            </p>
          )}
          {task.owner && (
            <p className="text-xs text-muted-foreground" data-testid="task-summary-owner">
              Owner: <span className="font-medium text-foreground">{task.owner}</span>
            </p>
          )}
          {task.description && (
            <p className="text-sm text-muted-foreground line-clamp-2">
              {richTextToPlainText(task.description)}
            </p>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
