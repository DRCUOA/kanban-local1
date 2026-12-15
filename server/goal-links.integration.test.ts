/**
 * Integration test: saving a goal plan that uses work already on the board
 * (adopt, move, wait for), against the real tables and triggers.
 *
 * Requires a live PostgreSQL connection (DATABASE_URL).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { projects, stages, taskDependencies, tasks, type Task } from '@shared/schema';
import { db } from './db';
import { DatabaseStorage } from './storage';

describe('applyGoalPlan with existing work', () => {
  const storage = new DatabaseStorage();
  let stageId: number;
  let projectIds: number[];
  let goal: Task;

  const make = (title: string, over = {}) =>
    storage.createTask({ title, stageId, projectId: projectIds[0], ...over });
  const read = async (id: number) => (await db.select().from(tasks).where(eq(tasks.id, id)))[0];
  const inGoal = async () =>
    (await db.select().from(tasks).where(eq(tasks.goalTaskId, goal.id))).map((t) => t.title);
  const block = (key: string, dependsOn: string[] = []) => ({
    key,
    title: `New ${key}`,
    description: '',
    effort: 1,
    dependsOn,
  });

  beforeEach(async () => {
    const [stage] = await db.insert(stages).values({ name: 'Links-Test', order: 0 }).returning();
    if (!stage) throw new Error('no stage');
    stageId = stage.id;
    const made = await db
      .insert(projects)
      .values([{ name: `links-a-${Date.now()}` }, { name: `links-b-${Date.now()}` }])
      .returning();
    projectIds = made.map((p) => p.id);
    goal = await make('Goal', { type: 'goal' });
  });

  afterEach(async () => {
    // New blocks go to the first backlog column, so clear by project too.
    const mine = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(inArray(tasks.projectId, projectIds));
    const ids = mine.map((t) => t.id);
    if (ids.length > 0) {
      await db.update(tasks).set({ goalTaskId: null }).where(inArray(tasks.id, ids));
      await db.delete(tasks).where(inArray(tasks.id, ids));
    }
    await db.delete(tasks).where(eq(tasks.stageId, stageId));
    await db.delete(stages).where(eq(stages.id, stageId));
    await db.delete(projects).where(inArray(projects.id, projectIds));
  });

  it('adopts a task and lets a new block wait for it and for other open work', async () => {
    const consent = await make('Consent');
    const survey = await make('Survey');
    const { created, adopted } = await storage.applyGoalPlan(goal.id, {
      subtasks: [block('S1', [`#${consent.id}`, `#${survey.id}`])],
      adopt: [{ taskId: consent.id, fromGoalId: null }],
    });
    expect(adopted).toEqual([consent.id]);
    expect(await read(consent.id)).toMatchObject({
      type: 'building-block',
      goalTaskId: goal.id,
      title: 'Consent',
      stageId,
    });
    expect((await read(survey.id))?.goalTaskId).toBeNull();
    const edges = await db
      .select()
      .from(taskDependencies)
      .where(eq(taskDependencies.successorId, created.S1 ?? 0));
    expect(edges.map((e) => e.predecessorId).sort((a, b) => a - b)).toEqual(
      [consent.id, survey.id].sort((a, b) => a - b),
    );
  });

  it('moves a block out of another goal only when that move was agreed (GA-15a)', async () => {
    const other = await make('Other goal', { type: 'goal' });
    const frame = await make('Frame', { type: 'building-block', goalTaskId: other.id });
    await expect(
      storage.applyGoalPlan(goal.id, {
        subtasks: [],
        adopt: [{ taskId: frame.id, fromGoalId: null }],
      }),
    ).rejects.toThrow(/belongs to a different goal/);
    expect((await read(frame.id))?.goalTaskId).toBe(other.id);

    await storage.applyGoalPlan(goal.id, {
      subtasks: [],
      adopt: [{ taskId: frame.id, fromGoalId: other.id }],
    });
    expect((await read(frame.id))?.goalTaskId).toBe(goal.id);
  });

  it('stores nothing at all when one link is refused (GA-19)', async () => {
    const fine = await make('Fine');
    const elsewhere = await make('Elsewhere', { projectId: projectIds[1] });
    await expect(
      storage.applyGoalPlan(goal.id, {
        goal: { title: 'Renamed', description: 'x' },
        subtasks: [block('S1'), block('S2', [`#${elsewhere.id}`])],
        adopt: [{ taskId: fine.id, fromGoalId: null }],
      }),
    ).rejects.toThrow(/cannot wait for .* different project/);
    expect(await inGoal()).toEqual([]);
    expect((await read(goal.id))?.title).toBe('Goal');
    expect((await read(fine.id))?.type).toBeNull();
  });

  it('refuses another goal, another project and a binned task with words (GA-15)', async () => {
    const otherGoal = await make('Other goal', { type: 'goal' });
    const elsewhere = await make('Elsewhere', { projectId: projectIds[1] });
    const binned = await make('Binned');
    await db.update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, binned.id));
    const adopt = (taskId: number) =>
      storage.applyGoalPlan(goal.id, { subtasks: [], adopt: [{ taskId, fromGoalId: null }] });
    await expect(adopt(otherGoal.id)).rejects.toThrow(/it is a goal/);
    await expect(adopt(elsewhere.id)).rejects.toThrow(/different project/);
    await expect(adopt(binned.id)).rejects.toThrow(/no longer on the board/);
  });
});
