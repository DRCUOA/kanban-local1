/**
 * Integration test: moving a goal to another project together with its
 * building-blocks, against the real tables and triggers (migrations 0019, 0020).
 *
 * Requires a live PostgreSQL connection (DATABASE_URL).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { projects, stages, taskDependencies, tasks, type Task } from '@shared/schema';
import { db } from './db';
import { DatabaseStorage } from './storage';

describe('moving a goal with its building-blocks', () => {
  const storage = new DatabaseStorage();
  let stageId: number;
  let a: number;
  let b: number;
  let c: number;

  const make = (title: string, over = {}) => storage.createTask({ title, stageId, ...over });
  const block = (title: string, goal: Task, projectId: number | null) =>
    make(title, { type: 'building-block', goalTaskId: goal.id, projectId });
  const link = (predecessor: Task, successor: Task) =>
    storage.setTaskDependencies(successor.id, { predecessorIds: [predecessor.id] });
  const projectsOf = async (...list: Task[]) => {
    const rows = await db
      .select({ id: tasks.id, projectId: tasks.projectId })
      .from(tasks)
      .where(
        inArray(
          tasks.id,
          list.map((t) => t.id),
        ),
      );
    return list.map((t) => rows.find((r) => r.id === t.id)?.projectId);
  };
  const predecessorsOf = async (t: Task) =>
    (await db.select().from(taskDependencies).where(eq(taskDependencies.successorId, t.id))).map(
      (e) => e.predecessorId,
    );

  beforeEach(async () => {
    const [stage] = await db.insert(stages).values({ name: 'Move-Test', order: 0 }).returning();
    if (!stage) throw new Error('no stage');
    stageId = stage.id;
    const now = Date.now();
    const made = await db
      .insert(projects)
      .values([{ name: `move-a-${now}` }, { name: `move-b-${now}` }, { name: `move-c-${now}` }])
      .returning();
    [a, b, c] = made.map((p) => p.id) as [number, number, number];
  });

  afterEach(async () => {
    await db.update(tasks).set({ goalTaskId: null }).where(eq(tasks.stageId, stageId));
    await db.delete(tasks).where(eq(tasks.stageId, stageId));
    await db.delete(stages).where(eq(stages.id, stageId));
    await db.delete(projects).where(inArray(projects.id, [a, b, c]));
  });

  it('is refused by the database without the blocks, and changes nothing', async () => {
    const goal = await make('Goal', { type: 'goal', projectId: a });
    const one = await block('One', goal, a);
    await expect(storage.updateTask(goal.id, { projectId: b })).rejects.toMatchObject({
      code: '23514',
    });
    await expect(storage.updateTask(one.id, { projectId: b })).rejects.toMatchObject({
      code: '23514',
    });
    expect(await projectsOf(goal, one)).toEqual([a, a]);
  });

  it('gathers blocks from several projects, archived and binned ones too', async () => {
    const goal = await make('Goal', { type: 'goal', projectId: null });
    const inA = await block('In A', goal, a);
    const inB = await block('In B', goal, b);
    const none = await block('None', goal, null);
    const done = await block('Archived', goal, a);
    const binned = await block('Binned', goal, c);
    await storage.archiveTask(done.id);
    await storage.binTask(binned.id);

    const conflict = await storage.getGoalMoveConflict({ goalIds: [goal.id], projectId: b });
    expect(conflict?.blocks).toEqual([
      { id: inA.id, title: 'In A', projectId: a, archived: false, binned: false },
      { id: none.id, title: 'None', projectId: null, archived: false, binned: false },
      { id: done.id, title: 'Archived', projectId: a, archived: true, binned: false },
      { id: binned.id, title: 'Binned', projectId: c, archived: false, binned: true },
    ]);

    const saved = await storage.updateTask(
      goal.id,
      { title: 'Renamed', projectId: b },
      { moveBlocks: true },
    );
    expect(saved).toMatchObject({ title: 'Renamed', projectId: b });
    expect(await projectsOf(inA, inB, none, done, binned)).toEqual([b, b, b, b, b]);
    expect(await storage.getGoalMoveConflict({ goalIds: [goal.id], projectId: b })).toBeNull();
  });

  it('keeps the links between blocks and drops only those to tasks left behind', async () => {
    const goal = await make('Goal', { type: 'goal', projectId: a });
    const first = await block('First', goal, a);
    const second = await block('Second', goal, a);
    const outsider = await make('Outsider', { projectId: a });
    await link(first, second);
    await link(outsider, first);

    const conflict = await storage.getGoalMoveConflict({ goalIds: [goal.id], projectId: b });
    expect(conflict?.droppedLinks).toEqual([
      {
        predecessor: { id: outsider.id, title: 'Outsider' },
        successor: { id: first.id, title: 'First' },
      },
    ]);

    await storage.updateTask(goal.id, { projectId: b }, { moveBlocks: true });
    expect(await projectsOf(goal, first, second, outsider)).toEqual([b, b, b, a]);
    expect(await predecessorsOf(second)).toEqual([first.id]);
    expect(await predecessorsOf(first)).toEqual([]);
  });

  it('puts everything back when the rest of the save fails', async () => {
    const goal = await make('Goal', { type: 'goal', projectId: a });
    const first = await block('First', goal, a);
    const second = await block('Second', goal, a);
    await link(first, second);
    await expect(
      storage.updateTask(goal.id, { projectId: b, stageId: -1 }, { moveBlocks: true }),
    ).rejects.toThrow();
    expect(await projectsOf(goal, first, second)).toEqual([a, a, a]);
    expect(await predecessorsOf(second)).toEqual([first.id]);
  });

  it('moves several goals, linked to each other, in one bulk edit', async () => {
    const g1 = await make('G1', { type: 'goal', projectId: a });
    const g2 = await make('G2', { type: 'goal', projectId: a });
    const b1 = await block('B1', g1, a);
    const b2 = await block('B2', g2, a);
    await link(b1, b2);
    const updated = await storage.bulkUpdateTasks(
      [g1, g2, b1].map((t) => ({ id: t.id, updates: { projectId: b } })),
      { goalIds: [g1.id, g2.id], projectId: b },
    );
    expect(updated).toBe(3);
    expect(await projectsOf(g1, g2, b1, b2)).toEqual([b, b, b, b]);
    expect(await predecessorsOf(b2)).toEqual([b1.id]);
  });

  it('keeps a link to a task outside the goal that the same bulk edit moves', async () => {
    const goal = await make('Goal', { type: 'goal', projectId: a });
    const one = await block('One', goal, a);
    const picked = await make('Picked too', { projectId: a });
    await link(picked, one);
    const move = { goalIds: [goal.id], projectId: b, alsoMoving: [picked.id] };

    const conflict = await storage.getGoalMoveConflict(move);
    expect(conflict?.blocks.map((t) => t.id)).toEqual([one.id]);
    expect(conflict?.droppedLinks).toEqual([]);

    await storage.bulkUpdateTasks(
      [goal, picked].map((t) => ({ id: t.id, updates: { projectId: b } })),
      move,
    );
    expect(await projectsOf(goal, one, picked)).toEqual([b, b, b]);
    expect(await predecessorsOf(one)).toEqual([picked.id]);
  });
});
