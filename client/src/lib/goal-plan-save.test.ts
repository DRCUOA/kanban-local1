// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { goalDescriptionWithWording, rowsToSave } from './goal-plan-save';

const row = (key: string, dependsOn: string[] = [], savedId?: number) => ({
  key,
  dependsOn,
  savedId,
});

describe('rowsToSave (GA-20)', () => {
  it('adds the unsaved rows a chosen row waits for, directly or through another row', () => {
    const rows = [row('S1'), row('S2', ['S1']), row('S3', ['S2']), row('S4')];
    const { rows: chosen, added } = rowsToSave(rows, ['S3']);
    expect(chosen.map((r) => r.key)).toEqual(['S1', 'S2', 'S3']);
    expect(added).toEqual(['S1', 'S2']);
  });

  it('leaves out rows already saved and links to existing tasks', () => {
    const rows = [row('S1', [], 41), row('S2', ['S1', '#7'])];
    const { rows: chosen, added } = rowsToSave(rows, ['S2']);
    expect(chosen.map((r) => r.key)).toEqual(['S2']);
    expect(added).toEqual([]);
  });

  it('skips a saved row asked for again and an unknown key', () => {
    const rows = [row('S1', [], 41), row('S2')];
    expect(rowsToSave(rows, ['S1', 'S9']).rows).toEqual([]);
  });

  it('keeps row order and does not report a row that was asked for as added', () => {
    const rows = [row('S1'), row('S2', ['S1']), row('S3', ['S1'])];
    const { rows: chosen, added } = rowsToSave(rows, ['S3', 'S2']);
    expect(chosen.map((r) => r.key)).toEqual(['S1', 'S2', 'S3']);
    expect(added).toEqual(['S1']);
  });
});

describe('goalDescriptionWithWording (GA-23)', () => {
  it('puts the new wording first and keeps the earlier description whole below it', () => {
    const earlier = '<p>My <strong>notes</strong> <a href="https://example.com">link</a></p>';
    const html = goalDescriptionWithWording('A shed that stands.', earlier);
    expect(html.indexOf('A shed that stands.')).toBeLessThan(html.indexOf('Earlier description'));
    expect(html).toContain('<strong>notes</strong>');
    expect(html).toContain('href="https://example.com"');
  });

  it('reads an earlier plain-text description as Markdown', () => {
    const html = goalDescriptionWithWording('New.', 'Old **bold** text');
    expect(html).toContain('<strong>bold</strong>');
  });

  it('uses the new wording alone when there was no description', () => {
    expect(goalDescriptionWithWording('New.', null)).not.toContain('Earlier description');
    expect(goalDescriptionWithWording('New.', '<p></p>')).not.toContain('Earlier description');
  });

  it('does not repeat a description that already says the same', () => {
    const html = goalDescriptionWithWording('Same words.', '<p>Same words.</p>');
    expect(html).not.toContain('Earlier description');
  });

  it('keeps the description when there is no new wording', () => {
    expect(goalDescriptionWithWording('  ', '<p>Keep me</p>')).toBe('<p>Keep me</p>');
  });
});
