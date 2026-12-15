import { describe, expect, it } from 'vitest';
import {
  ASSESSMENT_REASON_MAX,
  GOAL_ASSESSMENT_SYSTEM_PROMPT,
  goalAssessmentSchema,
  normaliseGoalAssessment,
} from './goal-assessment';

describe('goal assessment', () => {
  it('gives the model the three agreed criteria (GA-5)', () => {
    expect(GOAL_ASSESSMENT_SYSTEM_PROMPT).toMatch(/more than one distinct unit of work/);
    expect(GOAL_ASSESSMENT_SYSTEM_PROMPT).toMatch(/more than one person or organisation/);
    expect(GOAL_ASSESSMENT_SYSTEM_PROMPT).toMatch(/more than about one week of effort/);
  });

  it('accepts only the two verdicts (GA-4)', () => {
    expect(
      goalAssessmentSchema.safeParse({ verdict: 'goal', reason: 'r', related: [] }).success,
    ).toBe(true);
    expect(
      goalAssessmentSchema.safeParse({ verdict: 'maybe', reason: 'r', related: [] }).success,
    ).toBe(false);
  });

  it('trims the reason, cuts one that runs on, and refuses a verdict without one', () => {
    expect(
      normaliseGoalAssessment({ verdict: 'goal', reason: ' Two trades. ', related: [] }, []).reason,
    ).toBe('Two trades.');
    const long = normaliseGoalAssessment(
      { verdict: 'goal', reason: 'x'.repeat(2000), related: [] },
      [],
    ).reason;
    expect(long).toHaveLength(ASSESSMENT_REASON_MAX);
    expect(() =>
      normaliseGoalAssessment({ verdict: 'goal', reason: '  ', related: [] }, []),
    ).toThrow(/no reason/);
  });

  it('keeps related work only for tasks the AI was shown, once each, duplicates first (GA-16)', () => {
    const item = (taskId: number, duplicate: boolean) => ({ taskId, duplicate, reason: ' r ' });
    const { related } = normaliseGoalAssessment(
      {
        verdict: 'goal',
        reason: 'r',
        related: [item(3, false), item(99, true), item(4, true), item(3, true)],
      },
      [3, 4],
    );
    expect(related).toEqual([
      { taskId: 4, duplicate: true, reason: 'r' },
      { taskId: 3, duplicate: false, reason: 'r' },
    ]);
  });
});
