import DOMPurify from 'dompurify';
import { markdownToHtml } from './markdown';
import { parseAttachmentUrl } from '@shared/attachments';

/**
 * Rich-text helpers for task descriptions.
 *
 * Descriptions are stored as sanitized HTML produced by the TipTap editor.
 * Legacy tasks (and imported data) may still hold plain text, so every
 * consumer goes through these helpers to convert/sanitize consistently.
 * Plain text is read as Markdown, so descriptions written elsewhere show up
 * formatted rather than as raw `**` and `-` markers.
 */

const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'a',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'blockquote',
  'code',
  'pre',
  'hr',
  'span',
  // Markdown `~~strike~~` renders as <del>; TipTap reads it back as <s>.
  'del',
  'strike',
];

const ALLOWED_ATTR = [
  'href',
  'target',
  'rel',
  'data-file-chip',
  'data-file-name',
  'data-file-type',
  'class',
];

/** A file chip may only point at an attachment this server holds. */
function isSafeChipHref(href: string): boolean {
  return parseAttachmentUrl(href) !== null;
}

function isSafeLinkHref(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href.trim());
}

let hooksInstalled = false;

function installHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A') return;
    const href = node.getAttribute('href') ?? '';
    if (node.hasAttribute('data-file-chip')) {
      // File chips: only this server's attachment urls survive.
      if (!isSafeChipHref(href)) {
        node.removeAttribute('href');
      }
      node.setAttribute('class', 'file-chip');
    } else {
      // Regular links: http(s)/mailto/tel only, always opened safely.
      if (!isSafeLinkHref(href)) {
        node.removeAttribute('href');
      }
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer nofollow');
    }
  });
}

/** Sanitize description HTML for storage or rendering. */
export function sanitizeRichText(html: string): string {
  installHooks();
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ADD_ATTR: ['target'],
    // DOMPurify's default, spelled out: same-origin paths (the attachment
    // urls) pass, `javascript:` and `data:` do not.
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  });
}

/** True when the value contains HTML markup (vs. legacy plain text). */
export function looksLikeRichText(value: string): boolean {
  return /<\/?[a-z][^>]*>/i.test(value);
}

/**
 * Convert legacy plain-text descriptions into editor-compatible HTML, reading
 * any Markdown they contain. Prose without Markdown syntax comes out as the
 * same paragraphs and line breaks it always did.
 */
export function plainTextToRichHtml(text: string): string {
  if (!text) return '';
  return markdownToHtml(text);
}

/** Normalize any stored description (HTML or plain text) to sanitized HTML. */
export function toRichHtml(value: string | null | undefined): string {
  if (!value) return '';
  return sanitizeRichText(looksLikeRichText(value) ? value : plainTextToRichHtml(value));
}

/**
 * Flatten a description to plain text for previews, tooltips and search.
 * File chips become "[name]"; block boundaries become line breaks.
 */
export function richTextToPlainText(value: string | null | undefined): string {
  if (!value) return '';
  // Plain text goes through Markdown first so text previews and search see the
  // rendered words, not the `**` and `-` around them.
  const html = looksLikeRichText(value) ? value : markdownToHtml(value);
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|pre)>/gi, '\n');
  const div = document.createElement('div');
  div.innerHTML = sanitizeRichText(withBreaks);
  div.querySelectorAll('a[data-file-chip]').forEach((chip) => {
    chip.textContent = `[${chip.getAttribute('data-file-name') ?? 'attachment'}]`;
  });
  return (div.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

/** True when a description has no visible content. */
export function isRichTextEmpty(value: string | null | undefined): boolean {
  if (!value) return true;
  if (!looksLikeRichText(value)) return value.trim().length === 0;
  if (/<a[^>]*data-file-chip/i.test(value)) return false;
  return richTextToPlainText(value).length === 0;
}

/**
 * Attachment links are same-origin paths; outside the app (an email, a
 * clipboard paste) they need the host in front. An empty `origin` leaves
 * the HTML unchanged.
 */
export function absolutizeAttachmentLinks(html: string, origin: string): string {
  if (!origin) return html;
  const base = origin.replace(/\/$/, '');
  return html.replace(/href="(\/api\/attachments\/\d+)"/g, (_match, path: string) => {
    return `href="${base}${path}"`;
  });
}

const HEADING_MARKS: Partial<Record<string, string>> = { H1: '#', H2: '##', H3: '###' };

/** Puts a Markdown mark round text, outside any spaces at its ends, where it would not parse. */
function markInline(text: string, mark: string): string {
  const core = text.trim();
  if (core === '') return text;
  const start = text.indexOf(core);
  return `${text.slice(0, start)}${mark}${core}${mark}${text.slice(start + core.length)}`;
}

function inlineMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
  if (!(node instanceof Element)) return '';
  const inner = () => Array.from(node.childNodes).map(inlineMarkdown).join('');
  switch (node.tagName) {
    case 'BR':
      return '\n';
    case 'STRONG':
    case 'B':
      return markInline(inner(), '**');
    case 'EM':
    case 'I':
      return markInline(inner(), '*');
    case 'S':
    case 'DEL':
    case 'STRIKE':
      return markInline(inner(), '~~');
    case 'CODE':
      return markInline(node.textContent ?? '', '`');
    case 'A': {
      const label = node.getAttribute('data-file-name') ?? inner().trim();
      const href = node.getAttribute('href');
      if (!href || href === label) return label;
      return `[${label}](${href})`;
    }
    default:
      return inner();
  }
}

function listMarkdown(list: Element): string {
  const ordered = list.tagName === 'OL';
  return Array.from(list.children)
    .map((item, i) => {
      const marker = ordered ? `${i + 1}. ` : '- ';
      const body = blocksMarkdown(item).join('\n');
      return marker + body.replace(/\n/g, `\n${' '.repeat(marker.length)}`);
    })
    .join('\n');
}

function blocksMarkdown(parent: Element): string[] {
  const blocks: string[] = [];
  let run = '';
  // Text sitting directly in a list item or quote, outside any paragraph.
  const endRun = () => {
    if (run.trim()) blocks.push(run.trim());
    run = '';
  };
  for (const node of Array.from(parent.childNodes)) {
    const tag = node instanceof Element ? node.tagName : '';
    const heading = HEADING_MARKS[tag];
    if (!(node instanceof Element) || !(heading ?? /^(P|UL|OL|BLOCKQUOTE|PRE|HR)$/.test(tag))) {
      run += inlineMarkdown(node);
      continue;
    }
    endRun();
    if (heading) blocks.push(`${heading} ${inlineMarkdown(node).trim()}`);
    else if (tag === 'UL' || tag === 'OL') blocks.push(listMarkdown(node));
    else if (tag === 'HR') blocks.push('---');
    else if (tag === 'PRE') {
      blocks.push(`\`\`\`\n${(node.textContent ?? '').replace(/\n$/, '')}\n\`\`\``);
    } else if (tag === 'BLOCKQUOTE') {
      blocks.push(blocksMarkdown(node).join('\n\n').replace(/^/gm, '> '));
    } else blocks.push(inlineMarkdown(node).trim());
  }
  endRun();
  return blocks.filter((block) => block !== '');
}

/**
 * A description as Markdown, for a reader that takes plain text but needs the
 * structure: lists, code and where links go, which `richTextToPlainText` drops.
 * File chips become links, with `origin` in front. Plain-text descriptions are
 * already Markdown or prose and come back as written.
 */
export function richTextToMarkdown(value: string | null | undefined, origin = ''): string {
  if (!value) return '';
  if (!looksLikeRichText(value)) return value.trim();
  const div = document.createElement('div');
  div.innerHTML = absolutizeAttachmentLinks(sanitizeRichText(value), origin);
  return blocksMarkdown(div).join('\n\n');
}
