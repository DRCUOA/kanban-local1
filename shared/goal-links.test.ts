import { describe, expect, it } from 'vitest';
import { GOAL_LINK, allowedLinks, linkProblem } from './goal-links';

const goal = { id: 1, projectId: 3 };
const noProjectGoal = { id: 1, projectId: null };
const task = (over = {}) => ({ id: 2, type: null, goalTaskId: null, projectId: 3, ...over });

describe('goal links (GA-15)', () => {
  it('allows every link to a plain task in the same project', () => {
    expect(allowedLinks(task(), goal)).toEqual(['adopt', 'wait-for', 'note']);
  });

  it('allows adopting a block of another goal, but not one of this goal', () => {
    const block = { type: 'building-block' };
    expect(linkProblem(GOAL_LINK.ADOPT, task({ ...block, goalTaskId: 9 }), goal)).toBeNull();
    expect(linkProblem(GOAL_LINK.ADOPT, task({ ...block, goalTaskId: 1 }), goal)).toMatch(
      /already a building-block of this goal/,
    );
  });

  it('only notes another goal', () => {
    expect(allowedLinks(task({ type: 'goal' }), goal)).toEqual(['note']);
  });

  it('only notes a task with no project when the goal has one', () => {
    expect(allowedLinks(task({ projectId: null }), goal)).toEqual(['note']);
    expect(linkProblem(GOAL_LINK.ADOPT, task({ projectId: null }), goal)).toMatch(/no project/);
  });

  it('lets a goal with no project adopt from any project but wait only for its own kind', () => {
    expect(allowedLinks(task(), noProjectGoal)).toEqual(['adopt', 'note']);
    expect(allowedLinks(task({ projectId: null }), noProjectGoal)).toEqual([
      'adopt',
      'wait-for',
      'note',
    ]);
  });
});
