export interface NoteWordStats {
  words: number;
  chars: number;
  readingMins: number;
}

export interface FindReplaceResult {
  nextHtml: string;
  matchCount: number;
  replacedCount: number;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function encodeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function computeNoteWordStats(html: string, plainText?: string): NoteWordStats {
  const source =
    typeof plainText === 'string' && plainText.trim()
      ? plainText
      : decodeBasicEntities((html || '').replace(/<[^>]+>/g, ' '));
  const trimmed = source.replace(/\s+/g, ' ').trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = trimmed.length;
  const readingMins = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));
  return { words, chars, readingMins };
}

/**
 * Pure text-node safe Find & Replace across HTML strings.
 * Never mutates HTML tags, attributes, data-* fields, or Mermaid syntax inside `<div class="mermaid">`.
 */
export function findAndReplaceInHtml(
  html: string,
  search: string,
  replacement: string,
  options?: { matchCase?: boolean; replaceAll?: boolean }
): FindReplaceResult {
  if (!search) {
    return { nextHtml: html, matchCount: 0, replacedCount: 0 };
  }

  const flags = options?.matchCase ? 'g' : 'gi';
  const regex = new RegExp(escapeRegExp(search), flags);

  // Split HTML into tags vs text segments cleanly
  const segments = (html || '').split(/(<[^>]+>)/g);
  let totalMatches = 0;
  let totalReplaced = 0;
  let insideSkipBlockDepth = 0;

  const out = segments.map((seg) => {
    if (!seg) return seg;
    if (seg.startsWith('<') && seg.endsWith('>')) {
      if (/^<div[^>]*data-mermaid-src/i.test(seg) || /^<style\b/i.test(seg) || /^<script\b/i.test(seg)) {
        insideSkipBlockDepth += 1;
      } else if (insideSkipBlockDepth > 0 && /^<\/(div|style|script)\b/i.test(seg)) {
        insideSkipBlockDepth = Math.max(0, insideSkipBlockDepth - 1);
      }
      return seg;
    }

    if (insideSkipBlockDepth > 0) return seg;

    const decoded = decodeBasicEntities(seg);
    const matches = decoded.match(regex);
    if (!matches || matches.length === 0) return seg;

    totalMatches += matches.length;

    if (options?.replaceAll) {
      totalReplaced += matches.length;
      const updated = decoded.replace(regex, replacement);
      return encodeHtmlText(updated);
    }

    // Replace first match only across entire document
    if (totalReplaced === 0) {
      const singleRegex = new RegExp(escapeRegExp(search), options?.matchCase ? '' : 'i');
      totalReplaced = 1;
      const updated = decoded.replace(singleRegex, replacement);
      return encodeHtmlText(updated);
    }

    return seg;
  });

  return {
    nextHtml: out.join(''),
    matchCount: totalMatches,
    replacedCount: totalReplaced,
  };
}

export function buildTableHtml(rows: number, cols: number): string {
  const safeRows = Math.min(12, Math.max(1, Math.round(rows)));
  const safeCols = Math.min(8, Math.max(1, Math.round(cols)));

  const headerCells = Array.from({ length: safeCols }, (_, c) => `<th>Header ${c + 1}</th>`).join('');
  const bodyRows = Array.from({ length: Math.max(1, safeRows - 1) }, () => {
    const tds = Array.from({ length: safeCols }, () => '<td>Details</td>').join('');
    return `<tr>${tds}</tr>`;
  }).join('');

  return `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>`;
}

export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  let md = html;

  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, inner) => `# ${inner}\n\n`);
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, inner) => `## ${inner}\n\n`);
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, inner) => `### ${inner}\n\n`);
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const clean = inner.replace(/<[^>]+>/g, '').trim();
    return clean
      .split('\n')
      .map((line: string) => `> ${line.trim()}`)
      .join('\n') + '\n\n';
  });
  md = md.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => `\n\`\`\`\n${inner.replace(/<[^>]+>/g, '').trim()}\n\`\`\`\n\n`);
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${inner}\``);
  md = md.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, inner) => `**${inner}**`);
  md = md.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, inner) => `*${inner}*`);
  md = md.replace(/<(del|s|strike)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, inner) => `~~${inner}~~`);
  md = md.replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => `[${text}](${href})`);
  md = md.replace(/<hr\s*\/?>/gi, '\n---\n\n');
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `- ${inner.trim()}\n`);
  md = md.replace(/<input[^>]*type="checkbox"[^>]*checked[^>]*>/gi, '[x] ');
  md = md.replace(/<input[^>]*type="checkbox"[^>]*>/gi, '[ ] ');
  md = md.replace(/<br\s*\/?>/gi, '\n');
  md = md.replace(/<\/(p|div|tr|ul|ol|details|summary)>/gi, '\n');
  md = md.replace(/<\/(th|td)>/gi, ' | ');
  md = md.replace(/<[^>]+>/g, '');

  return decodeBasicEntities(md)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface AnnotationBoxPreset {
  id: string;
  label: string;
  color: string;
  sampleBody: string;
}

export const ANNOTATION_BOX_PRESETS: AnnotationBoxPreset[] = [
  { id: 'formula', label: 'Formula', color: '#10b981', sampleBody: 'State equation & variables here.' },
  { id: 'trap', label: 'Exam Trap', color: '#f43f5e', sampleBody: 'Watch out for statutory exceptions here.' },
  { id: 'highyield', label: 'High-Yield', color: '#f59e0b', sampleBody: 'Must-know exam rule & threshold.' },
  { id: 'cite', label: 'Cite Doc', color: '#8b5cf6', sampleBody: 'Section / Case Law citation & ratio.' },
  { id: 'code', label: 'Code & Rule', color: '#0ea5e9', sampleBody: 'Structured syntax or sequential rule.' },
  { id: 'quote', label: 'Key Quote', color: '#6366f1', sampleBody: 'Key quoted principle or extract...' },
  { id: 'definition', label: 'Definition', color: '#14b8a6', sampleBody: 'Precise statutory or academic definition.' },
  { id: 'example', label: 'Worked Example', color: '#f97316', sampleBody: 'Step-by-step worked illustration.' },
  { id: 'note', label: 'Note', color: '#475569', sampleBody: 'Add your important study note here.' },
];

function parseColorRgb(css: string): { r: number; g: number; b: number; a: number } {
  const raw = (css || '').trim();
  const hexMatch = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: 1,
      };
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgbMatch = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/i);
  if (rgbMatch) {
    return {
      r: Math.max(0, Math.min(255, Number(rgbMatch[1]))),
      g: Math.max(0, Math.min(255, Number(rgbMatch[2]))),
      b: Math.max(0, Math.min(255, Number(rgbMatch[3]))),
      a: rgbMatch[4] !== undefined ? Math.max(0.05, Math.min(1, Number(rgbMatch[4]))) : 1,
    };
  }
  return { r: 79, g: 70, b: 229, a: 1 };
}

export function buildUniversalAnnotationBoxStyle(color: string): {
  boxStyle: string;
  headerStyle: string;
  safeColor: string;
} {
  const safeColor = (color || '#4f46e5').trim() || '#4f46e5';
  const { r, g, b, a } = parseColorRgb(safeColor);
  const bgAlpha = Math.max(0.04, Math.min(0.24, Math.round(a * 0.1 * 1000) / 1000));
  const borderAlpha = Math.max(0.16, Math.min(0.65, Math.round(a * 0.36 * 1000) / 1000));
  return {
    safeColor,
    boxStyle: `border-color: rgba(${r}, ${g}, ${b}, ${borderAlpha}); border-left-width: 4px; border-left-color: ${safeColor}; background-color: rgba(${r}, ${g}, ${b}, ${bgAlpha});`,
    headerStyle: `color: ${safeColor};`,
  };
}

export function buildUniversalAnnotationBoxHtml(options: {
  title: string;
  color: string;
  bodyHtml?: string;
}): string {
  const cleanTitle = encodeHtmlText((options.title || 'Note').trim() || 'Note');
  const { safeColor, boxStyle, headerStyle } = buildUniversalAnnotationBoxStyle(options.color);
  const safeAttrColor = safeColor.replace(/"/g, '&quot;');
  const safeAttrTitle = cleanTitle.replace(/"/g, '&quot;');
  const inner = options.bodyHtml?.trim()
    ? options.bodyHtml.trim()
    : '<p>Type inside this annotation box...</p>';
  const wrappedBody = /^<(p|ul|ol|pre|blockquote|h[1-3])\b/i.test(inner)
    ? inner
    : `<p>${inner}</p>`;

  return `<div class="callout-block universal-annotation-box" data-callout-title="${safeAttrTitle}" data-callout-color="${safeAttrColor}" style="${boxStyle}"><div class="callout-header" contenteditable="false" style="${headerStyle}">${cleanTitle}</div><div class="callout-body">${wrappedBody}</div></div>`;
}

export function buildToggleColorStyle(color: string): {
  safeColor: string;
  detailsStyle: string;
  summaryStyle: string;
} {
  const safeColor = (color || '').trim();
  if (!safeColor || safeColor === 'default') {
    return { safeColor: '', detailsStyle: '', summaryStyle: '' };
  }
  const { r, g, b, a } = parseColorRgb(safeColor);
  const bgAlpha = Math.max(0.05, Math.min(0.22, Math.round(a * 0.09 * 1000) / 1000));
  const borderAlpha = Math.max(0.22, Math.min(0.7, Math.round(a * 0.45 * 1000) / 1000));
  return {
    safeColor,
    detailsStyle: `border-color: rgba(${r}, ${g}, ${b}, ${borderAlpha}); background-color: rgba(${r}, ${g}, ${b}, ${bgAlpha});`,
    summaryStyle: `color: ${safeColor};`,
  };
}

export const NOTE_FONT_SIZE_MIN = 12;
export const NOTE_FONT_SIZE_MAX = 36;

export function normalizeNoteFontSizePx(val?: 'sm' | 'base' | 'lg' | number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(NOTE_FONT_SIZE_MIN, Math.min(NOTE_FONT_SIZE_MAX, Math.round(val)));
  }
  if (val === 'sm') return 13;
  if (val === 'lg') return 18;
  return 15;
}

export interface ClampedPopoverInput {
  anchorRect: { left: number; top: number; right: number; bottom: number; width?: number; height?: number };
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  margin?: number;
  gap?: number;
}

export interface ClampedPopoverPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function computeClampedPopoverPosition(input: ClampedPopoverInput): ClampedPopoverPosition {
  const margin = input.margin ?? 8;
  const gap = input.gap ?? 6;
  const vw = Math.max(220, Math.round(input.viewportWidth || 1024));
  const vh = Math.max(240, Math.round(input.viewportHeight || 768));

  const maxAvailW = Math.max(180, vw - margin * 2);
  const width = Math.min(Math.round(input.popoverWidth), maxAvailW);
  const maxHeight = Math.max(180, vh - margin * 2);
  const effectiveHeight = Math.min(Math.round(input.popoverHeight), maxHeight);

  const rawLeft = Math.round(input.anchorRect.left);
  const maxLeft = Math.max(margin, vw - width - margin);
  const left = Math.max(margin, Math.min(maxLeft, rawLeft));

  const spaceBelow = vh - input.anchorRect.bottom - gap - margin;
  const spaceAbove = input.anchorRect.top - gap - margin;

  let placement: 'bottom' | 'top' = 'bottom';
  let desiredTop = Math.round(input.anchorRect.bottom + gap);

  if (spaceBelow < effectiveHeight && spaceAbove > spaceBelow) {
    placement = 'top';
    desiredTop = Math.round(input.anchorRect.top - gap - effectiveHeight);
  }

  const maxTop = Math.max(margin, vh - effectiveHeight - margin);
  const top = Math.max(margin, Math.min(maxTop, desiredTop));
  const clampedMaxHeight = Math.max(120, vh - top - margin);

  return {
    left,
    top,
    width,
    maxHeight: clampedMaxHeight,
    placement,
  };
}

export function clampNoteSplitPct(pct: number): number {
  if (!Number.isFinite(pct)) return 50;
  return Math.max(20, Math.min(80, Math.round(pct)));
}

export type TextCaseTransformMode = 'title' | 'upper' | 'lower' | 'sentence';

export function transformTextCase(text: string, mode: TextCaseTransformMode): string {
  if (!text) return '';
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  if (mode === 'sentence') {
    const lower = text.toLowerCase();
    return lower.replace(/(^\s*|[.!?]\s+)([a-z])/g, (_m, prefix, ch) => `${prefix}${ch.toUpperCase()}`);
  }
  // Title case preserving minor prepositions/conjunctions unless first word
  const minor = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'via']);
  return text
    .toLowerCase()
    .split(/(\s+)/)
    .map((part, idx) => {
      if (/^\s+$/.test(part) || !part) return part;
      if (idx > 0 && minor.has(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join('');
}

export interface NoteOutlineItem {
  index: number;
  kind: 'h1' | 'h2' | 'h3' | 'h4' | 'callout';
  level: number;
  text: string;
}

/**
 * Extracts outline headings (H1-H4 and Callout Boxes) in exact document order.
 * Handles arbitrary HTML attribute ordering on callout blocks and excludes headings
 * nested inside a callout block so indices match live DOM querySelectorAll 1:1.
 */
export function extractNoteOutlineHeadings(html: string): NoteOutlineItem[] {
  if (!html) return [];
  const items: NoteOutlineItem[] = [];
  // Track callout-block tag spans so nested headings inside a callout don't desync indices
  const tokenRegex = /<(\/?)(div)\b([^>]*)>|<(h[1-4])\b[^>]*>([\s\S]*?)<\/\4>/gi;
  let calloutDepth = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(html)) !== null) {
    if (match[2]) {
      const isClosing = match[1] === '/';
      const attrs = match[3] || '';
      if (isClosing) {
        if (calloutDepth > 0) calloutDepth -= 1;
      } else {
        const isCallout = /\bclass\s*=\s*["'][^"']*\bcallout-block\b[^"']*["']/i.test(attrs);
        const titleMatch = /\bdata-callout-title\s*=\s*["']([^"']*)["']/i.exec(attrs);
        if (isCallout) {
          if (calloutDepth === 0 && titleMatch !== null) {
            const title = decodeBasicEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() || 'Annotation Box';
            items.push({ index: items.length, kind: 'callout', level: 3, text: title });
          }
          calloutDepth += 1;
        } else if (calloutDepth > 0) {
          calloutDepth += 1;
        }
      }
    } else if (match[4] && calloutDepth === 0) {
      const kind = match[4].toLowerCase() as 'h1' | 'h2' | 'h3' | 'h4';
      const level = Number(kind.slice(1)) || 2;
      const clean = decodeBasicEntities(match[5].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (clean) {
        items.push({ index: items.length, kind, level, text: clean });
      }
    }
  }
  return items;
}

/**
 * Computes the exact scrollTop inside a scroller so the selected heading opens cleanly
 * at the TOP area of the visible viewport (with topPadding breathing room) so its body
 * content is clearly readable below it instead of being clipped at the bottom.
 */
export function computeOutlineTopScrollOffset(
  targetRectTop: number,
  scrollerRectTop: number,
  currentScrollTop: number,
  topPadding = 16
): number {
  const raw = currentScrollTop + (targetRectTop - scrollerRectTop) - Math.max(0, topPadding);
  return Math.max(0, Math.round(raw));
}

/**
 * Resolves the active outline index from each heading's top offset relative to the
 * scroller's top edge during manual scrolling.
 */
export function resolveOutlineIndexForScroll(
  relativeTops: number[],
  anchorOffset = 44
): number {
  if (relativeTops.length === 0) return 0;
  let bestIdx = 0;
  for (let i = 0; i < relativeTops.length; i += 1) {
    if (relativeTops[i] <= anchorOffset) {
      bestIdx = i;
    } else {
      break;
    }
  }
  return bestIdx;
}

/**
 * Resolves the exact outline heading index owning a clicked/focused DOM node by checking
 * document order (contains or precedes the node). Guarantees clicking anywhere in the note
 * highlights the true section heading rather than a stale scroll-top guess.
 */
export function resolveOutlineIndexForNode(
  targets: HTMLElement[],
  activeNode: Node | null
): number {
  if (!activeNode || targets.length === 0) return -1;
  for (let i = targets.length - 1; i >= 0; i -= 1) {
    const target = targets[i];
    if (target === activeNode || target.contains(activeNode)) {
      return i;
    }
    const pos = target.compareDocumentPosition(activeNode);
    // DOCUMENT_POSITION_FOLLOWING (4): activeNode comes after target in document order
    if ((pos & 4) !== 0) {
      return i;
    }
  }
  return 0;
}



