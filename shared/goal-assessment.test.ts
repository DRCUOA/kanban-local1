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
    expect(goalAssessmentSchema.safeParse({ verdict: 'goal', reason: 'r' }).success).toBe(true);
    expect(goalAssessmentSchema.safeParse({ verdict: 'maybe', reason: 'r' }).success).toBe(false);
  });

  it('trims the reason, cuts one that runs on, and refuses a verdict without one', () => {
    expect(normaliseGoalAssessment({ verdict: 'goal', reason: ' Two trades. ' }).reason).toBe(
      'Two trades.',
    );
    const long = normaliseGoalAssessment({ verdict: 'goal', reason: 'x'.repeat(2000) }).reason;
    expect(long).toHaveLength(ASSESSMENT_REASON_MAX);
    expect(() => normaliseGoalAssessment({ verdict: 'goal', reason: '  ' })).toThrow(/no reason/);
  });
});
