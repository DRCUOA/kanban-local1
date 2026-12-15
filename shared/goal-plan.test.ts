import { describe, expect, it } from 'vitest';
import { GOAL_LINK } from './goal-links';
import {
  GOAL_PLAN_MAX_SUBTASKS,
  buildGoalPlanInstructions,
  cleanContact,
  contactsToMarkdown,
  CURATED_OPENAI_MODELS,
  DEFAULT_GOAL_PLAN_MODEL,
  isPlanningModel,
  GOAL_PLAN_SYSTEM_PROMPT,
  applyGoalPlanSchema,
  buildGoalPlanUserPrompt,
  descriptionToPlainText,
  normaliseGoalPlan,
  formatSse,
  parseSse,
  noteToMarkdown,
  type GoalPlanReply,
} from './goal-plan';

const sub = (key: string, dependsOn: string[] = [], over = {}) => ({
  key,
  title: `Do ${key}`,
  description: 'd',
  effort: 2,
  dependsOn,
  contacts: [],
  ...over,
});
const plan = (subtasks: GoalPlanReply['subtasks']): GoalPlanReply => ({
  goal: { title: '  Build a shed  ', description: ' Done when it stands. ' },
  subtasks,
  links: [],
});

const shown = (blocks: number[] = [], open: number[] = []) => ({
  existingBlocks: blocks.map((id) => ({ id, title: `Block ${id}`, done: false, dependsOn: [] })),
  openWork: open.map((id) => ({ id })),
});

describe('system prompt', () => {
  it('keeps the brief and states the output contract', () => {
    expect(GOAL_PLAN_SYSTEM_PROMPT).toMatch(/^Act as an expert project planner/);
    expect(GOAL_PLAN_SYSTEM_PROMPT).toContain('exactly 1 layer deep');
    expect(GOAL_PLAN_SYSTEM_PROMPT).toContain('Diminishing Returns');
    expect(GOAL_PLAN_SYSTEM_PROMPT).toContain('"dependsOn"');
  });
});

describe('buildGoalPlanUserPrompt', () => {
  it('includes the task, its metadata and existing blocks', () => {
    const text = buildGoalPlanUserPrompt({
      id: 9,
      title: 'Build a shed',
      description: 'At the garden',
      priority: 'high',
      dueDate: '2026-11-18',
      stage: 'Backlog',
      project: 'Everyday',
      owner: 'Rich',
      effort: 5,
      today: '2026-10-16',
      existingBlocks: [{ id: 12, title: 'Measure', done: true, dependsOn: [11] }],
      openWork: [
        {
          id: 20,
          title: 'Get consent',
          type: 'building-block',
          goal: { id: 3, title: 'Tidy up' },
          project: 'Everyday',
          stage: 'Doing',
          allowed: [GOAL_LINK.ADOPT, GOAL_LINK.NOTE],
        },
      ],
      partOf: null,
    });
    expect(text).toContain(
      '- #20 Get consent (building-block; in goal #3 Tidy up; project Everyday; Doing; can: adopt, note)',
    );
    expect(text).toContain('Task ID: 9');
    expect(text).toContain('Context: At the garden');
    expect(text).toContain('Due date: 2026-11-18');
    expect(text).toContain('- #12 Measure (done), waits for #11');
  });
});

describe('normaliseGoalPlan', () => {
  it('trims, clamps effort, strips numbering and keeps only backward or existing deps', () => {
    const out = normaliseGoalPlan(
      plan([
        sub('S1', ['S2', '#5', '#99'], { title: '1. Measure ', effort: 9 }),
        sub('S2', ['S1', 'S3'], { effort: 0 }),
        sub('S3', ['S2', 'S3']),
      ]),
      shown([5]),
    );
    expect(out.goal.title).toBe('Build a shed');
    expect(out.subtasks[0]).toMatchObject({ title: 'Measure', effort: 5, dependsOn: ['#5'] });
    expect(out.subtasks[1]).toMatchObject({ effort: 1, dependsOn: ['S1'] });
    expect(out.subtasks[2]?.dependsOn).toEqual(['S2']);
  });
  it('makes duplicate keys unique and drops empty titles', () => {
    const out = normaliseGoalPlan(
      plan([sub('A'), sub('A'), sub('B', [], { title: ' ' })]),
      shown(),
    );
    expect(out.subtasks.map((s) => s.key)).toEqual(['A', 'S2']);
  });
});

describe('normaliseGoalPlan: few blocks and existing work', () => {
  const link = (taskId: number, kind: GoalPlanReply['links'][number]['kind'], block?: string) => ({
    taskId,
    kind,
    block: block ?? null,
    reason: ' r ',
  });

  it('accepts a plan with no new blocks (GA-8)', () => {
    expect(normaliseGoalPlan(plan([]), shown()).subtasks).toEqual([]);
  });

  it('keeps the maximum and says how many it left out (GA-10)', () => {
    const many = Array.from({ length: GOAL_PLAN_MAX_SUBTASKS + 2 }, (_, i) => sub(`S${i + 1}`));
    const out = normaliseGoalPlan(plan(many), shown());
    expect(out.subtasks).toHaveLength(7);
    expect(out.leftOut).toBe(2);
  });

  it('drops a repeat of an existing block and points what waited for it at the block (GA-12)', () => {
    const out = normaliseGoalPlan(
      plan([sub('S1', [], { title: '1. block  5' }), sub('S2', ['S1'])]),
      shown([5]),
    );
    expect(out.subtasks.map((s) => s.key)).toEqual(['S2']);
    expect(out.subtasks[0]?.dependsOn).toEqual(['#5']);
    expect(out.leftOut).toBe(0);
  });

  it('keeps links only to work the AI was shown and blocks it returned, once each', () => {
    const out = normaliseGoalPlan(
      {
        ...plan([sub('S1')]),
        links: [
          link(20, GOAL_LINK.ADOPT, 'S1'),
          link(20, GOAL_LINK.ADOPT),
          link(21, GOAL_LINK.WAIT_FOR, 'S1'),
          link(22, GOAL_LINK.NOTE, 'S9'),
          link(99, GOAL_LINK.ADOPT),
        ],
      },
      shown([], [20, 21, 22]),
    );
    expect(out.links).toEqual([
      { taskId: 20, kind: 'adopt', block: null, reason: 'r' },
      { taskId: 21, kind: 'wait-for', block: 'S1', reason: 'r' },
    ]);
  });

  it('turns a dependency on other open work into a link instead of losing it', () => {
    const out = normaliseGoalPlan(plan([sub('S1', ['#20'])]), shown([], [20]));
    expect(out.subtasks[0]?.dependsOn).toEqual([]);
    expect(out.links).toEqual([{ taskId: 20, kind: 'wait-for', block: 'S1', reason: '' }]);
  });

  it('writes a note as a line naming the task', () => {
    expect(noteToMarkdown({ id: 4, title: 'Order timber' }, 'Same supplier.')).toBe(
      '**Related work:** #4 Order timber. Same supplier.',
    );
  });
});

describe('descriptionToPlainText', () => {
  it('flattens rich text to lines', () => {
    expect(descriptionToPlainText('<p>Shed &amp; path</p><ol><li>One</li><li>Two</li></ol>')).toBe(
      'Shed & path\n\n- One\n- Two',
    );
  });
});

describe('applyGoalPlanSchema', () => {
  it('rejects an empty title and out-of-range effort', () => {
    expect(
      applyGoalPlanSchema.safeParse({ subtasks: [sub('S1', [], { title: '' })] }).success,
    ).toBe(false);
    expect(
      applyGoalPlanSchema.safeParse({ subtasks: [sub('S1', [], { effort: 6 })] }).success,
    ).toBe(false);
    expect(applyGoalPlanSchema.safeParse({ subtasks: [sub('S1')] }).success).toBe(true);
    const eight = Array.from({ length: 8 }, (_, i) => sub(`S${i}`));
    expect(applyGoalPlanSchema.safeParse({ subtasks: eight }).success).toBe(false);
  });
});

describe('isPlanningModel', () => {
  it('accepts GPT-5 and later text models only', () => {
    for (const id of [
      'gpt-6.1-sol',
      'gpt-6-luna',
      'gpt-5',
      'gpt-5-mini',
      'gpt-5.4-mini',
      'gpt-7',
    ]) {
      expect(isPlanningModel(id)).toBe(true);
    }
    for (const id of [
      'gpt-4.1',
      'gpt-4o-mini',
      'o4-mini',
      'gpt-5.6-cyber',
      'gpt-5.5-pro',
      'gpt-5-codex',
      'gpt-5-chat-latest',
      'gpt-realtime-2',
      'gpt-image-2.5-flare',
      'gpt-5-2025-08-07',
    ]) {
      expect(isPlanningModel(id)).toBe(false);
    }
  });
  it('every curated model passes, and the default is curated', () => {
    expect(CURATED_OPENAI_MODELS.every((m) => isPlanningModel(m.id))).toBe(true);
    expect(CURATED_OPENAI_MODELS.map((m) => m.id)).toContain(DEFAULT_GOAL_PLAN_MODEL);
  });
});

describe('options', () => {
  it('adds the how and the who-and-where instructions only when ticked', () => {
    const none = buildGoalPlanInstructions({ how: false, whoWhere: false });
    expect(none).not.toContain('HELP ME ON THE HOW');
    expect(none).toContain('Leave "contacts" empty');
    const how = buildGoalPlanInstructions({ how: true, whoWhere: false });
    expect(how).toContain('boil some water to 100°C');
    expect(how).not.toContain('WHO AND WHERE');
    const both = buildGoalPlanInstructions({ how: true, whoWhere: true });
    expect(both).toContain('HELP ME ON THE HOW');
    expect(both).toContain('HELP ME ON THE WHO AND WHERE');
    expect(both).toContain('Never invent or guess a detail');
  });
});

describe('contacts', () => {
  const contact = {
    name: ' Waikato District Council ',
    purpose: 'Building consent',
    phone: '0800 492 452',
    email: ' ',
    website: 'https://www.waikatodistrict.govt.nz/',
    address: null,
    source: 'javascript:alert(1)',
  };
  it('cleans blanks and keeps only real http links', () => {
    expect(cleanContact(contact)).toEqual({
      name: 'Waikato District Council',
      purpose: 'Building consent',
      phone: '0800 492 452',
      email: null,
      website: 'https://www.waikatodistrict.govt.nz/',
      address: null,
      source: null,
    });
  });
  it('writes a Markdown section to save with the task', () => {
    const md = contactsToMarkdown([cleanContact(contact)]);
    expect(md).toContain('**Who and where**');
    expect(md).toContain(
      '- **Waikato District Council**: Building consent. phone 0800 492 452, [website](https://www.waikatodistrict.govt.nz/)',
    );
    expect(contactsToMarkdown([])).toBe('');
  });
});

describe('formatSse / parseSse (GA-27)', () => {
  const result = {
    event: 'result' as const,
    data: {
      goal: { title: 'T', description: 'line one\nline two' },
      subtasks: [],
      links: [],
      leftOut: 0,
    },
  };

  it('round-trips events, keeping an incomplete tail for the next chunk', () => {
    const text = formatSse({ event: 'progress', data: { elapsedMs: 0 } }) + formatSse(result);
    const cut = text.length - 5;
    const first = parseSse(text.slice(0, cut));
    expect(first.events).toEqual([{ event: 'progress', data: { elapsedMs: 0 } }]);
    const second = parseSse(first.rest + text.slice(cut));
    expect(second.events).toEqual([result]);
    expect(second.rest).toBe('');
  });

  it('skips comments and events it does not know', () => {
    const text = ': keep-alive\n\nevent: other\ndata: {}\n\n' + formatSse(result);
    expect(parseSse(text).events).toEqual([result]);
  });

  it('reads CRLF framing', () => {
    const text = formatSse(result).replace(/\n/g, '\r\n');
    expect(parseSse(text).events).toEqual([result]);
  });
});
