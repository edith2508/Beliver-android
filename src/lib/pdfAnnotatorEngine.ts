import type { PdfHighlightAnnotation } from '../types/study';
import { pointToSegmentDistance } from './driveViewerEngine';

export interface PdfSpanGeom {
  str: string;
  left: number;
  top: number;
  width: number;
  fontSize: number;
}

export interface PctBox {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export type DocMarksFilter = 'all' | 'current-page' | 'highlights' | 'ink' | 'notes';

/**
 * Extracts readable document text enclosed by or overlapping a percentage highlight/underline
 * rectangle using the aligned PDF text spans from pdf.js, sorted in reading order.
 */
export function extractTextInsideBoxPct(
  spans: PdfSpanGeom[],
  box: PctBox,
  pageWidthPx: number,
  pageHeightPx: number
): string {
  if (!spans.length || pageWidthPx <= 0 || pageHeightPx <= 0) return '';
  if (box.wPct <= 0.2 || box.hPct <= 0.2) return '';

  const bx1 = (box.xPct / 100) * pageWidthPx;
  const by1 = (box.yPct / 100) * pageHeightPx;
  const bx2 = ((box.xPct + box.wPct) / 100) * pageWidthPx;
  const by2 = ((box.yPct + box.hPct) / 100) * pageHeightPx;

  const hits: Array<{ str: string; top: number; left: number; fontSize: number }> = [];
  for (const span of spans) {
    const clean = span.str.trim();
    if (!clean) continue;
    const sx1 = span.left;
    const sx2 = span.left + Math.max(4, span.width);
    const sy1 = span.top;
    const sy2 = span.top + Math.max(6, span.fontSize * 1.15);

    // Slight bottom tolerance so underlines drawn just beneath text capture that line without grabbing the next row
    const padBottom = Math.max(3, span.fontSize * 0.4);
    const padTop = 1;
    const padX = 2;

    const overlapsX = sx2 >= bx1 - padX && sx1 <= bx2 + padX;
    const overlapsY = sy2 + padBottom >= by1 && sy1 - padTop <= by2;
    if (overlapsX && overlapsY) {
      hits.push({
        str: span.str,
        top: span.top,
        left: span.left,
        fontSize: span.fontSize,
      });
    }
  }

  if (hits.length === 0) return '';

  hits.sort((a, b) => {
    const rowTol = Math.max(4, Math.min(a.fontSize, b.fontSize) * 0.45);
    if (Math.abs(a.top - b.top) > rowTol) {
      return a.top - b.top;
    }
    return a.left - b.left;
  });

  const parts: string[] = [];
  let prevTop = hits[0].top;
  let prevFont = hits[0].fontSize;
  for (const hit of hits) {
    const trimmed = hit.str.replace(/\s+/g, ' ').trim();
    if (!trimmed) continue;
    const rowTol = Math.max(5, prevFont * 0.65);
    if (parts.length > 0 && Math.abs(hit.top - prevTop) > rowTol) {
      parts.push('\n' + trimmed);
    } else {
      parts.push(trimmed);
    }
    prevTop = hit.top;
    prevFont = hit.fontSize;
  }

  return parts
    .join(' ')
    .replace(/ *\n */g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, 800);
}

/**
 * Generates smooth quadratic-midpoint Bezier SVG path string for ink strokes
 * inside the 0..100 SVG viewBox used by CanvasDocPane.
 */
export function buildSmoothSvgPathFromPctPoints(points: Array<{ x: number; y: number }>): string {
  if (!points || points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(2)} ${p.y.toFixed(2)} l 0.01 0.01`;
  }
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  const segs: string[] = [`M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const midX = (points[i].x + points[i + 1].x) * 0.5;
    const midY = (points[i].y + points[i + 1].y) * 0.5;
    segs.push(`Q ${points[i].x.toFixed(2)} ${points[i].y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`);
  }
  const last = points[points.length - 1];
  segs.push(`L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`);
  return segs.join(' ');
}

/**
 * Hit-tests PDF/Doc annotations on a page in [0..100] percentage coordinates for the Eraser tool.
 * Ignores page bookmarks (`bm-doc-*`) so swipe-erasing ink/highlights never accidentally deletes bookmarks.
 */
export function findDocAnnotationsHitByEraserPct(
  annotations: PdfHighlightAnnotation[],
  pageNumber: number,
  eraserXPct: number,
  eraserYPct: number,
  radiusPct = 2.6
): Set<string> {
  const hits = new Set<string>();
  const r = Math.max(0.8, radiusPct);

  for (const ann of annotations) {
    if (ann.page !== pageNumber) continue;
    if (ann.id.startsWith('bm-doc-') || (ann.noteText || '').startsWith('[Bookmark]')) continue;
    const kind = ann.kind || 'highlight';

    if (kind === 'ink' && ann.pointsPct && ann.pointsPct.length > 0) {
      if (ann.pointsPct.length === 1) {
        if (Math.hypot(eraserXPct - ann.pointsPct[0].x, eraserYPct - ann.pointsPct[0].y) <= r + 1.2) {
          hits.add(ann.id);
        }
        continue;
      }
      for (let i = 1; i < ann.pointsPct.length; i += 1) {
        const a = ann.pointsPct[i - 1];
        const b = ann.pointsPct[i];
        if (pointToSegmentDistance(eraserXPct, eraserYPct, a.x, a.y, b.x, b.y) <= r + 1.0) {
          hits.add(ann.id);
          break;
        }
      }
      continue;
    }

    if (kind === 'underline') {
      const y = ann.yPct + ann.hPct;
      if (
        pointToSegmentDistance(
          eraserXPct,
          eraserYPct,
          ann.xPct,
          y,
          ann.xPct + ann.wPct,
          y
        ) <=
        r + 1.4
      ) {
        hits.add(ann.id);
      }
      continue;
    }

    if (kind === 'sticky' || kind === 'comment') {
      if (Math.hypot(eraserXPct - ann.xPct, eraserYPct - ann.yPct) <= r + 2.8) {
        hits.add(ann.id);
      }
      continue;
    }

    // Highlight & Area box: expanded bounding rect check
    const insideX = eraserXPct >= ann.xPct - r && eraserXPct <= ann.xPct + ann.wPct + r;
    const insideY = eraserYPct >= ann.yPct - r && eraserYPct <= ann.yPct + ann.hPct + r;
    if (insideX && insideY) {
      hits.add(ann.id);
    }
  }

  return hits;
}

export function filterDocAnnotationsByScope(
  annotations: PdfHighlightAnnotation[],
  filter: DocMarksFilter,
  currentPage: number
): PdfHighlightAnnotation[] {
  switch (filter) {
    case 'current-page':
      return annotations.filter((a) => a.page === currentPage);
    case 'highlights':
      return annotations.filter((a) => {
        const k = a.kind || 'highlight';
        return k === 'highlight' || k === 'underline' || k === 'area';
      });
    case 'ink':
      return annotations.filter((a) => a.kind === 'ink');
    case 'notes':
      return annotations.filter((a) => a.kind === 'sticky' || a.kind === 'comment' || Boolean(a.noteText));
    default:
      return annotations;
  }
}

function escapeSummaryHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats document highlights, underlines, sticky comments, and ink annotations into
 * a clean Study Note summary block grouped in ascending page order.
 */
export function buildPdfMarksExportHtml(params: {
  title: string;
  resourceUrl?: string;
  annotations: PdfHighlightAnnotation[];
}): string {
  const nonBookmarks = params.annotations
    .filter((a) => !a.id.startsWith('bm-doc-') && !(a.noteText || '').startsWith('[Bookmark]'))
    .slice()
    .sort((a, b) => a.page - b.page || a.yPct - b.yPct);

  if (nonBookmarks.length === 0) return '';

  const rowsHtml = nonBookmarks
    .map((ann) => {
      const kindLabel = (ann.kind || 'highlight').toUpperCase();
      const excerpt = ann.excerptText ? `<q>${escapeSummaryHtml(ann.excerptText)}</q>` : '';
      const comment = ann.noteText ? ` — <em>${escapeSummaryHtml(ann.noteText)}</em>` : '';
      const detail = excerpt || comment ? `${excerpt}${comment}` : `${kindLabel} mark on page ${ann.page}`;
      return `<li><strong>[P${ann.page} · ${kindLabel}]</strong> ${detail}</li>`;
    })
    .join('');

  const safeLink =
    params.resourceUrl && /^https?:\/\//i.test(params.resourceUrl)
      ? ` (<a href="${escapeSummaryHtml(params.resourceUrl)}" target="_blank" rel="noopener noreferrer">Open Source</a>)`
      : '';

  return `<div class="callout-block" data-callout-title="${escapeSummaryHtml(params.title)} — Document Highlights"><p><strong>${escapeSummaryHtml(params.title)} — Exported Annotations (${nonBookmarks.length})</strong>${safeLink}</p><ul>${rowsHtml}</ul></div><p><br/></p>`;
}

export function isDocBookmarkAnnotation(ann: PdfHighlightAnnotation): boolean {
  return ann.id.startsWith('bm-doc-') || (ann.noteText || '').startsWith('[Bookmark]');
}

export function hasClearablePageMarks(
  annotations: PdfHighlightAnnotation[],
  pageNumber: number
): boolean {
  return annotations.some((a) => a.page === pageNumber && !isDocBookmarkAnnotation(a));
}

export function filterOutClearablePageMarks(
  annotations: PdfHighlightAnnotation[],
  pageNumber: number
): PdfHighlightAnnotation[] {
  return annotations.filter((a) => a.page !== pageNumber || isDocBookmarkAnnotation(a));
}

/**
 * Generates deterministic storage key suffix for Drive Live + Reader markup parity.
 */
export function resolveDriveMarkupStorageKey(currentUrl: string, tabId: string, fileId?: string | null): string {
  return fileId ? `id-${fileId}` : `tab-${tabId}`;
}
