// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatSse, type GoalPlanSuggestion } from '@shared/goal-plan';
import { streamGoalPlan } from './goal-plan-stream';

const plan: GoalPlanSuggestion = {
  goal: { title: 'T', description: 'D' },
  subtasks: [],
  links: [],
  leftOut: 0,
};

/** A streamed 200 whose body arrives in the given pieces. */
function streamed(pieces: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(encoder.encode(piece));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('streamGoalPlan (GA-27)', () => {
  it('reports progress and returns the plan, even when events are split across chunks', async () => {
    const text =
      formatSse({ event: 'progress', data: { elapsedMs: 0 } }) +
      formatSse({ event: 'progress', data: { elapsedMs: 10_000 } }) +
      formatSse({ event: 'result', data: plan });
    const fetchMock = vi.fn().mockResolvedValue(streamed([text.slice(0, 30), text.slice(30)]));
    vi.stubGlobal('fetch', fetchMock);
    const onProgress = vi.fn();
    await expect(streamGoalPlan(5, { how: false, whoWhere: true }, onProgress)).resolves.toEqual(
      plan,
    );
    expect(onProgress.mock.calls).toEqual([[0], [10_000]]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/tasks/5/goal-plan');
    expect(init.body).toBe(JSON.stringify({ how: false, whoWhere: true }));
  });

  it('throws the server message from an error event', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          streamed([
            formatSse({ event: 'error', data: { error: 'The AI request failed: x', status: 503 } }),
          ]),
        ),
    );
    await expect(streamGoalPlan(5, { how: false, whoWhere: false }, vi.fn())).rejects.toThrow(
      'The AI request failed: x',
    );
  });

  it('says the connection closed when the stream ends with no plan', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(streamed([formatSse({ event: 'progress', data: { elapsedMs: 0 } })])),
    );
    await expect(streamGoalPlan(5, { how: false, whoWhere: false }, vi.fn())).rejects.toThrow(
      /connection closed before the plan arrived/,
    );
  });

  it('throws the JSON message of a 400 the user can fix, as other requests do', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'No OpenAI API key is set.', status: 400 }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    await expect(streamGoalPlan(5, { how: false, whoWhere: false }, vi.fn())).rejects.toThrow(
      'No OpenAI API key is set.',
    );
  });
});
