import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@shared/logger';

const mocks = vi.hoisted(() => ({
  parse: vi.fn(),
  client: vi.fn(),
  getTaskById: vi.fn(),
  getAiConfig: vi.fn(),
  getTasks: vi.fn(),
}));
vi.mock('openai', () => ({
  default: class {
    responses = { parse: mocks.parse };
    constructor(options: unknown) {
      mocks.client(options);
    }
  },
}));
vi.mock('./storage', () => ({
  storage: {
    getTaskById: mocks.getTaskById,
    getStages: () =>
      Promise.resolve([
        { id: 1, name: 'Backlog', kind: 'backlog' },
        { id: 2, name: 'Done', kind: 'done' },
      ]),
    getTasks: mocks.getTasks,
    getTaskDependencies: () => Promise.resolve([]),
    getOwners: () => Promise.resolve([]),
    getProjectById: () => Promise.resolve(undefined),
  },
}));
vi.mock('./settings', () => ({ getAiConfig: mocks.getAiConfig }));

import { assessTask } from './goal-assess';

const task = { id: 7, title: 'Secret shed', description: '<p>Hire a digger</p>', stageId: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getTasks.mockResolvedValue([]);
  mocks.getAiConfig.mockResolvedValue({ apiKey: 'test-key', model: 'gpt-test' });
  mocks.parse.mockResolvedValue({
    output_parsed: { verdict: 'goal', reason: 'Two trades.', related: [] },
  });
});

describe('assessTask', () => {
  it.each([null, 'building-block', 'goal'])('takes a task of type %s (GA-1)', async (type) => {
    mocks.getTaskById.mockResolvedValue({ ...task, type });
    await expect(assessTask(7)).resolves.toEqual({
      verdict: 'goal',
      reason: 'Two trades.',
      related: [],
    });
    const request = mocks.parse.mock.calls[0]?.[0] as { input: string; model: string };
    expect(request.model).toBe('gpt-test');
    expect(request.input).toContain('Hire a digger');
  });

  it('sends open work from the same project or none, and nothing else (GA-13)', async () => {
    const other = (id: number, title: string, over = {}) => ({
      id,
      title,
      description: 'private words',
      type: null,
      goalTaskId: null,
      projectId: 3,
      stageId: 1,
      ...over,
    });
    mocks.getTaskById.mockResolvedValue({ ...task, type: null, projectId: 3, goalTaskId: null });
    mocks.getTasks.mockResolvedValue([
      other(7, 'Secret shed'),
      other(8, 'Same project'),
      other(9, 'No project', { projectId: null }),
      other(10, 'Another project', { projectId: 4 }),
      other(11, 'Finished', { stageId: 2 }),
    ]);
    await assessTask(7);
    const { input } = mocks.parse.mock.calls[0]?.[0] as { input: string };
    expect(input).toContain('#8 Same project');
    expect(input).toMatch(/#8 .*can: adopt, wait-for, note/);
    expect(input).toMatch(/#9 No project .*can: note\)/);
    expect(input).not.toMatch(/#7 |Another project|Finished|private words/);
  });

  it('ends, retries included, before Cloudflare gives up on a silent answer (GA-27)', async () => {
    mocks.getTaskById.mockResolvedValue({ ...task, type: null });
    await assessTask(7);
    const options = mocks.client.mock.calls[0]?.[0] as { timeout: number; maxRetries: number };
    expect(options.timeout * (options.maxRetries + 1)).toBeLessThan(90_000);
  });

  it('logs neither the task text nor the answer (GA-29)', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    mocks.getTaskById.mockResolvedValue({ ...task, type: null });
    await assessTask(7);
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).toContain('goal assessment');
    expect(logged).not.toMatch(/Secret shed|digger|Two trades/);
    info.mockRestore();
  });

  it('asks for a key before calling the AI', async () => {
    mocks.getTaskById.mockResolvedValue({ ...task, type: null });
    mocks.getAiConfig.mockResolvedValue({ apiKey: null, model: 'gpt-test' });
    await expect(assessTask(7)).rejects.toThrow(/No OpenAI API key is set/);
    expect(mocks.parse).not.toHaveBeenCalled();
  });
});
