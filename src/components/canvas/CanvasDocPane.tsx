import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  ArrowRightToLine,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Download,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  FilePlus2,
  Hand,
  Highlighter,
  Layers,
  Link2,
  ListChecks,
  Maximize2,
  Minimize2,
  MousePointerClick,
  PenTool,
  Plus,
  Redo2,
  Search,
  Sliders,
  Square,
  StickyNote,
  Trash2,
  Underline,
  Undo2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { migrateLegacyAnnotation } from '../../lib/canvasWindowManager';
import {
  clampDocZoom,
  computeCommittedPinchScroll,
  computeFreeflowPinchPreview,
  computeWheelZoomMultiplier,
  shouldCommitTouchPageFlip,
} from '../../lib/docZoomEngine';
import { appendFilteredStrokePoint } from '../../lib/driveViewerEngine';
import {
  buildPdfMarksExportHtml,
  buildSmoothSvgPathFromPctPoints,
  extractTextInsideBoxPct,
  filterDocAnnotationsByScope,
  filterOutClearablePageMarks,
  findDocAnnotationsHitByEraserPct,
  hasClearablePageMarks,
  type DocMarksFilter,
} from '../../lib/pdfAnnotatorEngine';
import { computeSafePdfRenderScale } from '../../lib/perfEngine';
import { buildCrossResourceRelationships } from '../../lib/resourceEngine';
import { computeClampedPopoverPosition, type ClampedPopoverPosition } from '../../lib/richTextTools';
import { ProColorPicker, RainbowColorButton, useRecentColors } from '../common/ProColorPicker';
import { sanitizeNumericDraftPure } from '../../lib/numericInput';
import { NoteTtsControlBar } from '../notes/NoteTtsControlBar';
import type { DocAnnotationKind, PdfHighlightAnnotation, StudyResource } from '../../types/study';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

interface CanvasDocPaneProps {
  resource: StudyResource | undefined;
  tabId?: string;
  onSaveAnnotationsOverride?: (next: PdfHighlightAnnotation[]) => void;
  driveBanner?: {
    label: string;
    externalUrl?: string;
    onSwitchToInteractiveFrame?: () => void;
  };
  sourceKindLabel?: string;
}

type DocTool = 'pan' | 'select' | 'highlight' | 'area' | 'underline' | 'ink' | 'sticky' | 'eraser';

interface PdfTextSpan {
  key: string;
  str: string;
  left: number;
  top: number;
  width: number;
  fontSize: number;
  angleRad: number;
}

const MIN_DOC_ZOOM = 0.4;
const MAX_DOC_ZOOM = 3.5;

function clampZoom(val: number): number {
  return clampDocZoom(val, MIN_DOC_ZOOM, MAX_DOC_ZOOM);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function multiplyTransform(m1: number[], m2: number[]): [number, number, number, number, number, number] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function decodePdfDataUrl(dataUrl: string): Uint8Array | null {
  try {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return null;
    const b64 = dataUrl.slice(comma + 1);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function decodeTextDataUrl(dataUrl?: string): string {
  if (!dataUrl || !dataUrl.startsWith('data:text/')) return '';
  try {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return '';
    const meta = dataUrl.slice(0, comma);
    const body = dataUrl.slice(comma + 1);
    if (meta.includes(';base64')) return atob(body);
    return decodeURIComponent(body);
  } catch {
    return '';
  }
}

function paginateTextContent(text: string): string[] {
  const clean = text.trim();
  if (!clean) return ['Document loaded. Use extracted text or switch tools to annotate.'];
  const markerRegex = /(?:^|\n)(?:---\s*)?\[?Page\s+\d+\]?(?:\s*---)?\s*\n/gi;
  const parts = clean.split(markerRegex).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) return parts;

  const lines = clean.split('\n');
  const pages: string[] = [];
  let bucket: string[] = [];
  let charCount = 0;
  for (const line of lines) {
    bucket.push(line);
    charCount += line.length + 1;
    if (bucket.length >= 28 || charCount >= 1800) {
      pages.push(bucket.join('\n'));
      bucket = [];
      charCount = 0;
    }
  }
  if (bucket.length > 0) pages.push(bucket.join('\n'));
  return pages.length > 0 ? pages : [clean];
}

const EMPTY_PAGE_ANNOTATIONS: Array<PdfHighlightAnnotation & { kind: DocAnnotationKind }> = [];

interface AnnotationSvgOverlayProps {
  overlayRef: React.RefObject<HTMLDivElement | null>;
  annotations: Array<PdfHighlightAnnotation & { kind: DocAnnotationKind }>;
  annotationsVisible: boolean;
  tool: DocTool;
  activeColor: string;
  dragBox: { x1: number; y1: number; x2: number; y2: number } | null;
  inkDraft: Array<{ x: number; y: number }> | null;
  eraserCursor?: { x: number; y: number } | null;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: () => void;
  onPointerLeave?: () => void;
  onSelectSticky: (ann: PdfHighlightAnnotation) => void;
}

function AnnotationSvgOverlay({
  overlayRef,
  annotations,
  annotationsVisible,
  tool,
  activeColor,
  dragBox,
  inkDraft,
  eraserCursor,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
  onSelectSticky,
}: AnnotationSvgOverlayProps) {
  const interactiveDrawing = tool !== 'pan' && tool !== 'select';
  return (
    <div
      ref={overlayRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
      className={`absolute inset-0 z-20 ${
        tool === 'eraser'
          ? 'cursor-none pointer-events-auto touch-none'
          : interactiveDrawing
            ? 'cursor-crosshair pointer-events-auto touch-none'
            : 'pointer-events-none'
      }`}
    >
      {annotationsVisible && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full pointer-events-none">
          {annotations.map((ann) => {
            if (ann.kind === 'ink' && ann.pointsPct && ann.pointsPct.length > 0) {
              const d = buildSmoothSvgPathFromPctPoints(ann.pointsPct);
              return (
                <path
                  key={ann.id}
                  d={d}
                  fill="none"
                  stroke={ann.color}
                  strokeWidth={0.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.85}
                />
              );
            }
            if (ann.kind === 'underline') {
              const y = ann.yPct + ann.hPct;
              return (
                <line
                  key={ann.id}
                  x1={ann.xPct}
                  y1={y}
                  x2={ann.xPct + ann.wPct}
                  y2={y}
                  stroke={ann.color}
                  strokeWidth={0.8}
                />
              );
            }
            if (ann.kind === 'area') {
              return (
                <rect
                  key={ann.id}
                  x={ann.xPct}
                  y={ann.yPct}
                  width={ann.wPct}
                  height={ann.hPct}
                  fill={ann.color}
                  fillOpacity={0.14}
                  stroke={ann.color}
                  strokeWidth={0.45}
                />
              );
            }
            if (ann.kind === 'sticky' || ann.kind === 'comment') return null;
            return (
              <rect
                key={ann.id}
                x={ann.xPct}
                y={ann.yPct}
                width={ann.wPct}
                height={ann.hPct}
                fill={ann.color}
                fillOpacity={0.34}
              />
            );
          })}
          {dragBox && (
            <rect
              x={Math.min(dragBox.x1, dragBox.x2)}
              y={Math.min(dragBox.y1, dragBox.y2)}
              width={Math.abs(dragBox.x2 - dragBox.x1)}
              height={Math.abs(dragBox.y2 - dragBox.y1)}
              fill={activeColor}
              fillOpacity={0.28}
              stroke="#0f172a"
              strokeWidth={0.3}
              strokeDasharray="1 1"
            />
          )}
          {inkDraft && inkDraft.length > 0 && (
            <path
              d={buildSmoothSvgPathFromPctPoints(inkDraft)}
              fill="none"
              stroke={activeColor}
              strokeWidth={0.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      )}

      {tool === 'eraser' && eraserCursor && (
        <div
          aria-hidden="true"
          style={{
            left: `${eraserCursor.x}%`,
            top: `${eraserCursor.y}%`,
            width: '28px',
            height: '28px',
          }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rose-500 bg-rose-500/15 shadow-xs"
        />
      )}

      {annotationsVisible &&
        annotations
          .filter((a) => a.kind === 'sticky' || a.kind === 'comment' || Boolean(a.noteText))
          .map((ann) => (
            <button
              key={`pin-${ann.id}`}
              type="button"
              onClick={(e) => {
                if (tool === 'eraser') return;
                e.stopPropagation();
                onSelectSticky(ann);
              }}
              style={{
                left: `${ann.xPct}%`,
                top: `${Math.max(0, ann.yPct - 1)}%`,
                backgroundColor: ann.color,
              }}
              title={ann.noteText || 'View margin note'}
              className={`${
                tool === 'eraser' ? 'pointer-events-none opacity-80' : 'pointer-events-auto cursor-pointer hover:scale-110'
              } absolute -translate-y-1/2 w-5 h-5 rounded-md border border-slate-900/40 shadow-sm flex items-center justify-center text-slate-900 transition-transform`}
            >
              <StickyNote className="w-3 h-3" />
            </button>
          ))}
    </div>
  );
}

interface PdfSinglePageSurfaceProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  onPageIntrinsicDims: (dims: { w: number; h: number }) => void;
  annotations: Array<PdfHighlightAnnotation & { kind: DocAnnotationKind }>;
  annotationsVisible: boolean;
  tool: DocTool;
  activeColor: string;
  onSaveAnnotation: (ann: PdfHighlightAnnotation) => void;
  onEraseAnnotations: (ids: string[], recordUndo: boolean) => void;
  onSelectSticky: (ann: PdfHighlightAnnotation) => void;
}

const PdfSinglePageSurface = React.memo(function PdfSinglePageSurface({
  pdfDoc,
  pageNumber,
  zoom,
  onPageIntrinsicDims,
  annotations,
  annotationsVisible,
  tool,
  activeColor,
  onSaveAnnotation,
  onEraseAnnotations,
  onSelectSticky,
}: PdfSinglePageSurfaceProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [pageDims, setPageDims] = useState<{ w: number; h: number }>({ w: 612, h: 792 });
  const [textSpans, setTextSpans] = useState<PdfTextSpan[]>([]);
  const [dragBox, setDragBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [inkDraft, setInkDraft] = useState<Array<{ x: number; y: number }> | null>(null);
  const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);
  const eraserActiveRef = useRef(false);
  const eraserUndoRecordedRef = useRef(false);

  const widthPx = pageDims.w * zoom;
  const heightPx = pageDims.h * zoom;

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    pdfDoc.getPage(pageNumber).then(async (page) => {
      if (cancelled || !canvasRef.current) return;
      const baseViewport = page.getViewport({ scale: 1 });
      const dims = { w: baseViewport.width, h: baseViewport.height };
      setPageDims(dims);
      onPageIntrinsicDims(dims);

      const targetW = dims.w * zoom;
      const targetH = dims.h * zoom;
      const { viewportScale, canvasWidth, canvasHeight } = computeSafePdfRenderScale({
        widthPx: targetW,
        heightPx: targetH,
        baseWidth: baseViewport.width,
        dpr: window.devicePixelRatio || 1,
        maxPixels: 3_600_000,
        maxDpr: 2,
      });
      const hiResViewport = page.getViewport({ scale: viewportScale });

      // Render into an offscreen buffer first so the visible canvas never wipes to a black frame during zoom/flip
      const offscreen = document.createElement('canvas');
      offscreen.width = canvasWidth;
      offscreen.height = canvasHeight;
      const offCtx = offscreen.getContext('2d');
      if (offCtx) {
        offCtx.fillStyle = '#ffffff';
        offCtx.fillRect(0, 0, canvasWidth, canvasHeight);
        renderTask = page.render({ canvasContext: offCtx, canvas: offscreen, viewport: hiResViewport });
        renderTask.promise
          .then(() => {
            if (cancelled) return;
            const visibleCanvas = canvasRef.current;
            if (!visibleCanvas) return;
            visibleCanvas.width = canvasWidth;
            visibleCanvas.height = canvasHeight;
            const visCtx = visibleCanvas.getContext('2d');
            if (visCtx) {
              visCtx.fillStyle = '#ffffff';
              visCtx.fillRect(0, 0, canvasWidth, canvasHeight);
              visCtx.drawImage(offscreen, 0, 0);
            }
          })
          .catch(() => {
            // ignore cancelled render
          })
          .finally(() => {
            offscreen.width = 0;
            offscreen.height = 0;
          });
      }

      // Build positioned selectable text spans aligned to CSS viewport
      try {
        const cssViewport = page.getViewport({ scale: zoom });
        const tc = await page.getTextContent();
        if (cancelled) return;
        const spans: PdfTextSpan[] = [];
        let idx = 0;
        for (const rawItem of tc.items) {
          if (
            rawItem &&
            typeof rawItem === 'object' &&
            'str' in rawItem &&
            typeof rawItem.str === 'string' &&
            rawItem.str.trim().length > 0 &&
            'transform' in rawItem &&
            Array.isArray(rawItem.transform)
          ) {
            const tx = multiplyTransform(cssViewport.transform, rawItem.transform as number[]);
            const fontSize = Math.max(6, Math.hypot(tx[2], tx[3]));
            const angleRad = Math.atan2(tx[1], tx[0]);
            const rawW = 'width' in rawItem && typeof rawItem.width === 'number' ? rawItem.width : 0;
            spans.push({
              key: `${pageNumber}-${idx}`,
              str: rawItem.str,
              left: tx[4],
              top: tx[5] - fontSize * 0.88,
              width: Math.max(4, rawW * zoom),
              fontSize,
              angleRad,
            });
            idx += 1;
          }
        }
        setTextSpans(spans);
      } catch {
        if (!cancelled) setTextSpans([]);
      }
    });

    return () => {
      cancelled = true;
      if (renderTask && typeof renderTask.cancel === 'function') {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNumber, zoom, onPageIntrinsicDims]);

  // Free GPU texture memory immediately when this PDF page unmounts (e.g., scroll away, close, or sleep)
  useEffect(() => {
    return () => {
      const c = canvasRef.current;
      if (c) {
        c.width = 0;
        c.height = 0;
      }
    };
  }, []);

  const toPctFromClient = (clientX: number, clientY: number) => {
    const rect = overlayRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const toPctCoords = (e: React.PointerEvent<HTMLDivElement>) => toPctFromClient(e.clientX, e.clientY);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'pan' || tool === 'select') return;
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues
    }
    const pt = toPctCoords(e);
    if (tool === 'eraser') {
      eraserActiveRef.current = true;
      eraserUndoRecordedRef.current = false;
      setEraserCursor(pt);
      const hits = findDocAnnotationsHitByEraserPct(annotations, pageNumber, pt.x, pt.y, 2.8);
      if (hits.size > 0) {
        eraserUndoRecordedRef.current = true;
        onEraseAnnotations(Array.from(hits), true);
      }
      return;
    }
    if (tool === 'sticky') {
      const ann: PdfHighlightAnnotation = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        page: pageNumber,
        kind: 'sticky',
        xPct: Math.min(92, pt.x),
        yPct: Math.min(92, pt.y),
        wPct: 4,
        hPct: 4,
        color: activeColor,
        noteText: `Sticky note (Page ${pageNumber})`,
        createdAt: Date.now(),
      };
      onSaveAnnotation(ann);
      onSelectSticky(ann);
      return;
    }
    if (tool === 'ink') {
      setInkDraft([pt]);
      return;
    }
    setDragBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'pan' || tool === 'select') return;
    if (tool === 'eraser') {
      const pt = toPctCoords(e);
      setEraserCursor(pt);
      if (eraserActiveRef.current) {
        const hits = findDocAnnotationsHitByEraserPct(annotations, pageNumber, pt.x, pt.y, 2.8);
        if (hits.size > 0) {
          onEraseAnnotations(Array.from(hits), !eraserUndoRecordedRef.current);
          eraserUndoRecordedRef.current = true;
        }
      }
      return;
    }
    if (tool === 'ink' && inkDraft) {
      const nativeEvt = e.nativeEvent as PointerEvent;
      const samples =
        typeof nativeEvt.getCoalescedEvents === 'function' && nativeEvt.getCoalescedEvents().length > 0
          ? nativeEvt.getCoalescedEvents()
          : [nativeEvt];
      setInkDraft((prev) => {
        if (!prev) return null;
        let next = prev;
        for (const sample of samples) {
          next = appendFilteredStrokePoint(next, toPctFromClient(sample.clientX, sample.clientY), 0.24);
        }
        return next;
      });
      return;
    }
    if (dragBox) {
      const pt = toPctCoords(e);
      setDragBox((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
    }
  };

  const handlePointerUp = () => {
    if (tool === 'eraser') {
      eraserActiveRef.current = false;
      eraserUndoRecordedRef.current = false;
      return;
    }
    if (tool === 'ink' && inkDraft) {
      const pts = inkDraft;
      setInkDraft(null);
      if (pts.length < 2) return;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      onSaveAnnotation({
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        page: pageNumber,
        kind: 'ink',
        xPct: Math.min(...xs),
        yPct: Math.min(...ys),
        wPct: Math.max(1, Math.max(...xs) - Math.min(...xs)),
        hPct: Math.max(1, Math.max(...ys) - Math.min(...ys)),
        pointsPct: pts,
        color: activeColor,
        createdAt: Date.now(),
      });
      return;
    }
    if (dragBox) {
      const xPct = Math.min(dragBox.x1, dragBox.x2);
      const yPct = Math.min(dragBox.y1, dragBox.y2);
      const wPct = Math.abs(dragBox.x2 - dragBox.x1);
      const hPct = Math.abs(dragBox.y2 - dragBox.y1);
      setDragBox(null);
      if (wPct < 1.5 || (tool !== 'underline' && hPct < 1)) return;
      const resolvedKind = tool === 'underline' || tool === 'area' ? tool : 'highlight';
      const normalizedH = resolvedKind === 'underline' ? Math.max(1.2, Math.min(hPct, 4)) : hPct;
      const capturedExcerpt =
        resolvedKind === 'highlight' || resolvedKind === 'underline'
          ? extractTextInsideBoxPct(
              textSpans,
              { xPct, yPct, wPct, hPct: normalizedH },
              widthPx,
              heightPx
            )
          : '';
      onSaveAnnotation({
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        page: pageNumber,
        kind: resolvedKind,
        xPct,
        yPct,
        wPct,
        hPct: normalizedH,
        color: activeColor,
        excerptText: capturedExcerpt || undefined,
        createdAt: Date.now(),
      });
    }
  };

  const allowTextSelection = tool === 'select' || tool === 'pan';

  return (
    <div
      data-pdf-page={pageNumber}
      style={{ width: `${Math.round(widthPx)}px`, height: `${Math.round(heightPx)}px` }}
      className="relative bg-white shadow-lg border border-slate-300 dark:border-slate-700 shrink-0 overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block select-none pointer-events-none" />

      {/* Selectable aligned text layer */}
      <div
        data-pdf-text-layer="true"
        className={`absolute inset-0 z-10 overflow-hidden ${
          allowTextSelection ? 'select-text pointer-events-auto cursor-text' : 'select-none pointer-events-none'
        }`}
      >
        {textSpans.map((span) => (
          <span
            key={span.key}
            data-doc-text-span="true"
            style={{
              position: 'absolute',
              left: `${span.left}px`,
              top: `${span.top}px`,
              fontSize: `${span.fontSize}px`,
              lineHeight: 1.05,
              minWidth: `${span.width}px`,
              transform: Math.abs(span.angleRad) > 0.02 ? `rotate(${span.angleRad}rad)` : undefined,
              transformOrigin: 'left top',
              color: 'transparent',
              whiteSpace: 'pre',
            }}
            className="selection:bg-indigo-500/35"
          >
            {span.str}
          </span>
        ))}
      </div>

      <AnnotationSvgOverlay
        overlayRef={overlayRef}
        annotations={annotations}
        annotationsVisible={annotationsVisible}
        tool={tool}
        activeColor={activeColor}
        dragBox={dragBox}
        inkDraft={inkDraft}
        eraserCursor={eraserCursor}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          eraserActiveRef.current = false;
          eraserUndoRecordedRef.current = false;
          setEraserCursor(null);
        }}
        onSelectSticky={onSelectSticky}
      />

      <span className="absolute bottom-1.5 right-2 z-20 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-mono pointer-events-none">
        P{pageNumber}
      </span>
    </div>
  );
});

export function CanvasDocPane({
  resource,
  tabId,
  onSaveAnnotationsOverride,
  driveBanner,
  sourceKindLabel,
}: CanvasDocPaneProps) {
  const {
    activeSection,
    resources,
    notes,
    flashcards,
    mcqs,
    selectedNoteId,
    appendHtmlToNote,
    addCardToDeck,
    createFlashcardDeck,
    addMcqQuestionToDeck,
    createMcqDeck,
    openInCanvas,
    saveResourceAnnotations,
    canvasWorkspace,
    updateTabViewState,
    addMaterialLink,
    setActiveSection,
    setSelectedNoteId,
    latestSyncCommand,
    dispatchPaneSyncEvent,
    showToast,
  } = useStudy();

  const savedView = tabId ? canvasWorkspace.tabViewStates?.[tabId] : undefined;

  const [viewTab, setViewTab] = useState<'viewer' | 'text' | 'notes'>('viewer');
  const [tool, setTool] = useState<DocTool>('pan');
  const [toolsBarOpen, setToolsBarOpen] = useState(false);
  const [ttsBarOpen, setTtsBarOpen] = useState(false);
  const [activeColor, setActiveColor] = useState('#fde047');
  const [colorPopoverOpen, setColorPopoverOpen] = useState(false);
  const { addRecentColor } = useRecentColors();
  const [annotationsVisible, setAnnotationsVisible] = useState<boolean>(
    savedView?.annotationsVisible ?? true
  );

  // Explicit numeric zoom — never recomputed on resize loops!
  const [zoom, setZoom] = useState<number>(() => clampZoom(savedView?.docZoom ?? 1));
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const initialFitDoneRef = useRef<boolean>(Boolean(savedView?.docZoom));

  const [currentPage, setCurrentPage] = useState<number>(() => Math.max(1, savedView?.docPage || 1));
  const [jumpDraft, setJumpDraft] = useState(() => String(Math.max(1, savedView?.docPage || 1)));
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [textQuery, setTextQuery] = useState('');
  const [inlineSearchOpen, setInlineSearchOpen] = useState(false);
  const [docTheme, setDocTheme] = useState<'paper' | 'sepia' | 'night'>('paper');
  const [docLayoutMode, setDocLayoutMode] = useState<'single' | 'two-page' | 'continuous'>('single');
  const [selectedExcerpt, setSelectedExcerpt] = useState('');
  const [flipDirection, setFlipDirection] = useState<'prev' | 'next' | null>(null);
  const [swipeHint, setSwipeHint] = useState<{ dir: 'prev' | 'next'; progress: number } | null>(null);

  // PDF document runtime state
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfDims, setPdfDims] = useState<{ w: number; h: number }>({ w: 612, h: 792 });
  const [numPages, setNumPages] = useState<number>(1);
  const [pdfLoadError, setPdfLoadError] = useState(false);
  const [pdfTextPages, setPdfTextPages] = useState<string[]>([]);

  // Sticky comment editor + Quick Flashcard/MCQ composer
  const [editingSticky, setEditingSticky] = useState<PdfHighlightAnnotation | null>(null);
  const [stickyTextDraft, setStickyTextDraft] = useState('');
  const [quickStudyModal, setQuickStudyModal] = useState<{
    mode: 'flashcard' | 'mcq';
    excerpt: string;
    page: number;
  } | null>(null);
  const [fcPrompt, setFcPrompt] = useState('');
  const [fcAnswer, setFcAnswer] = useState('');
  const [mcqStem, setMcqStem] = useState('');
  const [mcqOpts, setMcqOpts] = useState(['', '', '', '']);
  const [mcqCorrectIdx, setMcqCorrectIdx] = useState(0);
  const [mcqExplain, setMcqExplain] = useState('');

  // Generic (image/text) annotation overlay & Annotator v2 Undo/Redo/Filter state
  const genericOverlayRef = useRef<HTMLDivElement | null>(null);
  const [genericDragBox, setGenericDragBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [genericInkDraft, setGenericInkDraft] = useState<Array<{ x: number; y: number }> | null>(null);
  const [genericEraserCursor, setGenericEraserCursor] = useState<{ x: number; y: number } | null>(null);
  const genericEraserActiveRef = useRef(false);
  const genericEraserUndoRef = useRef(false);

  const [pastHistory, setPastHistory] = useState<PdfHighlightAnnotation[][]>([]);
  const [futureHistory, setFutureHistory] = useState<PdfHighlightAnnotation[][]>([]);
  const pastHistoryRef = useRef<PdfHighlightAnnotation[][]>([]);
  pastHistoryRef.current = pastHistory;
  const futureHistoryRef = useRef<PdfHighlightAnnotation[][]>([]);
  futureHistoryRef.current = futureHistory;
  const [marksFilter, setMarksFilter] = useState<DocMarksFilter>('all');
  const [continuousLimit, setContinuousLimit] = useState<number>(12);

  // Refs for gesture/pinch/scroll/selection
  const viewerRootRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const zoomReadoutRef = useRef<HTMLButtonElement | null>(null);
  const lastSyncSeqRef = useRef<number>(0);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const flipAnimTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);
  const pinchCooldownUntilRef = useRef<number>(0);
  const wheelGestureRef = useRef<{
    startZoom: number;
    targetZoom: number;
    originInStageX: number;
    originInStageY: number;
    stageBaseLeft: number;
    stageBaseTop: number;
    anchorViewX: number;
    anchorViewY: number;
    timerId: number | null;
  } | null>(null);
  const touchPinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    currMidX: number;
    currMidY: number;
    originInStageX: number;
    originInStageY: number;
    stageBaseLeft: number;
    stageBaseTop: number;
    lastEffectiveZoom: number;
    lastRelScale: number;
  } | null>(null);
  const pointerPanRef = useRef<{
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    startAtLeftEdge: boolean;
    startAtRightEdge: boolean;
    swipingFlip: boolean;
  } | null>(null);

  const decodedTextFallback = useMemo(
    () => resource?.extractedText || decodeTextDataUrl(resource?.dataUrl),
    [resource?.extractedText, resource?.dataUrl]
  );

  const paginatedTextPages = useMemo(() => {
    if (!resource || resource.kind === 'pdf' || resource.kind === 'image') return [];
    return paginateTextContent(decodedTextFallback);
  }, [resource, decodedTextFallback]);

  const effectiveTotalPages = useMemo(() => {
    if (!resource) return 1;
    if (resource.kind === 'pdf') return Math.max(1, numPages);
    if (resource.kind === 'image') return 1;
    return Math.max(1, paginatedTextPages.length);
  }, [resource, numPages, paginatedTextPages.length]);

  const effectiveTotalPagesRef = useRef<number>(effectiveTotalPages);
  effectiveTotalPagesRef.current = effectiveTotalPages;

  const currentPageRef = useRef<number>(currentPage);
  currentPageRef.current = currentPage;

  // Annotations & page bookmarks
  const annotations = useMemo(
    () => (resource?.annotations || []).map(migrateLegacyAnnotation),
    [resource?.annotations]
  );

  const pageAnnotations = useMemo(
    () => annotations.filter((a) => a.page === currentPage),
    [annotations, currentPage]
  );

  const pageBookmarks = useMemo(
    () =>
      annotations
        .filter((a) => a.id.startsWith('bm-doc-') || (a.noteText || '').startsWith('[Bookmark]'))
        .sort((a, b) => a.page - b.page),
    [annotations]
  );

  const isCurrentPageBookmarked = pageBookmarks.some((b) => b.page === currentPage);

  // Load PDF document via pdfjs-dist when resource is PDF
  useEffect(() => {
    if (!resource || resource.kind !== 'pdf' || !resource.dataUrl) {
      setPdfDoc(null);
      setNumPages(1);
      setPdfLoadError(false);
      return;
    }
    let cancelled = false;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;
    setPdfLoadError(false);
    const bytes = decodePdfDataUrl(resource.dataUrl);
    if (!bytes) {
      setPdfLoadError(true);
      return;
    }
    const disposePdfProxy = (doc: pdfjsLib.PDFDocumentProxy) => {
      try {
        void doc.cleanup?.();
        void (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
      } catch {
        // ignore
      }
    };
    const task = pdfjsLib.getDocument({ data: bytes });
    task.promise
      .then(async (doc) => {
        if (cancelled) {
          disposePdfProxy(doc);
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        const startPage = Math.max(1, Math.min(doc.numPages, currentPageRef.current || 1));
        setCurrentPage(startPage);
        setJumpDraft(String(startPage));
        const firstPage = await doc.getPage(startPage);
        const vp = firstPage.getViewport({ scale: 1 });
        if (!cancelled) {
          setPdfDims({ w: vp.width, h: vp.height });
          // One-shot initial width fit ONLY when user has no saved zoom yet
          if (!initialFitDoneRef.current && scrollContainerRef.current) {
            initialFitDoneRef.current = true;
            const availW = Math.max(240, scrollContainerRef.current.clientWidth - 36);
            const initZ = clampZoom(Math.min(1.45, Math.max(0.55, availW / vp.width)));
            setZoom(initZ);
            if (tabId) updateTabViewState(tabId, { docZoom: initZ });
          }
        }
      })
      .catch(() => {
        if (!cancelled) setPdfLoadError(true);
      });

    return () => {
      cancelled = true;
      if (loadedDoc) disposePdfProxy(loadedDoc);
      else void task.destroy?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource?.id, resource?.kind, resource?.dataUrl]);

  // Lazy on-demand PDF text extraction: ONLY runs when Read Aloud, Text View, or Search is opened
  // (avoids burning CPU/battery parsing 60 PDF pages eagerly when user is simply reading)
  const needsPdfTextExtraction = ttsBarOpen || viewTab === 'text' || textQuery.trim().length > 0;
  useEffect(() => {
    if (!pdfDoc) {
      setPdfTextPages([]);
      return;
    }
    if (!needsPdfTextExtraction || pdfTextPages.length > 0) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const maxPages = Math.min(pdfDoc.numPages, 60);
      const collected: string[] = [];
      for (let p = 1; p <= maxPages; p += 1) {
        if (cancelled) return;
        try {
          const page = await pdfDoc.getPage(p);
          const tc = await page.getTextContent();
          const line = tc.items
            .map((it) => (it && typeof it === 'object' && 'str' in it && typeof it.str === 'string' ? it.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          collected.push(line);
        } catch {
          collected.push('');
        }
        if (p % 4 === 0) {
          await new Promise((r) => window.setTimeout(r, 0));
        }
      }
      if (!cancelled) setPdfTextPages(collected);
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, needsPdfTextExtraction, pdfTextPages.length]);

  const ttsPlainTextPages = useMemo(() => {
    if (!resource) return [];
    if (resource.kind === 'pdf') {
      if (pdfTextPages.some((p) => p.trim().length > 0)) return pdfTextPages;
      return decodedTextFallback ? paginateTextContent(decodedTextFallback) : [];
    }
    if (resource.kind === 'image') {
      return decodedTextFallback ? [decodedTextFallback] : [resource.title];
    }
    return paginatedTextPages;
  }, [resource, pdfTextPages, decodedTextFallback, paginatedTextPages]);

  // One-shot initial zoom for Image/Text docs when no saved zoom exists
  useEffect(() => {
    if (!resource || resource.kind === 'pdf' || initialFitDoneRef.current) return;
    if (scrollContainerRef.current && scrollContainerRef.current.clientWidth > 120) {
      initialFitDoneRef.current = true;
      const availW = Math.max(240, scrollContainerRef.current.clientWidth - 36);
      const initZ = clampZoom(Math.min(1.25, Math.max(0.65, availW / 640)));
      setZoom(initZ);
      if (tabId) updateTabViewState(tabId, { docZoom: initZ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource?.id, resource?.kind]);

  // Restore saved scroll position within the current page when mounting or switching back to canvas
  useEffect(() => {
    if (activeSection !== 'canvas' || viewTab !== 'viewer') return;
    const el = scrollContainerRef.current;
    if (!el || !savedView) return;
    if (savedView.docScrollX || savedView.docScrollY) {
      window.requestAnimationFrame(() => {
        if (!el || el.getClientRects().length === 0) return;
        if (savedView.docScrollX) el.scrollLeft = savedView.docScrollX;
        if (savedView.docScrollY) el.scrollTop = savedView.docScrollY;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource?.id, activeSection, viewTab]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (scrollSaveTimerRef.current !== null) window.clearTimeout(scrollSaveTimerRef.current);
      if (flipAnimTimerRef.current !== null) window.clearTimeout(flipAnimTimerRef.current);
    };
  }, []);

  // Track text selection strictly inside this Document Viewer without wiping it when toolbar/TTS buttons are clicked
  useEffect(() => {
    const syncSelection = () => {
      const root = viewerRootRef.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const anchor = range.commonAncestorContainer;
      if (!root.contains(anchor)) return;
      if (sel.isCollapsed) {
        if (scrollContainerRef.current?.contains(anchor)) {
          setSelectedExcerpt('');
        }
        return;
      }
      const txt = sel.toString().replace(/\s+\n/g, '\n').trim();
      if (txt) setSelectedExcerpt(txt);
    };
    document.addEventListener('selectionchange', syncSelection);
    return () => document.removeEventListener('selectionchange', syncSelection);
  }, []);

  const applyZoom = useCallback(
    (nextZoomRaw: number, focalViewportX?: number, focalViewportY?: number) => {
      const nextZ = clampZoom(nextZoomRaw);
      const oldZ = zoomRef.current;
      if (Math.abs(nextZ - oldZ) < 0.002) return;

      const el = scrollContainerRef.current;
      const stage = stageWrapRef.current;
      let scrollTarget: { scrollLeft: number; scrollTop: number } | null = null;
      if (el && stage) {
        const vpRect = el.getBoundingClientRect();
        const stRect = stage.getBoundingClientRect();
        const fx = focalViewportX ?? el.clientWidth / 2;
        const fy = focalViewportY ?? el.clientHeight / 2;
        const relScale = nextZ / oldZ;
        const originInStageX = vpRect.left + fx - stRect.left;
        const originInStageY = vpRect.top + fy - stRect.top;
        scrollTarget = computeCommittedPinchScroll({
          originInStageX,
          originInStageY,
          relScale,
          targetViewportX: fx,
          targetViewportY: fy,
          stagePaddingLeft: 16,
          stagePaddingTop: 16,
          nextContentWidth: stRect.width * relScale,
          nextContentHeight: stRect.height * relScale,
          viewportWidth: el.clientWidth,
          viewportHeight: el.clientHeight,
        });
      }

      if (stage) {
        stage.style.transform = '';
      }
      zoomRef.current = nextZ;
      setZoom(nextZ);
      if (zoomReadoutRef.current) {
        zoomReadoutRef.current.textContent = `${Math.round(nextZ * 100)}%`;
      }
      if (tabId) {
        updateTabViewState(tabId, { docZoom: nextZ, docFitMode: 'custom' });
      }
      if (el && scrollTarget) {
        window.requestAnimationFrame(() => {
          if (!scrollContainerRef.current) return;
          scrollContainerRef.current.scrollLeft = scrollTarget.scrollLeft;
          scrollContainerRef.current.scrollTop = scrollTarget.scrollTop;
        });
      }
    },
    [tabId, updateTabViewState]
  );

  const applyOneShotFit = (mode: 'width' | 'page' | 'actual') => {
    if (mode === 'actual') {
      applyZoom(1);
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) return;
    const padW = Math.max(220, el.clientWidth - 32);
    const padH = Math.max(200, el.clientHeight - 32);
    const baseW = resource?.kind === 'pdf' ? pdfDims.w : 640;
    const baseH = resource?.kind === 'pdf' ? pdfDims.h : 840;
    const target = mode === 'width' ? padW / baseW : Math.min(padW / baseW, padH / baseH);
    applyZoom(target);
  };

  const goToPage = useCallback(
    (pageNum: number, emitSync = true) => {
      const total = effectiveTotalPagesRef.current;
      const clamped = Math.max(1, Math.min(total, Math.round(pageNum)));
      setContinuousLimit((prevLimit) =>
        clamped > prevLimit ? Math.ceil(clamped / 12) * 12 : prevLimit
      );
      const prev = currentPageRef.current;
      if (clamped !== prev) {
        setFlipDirection(clamped > prev ? 'next' : 'prev');
        if (flipAnimTimerRef.current !== null) window.clearTimeout(flipAnimTimerRef.current);
        flipAnimTimerRef.current = window.setTimeout(() => setFlipDirection(null), 240);
      }
      currentPageRef.current = clamped;
      setCurrentPage(clamped);
      setJumpDraft(String(clamped));
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
        scrollContainerRef.current.scrollLeft = 0;
      }
      if (tabId) {
        updateTabViewState(tabId, { docPage: clamped, docScrollX: 0, docScrollY: 0 });
        if (emitSync) {
          dispatchPaneSyncEvent({
            sourceTabId: tabId,
            eventKind: 'doc-page',
            pageOrSec: clamped,
          });
        }
      }
    },
    [dispatchPaneSyncEvent, tabId, updateTabViewState]
  );

  // Listen for incoming sync jumps targeted at this document tab
  useEffect(() => {
    if (!tabId || !latestSyncCommand) return;
    if (latestSyncCommand.seq <= lastSyncSeqRef.current) return;
    if (latestSyncCommand.targetTabId !== tabId || latestSyncCommand.action !== 'jump-doc-page') return;
    lastSyncSeqRef.current = latestSyncCommand.seq;
    goToPage(latestSyncCommand.pageOrSec, false);
  }, [latestSyncCommand, goToPage, tabId]);

  // Native non-passive listeners strictly on the Document Viewer stage to:
  // 1) Block Chrome/browser two-finger pinch zoom & trackpad Ctrl+wheel zoom inside the document viewer
  // 2) Execute 60fps GPU-composited two-finger pinch + simultaneous pan & smooth Ctrl/Cmd+Wheel zooming across ALL % (incl. 100%)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || viewTab !== 'viewer') return;

    const commitPinchState = (settled: NonNullable<typeof touchPinchRef.current>) => {
      const stage = stageWrapRef.current;
      const curStageW = stage ? stage.getBoundingClientRect().width / Math.max(0.05, settled.lastRelScale) : 640;
      const curStageH = stage ? stage.getBoundingClientRect().height / Math.max(0.05, settled.lastRelScale) : 840;
      if (stage) {
        stage.style.transform = '';
      }
      const nextZ = clampZoom(settled.lastEffectiveZoom);
      const nextScroll = computeCommittedPinchScroll({
        originInStageX: settled.originInStageX,
        originInStageY: settled.originInStageY,
        relScale: nextZ / settled.startZoom,
        targetViewportX: settled.currMidX,
        targetViewportY: settled.currMidY,
        stagePaddingLeft: 16,
        stagePaddingTop: 16,
        nextContentWidth: curStageW * (nextZ / settled.startZoom),
        nextContentHeight: curStageH * (nextZ / settled.startZoom),
        viewportWidth: el.clientWidth,
        viewportHeight: el.clientHeight,
      });
      zoomRef.current = nextZ;
      setZoom(nextZ);
      if (zoomReadoutRef.current) {
        zoomReadoutRef.current.textContent = `${Math.round(nextZ * 100)}%`;
      }
      if (tabId) {
        updateTabViewState(tabId, { docZoom: nextZ, docFitMode: 'custom' });
      }
      window.requestAnimationFrame(() => {
        if (!scrollContainerRef.current) return;
        scrollContainerRef.current.scrollLeft = nextScroll.scrollLeft;
        scrollContainerRef.current.scrollTop = nextScroll.scrollTop;
      });
    };

    const commitWheelGesture = () => {
      const wg = wheelGestureRef.current;
      if (!wg) return;
      wheelGestureRef.current = null;
      const stage = stageWrapRef.current;
      const relScale = wg.targetZoom / wg.startZoom;
      const stageRect = stage ? stage.getBoundingClientRect() : null;
      const curStageW = stageRect ? stageRect.width / Math.max(0.05, relScale) : 640;
      const curStageH = stageRect ? stageRect.height / Math.max(0.05, relScale) : 840;
      if (stage) {
        stage.style.transform = '';
      }
      const nextZ = clampZoom(wg.targetZoom);
      const nextScroll = computeCommittedPinchScroll({
        originInStageX: wg.originInStageX,
        originInStageY: wg.originInStageY,
        relScale: nextZ / wg.startZoom,
        targetViewportX: wg.anchorViewX,
        targetViewportY: wg.anchorViewY,
        stagePaddingLeft: 16,
        stagePaddingTop: 16,
        nextContentWidth: curStageW * (nextZ / wg.startZoom),
        nextContentHeight: curStageH * (nextZ / wg.startZoom),
        viewportWidth: el.clientWidth,
        viewportHeight: el.clientHeight,
      });
      zoomRef.current = nextZ;
      setZoom(nextZ);
      if (zoomReadoutRef.current) {
        zoomReadoutRef.current.textContent = `${Math.round(nextZ * 100)}%`;
      }
      if (tabId) {
        updateTabViewState(tabId, { docZoom: nextZ, docFitMode: 'custom' });
      }
      window.requestAnimationFrame(() => {
        if (!scrollContainerRef.current) return;
        scrollContainerRef.current.scrollLeft = nextScroll.scrollLeft;
        scrollContainerRef.current.scrollTop = nextScroll.scrollTop;
      });
    };

    const onNativeWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const stage = stageWrapRef.current;
      const rect = el.getBoundingClientRect();
      const mult = computeWheelZoomMultiplier(e.deltaY, e.deltaMode);
      const anchorViewX = e.clientX - rect.left;
      const anchorViewY = e.clientY - rect.top;

      if (!stage) {
        applyZoom(zoomRef.current * mult, anchorViewX, anchorViewY);
        return;
      }

      if (!wheelGestureRef.current) {
        const stRect = stage.getBoundingClientRect();
        const curZ = zoomRef.current;
        wheelGestureRef.current = {
          startZoom: curZ,
          targetZoom: clampZoom(curZ * mult),
          originInStageX: e.clientX - stRect.left,
          originInStageY: e.clientY - stRect.top,
          stageBaseLeft: stRect.left - rect.left,
          stageBaseTop: stRect.top - rect.top,
          anchorViewX,
          anchorViewY,
          timerId: null,
        };
      } else {
        if (wheelGestureRef.current.timerId !== null) {
          window.clearTimeout(wheelGestureRef.current.timerId);
        }
        wheelGestureRef.current.targetZoom = clampZoom(wheelGestureRef.current.targetZoom * mult);
        wheelGestureRef.current.anchorViewX = anchorViewX;
        wheelGestureRef.current.anchorViewY = anchorViewY;
      }

      const wg = wheelGestureRef.current;
      const relScale = wg.targetZoom / wg.startZoom;
      const tx = wg.anchorViewX - wg.stageBaseLeft - wg.originInStageX * relScale;
      const ty = wg.anchorViewY - wg.stageBaseTop - wg.originInStageY * relScale;
      stage.style.transformOrigin = '0 0';
      stage.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${relScale.toFixed(5)})`;
      if (zoomReadoutRef.current) {
        zoomReadoutRef.current.textContent = `${Math.round(wg.targetZoom * 100)}%`;
      }
      wg.timerId = window.setTimeout(commitWheelGesture, 120);
    };

    const startPinchFromTouches = (t0: Touch, t1: Touch) => {
      const stage = stageWrapRef.current;
      if (!stage) return;
      const rect = el.getBoundingClientRect();
      const stRect = stage.getBoundingClientRect();
      const midClientX = (t0.clientX + t1.clientX) / 2;
      const midClientY = (t0.clientY + t1.clientY) / 2;
      const startMidX = midClientX - rect.left;
      const startMidY = midClientY - rect.top;
      touchPinchRef.current = {
        startDist: Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
        startZoom: zoomRef.current,
        startMidX,
        startMidY,
        currMidX: startMidX,
        currMidY: startMidY,
        originInStageX: midClientX - stRect.left,
        originInStageY: midClientY - stRect.top,
        stageBaseLeft: stRect.left - rect.left,
        stageBaseTop: stRect.top - rect.top,
        lastEffectiveZoom: zoomRef.current,
        lastRelScale: 1,
      };
      pinchCooldownUntilRef.current = Date.now() + 280;
      pointerPanRef.current = null;
      setSwipeHint(null);
    };

    const onNativeTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        if (wheelGestureRef.current?.timerId) {
          window.clearTimeout(wheelGestureRef.current.timerId);
          wheelGestureRef.current = null;
        }
        startPinchFromTouches(e.touches[0], e.touches[1]);
      }
    };

    const onNativeTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        if (!touchPinchRef.current) {
          startPinchFromTouches(t0, t1);
          return;
        }
        const rect = el.getBoundingClientRect();
        const stage = stageWrapRef.current;
        const p = touchPinchRef.current;
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const currMidX = (t0.clientX + t1.clientX) / 2 - rect.left;
        const currMidY = (t0.clientY + t1.clientY) / 2 - rect.top;

        const preview = computeFreeflowPinchPreview({
          startZoom: p.startZoom,
          scaleFactor: dist / p.startDist,
          minZoom: MIN_DOC_ZOOM,
          maxZoom: MAX_DOC_ZOOM,
          originInStageX: p.originInStageX,
          originInStageY: p.originInStageY,
          panDeltaX: currMidX - p.startMidX,
          panDeltaY: currMidY - p.startMidY,
        });

        p.currMidX = currMidX;
        p.currMidY = currMidY;
        p.lastEffectiveZoom = preview.effectiveZoom;
        p.lastRelScale = preview.relScale;
        pinchCooldownUntilRef.current = Date.now() + 280;

        if (stage) {
          const tx = currMidX - p.stageBaseLeft - p.originInStageX * preview.relScale;
          const ty = currMidY - p.stageBaseTop - p.originInStageY * preview.relScale;
          stage.style.transformOrigin = '0 0';
          stage.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${preview.relScale.toFixed(5)})`;
        }
        if (zoomReadoutRef.current) {
          zoomReadoutRef.current.textContent = `${Math.round(preview.effectiveZoom * 100)}%`;
        }
      }
    };

    const onNativeTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && touchPinchRef.current) {
        const settled = touchPinchRef.current;
        touchPinchRef.current = null;
        pinchCooldownUntilRef.current = Date.now() + 260;
        commitPinchState(settled);
      }
    };

    const blockSafariGesture = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };

    el.addEventListener('wheel', onNativeWheel, { passive: false });
    el.addEventListener('touchstart', onNativeTouchStart, { passive: false });
    el.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    el.addEventListener('touchend', onNativeTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onNativeTouchEnd, { passive: true });
    el.addEventListener('gesturestart', blockSafariGesture, { passive: false });
    el.addEventListener('gesturechange', blockSafariGesture, { passive: false });
    el.addEventListener('gestureend', blockSafariGesture, { passive: false });

    return () => {
      if (wheelGestureRef.current?.timerId) {
        window.clearTimeout(wheelGestureRef.current.timerId);
        wheelGestureRef.current = null;
      }
      el.removeEventListener('wheel', onNativeWheel);
      el.removeEventListener('touchstart', onNativeTouchStart);
      el.removeEventListener('touchmove', onNativeTouchMove);
      el.removeEventListener('touchend', onNativeTouchEnd);
      el.removeEventListener('touchcancel', onNativeTouchEnd);
      el.removeEventListener('gesturestart', blockSafariGesture);
      el.removeEventListener('gesturechange', blockSafariGesture);
      el.removeEventListener('gestureend', blockSafariGesture);
    };
  }, [applyZoom, tabId, updateTabViewState, viewTab]);

  // Single-pointer Pan + Left/Right Gesture Page Flip + Double-tap Zoom
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollContainerRef.current;
    if (!el || touchPinchRef.current) return;
    if (tool !== 'pan' && !(tool === 'select' && e.pointerType !== 'mouse')) return;
    if (!e.isPrimary) return;

    // On desktop mouse, allow direct drag over PDF/text spans to highlight text instead of dragging page
    const targetEl = e.target as HTMLElement | null;
    if (
      e.pointerType === 'mouse' &&
      targetEl?.closest('[data-doc-text-span="true"], pre')
    ) {
      return;
    }

    const now = Date.now();
    if (now >= pinchCooldownUntilRef.current && now - lastTapRef.current < 270) {
      const rect = el.getBoundingClientRect();
      const fx = e.clientX - rect.left;
      const fy = e.clientY - rect.top;
      if (zoomRef.current < 1.35) applyZoom(1.75, fx, fy);
      else applyOneShotFit('width');
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;

    pointerPanRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
      startAtLeftEdge: el.scrollLeft <= 3,
      startAtRightEdge: el.scrollLeft + el.clientWidth >= el.scrollWidth - 3,
      swipingFlip: false,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollContainerRef.current;
    const sess = pointerPanRef.current;
    if (!el || !sess || sess.pointerId !== e.pointerId || touchPinchRef.current) return;

    const activeSel = window.getSelection()?.toString().trim();
    if (activeSel) {
      pointerPanRef.current = null;
      setSwipeHint(null);
      return;
    }

    const dx = e.clientX - sess.startX;
    const dy = e.clientY - sess.startY;
    const flipAllowed =
      Date.now() >= pinchCooldownUntilRef.current &&
      tool === 'pan';
    const canFlipPrev = flipAllowed && sess.startAtLeftEdge && dx > 16 && currentPageRef.current > 1;
    const canFlipNext =
      flipAllowed && sess.startAtRightEdge && dx < -16 && currentPageRef.current < effectiveTotalPagesRef.current;

    if ((canFlipPrev || canFlipNext) && Math.abs(dx) > Math.abs(dy) * 1.3) {
      sess.swipingFlip = true;
      setSwipeHint({
        dir: dx > 0 ? 'prev' : 'next',
        progress: Math.min(1, Math.abs(dx) / 64),
      });
      return;
    }

    if (!sess.swipingFlip) {
      el.scrollLeft = sess.scrollLeft - dx;
      el.scrollTop = sess.scrollTop - dy;
    }
  };

  const handleViewportPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const sess = pointerPanRef.current;
    if (sess && sess.pointerId === e.pointerId) {
      const dx = e.clientX - sess.startX;
      const dy = e.clientY - sess.startY;
      const flipDir = sess.swipingFlip
        ? shouldCommitTouchPageFlip({
            dx,
            dy,
            startAtLeftEdge: sess.startAtLeftEdge,
            startAtRightEdge: sess.startAtRightEdge,
            currentPage: currentPageRef.current,
            totalPages: effectiveTotalPagesRef.current,
            nowMs: Date.now(),
            pinchCooldownUntilMs: pinchCooldownUntilRef.current,
          })
        : null;
      if (flipDir === 'prev') {
        goToPage(currentPageRef.current - 1);
      } else if (flipDir === 'next') {
        goToPage(currentPageRef.current + 1);
      }
      pointerPanRef.current = null;
      setSwipeHint(null);
    }
  };

  const handleViewportScroll = () => {
    if (activeSection !== 'canvas' || !tabId) return;
    if (scrollSaveTimerRef.current !== null) window.clearTimeout(scrollSaveTimerRef.current);
    scrollSaveTimerRef.current = window.setTimeout(() => {
      scrollSaveTimerRef.current = null;
      const el = scrollContainerRef.current;
      if (!el || el.getClientRects().length === 0) return;
      updateTabViewState(tabId, {
        docScrollX: el.scrollLeft,
        docScrollY: el.scrollTop,
        docPage: currentPageRef.current,
      });
    }, 200);
  };

  const handlePageIntrinsicDims = useCallback((dims: { w: number; h: number }) => {
    setPdfDims((prev) => (prev.w === dims.w && prev.h === dims.h ? prev : dims));
  }, []);

  const resourceIdRef = useRef<string | undefined>(resource?.id);
  resourceIdRef.current = resource?.id;
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  useEffect(() => {
    setPastHistory([]);
    setFutureHistory([]);
    setMarksFilter('all');
    setContinuousLimit(12);
  }, [resource?.id]);

  const persistAnnotations = useCallback(
    (rid: string, nextList: PdfHighlightAnnotation[], recordHistory = true) => {
      if (recordHistory) {
        setPastHistory((prev) => [...prev.slice(-29), annotationsRef.current]);
        setFutureHistory([]);
      }
      if (onSaveAnnotationsOverride) {
        onSaveAnnotationsOverride(nextList);
      } else {
        saveResourceAnnotations(rid, nextList);
      }
    },
    [onSaveAnnotationsOverride, saveResourceAnnotations]
  );

  const saveNewAnnotation = useCallback(
    (ann: PdfHighlightAnnotation) => {
      const rid = resourceIdRef.current;
      if (!rid) return;
      const openNoteTab = canvasWorkspace.tabs.find((t) => t.kind === 'note');
      const inferredNoteId =
        ann.relatedNoteId || openNoteTab?.entityId || selectedNoteId || undefined;
      const enriched: PdfHighlightAnnotation = {
        ...ann,
        relatedNoteId: inferredNoteId,
        createdAt: ann.createdAt || Date.now(),
      };
      persistAnnotations(rid, [...annotationsRef.current, enriched], true);
      showToast(`${ann.kind === 'sticky' ? 'Sticky note' : 'Annotation'} saved (Page ${ann.page})`, 'success');
    },
    [canvasWorkspace.tabs, persistAnnotations, selectedNoteId, showToast]
  );

  const eraseAnnotationIds = useCallback(
    (ids: string[], recordUndo: boolean) => {
      const rid = resourceIdRef.current;
      if (!rid || ids.length === 0) return;
      const idSet = new Set(ids);
      const next = annotationsRef.current.filter((a) => !idSet.has(a.id));
      if (next.length === annotationsRef.current.length) return;
      persistAnnotations(rid, next, recordUndo);
      if (editingSticky && idSet.has(editingSticky.id)) {
        setEditingSticky(null);
      }
    },
    [editingSticky, persistAnnotations]
  );

  const handleUndoAnnotations = useCallback(() => {
    const rid = resourceIdRef.current;
    const past = pastHistoryRef.current;
    if (!rid || past.length === 0) return;
    const prevSnapshot = past[past.length - 1];
    setPastHistory(past.slice(0, -1));
    setFutureHistory((fut) => [...fut.slice(-29), annotationsRef.current]);
    persistAnnotations(rid, prevSnapshot, false);
  }, [persistAnnotations]);

  const handleRedoAnnotations = useCallback(() => {
    const rid = resourceIdRef.current;
    const fut = futureHistoryRef.current;
    if (!rid || fut.length === 0) return;
    const restoredSnapshot = fut[fut.length - 1];
    setFutureHistory(fut.slice(0, -1));
    setPastHistory((past) => [...past.slice(-29), annotationsRef.current]);
    persistAnnotations(rid, restoredSnapshot, false);
  }, [persistAnnotations]);

  useEffect(() => {
    if (activeSection !== 'canvas') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const root = viewerRootRef.current;
      if (!root) return;
      const activeEl = document.activeElement;
      const insideViewer = (activeEl && root.contains(activeEl)) || root.matches(':hover');
      if (!insideViewer) return;

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          if (pastHistoryRef.current.length > 0) {
            e.preventDefault();
            handleUndoAnnotations();
          }
        } else if ((key === 'z' && e.shiftKey) || key === 'y') {
          if (futureHistoryRef.current.length > 0) {
            e.preventDefault();
            handleRedoAnnotations();
          }
        } else if (key === 'f') {
          e.preventDefault();
          setInlineSearchOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSection, handleRedoAnnotations, handleUndoAnnotations]);

  const handleSelectStickyPin = useCallback((ann: PdfHighlightAnnotation) => {
    setEditingSticky(ann);
    setStickyTextDraft(ann.noteText || '');
  }, []);

  const relatedItems = useMemo(() => {
    if (!resource) return [];
    const graph = buildCrossResourceRelationships({
      resources,
      notes,
      flashcards,
      mcqs,
      materialLinks: canvasWorkspace.materialLinks,
    });
    return graph.byId.get(resource.id) || [];
  }, [resource, resources, notes, flashcards, mcqs, canvasWorkspace.materialLinks]);

  const filteredTextEntries = useMemo(() => {
    if (!decodedTextFallback) return [];
    const lines = decodedTextFallback.split('\n');
    const q = textQuery.trim().toLowerCase();
    let trackedPage = 1;
    const result: Array<{ line: string; pageNum: number }> = [];
    for (const line of lines) {
      const marker = line.match(/^(?:---\s*)?(?:\[?Page\s+(\d+)\]?)/i);
      if (marker?.[1]) {
        const parsedPage = Number(marker[1]);
        if (Number.isFinite(parsedPage) && parsedPage >= 1) trackedPage = parsedPage;
      }
      if (!q || line.toLowerCase().includes(q)) {
        result.push({ line, pageNum: trackedPage });
      }
    }
    return result;
  }, [decodedTextFallback, textQuery]);

  if (!resource) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-xs text-slate-500">
        Document not found in Resource Library. It may have been deleted.
      </div>
    );
  }

  const removeAnnotation = (id: string) => {
    persistAnnotations(
      resource.id,
      annotations.filter((a) => a.id !== id)
    );
    if (editingSticky?.id === id) setEditingSticky(null);
  };

  const updateAnnotationNote = (id: string, noteText: string) => {
    persistAnnotations(
      resource.id,
      annotations.map((a) => (a.id === id ? { ...a, noteText } : a))
    );
    setEditingSticky(null);
    showToast('Annotation note updated', 'success');
  };

  const resolveActiveNote = () =>
    canvasWorkspace.tabs
      .filter((t) => t.kind === 'note')
      .map((t) => notes.find((n) => n.id === t.entityId && !n.trashed))
      .find(Boolean) ||
    notes.find((n) => n.id === selectedNoteId && !n.trashed) ||
    notes.find((n) => !n.trashed);

  // Move selected document text directly into the currently opened note (NOT a citation block)
  const handleMoveSelectionToNote = (textOverride?: string) => {
    const chosen = (textOverride ?? selectedExcerpt).trim();
    if (!chosen) {
      showToast('Select some text in the document first, then click Move to Note', 'info');
      return;
    }
    const target = resolveActiveNote();
    if (!target) {
      showToast('Open or create a Note first to receive moved text', 'info');
      return;
    }
    const paragraphsHtml = chosen
      .split(/\n{2,}/)
      .map((block) => `<p>${escapeHtml(block.trim()).replace(/\n/g, '<br/>')}</p>`)
      .join('');
    appendHtmlToNote(target.id, paragraphsHtml);
    window.getSelection()?.removeAllRanges();
    setSelectedExcerpt('');
    showToast(`Moved selected text to "${target.title || 'Note'}"`, 'success');
  };

  const handleLinkPageToA4 = (page: number) => {
    const target = resolveActiveNote();
    if (!target) {
      showToast('Create a note first to attach a linked A4 workspace', 'info');
      return;
    }
    appendHtmlToNote(
      target.id,
      `<p><strong>Linked Reference:</strong> ${escapeHtml(resource.title)} (Page ${page}) ↔ Open in A4 Studio</p>`
    );
    openInCanvas({
      kind: 'a4',
      entityId: target.id,
      title: `${target.title} (A4)`,
      subjectId: resource.subjectId || target.subjectId,
      topicId: resource.topicId || target.topicId,
      targetPane: 'new-pane',
    });
    showToast(`Linked Page ${page} to A4 Studio`, 'success');
  };

  const openQuickStudyCreator = (mode: 'flashcard' | 'mcq', excerpt: string, page: number) => {
    setQuickStudyModal({ mode, excerpt, page });
    if (mode === 'flashcard') {
      setFcPrompt(`Explain key point from ${resource.title} (Page ${page}):`);
      setFcAnswer(excerpt.slice(0, 600));
    } else {
      setMcqStem(`Based on ${resource.title} (Page ${page}): Which statement holds true?`);
      setMcqOpts([
        excerpt.slice(0, 120) || 'Correct principle',
        'Exception applies always',
        'Not applicable',
        'None of the above',
      ]);
      setMcqCorrectIdx(0);
      setMcqExplain(excerpt.slice(0, 500));
    }
  };

  const handleSubmitQuickStudy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickStudyModal) return;
    const citation = `${resource.title} · Page ${quickStudyModal.page}`;
    if (quickStudyModal.mode === 'flashcard') {
      const targetDeck =
        flashcards.find((d) => d.topicId && d.topicId === resource.topicId) ||
        flashcards.find((d) => d.subjectId === resource.subjectId) ||
        flashcards[0];
      if (targetDeck) {
        addCardToDeck(targetDeck.id, {
          question: fcPrompt.trim(),
          answer: fcAnswer.trim(),
          keyConceptTag: `Page ${quickStudyModal.page}`,
          examTip: citation,
        });
      } else {
        createFlashcardDeck({
          title: `${resource.title} Recall`,
          subjectId: resource.subjectId,
          topicId: resource.topicId,
          cards: [
            {
              question: fcPrompt.trim(),
              answer: fcAnswer.trim(),
              keyConceptTag: `Page ${quickStudyModal.page}`,
              sourceCitation: citation,
            },
          ],
        });
      }
      showToast('Flashcard created from document', 'success');
    } else {
      const cleanOpts = mcqOpts.map((o) => o.trim() || 'Option');
      const targetMcq =
        mcqs.find((d) => d.topicId && d.topicId === resource.topicId) ||
        mcqs.find((d) => d.subjectId === resource.subjectId) ||
        mcqs[0];
      const qData = {
        caseScenario: `Source: ${citation}`,
        question: mcqStem.trim(),
        options: cleanOpts,
        correctAnswer: cleanOpts[mcqCorrectIdx] || cleanOpts[0],
        explanation: mcqExplain.trim(),
      };
      if (targetMcq) addMcqQuestionToDeck(targetMcq.id, qData);
      else {
        createMcqDeck({
          title: `${resource.title} MCQs`,
          subjectId: resource.subjectId,
          topicId: resource.topicId,
          questions: [qData],
        });
      }
      showToast('MCQ created from document', 'success');
    }
    setQuickStudyModal(null);
  };

  const toGenericPct = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = genericOverlayRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleTogglePageBookmark = () => {
    const existing = pageBookmarks.filter((b) => b.page === currentPage);
    if (existing.length > 0) {
      const removeIds = new Set(existing.map((e) => e.id));
      persistAnnotations(
        resource.id,
        annotations.filter((a) => !removeIds.has(a.id))
      );
      showToast(`Removed bookmark on Page ${currentPage}`, 'info');
    } else {
      const bm: PdfHighlightAnnotation = {
        id: `bm-doc-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
        page: currentPage,
        kind: 'sticky',
        xPct: 92,
        yPct: 4,
        wPct: 4,
        hPct: 4,
        color: '#f59e0b',
        noteText: `[Bookmark] Page ${currentPage}`,
        createdAt: Date.now(),
      };
      persistAnnotations(resource.id, [...annotations, bm]);
      showToast(`Bookmarked Page ${currentPage}`, 'success');
    }
  };

  const readingProgressPct =
    effectiveTotalPages <= 1
      ? 100
      : Math.min(100, Math.max(1, Math.round((currentPage / effectiveTotalPages) * 100)));

  const matchingPageNumbers = useMemo(() => {
    const q = textQuery.trim().toLowerCase();
    if (!q) return [];
    const pages = ttsPlainTextPages;
    const matches: number[] = [];
    pages.forEach((txt, idx) => {
      if ((txt || '').toLowerCase().includes(q)) {
        matches.push(idx + 1);
      }
    });
    return matches;
  }, [textQuery, ttsPlainTextPages]);

  const stageThemeBgClass =
    docTheme === 'sepia'
      ? 'bg-[#f4ecd8] dark:bg-[#2b241b] text-[#3a2f24] dark:text-[#eadcc7]'
      : docTheme === 'night'
        ? 'bg-slate-950 text-slate-100'
        : 'bg-slate-100/95 dark:bg-slate-950';

  const pageSurfaceFilterClass =
    docTheme === 'sepia'
      ? 'sepia-[0.28] contrast-[0.97]'
      : docTheme === 'night'
        ? 'invert-[0.88] hue-rotate-180 contrast-[1.04]'
        : '';

  return (
    <div
      ref={viewerRootRef}
      data-testid={`doc-viewer-${tabId || resource.id}`}
      data-doc-version="v2"
      data-doc-theme={docTheme}
      data-doc-layout={docLayoutMode}
      data-disable-browser-zoom="true"
      className={`flex flex-col h-full min-h-0 ${stageThemeBgClass} relative transition-colors`}
    >
      {/* Upgraded v2 Glassmorphic Studio Single-Line Horizontal-Scroll Document Header Toolbar */}
      <div
        data-testid={`doc-header-toolbar-${tabId || resource.id}`}
        onWheel={(e) => {
          const el = e.currentTarget;
          if (el.scrollWidth <= el.clientWidth) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            el.scrollLeft += e.deltaY;
          }
        }}
        style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch', overscrollBehaviorX: 'contain' }}
        className="px-2.5 py-1.5 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex flex-nowrap items-center justify-between gap-2 overflow-x-auto scrollbar-none min-w-0 w-full max-w-full shrink-0 shadow-2xs"
      >
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          {/* Studio v2 Identifier Pill */}
          <span
            data-testid="doc-studio-v2-badge"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-300 shrink-0"
          >
            {driveBanner ? `${driveBanner.label} · v2` : `${sourceKindLabel || 'Doc'} Studio`}
          </span>

          {/* Segmented View Tab Switcher (Doc | Text | Marks) */}
          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 shrink-0">
            {(
              [
                { id: 'viewer', label: 'Doc' },
                { id: 'text', label: 'Text' },
                { id: 'notes', label: `Marks (${annotations.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setViewTab(t.id)}
                className={`px-2 py-0.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  viewTab === t.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Page Flip Navigation */}
          {viewTab === 'viewer' && effectiveTotalPages >= 1 && (
            <div className="inline-flex items-center gap-1 text-xs border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-0.5 bg-slate-50 dark:bg-slate-800/90 shrink-0">
              <button
                type="button"
                aria-label="Previous document page"
                disabled={currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
                className="p-0.5 disabled:opacity-35 hover:text-indigo-600 cursor-pointer shrink-0"
                title="Previous Page (or swipe right)"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  goToPage(Number(jumpDraft) || currentPage);
                }}
                className="inline-flex items-center gap-1 shrink-0"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Jump to page number"
                  value={jumpDraft}
                  onChange={(e) => setJumpDraft(sanitizeNumericDraftPure(e.target.value, false))}
                  onBlur={() => {
                    const parsed = Number(jumpDraft);
                    if (!jumpDraft.trim() || !Number.isFinite(parsed)) {
                      setJumpDraft(String(currentPage));
                      return;
                    }
                    goToPage(parsed);
                  }}
                  className="w-9 text-center font-mono text-[11px] font-bold bg-transparent focus:outline-none tabular-nums"
                />
                <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">/ {effectiveTotalPages}</span>
              </form>
              <button
                type="button"
                aria-label="Next document page"
                disabled={currentPage >= effectiveTotalPages}
                onClick={() => goToPage(currentPage + 1)}
                className="p-0.5 disabled:opacity-35 hover:text-indigo-600 cursor-pointer shrink-0"
                title="Next Page (or swipe left)"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              {effectiveTotalPages > 1 && (
                <button
                  type="button"
                  onClick={() => setThumbnailsOpen((v) => !v)}
                  className={`p-1 rounded cursor-pointer shrink-0 ${
                    thumbnailsOpen ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:text-indigo-600'
                  }`}
                  title="Toggle page outline"
                >
                  <Layers className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Smooth Scrollbar Zoom Slider */}
          {viewTab === 'viewer' && (
            <div className="inline-flex items-center gap-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5 bg-slate-50 dark:bg-slate-800/90 shrink-0">
              <button
                type="button"
                aria-label="Zoom out document"
                onClick={() => applyZoom(zoom - 0.15)}
                className="p-0.5 hover:text-indigo-600 cursor-pointer shrink-0"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                aria-label="Document zoom slider"
                data-testid="doc-zoom-slider"
                min={MIN_DOC_ZOOM}
                max={MAX_DOC_ZOOM}
                step={0.05}
                value={zoom}
                onChange={(e) => applyZoom(Number(e.target.value))}
                className="w-20 sm:w-24 accent-indigo-600 cursor-pointer shrink-0"
              />
              <button
                ref={zoomReadoutRef}
                type="button"
                data-testid="doc-zoom-readout"
                onClick={() => applyOneShotFit('actual')}
                className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums min-w-[38px] text-center cursor-pointer shrink-0"
                title="Reset to 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoom in document"
                onClick={() => applyZoom(zoom + 0.15)}
                className="p-0.5 hover:text-indigo-600 cursor-pointer shrink-0"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyOneShotFit('width')}
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap"
                title="One-shot Fit Width"
              >
                <Maximize2 className="w-2.5 h-2.5" /> W
              </button>
              <button
                type="button"
                onClick={() => applyOneShotFit('page')}
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap"
                title="One-shot Fit Page"
              >
                <Minimize2 className="w-2.5 h-2.5" /> P
              </button>
            </div>
          )}

          {/* v2 Layout Mode Switcher (1P | 2P | Scroll) */}
          {viewTab === 'viewer' && effectiveTotalPages > 1 && (
            <div
              data-testid="doc-layout-switcher"
              className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 shrink-0"
            >
              {(
                [
                  { id: 'single', label: '1P', title: 'Single-Page Flip View' },
                  { id: 'two-page', label: '2P', title: 'Two-Page Book Spread View' },
                  { id: 'continuous', label: 'Scroll', title: 'Continuous Vertical Scroll View' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`doc-layout-${m.id}`}
                  onClick={() => setDocLayoutMode(m.id)}
                  title={m.title}
                  className={`px-1.5 py-0.5 rounded text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                    docLayoutMode === m.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          {/* v2 Reading Comfort Theme Switcher (Paper | Sepia | Night) */}
          {viewTab === 'viewer' && (
            <div
              data-testid="doc-theme-switcher"
              className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 shrink-0"
            >
              {(
                [
                  { id: 'paper', label: 'Paper' },
                  { id: 'sepia', label: 'Sepia' },
                  { id: 'night', label: 'Night' },
                ] as const
              ).map((th) => (
                <button
                  key={th.id}
                  type="button"
                  data-testid={`doc-theme-${th.id}`}
                  onClick={() => setDocTheme(th.id)}
                  title={`${th.label} reading theme`}
                  className={`px-1.5 py-0.5 rounded text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                    docTheme === th.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                  }`}
                >
                  {th.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Compact Primary Controls: Search + Listen (5-Voice TTS) + Collapsible Tools + Move to Note + Bookmark */}
        <div className="flex items-center gap-1 flex-nowrap shrink-0">
          <button
            type="button"
            data-testid="doc-inline-search-btn"
            onClick={() => setInlineSearchOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              inlineSearchOpen
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
            }`}
            title="Search text across document pages"
          >
            <Search className="w-3 h-3" />
            <span className="hidden sm:inline">Find</span>
          </button>

          <button
            type="button"
            data-testid="doc-tts-toggle-btn"
            onClick={() => setTtsBarOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              ttsBarOpen
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
            }`}
            title="Listen with 5-Voice Studio Narrator"
          >
            <Volume2 className="w-3 h-3" />
            <span>Listen</span>
          </button>

          {viewTab === 'viewer' && (
            <button
              type="button"
              data-testid="doc-tools-toggle-btn"
              onClick={() => setToolsBarOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                toolsBarOpen || tool !== 'pan'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
              }`}
              title="Open markup, ink, colors, A4, link & flashcard tools"
            >
              <Sliders className="w-3 h-3" />
              <span>Tools</span>
            </button>
          )}

          {viewTab === 'viewer' && (
            <>
              <button
                type="button"
                data-testid="doc-move-to-note-btn"
                onClick={() => handleMoveSelectionToNote()}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedExcerpt
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                }`}
                title="Move selected text directly into active opened Note"
              >
                <ArrowRightToLine className="w-3 h-3" />
                <span>Move to Note</span>
              </button>

              <button
                type="button"
                onClick={handleTogglePageBookmark}
                aria-label={isCurrentPageBookmarked ? `Remove bookmark on page ${currentPage}` : `Bookmark page ${currentPage}`}
                title={isCurrentPageBookmarked ? `Bookmarked Page ${currentPage}` : `Bookmark Page ${currentPage}`}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  isCurrentPageBookmarked
                    ? 'border-amber-400 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isCurrentPageBookmarked ? <BookmarkCheck className="w-3 h-3" /> : <Bookmark className="w-3 h-3" />}
                {pageBookmarks.length > 0 && <span>({pageBookmarks.length})</span>}
              </button>
            </>
          )}

          {driveBanner?.onSwitchToInteractiveFrame && (
            <button
              type="button"
              onClick={driveBanner.onSwitchToInteractiveFrame}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
              title="Switch to interactive embedded Drive frame"
            >
              <span>Web Frame</span>
            </button>
          )}

          {driveBanner?.externalUrl && (
            <button
              type="button"
              onClick={() =>
                openInCanvas({
                  kind: 'web',
                  entityId: `browser-ext-doc-${Date.now()}`,
                  title: resource.title || 'Google Drive',
                  url: driveBanner.externalUrl,
                  subjectId: resource.subjectId,
                  topicId: resource.topicId,
                  targetPane: 'split',
                })
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              title="Open Drive item in BELIVER Canvas Browser"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Browser</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Document Search & Page Jump Bar */}
      {inlineSearchOpen && (
        <div
          data-testid="doc-inline-search-bar"
          className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
        >
          <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={textQuery}
              onChange={(e) => setTextQuery(e.target.value)}
              placeholder="Find keywords across document pages..."
              className="flex-1 bg-transparent text-xs focus:outline-none text-slate-800 dark:text-slate-100"
            />
            {textQuery && (
              <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-300 shrink-0">
                {matchingPageNumbers.length} page{matchingPageNumbers.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          {matchingPageNumbers.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto max-w-[320px] scrollbar-none">
              {matchingPageNumbers.slice(0, 12).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => goToPage(p)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10.5px] font-bold cursor-pointer ${
                    currentPage === p
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  P{p}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setInlineSearchOpen(false)}
            aria-label="Close document search"
            className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Study-Notes-Style Single-Line Tools Drawer */}
      {viewTab === 'viewer' && toolsBarOpen && (
        <div
          data-testid={`doc-tools-strip-${tabId || resource.id}`}
          onWheel={(e) => {
            const el = e.currentTarget;
            if (el.scrollWidth <= el.clientWidth) return;
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              el.scrollLeft += e.deltaY;
            }
          }}
          style={{ touchAction: 'pan-x', WebkitOverflowScrolling: 'touch', overscrollBehaviorX: 'contain' }}
          className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/95 flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none min-w-0 w-full max-w-full shrink-0"
        >
          {(
            [
              { id: 'pan', label: 'Flip/Pan', Icon: Hand },
              { id: 'select', label: 'Select', Icon: MousePointerClick },
              { id: 'highlight', label: 'Mark', Icon: Highlighter },
              { id: 'area', label: 'Box', Icon: Square },
              { id: 'underline', label: 'Line', Icon: Underline },
              { id: 'ink', label: 'Ink', Icon: PenTool },
              { id: 'sticky', label: 'Note', Icon: StickyNote },
              { id: 'eraser', label: 'Eraser', Icon: Eraser },
            ] as Array<{ id: DocTool; label: string; Icon: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`doc-tool-${id}`}
              onClick={() => setTool(id)}
              title={
                id === 'pan'
                  ? 'Swipe Left/Right to flip pages, Pan & 2-Finger Pinch Zoom'
                  : id === 'select'
                    ? 'Select text inside document to Move to Note'
                    : id === 'eraser'
                      ? 'Swipe across ink, highlights, underlines, or sticky notes to erase'
                      : `${label} annotation tool`
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                tool === id
                  ? id === 'eraser'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{label}</span>
            </button>
          ))}

          {tool !== 'pan' && tool !== 'select' && tool !== 'eraser' && (
            <DocAnnotationColorGroup
              activeColor={activeColor}
              setActiveColor={setActiveColor}
              colorPopoverOpen={colorPopoverOpen}
              setColorPopoverOpen={setColorPopoverOpen}
              addRecentColor={addRecentColor}
            />
          )}

          <button
            type="button"
            data-testid="doc-undo-btn"
            disabled={pastHistory.length === 0}
            onClick={handleUndoAnnotations}
            title="Undo annotation (Ctrl/Cmd+Z)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-3 h-3" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            data-testid="doc-redo-btn"
            disabled={futureHistory.length === 0}
            onClick={handleRedoAnnotations}
            title="Redo annotation (Ctrl/Cmd+Shift+Z)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Redo2 className="w-3 h-3" />
            <span>Redo</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !annotationsVisible;
              setAnnotationsVisible(next);
              if (tabId) updateTabViewState(tabId, { annotationsVisible: next });
            }}
            aria-label={annotationsVisible ? 'Hide annotations' : 'Show annotations'}
            title={annotationsVisible ? 'Hide annotations' : 'Show annotations'}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            {annotationsVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{annotationsVisible ? 'Shown' : 'Hidden'}</span>
          </button>

          {relatedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setRelatedOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                relatedOpen
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
              title="Open connected lectures, notes, or decks"
            >
              <Link2 className="w-3 h-3" />
              <span className="tabular-nums">{relatedItems.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleLinkPageToA4(currentPage)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
            title="Link this page to A4 Studio"
          >
            <PenTool className="w-3 h-3" /> A4
          </button>

          <button
            type="button"
            onClick={() => {
              const targetNote = resolveActiveNote();
              if (!targetNote) {
                showToast('Create a note first to link this page', 'info');
                return;
              }
              addMaterialLink({
                sourceKind: 'doc',
                sourceEntityId: resource.id,
                sourcePageOrSec: currentPage,
                targetKind: 'note',
                targetEntityId: targetNote.id,
                label: `${resource.title} p.${currentPage}`,
              });
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
            title="Link current document page to active note"
          >
            <FilePlus2 className="w-3 h-3" /> Link
          </button>

          <button
            type="button"
            onClick={() =>
              openQuickStudyCreator(
                'flashcard',
                selectedExcerpt || decodedTextFallback.slice(0, 500) || resource.title,
                currentPage
              )
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
            title="Create Flashcard from current page"
          >
            <Plus className="w-3 h-3" /> Card
          </button>
        </div>
      )}

      {/* Upgraded 5-Voice Studio TTS Control Bar */}
      {ttsBarOpen && (
        <NoteTtsControlBar
          noteId={tabId || resource.id}
          noteTitle={resource.title}
          contentHtml=""
          editorEl={null}
          plainTextPages={ttsPlainTextPages}
          activePage={currentPage}
          selectionText={selectedExcerpt}
          onSegmentPageFocus={(p) => goToPage(p, false)}
          sourceKindLabel={sourceKindLabel || 'Doc'}
          onClose={() => setTtsBarOpen(false)}
        />
      )}

      {/* Subtle Reading Progress Bar */}
      {effectiveTotalPages > 1 && (
        <div
          className="h-1 w-full bg-slate-200 dark:bg-slate-800 shrink-0 relative"
          title={`Page ${currentPage} of ${effectiveTotalPages} (${readingProgressPct}%)`}
        >
          <div
            className="h-full bg-indigo-600 transition-all duration-200"
            style={{ width: `${readingProgressPct}%` }}
          />
        </div>
      )}

      {/* Main Content Stage */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Connected Study Materials Popover */}
        {relatedOpen && relatedItems.length > 0 && (
          <div className="absolute right-3 top-3 z-30 w-72 max-w-[calc(100%-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Linked Materials ({relatedItems.length})
              </span>
              <button
                type="button"
                aria-label="Close linked materials"
                onClick={() => setRelatedOpen(false)}
                className="p-0.5 text-slate-400 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {relatedItems.map((rel) => (
              <button
                key={`${rel.kind}-${rel.id}`}
                type="button"
                onClick={() => {
                  if (rel.kind === 'note') {
                    openInCanvas({ kind: 'note', entityId: rel.id, title: rel.title, targetPane: 'split' });
                  } else if (rel.kind === 'flashcard') {
                    openInCanvas({ kind: 'flashcard', entityId: rel.id, title: rel.title, targetPane: 'split' });
                  } else if (rel.kind === 'mcq') {
                    openInCanvas({ kind: 'mcq', entityId: rel.id, title: rel.title, targetPane: 'split' });
                  } else {
                    const targetRes = resources.find((r) => r.id === rel.id);
                    if (targetRes) {
                      openInCanvas({
                        kind:
                          targetRes.kind === 'youtube'
                            ? 'youtube'
                            : targetRes.kind === 'drive' || targetRes.kind === 'web'
                              ? 'web'
                              : 'doc',
                        entityId: targetRes.id,
                        title: targetRes.title,
                        url: targetRes.url,
                        subjectId: targetRes.subjectId,
                        topicId: targetRes.topicId,
                        targetPane: 'split',
                      });
                    }
                  }
                  setRelatedOpen(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-left text-xs cursor-pointer"
              >
                <span className="truncate font-medium text-slate-800 dark:text-slate-100">{rel.title}</span>
                <span className="text-[10px] font-mono text-indigo-500 shrink-0">{rel.subtitle}</span>
              </button>
            ))}
          </div>
        )}

        {/* Page Outline Drawer */}
        {thumbnailsOpen && viewTab === 'viewer' && effectiveTotalPages > 1 && (
          <aside className="w-28 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto p-2 space-y-1.5 shrink-0">
            <div className="text-[10px] font-bold uppercase text-slate-400 px-1">Pages ({effectiveTotalPages})</div>
            {Array.from({ length: effectiveTotalPages }, (_, i) => i + 1).map((p) => {
              const pageMarks = annotations.filter((a) => a.page === p).length;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => goToPage(p)}
                  className={`w-full px-2 py-1.5 rounded-lg border text-left text-xs font-mono flex items-center justify-between cursor-pointer ${
                    currentPage === p
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                  }`}
                >
                  <span>P{p}</span>
                  {pageMarks > 0 && <span className="text-[10px] opacity-80">{pageMarks}m</span>}
                </button>
              );
            })}
          </aside>
        )}

        {/* Single-Page Swipe/Pinch Viewer Stage */}
        {viewTab === 'viewer' && (
          <div className="flex-1 min-w-0 min-h-0 w-full overflow-hidden flex flex-col relative">
            <div
              ref={scrollContainerRef}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' && currentPage > 1) {
                  e.preventDefault();
                  goToPage(currentPage - 1);
                } else if (e.key === 'ArrowRight' && currentPage < effectiveTotalPages) {
                  e.preventDefault();
                  goToPage(currentPage + 1);
                }
              }}
              onPointerDown={handleViewportPointerDown}
              onPointerMove={handleViewportPointerMove}
              onPointerUp={handleViewportPointerUpOrCancel}
              onPointerCancel={handleViewportPointerUpOrCancel}
              onScroll={handleViewportScroll}
              style={{ touchAction: 'none' }}
              data-testid="doc-scroll-stage"
              data-doc-zoom={zoom.toFixed(2)}
              className={`flex-1 min-h-0 overflow-auto p-4 relative focus:outline-none flex flex-col ${
                tool === 'pan'
                  ? 'cursor-grab active:cursor-grabbing'
                  : tool === 'select'
                    ? 'cursor-text'
                    : 'cursor-crosshair'
              }`}
            >
              {/* Swipe Page Flip Edge Indicator */}
              {swipeHint && (
                <div
                  className={`pointer-events-none fixed top-1/2 -translate-y-1/2 z-30 px-3 py-1.5 rounded-xl bg-slate-900/90 text-white text-xs font-bold shadow-xl border border-white/15 ${
                    swipeHint.dir === 'prev' ? 'left-6' : 'right-6'
                  }`}
                  style={{ opacity: Math.max(0.45, swipeHint.progress) }}
                >
                  {swipeHint.dir === 'prev'
                    ? `← Page ${currentPage - 1}`
                    : `Page ${currentPage + 1} →`}
                </div>
              )}

              {/* Floating Selection Action Bar */}
              {selectedExcerpt && (
                <div className="sticky top-2 z-30 flex justify-center pointer-events-none mb-2 shrink-0">
                  <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/95 text-white shadow-2xl border border-white/15 text-xs">
                    <span className="max-w-[180px] truncate text-slate-300 font-mono text-[11px]">
                      “{selectedExcerpt}”
                    </span>
                    <button
                      type="button"
                      onClick={() => handleMoveSelectionToNote(selectedExcerpt)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                    >
                      <ArrowRightToLine className="w-3 h-3" /> Move to Note
                    </button>
                    <button
                      type="button"
                      aria-label="Clear selection"
                      onClick={() => {
                        window.getSelection()?.removeAllRanges();
                        setSelectedExcerpt('');
                      }}
                      className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div
                ref={stageWrapRef}
                data-testid="doc-zoom-stage-wrap"
                style={{ transformOrigin: '0 0', willChange: 'transform' }}
                className={`m-auto shrink-0 flex items-center justify-center ${
                  resource.kind === 'pdf' && pdfLoadError ? 'w-full h-full' : 'w-fit'
                } ${pageSurfaceFilterClass} ${
                  flipDirection === 'next'
                    ? 'translate-x-1'
                    : flipDirection === 'prev'
                      ? '-translate-x-1'
                      : ''
                }`}
              >
                {resource.kind === 'pdf' && pdfDoc && !pdfLoadError ? (
                  docLayoutMode === 'two-page' && effectiveTotalPages > 1 ? (
                    <div className="flex flex-wrap items-start justify-center gap-4">
                      <PdfSinglePageSurface
                        key={`${resource.id}-spread-p${currentPage}`}
                        pdfDoc={pdfDoc}
                        pageNumber={currentPage}
                        zoom={zoom * 0.85}
                        onPageIntrinsicDims={handlePageIntrinsicDims}
                        annotations={annotations.filter((a) => a.page === currentPage)}
                        annotationsVisible={annotationsVisible}
                        tool={tool}
                        activeColor={activeColor}
                        onSaveAnnotation={saveNewAnnotation}
                        onEraseAnnotations={eraseAnnotationIds}
                        onSelectSticky={handleSelectStickyPin}
                      />
                      {currentPage + 1 <= effectiveTotalPages && (
                        <PdfSinglePageSurface
                          key={`${resource.id}-spread-p${currentPage + 1}`}
                          pdfDoc={pdfDoc}
                          pageNumber={currentPage + 1}
                          zoom={zoom * 0.85}
                          onPageIntrinsicDims={handlePageIntrinsicDims}
                          annotations={annotations.filter((a) => a.page === currentPage + 1)}
                          annotationsVisible={annotationsVisible}
                          tool={tool}
                          activeColor={activeColor}
                          onSaveAnnotation={saveNewAnnotation}
                          onEraseAnnotations={eraseAnnotationIds}
                          onSelectSticky={handleSelectStickyPin}
                        />
                      )}
                    </div>
                  ) : docLayoutMode === 'continuous' && effectiveTotalPages > 1 ? (
                    <div className="flex flex-col items-center gap-5 py-2">
                      {Array.from(
                        { length: Math.min(effectiveTotalPages, continuousLimit) },
                        (_, idx) => idx + 1
                      ).map((pageNum) => (
                        <PdfSinglePageSurface
                          key={`${resource.id}-cont-p${pageNum}`}
                          pdfDoc={pdfDoc}
                          pageNumber={pageNum}
                          zoom={zoom}
                          onPageIntrinsicDims={pageNum === 1 ? handlePageIntrinsicDims : () => {}}
                          annotations={annotations.filter((a) => a.page === pageNum)}
                          annotationsVisible={annotationsVisible}
                          tool={tool}
                          activeColor={activeColor}
                          onSaveAnnotation={saveNewAnnotation}
                          onEraseAnnotations={eraseAnnotationIds}
                          onSelectSticky={handleSelectStickyPin}
                        />
                      ))}
                      {continuousLimit < effectiveTotalPages && (
                        <div className="flex items-center gap-2 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              setContinuousLimit((n) => Math.min(effectiveTotalPages, n + 12))
                            }
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Load Next {Math.min(12, effectiveTotalPages - continuousLimit)} Pages
                          </button>
                          <button
                            type="button"
                            onClick={() => setContinuousLimit(effectiveTotalPages)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                          >
                            Show All ({effectiveTotalPages - continuousLimit} left)
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <PdfSinglePageSurface
                      key={`${resource.id}-single-p${currentPage}`}
                      pdfDoc={pdfDoc}
                      pageNumber={currentPage}
                      zoom={zoom}
                      onPageIntrinsicDims={handlePageIntrinsicDims}
                      annotations={pageAnnotations}
                      annotationsVisible={annotationsVisible}
                      tool={tool}
                      activeColor={activeColor}
                      onSaveAnnotation={saveNewAnnotation}
                      onEraseAnnotations={eraseAnnotationIds}
                      onSelectSticky={handleSelectStickyPin}
                    />
                  )
                ) : resource.kind === 'pdf' && pdfLoadError && resource.dataUrl ? (
                  <div className="w-full h-full flex flex-col gap-2">
                    <div className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Using native browser PDF fallback for "{resource.title}".
                      </span>
                      <div className="flex items-center gap-1.5">
                        {decodedTextFallback && (
                          <button
                            type="button"
                            onClick={() => setViewTab('text')}
                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                          >
                            Extracted Text
                          </button>
                        )}
                        <a
                          href={resource.dataUrl}
                          download={`${resource.title || 'document'}.pdf`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold"
                        >
                          <Download className="w-3 h-3" /> Download
                        </a>
                      </div>
                    </div>
                    <iframe src={resource.dataUrl} title={resource.title} className="flex-1 w-full min-h-[420px] border-0 bg-white rounded-xl" />
                  </div>
                ) : resource.kind === 'image' && resource.dataUrl ? (
                  <div
                    style={{ width: `${Math.round(640 * zoom)}px` }}
                    className="relative bg-white rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0"
                  >
                    <img src={resource.dataUrl} alt={resource.title} className="w-full h-auto block select-none" draggable={false} />
                    <AnnotationSvgOverlay
                      overlayRef={genericOverlayRef}
                      annotations={annotations.filter((a) => a.page === 1)}
                      annotationsVisible={annotationsVisible}
                      tool={tool}
                      activeColor={activeColor}
                      dragBox={genericDragBox}
                      inkDraft={genericInkDraft}
                      eraserCursor={genericEraserCursor}
                      onPointerDown={(e) => {
                        if (tool === 'pan' || tool === 'select') return;
                        e.stopPropagation();
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore capture issues
                        }
                        const pt = toGenericPct(e);
                        if (tool === 'eraser') {
                          genericEraserActiveRef.current = true;
                          genericEraserUndoRef.current = false;
                          setGenericEraserCursor(pt);
                          const hits = findDocAnnotationsHitByEraserPct(annotations, 1, pt.x, pt.y, 2.8);
                          if (hits.size > 0) {
                            genericEraserUndoRef.current = true;
                            eraseAnnotationIds(Array.from(hits), true);
                          }
                          return;
                        }
                        if (tool === 'sticky') {
                          const ann: PdfHighlightAnnotation = {
                            id: `ann-${Date.now()}`,
                            page: 1,
                            kind: 'sticky',
                            xPct: pt.x,
                            yPct: pt.y,
                            wPct: 4,
                            hPct: 4,
                            color: activeColor,
                            noteText: 'Image sticky note',
                          };
                          saveNewAnnotation(ann);
                          setEditingSticky(ann);
                          setStickyTextDraft(ann.noteText || '');
                        } else if (tool === 'ink') setGenericInkDraft([pt]);
                        else setGenericDragBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
                      }}
                      onPointerMove={(e) => {
                        const pt = toGenericPct(e);
                        if (tool === 'eraser') {
                          setGenericEraserCursor(pt);
                          if (genericEraserActiveRef.current) {
                            const hits = findDocAnnotationsHitByEraserPct(annotations, 1, pt.x, pt.y, 2.8);
                            if (hits.size > 0) {
                              eraseAnnotationIds(Array.from(hits), !genericEraserUndoRef.current);
                              genericEraserUndoRef.current = true;
                            }
                          }
                          return;
                        }
                        if (tool === 'ink' && genericInkDraft) {
                          setGenericInkDraft(appendFilteredStrokePoint(genericInkDraft, pt, 0.24));
                        } else if (genericDragBox) {
                          setGenericDragBox({ ...genericDragBox, x2: pt.x, y2: pt.y });
                        }
                      }}
                      onPointerUp={() => {
                        genericEraserActiveRef.current = false;
                        genericEraserUndoRef.current = false;
                        if (tool === 'ink' && genericInkDraft && genericInkDraft.length > 1) {
                          const xs = genericInkDraft.map((p) => p.x);
                          const ys = genericInkDraft.map((p) => p.y);
                          saveNewAnnotation({
                            id: `ann-${Date.now()}`,
                            page: 1,
                            kind: 'ink',
                            xPct: Math.min(...xs),
                            yPct: Math.min(...ys),
                            wPct: Math.max(1, Math.max(...xs) - Math.min(...xs)),
                            hPct: Math.max(1, Math.max(...ys) - Math.min(...ys)),
                            pointsPct: genericInkDraft,
                            color: activeColor,
                          });
                        } else if (genericDragBox) {
                          const wPct = Math.abs(genericDragBox.x2 - genericDragBox.x1);
                          const hPct = Math.abs(genericDragBox.y2 - genericDragBox.y1);
                          if (wPct >= 1.5) {
                            saveNewAnnotation({
                              id: `ann-${Date.now()}`,
                              page: 1,
                              kind: tool === 'underline' || tool === 'area' ? tool : 'highlight',
                              xPct: Math.min(genericDragBox.x1, genericDragBox.x2),
                              yPct: Math.min(genericDragBox.y1, genericDragBox.y2),
                              wPct,
                              hPct: tool === 'underline' ? Math.max(1.2, Math.min(hPct, 4)) : Math.max(1, hPct),
                              color: activeColor,
                            });
                          }
                        }
                        setGenericInkDraft(null);
                        setGenericDragBox(null);
                      }}
                      onPointerLeave={() => {
                        genericEraserActiveRef.current = false;
                        genericEraserUndoRef.current = false;
                        setGenericEraserCursor(null);
                      }}
                      onSelectSticky={(ann) => {
                        setEditingSticky(ann);
                        setStickyTextDraft(ann.noteText || '');
                      }}
                    />
                  </div>
                ) : (
                  <div
                    style={{ width: `${Math.round(Math.max(300, 640 * zoom))}px` }}
                    className="relative bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shrink-0"
                  >
                    <pre className="whitespace-pre-wrap font-sans text-xs md:text-sm text-slate-800 dark:text-slate-200 leading-relaxed select-text">
                      {paginatedTextPages[currentPage - 1] || decodedTextFallback || 'Document loaded.'}
                    </pre>
                    <AnnotationSvgOverlay
                      overlayRef={genericOverlayRef}
                      annotations={pageAnnotations}
                      annotationsVisible={annotationsVisible}
                      tool={tool}
                      activeColor={activeColor}
                      dragBox={genericDragBox}
                      inkDraft={genericInkDraft}
                      eraserCursor={genericEraserCursor}
                      onPointerDown={(e) => {
                        if (tool === 'pan' || tool === 'select') return;
                        e.stopPropagation();
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore capture issues
                        }
                        const pt = toGenericPct(e);
                        if (tool === 'eraser') {
                          genericEraserActiveRef.current = true;
                          genericEraserUndoRef.current = false;
                          setGenericEraserCursor(pt);
                          const hits = findDocAnnotationsHitByEraserPct(annotations, currentPage, pt.x, pt.y, 2.8);
                          if (hits.size > 0) {
                            genericEraserUndoRef.current = true;
                            eraseAnnotationIds(Array.from(hits), true);
                          }
                          return;
                        }
                        if (tool === 'sticky') {
                          const ann: PdfHighlightAnnotation = {
                            id: `ann-${Date.now()}`,
                            page: currentPage,
                            kind: 'sticky',
                            xPct: pt.x,
                            yPct: pt.y,
                            wPct: 4,
                            hPct: 4,
                            color: activeColor,
                            noteText: `Document note (Page ${currentPage})`,
                          };
                          saveNewAnnotation(ann);
                          setEditingSticky(ann);
                          setStickyTextDraft(ann.noteText || '');
                        } else if (tool === 'ink') setGenericInkDraft([pt]);
                        else setGenericDragBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
                      }}
                      onPointerMove={(e) => {
                        const pt = toGenericPct(e);
                        if (tool === 'eraser') {
                          setGenericEraserCursor(pt);
                          if (genericEraserActiveRef.current) {
                            const hits = findDocAnnotationsHitByEraserPct(annotations, currentPage, pt.x, pt.y, 2.8);
                            if (hits.size > 0) {
                              eraseAnnotationIds(Array.from(hits), !genericEraserUndoRef.current);
                              genericEraserUndoRef.current = true;
                            }
                          }
                          return;
                        }
                        if (tool === 'ink' && genericInkDraft) {
                          setGenericInkDraft(appendFilteredStrokePoint(genericInkDraft, pt, 0.24));
                        } else if (genericDragBox) {
                          setGenericDragBox({ ...genericDragBox, x2: pt.x, y2: pt.y });
                        }
                      }}
                      onPointerUp={() => {
                        genericEraserActiveRef.current = false;
                        genericEraserUndoRef.current = false;
                        if (tool === 'ink' && genericInkDraft && genericInkDraft.length > 1) {
                          const xs = genericInkDraft.map((p) => p.x);
                          const ys = genericInkDraft.map((p) => p.y);
                          saveNewAnnotation({
                            id: `ann-${Date.now()}`,
                            page: currentPage,
                            kind: 'ink',
                            xPct: Math.min(...xs),
                            yPct: Math.min(...ys),
                            wPct: Math.max(1, Math.max(...xs) - Math.min(...xs)),
                            hPct: Math.max(1, Math.max(...ys) - Math.min(...ys)),
                            pointsPct: genericInkDraft,
                            color: activeColor,
                          });
                        } else if (genericDragBox) {
                          const wPct = Math.abs(genericDragBox.x2 - genericDragBox.x1);
                          const hPct = Math.abs(genericDragBox.y2 - genericDragBox.y1);
                          if (wPct >= 1.5) {
                            saveNewAnnotation({
                              id: `ann-${Date.now()}`,
                              page: currentPage,
                              kind: tool === 'underline' || tool === 'area' ? tool : 'highlight',
                              xPct: Math.min(genericDragBox.x1, genericDragBox.x2),
                              yPct: Math.min(genericDragBox.y1, genericDragBox.y2),
                              wPct,
                              hPct: tool === 'underline' ? Math.max(1.2, Math.min(hPct, 4)) : Math.max(1, hPct),
                              color: activeColor,
                            });
                          }
                        }
                        setGenericInkDraft(null);
                        setGenericDragBox(null);
                      }}
                      onPointerLeave={() => {
                        genericEraserActiveRef.current = false;
                        genericEraserUndoRef.current = false;
                        setGenericEraserCursor(null);
                      }}
                      onSelectSticky={(ann) => {
                        setEditingSticky(ann);
                        setStickyTextDraft(ann.noteText || '');
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Page-Flip Bar for Multi-Page Docs */}
            {effectiveTotalPages > 1 && (
              <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => goToPage(currentPage - 1)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <input
                  type="range"
                  aria-label="Document page scrubber"
                  min={1}
                  max={effectiveTotalPages}
                  step={1}
                  value={currentPage}
                  onChange={(e) => goToPage(Number(e.target.value))}
                  className="flex-1 accent-indigo-600 cursor-pointer"
                />
                <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                  Page {currentPage} / {effectiveTotalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= effectiveTotalPages}
                  onClick={() => goToPage(currentPage + 1)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold disabled:opacity-35 cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Extracted Text View with Search + Move to Note */}
        {viewTab === 'text' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={textQuery}
                  onChange={(e) => setTextQuery(e.target.value)}
                  placeholder="Search inside document text..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              {decodedTextFallback && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      handleMoveSelectionToNote(selectedExcerpt || decodedTextFallback.slice(0, 1200))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CopyPlus className="w-3.5 h-3.5" /> {selectedExcerpt ? 'Move Selection to Note' : 'Move Excerpt to Note'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickStudyCreator('flashcard', selectedExcerpt || decodedTextFallback.slice(0, 600), currentPage)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-violet-500" /> + Card
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickStudyCreator('mcq', selectedExcerpt || decodedTextFallback.slice(0, 500), currentPage)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    <ListChecks className="w-3.5 h-3.5 text-amber-500" /> + MCQ
                  </button>
                </div>
              )}
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs leading-relaxed select-text space-y-1">
              {filteredTextEntries.length > 0 ? (
                filteredTextEntries.map((entry, idx) => (
                  <div
                    key={`${entry.pageNum}-${idx}`}
                    className="flex items-start justify-between gap-2 py-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-1"
                  >
                    <span className="whitespace-pre-wrap flex-1">{entry.line || ' '}</span>
                    {textQuery.trim() && resource.kind === 'pdf' && (
                      <button
                        type="button"
                        onClick={() => {
                          setViewTab('viewer');
                          goToPage(entry.pageNum);
                        }}
                        className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300 text-[10px] font-mono shrink-0 cursor-pointer"
                      >
                        P{entry.pageNum}
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-slate-500">No matching extracted text content in this document.</p>
              )}
            </div>
          </div>
        )}

        {/* Saved Annotations & Margin Comments Drawer */}
        {viewTab === 'notes' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {annotations.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: `All (${annotations.length})` },
                      { id: 'current-page', label: `Page ${currentPage}` },
                      { id: 'highlights', label: 'Highlights' },
                      { id: 'ink', label: 'Ink' },
                      { id: 'notes', label: 'Notes' },
                    ] as Array<{ id: DocMarksFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      data-testid={`doc-marks-filter-${f.id}`}
                      onClick={() => setMarksFilter(f.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        marksFilter === f.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="doc-export-marks-btn"
                    onClick={() => {
                      const html = buildPdfMarksExportHtml({
                        title: resource.title,
                        resourceUrl: resource.url,
                        annotations,
                      });
                      if (!html) {
                        showToast('Add a highlight, ink mark, or note first to export', 'info');
                        return;
                      }
                      const target = resolveActiveNote();
                      if (!target) {
                        showToast('Open or create a Note first to export annotations', 'info');
                        return;
                      }
                      appendHtmlToNote(target.id, html);
                      showToast(`Exported annotations to "${target.title || 'Note'}"`, 'success');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <ArrowRightToLine className="w-3 h-3" /> Export Marks to Note
                  </button>
                  {hasClearablePageMarks(annotations, currentPage) && (
                    <button
                      type="button"
                      data-testid="doc-clear-page-marks-btn"
                      onClick={() => {
                        persistAnnotations(
                          resource.id,
                          filterOutClearablePageMarks(annotations, currentPage),
                          true
                        );
                        showToast(`Cleared marks on Page ${currentPage}`, 'info');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-300 dark:border-rose-800 text-rose-600 text-[11px] font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Clear P{currentPage}
                    </button>
                  )}
                </div>
              </div>
            )}
            {annotations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                No highlights, underlines, ink marks, or sticky notes yet. Select any annotation tool in Doc view to mark directly on pages.
              </div>
            ) : (
              (() => {
                const scopedMarks = filterDocAnnotationsByScope(annotations, marksFilter, currentPage);
                if (scopedMarks.length === 0) {
                  return (
                    <div className="p-6 text-center text-xs text-slate-500 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                      No annotations match the "{marksFilter}" filter.
                    </div>
                  );
                }
                return scopedMarks.map((ann, idx) => {
                  const primaryText = ann.excerptText || ann.noteText;
                  return (
                    <div
                      key={ann.id}
                      className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="w-3 h-3 rounded-sm shrink-0 border border-black/15" style={{ backgroundColor: ann.color }} />
                        <div className="min-w-0">
                          <div className="font-semibold truncate text-slate-900 dark:text-slate-100">
                            {ann.noteText || ann.excerptText || `${(ann.kind || 'highlight').toUpperCase()} Mark #${idx + 1}`}
                          </div>
                          {ann.excerptText && ann.noteText && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate italic">
                              “{ann.excerptText}”
                            </div>
                          )}
                          <div className="text-[10px] font-mono text-slate-400">
                            Page {ann.page} · {ann.kind}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setViewTab('viewer');
                            goToPage(ann.page);
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
                        >
                          Go P{ann.page}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSticky(ann);
                            setStickyTextDraft(ann.noteText || '');
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:border-indigo-400 cursor-pointer"
                        >
                          Edit
                        </button>
                        {ann.relatedNoteId && notes.some((n) => n.id === ann.relatedNoteId && !n.trashed) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedNoteId(ann.relatedNoteId!);
                              setActiveSection('notes');
                            }}
                            className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                          >
                            Open Note
                          </button>
                        )}
                        {primaryText && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleMoveSelectionToNote(primaryText)}
                              className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                            >
                              Move to Note
                            </button>
                            <button
                              type="button"
                              onClick={() => openQuickStudyCreator('flashcard', primaryText, ann.page)}
                              className="px-2 py-1 rounded bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-300 text-[11px] font-semibold cursor-pointer"
                            >
                              +Card
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          aria-label="Delete highlight"
                          onClick={() => removeAnnotation(ann.id)}
                          className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </div>
        )}
      </div>

      {/* Inline Margin Comment / Sticky Note Popover */}
      {editingSticky && (
        <div className="absolute inset-0 z-30 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateAnnotationNote(editingSticky.id, stickyTextDraft.trim());
            }}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-xs text-slate-900 dark:text-white">
                Page {editingSticky.page} Margin Comment ({editingSticky.kind || 'mark'})
              </span>
              <button
                type="button"
                aria-label="Close comment dialog"
                onClick={() => setEditingSticky(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              autoFocus
              value={stickyTextDraft}
              onChange={(e) => setStickyTextDraft(e.target.value)}
              placeholder="Write annotation note, section ref, or mnemonic..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {stickyTextDraft.trim() && (
                  <button
                    type="button"
                    onClick={() => handleMoveSelectionToNote(stickyTextDraft)}
                    className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Move to Note
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeAnnotation(editingSticky.id)}
                  className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 text-[11px] font-semibold cursor-pointer"
                >
                  Delete
                </button>
              </div>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Save Note
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Document -> Flashcard / MCQ Quick Creator Modal */}
      {quickStudyModal && (
        <div className="absolute inset-0 z-30 bg-slate-950/65 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitQuickStudy}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 shadow-2xl space-y-3 max-h-[90%] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-xs text-slate-900 dark:text-white">
                Create {quickStudyModal.mode === 'flashcard' ? 'Flashcard' : 'MCQ'} from Page {quickStudyModal.page}
              </h4>
              <button
                type="button"
                aria-label="Close creator"
                onClick={() => setQuickStudyModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {quickStudyModal.mode === 'flashcard' ? (
              <>
                <textarea
                  rows={2}
                  required
                  value={fcPrompt}
                  onChange={(e) => setFcPrompt(e.target.value)}
                  placeholder="Front Question Prompt..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <textarea
                  rows={3}
                  required
                  value={fcAnswer}
                  onChange={(e) => setFcAnswer(e.target.value)}
                  placeholder="Recall Answer..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </>
            ) : (
              <>
                <textarea
                  rows={2}
                  required
                  value={mcqStem}
                  onChange={(e) => setMcqStem(e.target.value)}
                  placeholder="Question stem..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <div className="grid grid-cols-1 gap-1.5">
                  {mcqOpts.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name="quick-mcq-correct"
                        checked={mcqCorrectIdx === idx}
                        onChange={() => setMcqCorrectIdx(idx)}
                      />
                      <input
                        type="text"
                        required
                        value={opt}
                        onChange={(e) => {
                          const next = [...mcqOpts];
                          next[idx] = e.target.value;
                          setMcqOpts(next);
                        }}
                        className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={mcqExplain}
                  onChange={(e) => setMcqExplain(e.target.value)}
                  placeholder="Explanation..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickStudyModal(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Add to Deck
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function DocAnnotationColorGroup({
  activeColor,
  setActiveColor,
  colorPopoverOpen,
  setColorPopoverOpen,
  addRecentColor,
}: {
  activeColor: string;
  setActiveColor: (css: string) => void;
  colorPopoverOpen: boolean;
  setColorPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  addRecentColor: (css: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [popoverPos, setPopoverPos] = useState<ClampedPopoverPosition | null>(null);

  const recomputePos = useCallback(() => {
    const el = wrapRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    setPopoverPos(
      computeClampedPopoverPosition({
        anchorRect: rect,
        popoverWidth: 268,
        popoverHeight: 375,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      })
    );
  }, []);

  useEffect(() => {
    if (!colorPopoverOpen) return;
    recomputePos();
    const onReflow = () => recomputePos();
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [colorPopoverOpen, recomputePos]);

  return (
    <div ref={wrapRef} className="inline-flex items-center gap-1 px-1.5 relative">
      {['#fde047', '#86efac', '#7dd3fc', '#fda4af'].map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Color ${c}`}
          onClick={() => setActiveColor(c)}
          className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
            activeColor === c ? 'ring-2 ring-slate-900 dark:ring-white' : 'border-slate-300'
          }`}
          style={{ backgroundColor: c }}
        />
      ))}
      <RainbowColorButton
        size="sm"
        testId="doc-pro-color-trigger"
        ariaLabel="Custom PDF annotation color"
        color={activeColor}
        active={colorPopoverOpen}
        onClick={() => {
          recomputePos();
          setColorPopoverOpen((v) => !v);
        }}
      />
      {colorPopoverOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => {
              addRecentColor(activeColor);
              setColorPopoverOpen(false);
            }}
            className="fixed inset-0 z-[65]"
          />
          <div
            style={
              popoverPos
                ? {
                    position: 'fixed',
                    left: `${popoverPos.left}px`,
                    top: `${popoverPos.top}px`,
                    width: `${popoverPos.width}px`,
                    maxHeight: `${popoverPos.maxHeight}px`,
                  }
                : { position: 'fixed', left: '16px', top: '80px', maxHeight: '80vh' }
            }
            className="z-[70] overflow-y-auto rounded-2xl shadow-2xl"
          >
            <ProColorPicker
              testId="doc-pro-color-picker"
              value={activeColor}
              onChange={(nextCss) => setActiveColor(nextCss)}
            />
          </div>
        </>
      )}
    </div>
  );
}
