import { markdownToHtml } from './markdown';
import { richTextToPlainText, toRichHtml } from './rich-text';

/** A planner row as the save logic sees it. */
export interface SavableRow {
  key: string;
  /** Keys of other rows, or "#id" of existing tasks. */
  dependsOn: string[];
  /** Set once saved: the new task's id. */
  savedId?: number;
}

/**
 * The rows to save for a request to save `keys` (GA-20): the unsaved ones
 * among them, plus every unsaved row they wait for, directly or through
 * another row, so no dependency is ever dropped. Returned in row order, with
 * the keys that were added to the request.
 */
export function rowsToSave<R extends SavableRow>(
  rows: R[],
  keys: string[],
): { rows: R[]; added: string[] } {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const wanted = new Set<string>();
  const visit = (key: string) => {
    const row = byKey.get(key);
    if (!row || row.savedId !== undefined || wanted.has(key)) return;
    wanted.add(key);
    for (const dep of row.dependsOn) if (!dep.startsWith('#')) visit(dep);
  };
  for (const key of keys) visit(key);
  const asked = new Set(keys);
  return {
    rows: rows.filter((r) => wanted.has(r.key)),
    added: rows.filter((r) => wanted.has(r.key) && !asked.has(r.key)).map((r) => r.key),
  };
}

/**
 * The goal's description after its AI wording is applied (GA-23): the new
 * wording first, then the description it had, kept whole (formatting, links
 * and attached files) under a heading. With no earlier description, or one the
 * same as the new wording, the new wording alone; with no new wording, the
 * description unchanged.
 */
export function goalDescriptionWithWording(wording: string, earlier: string | null): string {
  const next = markdownToHtml(wording.trim());
  const before = toRichHtml(earlier);
  if (wording.trim() === '') return before;
  if (richTextToPlainText(before).trim() === '') return next;
  if (richTextToPlainText(before).trim() === richTextToPlainText(next).trim()) return before;
  return `${next}<hr><p><strong>Earlier description</strong></p>${before}`;
}
