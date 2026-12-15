import { EventEmitter } from 'events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { parseSse, type GoalPlanSuggestion } from '@shared/goal-plan';
import { sendGoalPlanStream } from './goal-plan-stream';

/** Just enough of an Express response to watch what is written, and when. */
class FakeResponse extends EventEmitter {
  statusCode = 0;
  headers: Record<string, string> = {};
  chunks: string[] = [];
  flushed = false;
  writableFinished = false;
  status(code: number) {
    this.statusCode = code;
    return this;
  }
  setHeader(name: string, value: string) {
    this.headers[name.toLowerCase()] = value;
  }
  flushHeaders() {
    this.flushed = true;
  }
  write(chunk: string) {
    this.chunks.push(chunk);
    return true;
  }
  end() {
    this.writableFinished = true;
    this.emit('close');
  }
  events() {
    return parseSse(this.chunks.join('')).events;
  }
}

const plan: GoalPlanSuggestion = {
  goal: { title: 'T', description: 'D' },
  subtasks: [],
  links: [],
  leftOut: 0,
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('sendGoalPlanStream (GA-27)', () => {
  it('sends headers at once, progress every heartbeat while the AI works, then the plan', async () => {
    let finish: (p: GoalPlanSuggestion) => void = () => undefined;
    const res = new FakeResponse();
    const done = sendGoalPlanStream(
      res as unknown as Response,
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      { goalId: 1, heartbeatMs: 10_000 },
    );
    expect(res.statusCode).toBe(200);
    expect(res.flushed).toBe(true);
    expect(res.headers['content-type']).toMatch(/^text\/event-stream/);
    expect(res.events()).toEqual([{ event: 'progress', data: { elapsedMs: 0 } }]);

    // 125 s of work: never more than one heartbeat apart, far inside 100 s.
    await vi.advanceTimersByTimeAsync(125_000);
    const progress = res.events().filter((e) => e.event === 'progress');
    expect(progress).toHaveLength(13);
    expect(progress.at(-1)).toEqual({ event: 'progress', data: { elapsedMs: 120_000 } });

    finish(plan);
    await done;
    expect(res.events().at(-1)).toEqual({ event: 'result', data: plan });
    expect(res.writableFinished).toBe(true);

    // No heartbeat after the end.
    const count = res.chunks.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(res.chunks).toHaveLength(count);
  });

  it('ends with an error event when the AI call fails', async () => {
    const res = new FakeResponse();
    await sendGoalPlanStream(
      res as unknown as Response,
      () => Promise.reject(new Error('quota exceeded')),
      { goalId: 1 },
    );
    expect(res.events().at(-1)).toEqual({
      event: 'error',
      data: { error: 'The AI request failed: quota exceeded', status: 503 },
    });
    expect(res.writableFinished).toBe(true);
  });

  it('aborts the AI call when the browser goes away, and writes nothing more', async () => {
    const res = new FakeResponse();
    let seen: AbortSignal | undefined;
    const done = sendGoalPlanStream(
      res as unknown as Response,
      (signal) =>
        new Promise((_, reject) => {
          seen = signal;
          signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
      { goalId: 1 },
    );
    const before = res.chunks.length;
    res.emit('close');
    await done;
    expect(seen?.aborted).toBe(true);
    expect(res.chunks).toHaveLength(before);
  });
});
