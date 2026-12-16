import { z } from 'zod';

/**
 * Moving a goal to another project while it has building-blocks elsewhere
 * (migration 0019 refuses it). Neither can move first: a block must be in its
 * goal's project and the goal in its blocks'. So the refusal carries what the
 * move would take with it, and the same write sent again with
 * `moveBlocks: true` moves the goal and all its blocks together.
 */
export const GOAL_BLOCKS_ELSEWHERE = 'goal-blocks-elsewhere';

const movingTaskSchema = z.object({ id: z.number(), title: z.string() });

export const goalMoveConflictSchema = z.object({
  code: z.literal(GOAL_BLOCKS_ELSEWHERE),
  /** The goals being moved. */
  goals: z.array(movingTaskSchema),
  /** The project they are being moved to. */
  projectId: z.number(),
  /** Every block not in that project, archived and binned ones included. */
  blocks: z.array(
    movingTaskSchema.extend({
      projectId: z.number().nullable(),
      archived: z.boolean(),
      binned: z.boolean(),
    }),
  ),
  /** Dependencies on tasks that stay in another project: the move removes them. */
  droppedLinks: z.array(z.object({ predecessor: movingTaskSchema, successor: movingTaskSchema })),
});
export type GoalMoveConflict = z.infer<typeof goalMoveConflictSchema>;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** The refusal in words, for a caller that does not read `details`. */
export function goalMoveMessage({ goals, blocks }: GoalMoveConflict): string {
  const who = goals.map((g) => `#${g.id} ${g.title}`).join(', ');
  return `${who}: ${count(blocks.length, 'building-block')} in other projects would have to move too`;
}

/** The conflict an API error carries in its `details`, or null when it is some other error. */
export function goalMoveConflictOf(error: unknown): GoalMoveConflict | null {
  const parsed = goalMoveConflictSchema.safeParse((error as { details?: unknown } | null)?.details);
  return parsed.success ? parsed.data : null;
}
