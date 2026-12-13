import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  Hand,
  HardDrive,
  Highlighter,
  Link2,
  ListChecks,
  Moon,
  MousePointerClick,
  NotebookPen,
  Pencil,
  Presentation,
  Redo2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  StickyNote,
  Sun,
  SunDim,
  Trash2,
  Undo2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { resolveApiUrl } from '../../lib/apiConfig';
import {
  appendFilteredStrokePoint,
  clampDriveZoom,
  computeOneFingerPanScroll,
  computePinchZoomTransform,
  computeTwoFingerDistance,
  computeTwoFingerMidpoint,
  contentNormalizedToViewportPx,
  drawSmoothStrokeOnCanvas,
  findStrokesHitByEraser,
  getEraserPixelRadius,
  screenPointToContentNormalized,
  type DriveMarkupPin,
  type DriveMarkupSize,
  type DriveMarkupStore,
  type DriveMarkupStroke,
  type DriveMarkupTool,
  type DrivePoint,
} from '../../lib/driveViewerEngine';
import {
  buildPdfMarksExportHtml,
  resolveDriveMarkupStorageKey,
} from '../../lib/pdfAnnotatorEngine';
import { classifyDriveUrl, parseStudyUrl, sanitizeExternalUrl } from '../../lib/urlHelpers';
import type { CanvasTab, PdfHighlightAnnotation, ResourceKind, StudyResource } from '../../types/study';
import { NoteTtsControlBar } from '../notes/NoteTtsControlBar';
import { CanvasDocPane } from './CanvasDocPane';
import {
  getWebDriveController,
  notifyWebDriveSlotsLayoutMoved,
  registerWebDriveSlot,
} from './webDriveSessionRegistry';

type DriveComfortMode = 'original' | 'warm' | 'dim';
type DriveViewEngine = 'live' | 'reader' | 'companion';
type DriveZoomPanMode = 'auto' | 'pan' | 'interact';

interface ProxyDocPayload {
  kind: ResourceKind;
  dataUrl?: string;
  extractedText?: string;
  filename?: string;
}

interface OverlayRect {
  left: number;
  top: number;
  width: number;
  height: number;
  clipPath?: string;
}

const DRIVE_MARKUP_STORAGE_KEY = 'beliver.drive.markup.v1';
const DRIVE_READER_ANNOTATIONS_KEY = 'beliver.drive.readerAnnotations.v1';
const MARKUP_SWATCHES = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#0f172a'] as const;

function loadDriveReaderAnnotations(key: string): PdfHighlightAnnotation[] {
  if (typeof window === 'undefined' || !key) return [];
  try {
    const raw = window.localStorage.getItem(`${DRIVE_READER_ANNOTATIONS_KEY}:${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PdfHighlightAnnotation[]) : [];
  } catch {
    return [];
  }
}

function saveDriveReaderAnnotations(key: string, items: PdfHighlightAnnotation[]) {
  if (typeof window === 'undefined' || !key) return;
  try {
    window.localStorage.setItem(`${DRIVE_READER_ANNOTATIONS_KEY}:${key}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadDriveMarkup(key: string): DriveMarkupStore {
  if (typeof window === 'undefined' || !key) return { strokes: [], pins: [] };
  try {
    const raw = window.localStorage.getItem(`${DRIVE_MARKUP_STORAGE_KEY}:${key}`);
    if (!raw) return { strokes: [], pins: [] };
    const parsed = JSON.parse(raw);
    const rawStrokes = Array.isArray(parsed?.strokes) ? parsed.strokes : [];
    const strokes: DriveMarkupStroke[] = rawStrokes
      .filter((s: unknown) => Boolean(s && typeof s === 'object'))
      .map((s: Record<string, unknown>, idx: number) => ({
        id: typeof s.id === 'string' ? s.id : `stroke-migrated-${idx}`,
        tool: s.tool === 'highlight' ? 'highlight' : 'pen',
        color: typeof s.color === 'string' ? s.color : '#ef4444',
        size: s.size === 'sm' || s.size === 'lg' ? s.size : 'md',
        page: typeof s.page === 'number' ? s.page : 1,
        points: Array.isArray(s.points)
          ? s.points.filter(
              (pt: unknown): pt is DrivePoint =>
                Boolean(pt && typeof pt === 'object' && typeof (pt as DrivePoint).x === 'number' && typeof (pt as DrivePoint).y === 'number')
            )
          : [],
      }))
      .filter((s: DriveMarkupStroke) => s.points.length > 0);
    const rawPins = Array.isArray(parsed?.pins) ? parsed.pins : [];
    const pins: DriveMarkupPin[] = rawPins
      .filter((p: unknown) => Boolean(p && typeof p === 'object'))
      .map((p: Record<string, unknown>, idx: number) => ({
        id: typeof p.id === 'string' ? p.id : `pin-migrated-${idx}`,
        x: typeof p.x === 'number' ? p.x : 0.5,
        y: typeof p.y === 'number' ? p.y : 0.5,
        page: typeof p.page === 'number' && p.page >= 1 ? p.page : 1,
        text: typeof p.text === 'string' ? p.text : '',
        createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
      }));
    return { strokes, pins };
  } catch {
    return { strokes: [], pins: [] };
  }
}

function saveDriveMarkup(key: string, data: DriveMarkupStore) {
  if (typeof window === 'undefined' || !key) return;
  try {
    window.localStorage.setItem(`${DRIVE_MARKUP_STORAGE_KEY}:${key}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function getDriveKindIcon(driveKind: ReturnType<typeof classifyDriveUrl>['driveKind']) {
  switch (driveKind) {
    case 'spreadsheets':
      return FileSpreadsheet;
    case 'presentation':
      return Presentation;
    case 'folder':
      return FolderOpen;
    case 'forms':
      return ListChecks;
    case 'document':
      return FileText;
    default:
      return HardDrive;
  }
}

export function CanvasDriveViewer({
  tab,
  slotZIndex = 12,
  slotOpacity = 1,
}: {
  tab: CanvasTab;
  slotZIndex?: number;
  slotOpacity?: number;
}) {
  const {
    activeSection,
    aiDrawerOpen,
    settingsModalOpen,
    backupModalOpen,
    geminiVaultOpen,
    pomodoroOverlayOpen,
    launchpadMode,
    windowNavigatorOpen,
    canvasOverlayOpen,
    resources,
    notes,
    canvasWorkspace,
    updateTabViewState,
    updateCanvasTabMeta,
    saveOrFindUrlResource,
    saveResourceAnnotations,
    appendHtmlToNote,
    createAndOpenNoteInCanvas,
    openInCanvas,
    showToast,
  } = useStudy();

  const savedView = canvasWorkspace.tabViewStates?.[tab.id];
  const initialSafeUrl = useMemo(() => sanitizeExternalUrl(tab.url || '') || '', [tab.url]);

  const [currentUrl, setCurrentUrl] = useState<string>(initialSafeUrl);
  const [urlDraft, setUrlDraft] = useState<string>(initialSafeUrl);
  const [urlEditorOpen, setUrlEditorOpen] = useState(false);

  const [zoom, setZoom] = useState<number>(() => {
    const v = savedView?.docZoom;
    return typeof v === 'number' && v >= 0.6 && v <= 3.0 ? clampDriveZoom(v) : 1;
  });
  const [zoomPanMode, setZoomPanMode] = useState<DriveZoomPanMode>('auto');
  const [scrollOffset, setScrollOffset] = useState<{ left: number; top: number }>({
    left: savedView?.docScrollX || 0,
    top: savedView?.docScrollY || 0,
  });
  const [pageNumber, setPageNumber] = useState<number>(() => {
    const p = savedView?.docPage;
    return typeof p === 'number' && p >= 1 ? p : 1;
  });
  const pageNumberRef = useRef<number>(pageNumber);
  pageNumberRef.current = pageNumber;

  const [comfortMode, setComfortMode] = useState<DriveComfortMode>('original');
  const [viewEngine, setViewEngine] = useState<DriveViewEngine>('live');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);

  // Optional proxy reader state (for public Drive PDFs / docs / images)
  const [proxyStatus, setProxyStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [proxyDoc, setProxyDoc] = useState<ProxyDocPayload | null>(null);

  // Upgraded Study Markup Studio: Pen, Highlight, Eraser, Note Pin (Ink Pen removed)
  const [markupTool, setMarkupTool] = useState<DriveMarkupTool>('off');
  const [markupColor, setMarkupColor] = useState<string>('#ef4444');
  const [markupSize, setMarkupSize] = useState<DriveMarkupSize>('md');
  const [ttsOpen, setTtsOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureText, setCaptureText] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Markup data + Undo/Redo stacks persisted per Drive file/URL
  const markupKey = useMemo(() => {
    const cls = classifyDriveUrl(currentUrl);
    return resolveDriveMarkupStorageKey(currentUrl, tab.id, cls.fileId);
  }, [currentUrl, tab.id]);

  const [markupData, setMarkupData] = useState<DriveMarkupStore>(() => loadDriveMarkup(markupKey));
  const [readerAnnotations, setReaderAnnotations] = useState<PdfHighlightAnnotation[]>(() =>
    loadDriveReaderAnnotations(markupKey)
  );
  const [undoStack, setUndoStack] = useState<DriveMarkupStore[]>([]);
  const [redoStack, setRedoStack] = useState<DriveMarkupStore[]>([]);
  const [pendingPinPos, setPendingPinPos] = useState<{ x: number; y: number } | null>(null);
  const [pinDraftText, setPinDraftText] = useState('');
  const [eraserCursor, setEraserCursor] = useState<DrivePoint | null>(null);

  const driveRootRef = useRef<HTMLDivElement | null>(null);
  const slotHostRef = useRef<HTMLDivElement | null>(null);
  const markupCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayHostRef = useRef<HTMLDivElement | null>(null);
  const [overlayRect, setOverlayRect] = useState<OverlayRect | null>(null);

  // Live stroke / eraser refs (zero React re-render overhead during active pointer sweep!)
  const liveStrokeRef = useRef<DriveMarkupStroke | null>(null);
  const activeMarkupPointerIdRef = useRef<number | null>(null);
  const eraserSwipeActiveRef = useRef<boolean>(false);
  const eraserSnapshotPushedRef = useRef<boolean>(false);
  const markupDataRef = useRef(markupData);
  markupDataRef.current = markupData;

  // Live zoom/pan refs for smooth 60fps 2-finger pinch & 1-finger pan gestures
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const scrollOffsetRef = useRef(scrollOffset);
  scrollOffsetRef.current = scrollOffset;
  const activeGesturePointersRef = useRef<Map<number, DrivePoint>>(new Map());
  const pinchOriginRef = useRef<{
    startDistance: number;
    startZoom: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);
  const panOriginRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  // Item #18: Keep Drive markup visible behind the blurred AI Assist backdrop (pointer-events blocked by backdrop z-[79])
  const portalOccluded =
    activeSection !== 'canvas' ||
    settingsModalOpen ||
    backupModalOpen ||
    geminiVaultOpen ||
    pomodoroOverlayOpen ||
    windowNavigatorOpen ||
    canvasOverlayOpen ||
    launchpadMode !== 'closed';

  // Sync external tab.url updates
  useEffect(() => {
    if (initialSafeUrl && initialSafeUrl !== currentUrl) {
      setCurrentUrl(initialSafeUrl);
      setUrlDraft(initialSafeUrl);
      setFrameLoaded(false);
      setFrameFailed(false);
    }
  }, [initialSafeUrl, currentUrl]);

  // Reload markup & fallback reader annotations when Drive file changes
  useEffect(() => {
    setMarkupData(loadDriveMarkup(markupKey));
    setReaderAnnotations(loadDriveReaderAnnotations(markupKey));
    setUndoStack([]);
    setRedoStack([]);
  }, [markupKey]);

  const commitMarkupChange = useCallback(
    (updater: (prev: DriveMarkupStore) => DriveMarkupStore, recordUndo = true) => {
      setMarkupData((prev) => {
        const next = updater(prev);
        if (recordUndo) {
          setUndoStack((stack) => [...stack.slice(-29), prev]);
          setRedoStack([]);
        }
        saveDriveMarkup(markupKey, next);
        return next;
      });
    },
    [markupKey]
  );

  const driveInfo = useMemo(() => classifyDriveUrl(currentUrl), [currentUrl]);
  const parsedUrl = useMemo(() => parseStudyUrl(currentUrl), [currentUrl]);
  const embedSrc = parsedUrl?.embedUrl || currentUrl;
  const DriveIcon = getDriveKindIcon(driveInfo.driveKind);

  const linkedResource = useMemo(() => {
    const clean = currentUrl.toLowerCase();
    return resources.find(
      (r) =>
        (r.id && r.id === tab.entityId) ||
        (r.url && r.url.toLowerCase() === clean) ||
        (driveInfo.fileId && r.url && r.url.includes(driveInfo.fileId))
    );
  }, [resources, tab.entityId, currentUrl, driveInfo.fileId]);

  useEffect(() => {
    if (selectedNoteId && notes.some((n) => n.id === selectedNoteId)) return;
    const openNoteTab = canvasWorkspace.tabs.find((t) => t.kind === 'note' && t.entityId);
    if (openNoteTab?.entityId && notes.some((n) => n.id === openNoteTab.entityId)) {
      setSelectedNoteId(openNoteTab.entityId);
      return;
    }
    if (notes[0]?.id) {
      setSelectedNoteId(notes[0].id);
    }
  }, [notes, canvasWorkspace.tabs, selectedNoteId]);

  // Optional proxy fetch for public Drive PDFs / docs so user can switch to Native Reader Studio
  useEffect(() => {
    if (!currentUrl || !driveInfo.isDrive || !driveInfo.isDocumentLike) {
      setProxyStatus('unavailable');
      setProxyDoc(null);
      return;
    }
    let cancelled = false;
    setProxyStatus('loading');
    const proxyEndpoint = resolveApiUrl(`/api/drive/proxy?url=${encodeURIComponent(currentUrl)}`);
    if (!proxyEndpoint) {
      setProxyDoc(null);
      setProxyStatus('unavailable');
      return;
    }
    fetch(proxyEndpoint)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (cancelled) return;
        if (payload && payload.ok && (payload.dataUrl || payload.extractedText)) {
          const resolvedKind: ResourceKind =
            payload.kind === 'pdf' ||
            payload.kind === 'image' ||
            payload.kind === 'txt' ||
            payload.kind === 'doc'
              ? payload.kind
              : 'pdf';
          setProxyDoc({
            kind: resolvedKind,
            dataUrl: typeof payload.dataUrl === 'string' ? payload.dataUrl : undefined,
            extractedText: typeof payload.extractedText === 'string' ? payload.extractedText : undefined,
            filename: typeof payload.filename === 'string' ? payload.filename : undefined,
          });
          setProxyStatus('ready');
        } else {
          setProxyDoc(null);
          setProxyStatus('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProxyDoc(null);
          setProxyStatus('unavailable');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentUrl, driveInfo.isDrive, driveInfo.isDocumentLike, reloadNonce]);

  const effectiveReaderAnnotations = useMemo(
    () =>
      linkedResource && Array.isArray(linkedResource.annotations)
        ? linkedResource.annotations
        : readerAnnotations,
    [linkedResource, readerAnnotations]
  );

  const handleSaveReaderAnnotations = useCallback(
    (nextList: PdfHighlightAnnotation[]) => {
      setReaderAnnotations(nextList);
      saveDriveReaderAnnotations(markupKey, nextList);
      if (linkedResource?.id) {
        saveResourceAnnotations(linkedResource.id, nextList);
      }
    },
    [linkedResource?.id, markupKey, saveResourceAnnotations]
  );

  const readerResource = useMemo<StudyResource | undefined>(() => {
    if (!proxyDoc) return undefined;
    return {
      id: linkedResource?.id || `drive-reader-${tab.id}`,
      title: proxyDoc.filename || tab.title || driveInfo.displayLabel,
      kind: proxyDoc.kind,
      url: currentUrl,
      dataUrl: proxyDoc.dataUrl,
      extractedText: proxyDoc.extractedText,
      subjectId: linkedResource?.subjectId || tab.subjectId || '',
      topicId: linkedResource?.topicId || tab.topicId || '',
      createdAt: linkedResource?.createdAt || Date.now(),
      updatedAt: linkedResource?.updatedAt || Date.now(),
      pinned: Boolean(linkedResource?.pinned),
      tags: linkedResource?.tags || ['drive'],
      annotations: effectiveReaderAnnotations,
    };
  }, [
    proxyDoc,
    linkedResource,
    tab.id,
    tab.title,
    tab.subjectId,
    tab.topicId,
    driveInfo.displayLabel,
    currentUrl,
    effectiveReaderAnnotations,
  ]);

  // Persist zoom & page into Canvas tab view state
  useEffect(() => {
    updateTabViewState(tab.id, { docZoom: zoom, docPage: pageNumber });
  }, [tab.id, zoom, pageNumber, updateTabViewState]);

  const showLiveFrame = viewEngine === 'live' && !frameFailed && Boolean(embedSrc);
  const isZoomedIn = zoom > 1.01;
  const isGestureLayerActive =
    showLiveFrame &&
    markupTool === 'off' &&
    (zoomPanMode === 'pan' || (zoomPanMode === 'auto' && isZoomedIn));

  const applyScrollPosition = useCallback(
    (left: number, top: number) => {
      const safeLeft = Math.max(0, Math.round(left));
      const safeTop = Math.max(0, Math.round(top));
      scrollOffsetRef.current = { left: safeLeft, top: safeTop };
      setScrollOffset({ left: safeLeft, top: safeTop });
      getWebDriveController(tab.id)?.setScrollPosition(safeLeft, safeTop);
      updateTabViewState(tab.id, { docScrollX: safeLeft, docScrollY: safeTop });
    },
    [tab.id, updateTabViewState]
  );

  // Register persistent Drive viewport slot (zero-reload across Split / Focus / Float)
  useEffect(() => {
    const el = slotHostRef.current;
    if (!el || !showLiveFrame) {
      registerWebDriveSlot(tab.id, null);
      return;
    }
    registerWebDriveSlot(tab.id, {
      el,
      zIndex: slotZIndex,
      opacity: slotOpacity,
      embedSrc,
      title: tab.title || driveInfo.displayLabel,
      zoom,
      reloadNonce,
      showFallback: false,
      interactive: markupTool === 'off' && !isGestureLayerActive,
      useNativeWebView: false,
      onLoad: () => {
        setFrameLoaded(true);
        setFrameFailed(false);
      },
      onError: () => {
        setFrameFailed(true);
      },
      onScrollPersist: (scrollLeft, scrollTop) => {
        scrollOffsetRef.current = { left: scrollLeft, top: scrollTop };
        setScrollOffset((prev) =>
          prev.left === scrollLeft && prev.top === scrollTop ? prev : { left: scrollLeft, top: scrollTop }
        );
        updateTabViewState(tab.id, { docScrollX: scrollLeft, docScrollY: scrollTop });
      },
      initialScrollLeft: savedView?.docScrollX,
      initialScrollTop: savedView?.docScrollY,
    });
    notifyWebDriveSlotsLayoutMoved();
    return () => {
      registerWebDriveSlot(tab.id, null);
    };
  }, [
    tab.id,
    tab.title,
    driveInfo.displayLabel,
    showLiveFrame,
    slotZIndex,
    slotOpacity,
    embedSrc,
    zoom,
    reloadNonce,
    markupTool,
    isGestureLayerActive,
    updateTabViewState,
    savedView?.docScrollX,
    savedView?.docScrollY,
  ]);

  // Measure slotHostRef rect so our portal overlay (Zoom/Pan + Markup Canvas + Comfort Tint)
  // always renders CLEANLY ABOVE PersistentWebDriveLayer (never buried behind the iframe!)
  useEffect(() => {
    if (!showLiveFrame || portalOccluded) {
      setOverlayRect(null);
      return;
    }
    const el = slotHostRef.current;
    if (!el) return;

    let rafId: number | null = null;
    const measure = () => {
      if (!el.isConnected) {
        setOverlayRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) {
        setOverlayRect(null);
        return;
      }
      const stageEl = el.closest('[data-canvas-stage]');
      let clipPath: string | undefined;
      if (stageEl) {
        const sr = stageEl.getBoundingClientRect();
        if (r.right <= sr.left || r.left >= sr.right || r.bottom <= sr.top || r.top >= sr.bottom) {
          setOverlayRect(null);
          return;
        }
        const topClip = Math.max(0, Math.round(sr.top - r.top));
        const rightClip = Math.max(0, Math.round(r.right - sr.right));
        const bottomClip = Math.max(0, Math.round(r.bottom - sr.bottom));
        const leftClip = Math.max(0, Math.round(sr.left - r.left));
        if (topClip > 0 || rightClip > 0 || bottomClip > 0 || leftClip > 0) {
          clipPath = `inset(${topClip}px ${rightClip}px ${bottomClip}px ${leftClip}px)`;
        }
      }
      const l = Math.round(r.left);
      const t = Math.round(r.top);
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      setOverlayRect((prev) => {
        if (
          prev &&
          prev.left === l &&
          prev.top === t &&
          prev.width === w &&
          prev.height === h &&
          prev.clipPath === clipPath
        ) {
          return prev;
        }
        return { left: l, top: t, width: w, height: h, clipPath };
      });
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      measure();
      notifyWebDriveSlotsLayoutMoved();
    }) : null;
    ro?.observe(el);
    const stageEl = el.closest('[data-canvas-stage]');
    if (stageEl) ro?.observe(stageEl);

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, { capture: true, passive: true });
    const interval = window.setInterval(measure, 800);
    return () => {
      ro?.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      window.clearInterval(interval);
    };
  }, [showLiveFrame, portalOccluded, captureOpen, ttsOpen, viewEngine, markupTool]);

  // Crisp HiDPI Canvas Redraw for Saved + Live Strokes
  const redrawMarkupCanvas = useCallback(() => {
    const canvas = markupCanvasRef.current;
    if (!canvas || !overlayRect) return;
    const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
    const targetW = Math.round(overlayRect.width * dpr);
    const targetH = Math.round(overlayRect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, overlayRect.width, overlayRect.height);

    const curZoom = zoomRef.current;
    const activePage = pageNumberRef.current;
    const { left: sLeft, top: sTop } = scrollOffsetRef.current;
    for (const stroke of markupDataRef.current.strokes) {
      if ((stroke.page ?? 1) !== activePage) continue;
      drawSmoothStrokeOnCanvas(ctx, stroke, overlayRect.width, overlayRect.height, sLeft, sTop, curZoom);
    }
    if (liveStrokeRef.current && (liveStrokeRef.current.page ?? 1) === activePage) {
      drawSmoothStrokeOnCanvas(
        ctx,
        liveStrokeRef.current,
        overlayRect.width,
        overlayRect.height,
        sLeft,
        sTop,
        curZoom
      );
    }
  }, [overlayRect]);

  useEffect(() => {
    redrawMarkupCanvas();
  }, [redrawMarkupCanvas, markupData, pageNumber, zoom, scrollOffset, overlayRect]);

  const handleStepPage = useCallback(
    (direction: 'prev' | 'next') => {
      setPendingPinPos(null);
      setPageNumber((prev) => (direction === 'next' ? prev + 1 : Math.max(1, prev - 1)));
      getWebDriveController(tab.id)?.stepScrollPage(direction);
    },
    [tab.id]
  );

  const handleZoomDelta = useCallback(
    (delta: number) => {
      setZoom((prev) => {
        const next = clampDriveZoom(prev + delta);
        if (next <= 1.01) {
          applyScrollPosition(0, 0);
          if (zoomPanMode === 'interact') setZoomPanMode('auto');
        }
        return next;
      });
    },
    [applyScrollPosition, zoomPanMode]
  );

  const handleResetZoom = useCallback(() => {
    setZoom(1);
    setZoomPanMode('auto');
    applyScrollPosition(0, 0);
  }, [applyScrollPosition]);

  const handleSwitchDriveUrl = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const safe = sanitizeExternalUrl(urlDraft);
      if (!safe) {
        showToast('Enter a valid Google Drive or Docs URL.', 'error');
        return;
      }
      const cls = classifyDriveUrl(safe);
      setCurrentUrl(safe);
      setUrlDraft(safe);
      setFrameLoaded(false);
      setFrameFailed(false);
      setViewEngine('live');
      setReloadNonce((n) => n + 1);
      setUrlEditorOpen(false);
      updateCanvasTabMeta(tab.id, {
        url: safe,
        title: cls.isDrive ? cls.displayLabel : tab.title,
      });
      showToast('Drive link updated in viewer.', 'success');
    },
    [urlDraft, tab.id, tab.title, updateCanvasTabMeta, showToast]
  );

  const handleSaveToLibrary = useCallback(() => {
    if (!currentUrl) return;
    const saved = saveOrFindUrlResource({
      url: currentUrl,
      title: proxyDoc?.filename || tab.title || driveInfo.displayLabel,
      subjectId: tab.subjectId,
      topicId: tab.topicId,
      tags: ['drive', driveInfo.driveKind],
    });
    if (saved) {
      if (readerAnnotations.length > 0 && (!saved.annotations || saved.annotations.length === 0)) {
        saveResourceAnnotations(saved.id, readerAnnotations);
      }
      showToast(`Saved "${saved.title}" to Library.`, 'success');
    }
  }, [
    currentUrl,
    proxyDoc?.filename,
    tab.title,
    tab.subjectId,
    tab.topicId,
    driveInfo,
    readerAnnotations,
    saveOrFindUrlResource,
    saveResourceAnnotations,
    showToast,
  ]);

  const handleOpenInBrowser = useCallback(() => {
    if (!currentUrl) return;
    openInCanvas({
      kind: 'web',
      entityId: `browser-drive-${Date.now()}`,
      title: tab.title ? `${tab.title} (Browser)` : 'Drive in Browser',
      url: currentUrl,
      subjectId: tab.subjectId,
      topicId: tab.topicId,
      targetPane: 'split',
    });
    showToast('Opened Drive link in BELIVER Browser.', 'info');
  }, [currentUrl, tab.title, tab.subjectId, tab.topicId, openInCanvas, showToast]);

  const handleCopyUrl = useCallback(() => {
    if (!currentUrl) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(currentUrl).catch(() => {});
    }
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 1600);
    showToast('Drive link copied.', 'success');
  }, [currentUrl, showToast]);

  const handleInsertCapture = useCallback(
    (mode: 'excerpt' | 'citation') => {
      let targetNoteId = selectedNoteId;
      if (!targetNoteId || !notes.some((n) => n.id === targetNoteId)) {
        const created = createAndOpenNoteInCanvas(
          `${tab.title || driveInfo.displayLabel} Notes`,
          tab.subjectId,
          tab.topicId,
          'split'
        );
        targetNoteId = created.id;
        setSelectedNoteId(created.id);
      }

      const safeHref = sanitizeExternalUrl(currentUrl) || '';
      const safeTitle = escapeHtml(tab.title || driveInfo.displayLabel);
      const pageLabel = `Page ${pageNumber}`;

      if (mode === 'citation') {
        const block = `<p><strong>Drive Source:</strong> <a href="${escapeHtml(
          safeHref
        )}" target="_blank" rel="noopener noreferrer">${safeTitle}</a> <span>(${pageLabel})</span></p>`;
        appendHtmlToNote(targetNoteId, block);
        showToast('Drive citation added to note.', 'success');
        return;
      }

      const trimmed = captureText.trim();
      if (!trimmed) {
        showToast('Write or paste an excerpt to clip into your note.', 'info');
        return;
      }

      const block = `<blockquote><p>${escapeHtml(trimmed)}</p><p><small>Source: <a href="${escapeHtml(
        safeHref
      )}" target="_blank" rel="noopener noreferrer">${safeTitle}</a> — ${pageLabel}</small></p></blockquote>`;
      appendHtmlToNote(targetNoteId, block);
      setCaptureText('');
      showToast('Excerpt clipped to note.', 'success');
    },
    [
      selectedNoteId,
      notes,
      createAndOpenNoteInCanvas,
      tab.title,
      tab.subjectId,
      tab.topicId,
      driveInfo.displayLabel,
      currentUrl,
      pageNumber,
      captureText,
      appendHtmlToNote,
      showToast,
    ]
  );

  // ── Two-Finger Pinch Zoom & One-Finger Pan Handlers ──────────────────────────

  const handleGesturePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isGestureLayerActive || !overlayRect) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture issues
      }

      const pt: DrivePoint = { x: e.clientX, y: e.clientY };
      activeGesturePointersRef.current.set(e.pointerId, pt);
      const pointers = Array.from(activeGesturePointersRef.current.values());

      if (pointers.length >= 2) {
        // Transition cleanly into 2-finger pinch zoom
        panOriginRef.current = null;
        pinchOriginRef.current = {
          startDistance: computeTwoFingerDistance(pointers[0], pointers[1]),
          startZoom: zoomRef.current,
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
        };
      } else if (pointers.length === 1) {
        // Check double-tap to quickly zoom 100% <-> 175%
        const now = Date.now();
        const prevTap = lastTapRef.current;
        if (prevTap && now - prevTap.time < 300 && Math.hypot(pt.x - prevTap.x, pt.y - prevTap.y) < 32) {
          lastTapRef.current = null;
          if (zoomRef.current > 1.05) {
            handleResetZoom();
          } else {
            const next = computePinchZoomTransform({
              startDistance: 100,
              currentDistance: 175,
              startZoom: 1,
              startScrollLeft: 0,
              startScrollTop: 0,
              midpointX: pt.x - overlayRect.left,
              midpointY: pt.y - overlayRect.top,
              viewportWidth: overlayRect.width,
              viewportHeight: overlayRect.height,
            });
            setZoom(next.zoom);
            window.requestAnimationFrame(() => applyScrollPosition(next.scrollLeft, next.scrollTop));
          }
          return;
        }
        lastTapRef.current = { time: now, x: pt.x, y: pt.y };

        // Start 1-finger pan
        panOriginRef.current = {
          pointerId: e.pointerId,
          startClientX: pt.x,
          startClientY: pt.y,
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
        };
      }
    },
    [isGestureLayerActive, overlayRect, handleResetZoom, applyScrollPosition]
  );

  const handleGesturePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isGestureLayerActive || !overlayRect) return;
      if (!activeGesturePointersRef.current.has(e.pointerId)) return;
      e.preventDefault();
      activeGesturePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pointers = Array.from(activeGesturePointersRef.current.values());

      if (pointers.length >= 2 && pinchOriginRef.current) {
        const currentDist = computeTwoFingerDistance(pointers[0], pointers[1]);
        const mid = computeTwoFingerMidpoint(pointers[0], pointers[1]);
        const res = computePinchZoomTransform({
          startDistance: pinchOriginRef.current.startDistance,
          currentDistance: currentDist,
          startZoom: pinchOriginRef.current.startZoom,
          startScrollLeft: pinchOriginRef.current.startScrollLeft,
          startScrollTop: pinchOriginRef.current.startScrollTop,
          midpointX: mid.x - overlayRect.left,
          midpointY: mid.y - overlayRect.top,
          viewportWidth: overlayRect.width,
          viewportHeight: overlayRect.height,
        });
        zoomRef.current = res.zoom;
        setZoom(res.zoom);
        applyScrollPosition(res.scrollLeft, res.scrollTop);
        return;
      }

      if (pointers.length === 1 && panOriginRef.current && panOriginRef.current.pointerId === e.pointerId) {
        const dx = e.clientX - panOriginRef.current.startClientX;
        const dy = e.clientY - panOriginRef.current.startClientY;
        const nextScroll = computeOneFingerPanScroll({
          startScrollLeft: panOriginRef.current.startScrollLeft,
          startScrollTop: panOriginRef.current.startScrollTop,
          deltaX: dx,
          deltaY: dy,
          zoom: zoomRef.current,
          viewportWidth: overlayRect.width,
          viewportHeight: overlayRect.height,
        });
        applyScrollPosition(nextScroll.scrollLeft, nextScroll.scrollTop);
      }
    },
    [isGestureLayerActive, overlayRect, applyScrollPosition]
  );

  const handleGesturePointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    activeGesturePointersRef.current.delete(e.pointerId);
    const remaining = Array.from(activeGesturePointersRef.current.entries());
    if (remaining.length < 2) {
      pinchOriginRef.current = null;
    }
    if (remaining.length === 1) {
      const [id, pt] = remaining[0];
      panOriginRef.current = {
        pointerId: id,
        startClientX: pt.x,
        startClientY: pt.y,
        startScrollLeft: scrollOffsetRef.current.left,
        startScrollTop: scrollOffsetRef.current.top,
      };
    } else if (remaining.length === 0) {
      panOriginRef.current = null;
    }
  }, []);

  const handleGestureWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!isGestureLayerActive || !overlayRect) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const res = computePinchZoomTransform({
          startDistance: 100,
          currentDistance: 100 * factor,
          startZoom: zoomRef.current,
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
          midpointX: e.clientX - overlayRect.left,
          midpointY: e.clientY - overlayRect.top,
          viewportWidth: overlayRect.width,
          viewportHeight: overlayRect.height,
        });
        setZoom(res.zoom);
        applyScrollPosition(res.scrollLeft, res.scrollTop);
      } else if (zoomRef.current > 1.01) {
        const nextScroll = computeOneFingerPanScroll({
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
          deltaX: -e.deltaX,
          deltaY: -e.deltaY,
          zoom: zoomRef.current,
          viewportWidth: overlayRect.width,
          viewportHeight: overlayRect.height,
        });
        applyScrollPosition(nextScroll.scrollLeft, nextScroll.scrollTop);
      }
    },
    [isGestureLayerActive, overlayRect, applyScrollPosition]
  );

  // ── Upgraded Markup Canvas Handlers (Pen, Highlight, Eraser, Note Pin) ──────

  const eraseAtViewportPoint = useCallback(
    (viewportX: number, viewportY: number) => {
      if (!overlayRect) return;
      const activePage = pageNumberRef.current;
      const radiusPx = getEraserPixelRadius(markupSize);
      const hitStrokeIds = findStrokesHitByEraser({
        strokes: markupDataRef.current.strokes.filter((s) => (s.page ?? 1) === activePage),
        eraserViewportX: viewportX,
        eraserViewportY: viewportY,
        eraserRadiusPx: radiusPx,
        viewportWidth: overlayRect.width,
        viewportHeight: overlayRect.height,
        scrollLeft: scrollOffsetRef.current.left,
        scrollTop: scrollOffsetRef.current.top,
        zoom: zoomRef.current,
      });

      const hitPinIds = new Set<string>();
      for (const pin of markupDataRef.current.pins) {
        if ((pin.page ?? 1) !== activePage) continue;
        const pPx = contentNormalizedToViewportPx(
          { x: pin.x, y: pin.y },
          overlayRect.width,
          overlayRect.height,
          scrollOffsetRef.current.left,
          scrollOffsetRef.current.top,
          zoomRef.current
        );
        if (Math.hypot(viewportX - pPx.x, viewportY - pPx.y) <= radiusPx + 12) {
          hitPinIds.add(pin.id);
        }
      }

      if (hitStrokeIds.size === 0 && hitPinIds.size === 0) return;

      const shouldRecordUndo = !eraserSnapshotPushedRef.current;
      eraserSnapshotPushedRef.current = true;
      commitMarkupChange(
        (prev) => ({
          strokes: prev.strokes.filter((s) => !hitStrokeIds.has(s.id)),
          pins: prev.pins.filter((p) => !hitPinIds.has(p.id)),
        }),
        shouldRecordUndo
      );
    },
    [overlayRect, markupSize, commitMarkupChange]
  );

  const handleMarkupPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (markupTool === 'off' || !overlayRect) return;
      // Ignore secondary mouse buttons
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const normPt = screenPointToContentNormalized(
        e.clientX,
        e.clientY,
        overlayRect,
        scrollOffsetRef.current.left,
        scrollOffsetRef.current.top,
        zoomRef.current
      );
      if (!normPt) return;

      if (markupTool === 'pin') {
        setPendingPinPos(normPt);
        setPinDraftText('');
        return;
      }

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture error
      }
      activeMarkupPointerIdRef.current = e.pointerId;

      if (markupTool === 'eraser') {
        const vx = e.clientX - overlayRect.left;
        const vy = e.clientY - overlayRect.top;
        eraserSwipeActiveRef.current = true;
        eraserSnapshotPushedRef.current = false;
        setEraserCursor({ x: vx, y: vy });
        eraseAtViewportPoint(vx, vy);
        return;
      }

      liveStrokeRef.current = {
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool: markupTool,
        color: markupColor,
        size: markupSize,
        page: pageNumber,
        points: [normPt],
      };
      redrawMarkupCanvas();
    },
    [markupTool, overlayRect, markupColor, markupSize, pageNumber, eraseAtViewportPoint, redrawMarkupCanvas]
  );

  const handleMarkupPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!overlayRect) return;
      if (markupTool === 'eraser') {
        const vx = e.clientX - overlayRect.left;
        const vy = e.clientY - overlayRect.top;
        setEraserCursor({ x: vx, y: vy });
        if (eraserSwipeActiveRef.current && activeMarkupPointerIdRef.current === e.pointerId) {
          e.preventDefault();
          eraseAtViewportPoint(vx, vy);
        }
        return;
      }

      if (!liveStrokeRef.current || activeMarkupPointerIdRef.current !== e.pointerId) return;
      e.preventDefault();

      // Use coalesced high-frequency events when available for ultra-smooth handwriting/pen curves
      const nativeEvt = e.nativeEvent as PointerEvent;
      const samples =
        typeof nativeEvt.getCoalescedEvents === 'function' && nativeEvt.getCoalescedEvents().length > 0
          ? nativeEvt.getCoalescedEvents()
          : [nativeEvt];

      let updatedPoints = liveStrokeRef.current.points;
      for (const sample of samples) {
        const normPt = screenPointToContentNormalized(
          sample.clientX,
          sample.clientY,
          overlayRect,
          scrollOffsetRef.current.left,
          scrollOffsetRef.current.top,
          zoomRef.current
        );
        if (normPt) {
          updatedPoints = appendFilteredStrokePoint(updatedPoints, normPt);
        }
      }
      if (updatedPoints !== liveStrokeRef.current.points) {
        liveStrokeRef.current = { ...liveStrokeRef.current, points: updatedPoints };
        redrawMarkupCanvas();
      }
    },
    [overlayRect, markupTool, eraseAtViewportPoint, redrawMarkupCanvas]
  );

  const handleMarkupPointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activeMarkupPointerIdRef.current !== null && activeMarkupPointerIdRef.current !== e.pointerId) {
        return;
      }
      activeMarkupPointerIdRef.current = null;
      if (eraserSwipeActiveRef.current) {
        eraserSwipeActiveRef.current = false;
        eraserSnapshotPushedRef.current = false;
        return;
      }
      const finished = liveStrokeRef.current;
      liveStrokeRef.current = null;
      if (finished && finished.points.length >= 1) {
        commitMarkupChange((prev) => ({ ...prev, strokes: [...prev.strokes, finished] }), true);
      }
    },
    [commitMarkupChange]
  );

  const handleCommitPin = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!pendingPinPos) return;
      const clean = pinDraftText.trim();
      if (!clean) {
        setPendingPinPos(null);
        return;
      }
      const nextPin: DriveMarkupPin = {
        id: `pin-${Date.now()}`,
        x: pendingPinPos.x,
        y: pendingPinPos.y,
        page: pageNumber,
        text: clean,
        createdAt: Date.now(),
      };
      commitMarkupChange((prev) => ({ ...prev, pins: [...prev.pins, nextPin] }), true);
      setPendingPinPos(null);
      setPinDraftText('');
      showToast('Note pin added to Drive page.', 'success');
    },
    [pendingPinPos, pinDraftText, pageNumber, commitMarkupChange, showToast]
  );

  const handleUndoMarkup = useCallback(() => {
    if (undoStack.length > 0) {
      const previous = undoStack[undoStack.length - 1];
      setUndoStack((s) => s.slice(0, -1));
      setRedoStack((r) => [...r.slice(-29), markupDataRef.current]);
      setMarkupData(previous);
      saveDriveMarkup(markupKey, previous);
      return;
    }
    if (markupDataRef.current.strokes.length > 0 || markupDataRef.current.pins.length > 0) {
      commitMarkupChange(
        (prev) =>
          prev.strokes.length > 0
            ? { ...prev, strokes: prev.strokes.slice(0, -1) }
            : { ...prev, pins: prev.pins.slice(0, -1) },
        false
      );
    }
  }, [undoStack, markupKey, commitMarkupChange]);

  const handleRedoMarkup = useCallback(() => {
    if (redoStack.length === 0) return;
    const restored = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u.slice(-29), markupDataRef.current]);
    setMarkupData(restored);
    saveDriveMarkup(markupKey, restored);
  }, [redoStack, markupKey]);

  const handleClearMarkup = useCallback(() => {
    const activePage = pageNumberRef.current;
    const hasCurrentPage =
      markupDataRef.current.strokes.some((s) => (s.page ?? 1) === activePage) ||
      markupDataRef.current.pins.some((p) => (p.page ?? 1) === activePage);
    if (!hasCurrentPage) return;
    commitMarkupChange(
      (prev) => ({
        strokes: prev.strokes.filter((s) => (s.page ?? 1) !== activePage),
        pins: prev.pins.filter((p) => (p.page ?? 1) !== activePage),
      }),
      true
    );
    showToast(`Cleared Drive Page ${activePage} annotations.`, 'info');
  }, [commitMarkupChange, showToast]);

  const handleExportPinsToNote = useCallback(() => {
    if (markupData.pins.length === 0) return;
    let targetNoteId = selectedNoteId;
    if (!targetNoteId || !notes.some((n) => n.id === targetNoteId)) {
      const created = createAndOpenNoteInCanvas(
        `${tab.title || driveInfo.displayLabel} Notes`,
        tab.subjectId,
        tab.topicId,
        'split'
      );
      targetNoteId = created.id;
      setSelectedNoteId(created.id);
    }
    const syntheticMarks: PdfHighlightAnnotation[] = markupData.pins.map((p) => ({
      id: p.id,
      page: p.page || 1,
      kind: 'sticky',
      xPct: p.x * 100,
      yPct: p.y * 100,
      wPct: 4,
      hPct: 4,
      color: '#f59e0b',
      noteText: p.text,
      createdAt: p.createdAt,
    }));
    const html = buildPdfMarksExportHtml({
      title: `${tab.title || driveInfo.displayLabel} (Pinned Notes)`,
      resourceUrl: currentUrl,
      annotations: syntheticMarks,
    });
    if (!html) return;
    appendHtmlToNote(targetNoteId, html);
    showToast(`Exported ${markupData.pins.length} Drive note pin(s) to study note.`, 'success');
  }, [
    markupData.pins,
    selectedNoteId,
    notes,
    createAndOpenNoteInCanvas,
    tab.title,
    tab.subjectId,
    tab.topicId,
    driveInfo.displayLabel,
    currentUrl,
    appendHtmlToNote,
    showToast,
  ]);

  useEffect(() => {
    if (activeSection !== 'canvas' || viewEngine !== 'live') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        if (e.key === 'Escape' && pendingPinPos) {
          setPendingPinPos(null);
        }
        return;
      }
      const root = driveRootRef.current;
      if (!root) return;
      const insideDrive =
        (document.activeElement && root.contains(document.activeElement)) || root.matches(':hover');
      if (!insideDrive) return;

      if (e.key === 'Escape') {
        if (pendingPinPos) {
          setPendingPinPos(null);
          return;
        }
        if (markupTool !== 'off') {
          setMarkupTool('off');
          setEraserCursor(null);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndoMarkup();
        } else if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault();
          handleRedoMarkup();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSection, viewEngine, pendingPinPos, markupTool, handleUndoMarkup, handleRedoMarkup]);

  const ttsPlainTextPages = useMemo(() => {
    if (proxyDoc?.extractedText) {
      return proxyDoc.extractedText
        .split(/\f|\n{3,}/)
        .map((chunk) => chunk.trim())
        .filter(Boolean);
    }
    const pinTexts = markupData.pins.map((p) => `Page ${p.page} note: ${p.text}`);
    const fallback = [captureText.trim(), ...pinTexts].filter(Boolean);
    return fallback.length > 0
      ? fallback
      : [`${tab.title || driveInfo.displayLabel}. Paste excerpts into Drive Capture to listen aloud.`];
  }, [proxyDoc?.extractedText, markupData.pins, captureText, tab.title, driveInfo.displayLabel]);

  const comfortTintClass =
    comfortMode === 'warm'
      ? 'bg-amber-200/18 mix-blend-multiply'
      : comfortMode === 'dim'
        ? 'bg-slate-950/28'
        : '';

  const pageStrokes = useMemo(
    () => markupData.strokes.filter((s) => (s.page ?? 1) === pageNumber),
    [markupData.strokes, pageNumber]
  );
  const pagePins = useMemo(
    () => markupData.pins.filter((p) => (p.page ?? 1) === pageNumber),
    [markupData.pins, pageNumber]
  );
  const hasPageMarkup = pageStrokes.length > 0 || pagePins.length > 0;
  const hasAnyMarkup = markupData.strokes.length > 0 || markupData.pins.length > 0;
  const eraserRadiusPx = getEraserPixelRadius(markupSize);

  const shouldRenderPortal =
    Boolean(overlayRect) &&
    showLiveFrame &&
    !portalOccluded &&
    (comfortMode !== 'original' ||
      isGestureLayerActive ||
      isZoomedIn ||
      markupTool !== 'off' ||
      hasPageMarkup);

  return (
    <div
      ref={driveRootRef}
      data-testid="canvas-drive-viewer"
      data-drive-tab-id={tab.id}
      data-drive-page={pageNumber}
      data-drive-zoom={zoom.toFixed(2)}
      data-drive-gesture-active={isGestureLayerActive ? 'true' : 'false'}
      data-drive-markup-tool={markupTool}
      data-drive-stroke-count={pageStrokes.length}
      data-drive-total-stroke-count={markupData.strokes.length}
      className="h-full w-full flex flex-col bg-[var(--theme-bg-base)] text-[var(--theme-text-primary)] overflow-hidden select-none"
    >
      {/* Dedicated Drive Studio Control Bar */}
      <header className="shrink-0 min-h-[42px] px-2 py-1 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex items-center gap-1 overflow-x-auto no-scrollbar">
        {/* Identity + Drive Type */}
        <button
          type="button"
          onClick={() => setUrlEditorOpen((v) => !v)}
          title="Inspect or switch Google Drive URL"
          className="shrink-0 h-7 px-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)]/50 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--theme-text-primary)] transition-colors cursor-pointer"
        >
          <DriveIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="max-w-[96px] truncate">{driveInfo.displayLabel}</span>
          <Link2 className="w-3 h-3 text-[var(--theme-text-muted)] shrink-0" />
        </button>

        {/* Engine Switcher (Live / Reader / Details) */}
        <div
          data-testid="drive-viewer-engine-toggle"
          className="shrink-0 inline-flex items-center rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] p-0.5"
        >
          <button
            type="button"
            onClick={() => {
              setFrameFailed(false);
              setViewEngine('live');
            }}
            className={`h-6 px-1.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
              viewEngine === 'live'
                ? 'bg-[var(--theme-accent)] text-white'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            Live
          </button>
          {proxyStatus === 'ready' && readerResource && (
            <button
              type="button"
              onClick={() => setViewEngine('reader')}
              className={`h-6 px-1.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                viewEngine === 'reader'
                  ? 'bg-[var(--theme-accent)] text-white'
                  : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              Reader
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewEngine('companion')}
            className={`h-6 px-1.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
              viewEngine === 'companion'
                ? 'bg-[var(--theme-accent)] text-white'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            Details
          </button>
        </div>

        {/* Page Stepper + Zoom + Pinch/Pan Mode (shown in Live Drive mode) */}
        {viewEngine === 'live' && (
          <>
            <div className="shrink-0 inline-flex items-center rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)]">
              <button
                type="button"
                onClick={() => handleStepPage('prev')}
                title="Previous page"
                aria-label="Previous page"
                className="h-7 w-5 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 text-[11px] font-mono tabular-nums text-[var(--theme-text-primary)]">
                P{pageNumber}
              </span>
              <button
                type="button"
                onClick={() => handleStepPage('next')}
                title="Next page"
                aria-label="Next page"
                className="h-7 w-5 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="shrink-0 inline-flex items-center rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)]">
              <button
                type="button"
                data-testid="drive-viewer-zoom-out"
                onClick={() => handleZoomDelta(-0.2)}
                title="Zoom out"
                aria-label="Zoom out"
                className="h-7 w-5 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <button
                type="button"
                data-testid="drive-viewer-zoom-reset"
                onClick={handleResetZoom}
                title="Reset zoom to 100%"
                className="px-1 h-7 text-[10px] font-mono tabular-nums text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                data-testid="drive-viewer-zoom-in"
                onClick={() => handleZoomDelta(0.2)}
                title="Zoom in"
                aria-label="Zoom in"
                className="h-7 w-5 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
            </div>

            {/* Pinch-Zoom & 1-Finger Pan Gesture Toggle */}
            <button
              type="button"
              data-testid="drive-viewer-zoom-pan-toggle"
              onClick={() => {
                setMarkupTool('off');
                setZoomPanMode((prev) => {
                  if (prev === 'pan') return isZoomedIn ? 'interact' : 'auto';
                  if (prev === 'auto' && isZoomedIn) return 'interact';
                  return 'pan';
                });
              }}
              title={
                isGestureLayerActive
                  ? 'Zoom/Pan Gesture Mode ON (2-finger pinch zoom & 1-finger pan). Click to interact directly with Drive.'
                  : 'Enable 2-finger pinch zoom & 1-finger pan mode'
              }
              className={`shrink-0 h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isGestureLayerActive
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-500'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{isGestureLayerActive ? 'Pan/Zoom' : 'Zoom Mode'}</span>
            </button>

            {/* Reading Comfort Selector */}
            <div className="shrink-0 inline-flex items-center rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] p-0.5">
              {(
                [
                  { id: 'original', label: 'Original', icon: Sun },
                  { id: 'warm', label: 'Warm', icon: SunDim },
                  { id: 'dim', label: 'Dim', icon: Moon },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setComfortMode(id)}
                  title={`${label} reading filter`}
                  className={`h-6 w-6 rounded inline-flex items-center justify-center cursor-pointer ${
                    comfortMode === id
                      ? 'bg-[var(--theme-bg-elevated)] text-[var(--theme-text-primary)] shadow-xs'
                      : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                </button>
              ))}
            </div>

            {/* Markup Toggle */}
            <button
              type="button"
              data-testid="drive-viewer-markup-toggle"
              onClick={() => setMarkupTool((t) => (t === 'off' ? 'pen' : 'off'))}
              title="Toggle upgraded Drive markup tools (Pen, Highlighter, Eraser, Note Pin)"
              className={`shrink-0 h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                markupTool !== 'off'
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-500'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Markup</span>
            </button>
          </>
        )}

        <div className="flex-1 min-w-[4px]" />

        {/* Listen (TTS) */}
        <button
          type="button"
          onClick={() => setTtsOpen((v) => !v)}
          title="Read aloud"
          className={`shrink-0 h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
            ttsOpen
              ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
              : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          <Volume2 className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Listen</span>
        </button>

        {/* Capture to Note */}
        <button
          type="button"
          data-testid="drive-viewer-capture-toggle"
          onClick={() => setCaptureOpen((v) => !v)}
          title="Clip excerpts and citations to your study notes"
          className={`shrink-0 h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
            captureOpen
              ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
              : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          <NotebookPen className="w-3.5 h-3.5" />
          <span>Capture</span>
        </button>

        {/* Save to Library */}
        <button
          type="button"
          data-testid="drive-viewer-save-library"
          onClick={handleSaveToLibrary}
          title={linkedResource ? 'Saved in Library' : 'Save this Drive file to Library'}
          className={`shrink-0 h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
            linkedResource
              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-500'
              : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          {linkedResource ? <BookmarkCheck className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
          <span className="hidden 2xl:inline">{linkedResource ? 'Saved' : 'Library'}</span>
        </button>

        {/* Open in Browser */}
        <button
          type="button"
          data-testid="drive-viewer-open-browser"
          onClick={handleOpenInBrowser}
          title="Open this Drive link in BELIVER Browser"
          className="shrink-0 h-7 px-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:bg-[var(--theme-bg-elevated)] text-[11px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] inline-flex items-center gap-1 transition-colors cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Browser</span>
        </button>

        {/* Reload */}
        <button
          type="button"
          onClick={() => {
            setFrameFailed(false);
            setFrameLoaded(false);
            setReloadNonce((n) => n + 1);
          }}
          title="Reload Drive document"
          aria-label="Reload Drive document"
          className="shrink-0 h-7 w-7 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:bg-[var(--theme-bg-elevated)] inline-flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>

        {/* External Drive Link */}
        {currentUrl && (
          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open externally in Google Drive"
            aria-label="Open externally in Google Drive"
            className="shrink-0 h-7 w-7 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:bg-[var(--theme-bg-elevated)] inline-flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </header>

      {/* Expandable Drive URL Switcher Bar */}
      {urlEditorOpen && (
        <form
          onSubmit={handleSwitchDriveUrl}
          className="shrink-0 px-3 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-2"
        >
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="Paste Google Drive, Docs, Slides, or Sheets URL..."
            className="flex-1 h-8 px-2.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-xs text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-accent)] select-text"
          />
          <button
            type="button"
            onClick={handleCopyUrl}
            className="h-8 px-2.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            Copy
          </button>
          <button
            type="submit"
            className="h-8 px-3 rounded-md bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
          >
            Load
          </button>
          <button
            type="button"
            onClick={() => setUrlEditorOpen(false)}
            aria-label="Close URL bar"
            className="h-8 w-8 rounded-md border border-[var(--theme-border)] inline-flex items-center justify-center text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Upgraded Drive Markup Sub-Toolbar (Pen, Highlight, Eraser, Note Pin — NO Ink Pen) */}
      {viewEngine === 'live' && markupTool !== 'off' && (
        <div
          data-testid="drive-viewer-markup-toolbar"
          className="shrink-0 px-3 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-2 flex-wrap"
        >
          <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">Markup:</span>
          {(
            [
              { id: 'pen', label: 'Pen', icon: Pencil },
              { id: 'highlight', label: 'Highlight', icon: Highlighter },
              { id: 'eraser', label: 'Eraser', icon: Eraser },
              { id: 'pin', label: 'Note Pin', icon: StickyNote },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`drive-markup-tool-${id}`}
              onClick={() => {
                setMarkupTool(id);
                if (id !== 'eraser') setEraserCursor(null);
              }}
              className={`h-6 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                markupTool === id
                  ? 'bg-[var(--theme-accent)] text-white'
                  : 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          ))}

          {/* Stroke / Eraser Size Selector */}
          {markupTool !== 'pin' && (
            <div className="inline-flex items-center rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-0.5 ml-0.5">
              {(
                [
                  { id: 'sm', label: 'S' },
                  { id: 'md', label: 'M' },
                  { id: 'lg', label: 'L' },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`drive-markup-size-${id}`}
                  onClick={() => setMarkupSize(id)}
                  title={`Size ${label}`}
                  className={`h-5 w-5 rounded text-[10px] font-bold cursor-pointer ${
                    markupSize === id
                      ? 'bg-[var(--theme-accent)] text-white'
                      : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Color Swatches (for Pen & Highlight) */}
          {(markupTool === 'pen' || markupTool === 'highlight') && (
            <div className="inline-flex items-center gap-1 ml-0.5">
              {MARKUP_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setMarkupColor(swatch)}
                  aria-label={`Select color ${swatch}`}
                  style={{ backgroundColor: swatch }}
                  className={`w-4 h-4 rounded-full cursor-pointer transition-transform border border-white/40 ${
                    markupColor === swatch ? 'ring-2 ring-offset-1 ring-[var(--theme-text-primary)] scale-110' : ''
                  }`}
                />
              ))}
            </div>
          )}

          <div className="flex-1" />

          <button
            type="button"
            data-testid="drive-markup-undo"
            onClick={handleUndoMarkup}
            disabled={undoStack.length === 0 && !hasAnyMarkup}
            title="Undo markup"
            className="h-6 px-2 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3 h-3" />
            Undo
          </button>
          <button
            type="button"
            data-testid="drive-markup-redo"
            onClick={handleRedoMarkup}
            disabled={redoStack.length === 0}
            title="Redo markup"
            className="h-6 px-2 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Redo2 className="w-3 h-3" />
            Redo
          </button>
          <button
            type="button"
            data-testid="drive-markup-clear"
            onClick={handleClearMarkup}
            disabled={!hasPageMarkup}
            title={`Clear strokes & pins on Page ${pageNumber}`}
            className="h-6 px-2 rounded border border-red-500/30 bg-red-500/10 text-red-500 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear P{pageNumber}
          </button>
          <button
            type="button"
            onClick={() => {
              setMarkupTool('off');
              setEraserCursor(null);
            }}
            className="h-6 px-2 rounded bg-[var(--theme-bg-base)] border border-[var(--theme-border)] text-[11px] font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* Optional Listen / TTS Bar */}
      {ttsOpen && (
        <div className="shrink-0 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)]">
          <NoteTtsControlBar
            noteId={`drive-tts-${tab.id}`}
            noteTitle={tab.title || driveInfo.displayLabel}
            contentHtml=""
            editorEl={null}
            onClose={() => setTtsOpen(false)}
            plainTextPages={ttsPlainTextPages}
            activePage={pageNumber}
            sourceKindLabel={driveInfo.displayLabel}
          />
        </div>
      )}

      {/* Main Drive Workspace + Flex-Sibling Capture Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Primary Drive Document Area */}
        <div className="flex-1 min-w-0 relative bg-[var(--theme-bg-base)] overflow-hidden">
          {viewEngine === 'reader' && readerResource ? (
            <CanvasDocPane
              resource={readerResource}
              tabId={tab.id}
              onSaveAnnotationsOverride={handleSaveReaderAnnotations}
              sourceKindLabel={driveInfo.displayLabel}
              driveBanner={{
                label: `${driveInfo.displayLabel} — Native Reader Studio`,
                externalUrl: currentUrl,
                onSwitchToInteractiveFrame: () => {
                  const syncedPage = canvasWorkspace.tabViewStates?.[tab.id]?.docPage;
                  if (typeof syncedPage === 'number' && syncedPage >= 1 && syncedPage !== pageNumber) {
                    setPageNumber(syncedPage);
                  }
                  setViewEngine('live');
                },
              }}
            />
          ) : viewEngine === 'companion' || frameFailed || !embedSrc ? (
            <div className="h-full w-full overflow-y-auto p-6 flex items-center justify-center">
              <div className="w-full max-w-lg rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-6 space-y-5 shadow-sm">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center shrink-0">
                    <DriveIcon className="w-5 h-5 text-emerald-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold uppercase tracking-wider text-emerald-500">
                      Canvas Drive Viewer
                    </div>
                    <h2 className="text-base font-bold text-[var(--theme-text-primary)] truncate mt-0.5">
                      {tab.title || driveInfo.displayLabel}
                    </h2>
                    <p className="text-xs text-[var(--theme-text-muted)] truncate mt-1 select-text">
                      {currentUrl || 'No Google Drive link attached'}
                    </p>
                  </div>
                </div>

                {frameFailed && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-[var(--theme-text-secondary)]">
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      Google Drive may require sign-in or sharing permission (&ldquo;Anyone with the link&rdquo;) for
                      embedded preview. You can open it directly in Drive or retry below.
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFrameFailed(false);
                      setViewEngine('live');
                      setReloadNonce((n) => n + 1);
                    }}
                    className="h-9 px-3 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Live Preview
                  </button>

                  {currentUrl && (
                    <a
                      href={currentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)]/50 text-xs font-semibold text-[var(--theme-text-primary)] inline-flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open in Google Drive
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={handleOpenInBrowser}
                    className="h-9 px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:bg-[var(--theme-bg-elevated)] text-xs font-semibold text-[var(--theme-text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Open in Browser
                  </button>

                  <button
                    type="button"
                    onClick={() => setCaptureOpen(true)}
                    className="h-9 px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:bg-[var(--theme-bg-elevated)] text-xs font-semibold text-[var(--theme-text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <NotebookPen className="w-3.5 h-3.5" />
                    Capture Study Notes
                  </button>
                </div>

                {proxyStatus === 'ready' && readerResource && (
                  <button
                    type="button"
                    onClick={() => setViewEngine('reader')}
                    className="w-full h-9 px-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-500 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Switch to Native Reader Studio
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="h-full w-full relative">
              {/* Persistent WebDriveLayer mounts into this exact bounding rect */}
              <div ref={slotHostRef} className="h-full w-full relative bg-[var(--theme-bg-base)]">
                {!frameLoaded && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none text-[var(--theme-text-muted)]">
                    <DriveIcon className="w-7 h-7 text-emerald-500/75" />
                    <span className="text-xs font-medium">Loading {driveInfo.displayLabel}…</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Flex-Sibling Drive Capture Drawer */}
        {captureOpen && (
          <aside className="w-72 shrink-0 border-l border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-col overflow-hidden">
            <div className="h-10 px-3 border-b border-[var(--theme-border)] flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <NotebookPen className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
                <span>Drive Capture</span>
              </div>
              <button
                type="button"
                onClick={() => setCaptureOpen(false)}
                aria-label="Close Drive Capture"
                className="w-6 h-6 rounded hover:bg-[var(--theme-bg-elevated)] inline-flex items-center justify-center text-[var(--theme-text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                  Target Study Note
                </label>
                <select
                  value={selectedNoteId}
                  onChange={(e) => setSelectedNoteId(e.target.value)}
                  className="w-full h-8 px-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-xs text-[var(--theme-text-primary)]"
                >
                  {notes.length === 0 ? (
                    <option value="">Create new note automatically</option>
                  ) : (
                    notes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title || 'Untitled Note'}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                    Excerpt / Summary
                  </label>
                  <span className="text-[10px] font-mono text-[var(--theme-text-muted)]">P{pageNumber}</span>
                </div>
                <textarea
                  rows={5}
                  value={captureText}
                  onChange={(e) => setCaptureText(e.target.value)}
                  placeholder="Paste text or summarize key points from this Drive document..."
                  className="w-full p-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-xs text-[var(--theme-text-primary)] resize-none focus:outline-none focus:border-[var(--theme-accent)] select-text"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleInsertCapture('excerpt')}
                  className="h-8 px-2.5 rounded-md bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Clip Excerpt
                </button>
                <button
                  type="button"
                  onClick={() => handleInsertCapture('citation')}
                  className="h-8 px-2.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:bg-[var(--theme-bg-elevated)] text-xs font-semibold cursor-pointer"
                >
                  Cite Link
                </button>
              </div>

              {markupData.pins.length > 0 && (
                <div className="pt-2 border-t border-[var(--theme-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                      Pinned Notes ({markupData.pins.length})
                    </span>
                    <button
                      type="button"
                      data-testid="drive-export-pins-btn"
                      onClick={handleExportPinsToNote}
                      className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Export All to Note
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {markupData.pins.map((pin) => (
                      <div
                        key={pin.id}
                        className="p-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-[var(--theme-text-muted)]">
                          <span className="font-mono">Page {pin.page}</span>
                          <button
                            type="button"
                            onClick={() => setCaptureText((prev) => (prev ? `${prev}\n${pin.text}` : pin.text))}
                            className="text-[var(--theme-accent)] font-semibold hover:underline cursor-pointer"
                          >
                            Use
                          </button>
                        </div>
                        <p className="text-[var(--theme-text-primary)] leading-snug">{pin.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Portal Overlay Positioned Strictly ABOVE PersistentWebDriveLayer (Comfort Tint + 2-Finger Zoom/1-Finger Pan + HiDPI Markup Canvas) */}
      {shouldRenderPortal &&
        overlayRect &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={overlayHostRef}
            data-testid={`drive-viewer-portal-overlay-${tab.id}`}
            style={{
              position: 'fixed',
              left: `${overlayRect.left}px`,
              top: `${overlayRect.top}px`,
              width: `${overlayRect.width}px`,
              height: `${overlayRect.height}px`,
              zIndex: slotZIndex + 2,
              clipPath: overlayRect.clipPath,
              opacity: slotOpacity,
              pointerEvents: 'none',
            }}
            className="overflow-hidden select-none"
          >
            {/* Reading Comfort Tint */}
            {comfortMode !== 'original' && (
              <div className={`absolute inset-0 pointer-events-none ${comfortTintClass}`} />
            )}

            {/* Two-Finger Pinch-Zoom & One-Finger Pan Gesture Capture Surface */}
            {isGestureLayerActive && (
              <div
                data-testid="drive-viewer-gesture-surface"
                onPointerDown={handleGesturePointerDown}
                onPointerMove={handleGesturePointerMove}
                onPointerUp={handleGesturePointerEnd}
                onPointerCancel={handleGesturePointerEnd}
                onWheel={handleGestureWheel}
                style={{ touchAction: 'none' }}
                className={`absolute inset-0 pointer-events-auto ${
                  isZoomedIn ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                }`}
              />
            )}

            {/* High-Precision HTML5 Canvas Markup Layer (Pen, Highlighter, Eraser, Note Pins) */}
            {(markupTool !== 'off' || hasPageMarkup) && (
              <div
                data-testid="drive-viewer-markup-surface"
                onPointerDown={handleMarkupPointerDown}
                onPointerMove={handleMarkupPointerMove}
                onPointerUp={handleMarkupPointerEnd}
                onPointerCancel={handleMarkupPointerEnd}
                onPointerLeave={() => {
                  if (markupTool === 'eraser') setEraserCursor(null);
                }}
                style={{ touchAction: markupTool !== 'off' ? 'none' : 'auto' }}
                className={`absolute inset-0 ${
                  markupTool === 'off'
                    ? 'pointer-events-none'
                    : markupTool === 'eraser'
                      ? 'pointer-events-auto cursor-none'
                      : 'pointer-events-auto cursor-crosshair'
                }`}
              >
                <canvas
                  ref={markupCanvasRef}
                  data-testid="drive-viewer-markup-canvas"
                  className="w-full h-full block"
                />

                {/* Live Circular Eraser Ring Cursor */}
                {markupTool === 'eraser' && eraserCursor && (
                  <div
                    aria-hidden="true"
                    style={{
                      left: `${eraserCursor.x}px`,
                      top: `${eraserCursor.y}px`,
                      width: `${eraserRadiusPx * 2}px`,
                      height: `${eraserRadiusPx * 2}px`,
                    }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rose-500 bg-rose-500/15 shadow-xs"
                  />
                )}

                {/* Saved Page Note Pins (Aligned with Zoom & Pan, Strictly Scoped to Page) */}
                {pagePins.map((pin) => {
                  const pos = contentNormalizedToViewportPx(
                    { x: pin.x, y: pin.y },
                    overlayRect.width,
                    overlayRect.height,
                    scrollOffset.left,
                    scrollOffset.top,
                    zoom
                  );
                  return (
                    <div
                      key={pin.id}
                      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto group"
                    >
                      <div className="w-6 h-6 rounded-full bg-amber-500 text-white shadow flex items-center justify-center text-[10px] font-bold">
                        <StickyNote className="w-3.5 h-3.5" />
                      </div>
                      <div className="hidden group-hover:block absolute left-7 top-0 w-48 p-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-lg text-xs text-[var(--theme-text-primary)] z-40">
                        <div className="flex items-center justify-between gap-1 mb-1 text-[10px] text-[var(--theme-text-muted)]">
                          <span>Page {pin.page}</span>
                          <button
                            type="button"
                            onClick={() =>
                              commitMarkupChange(
                                (prev) => ({
                                  ...prev,
                                  pins: prev.pins.filter((p) => p.id !== pin.id),
                                }),
                                true
                              )
                            }
                            className="text-red-500 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <p className="leading-snug whitespace-pre-wrap">{pin.text}</p>
                      </div>
                    </div>
                  );
                })}

                {/* Pending Pin Input Popover */}
                {pendingPinPos && (
                  <form
                    onSubmit={handleCommitPin}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      left: `${Math.min(Math.max(12, overlayRect.width - 236), Math.max(12, contentNormalizedToViewportPx(pendingPinPos, overlayRect.width, overlayRect.height, scrollOffset.left, scrollOffset.top, zoom).x))}px`,
                      top: `${Math.min(Math.max(12, overlayRect.height - 130), Math.max(12, contentNormalizedToViewportPx(pendingPinPos, overlayRect.width, overlayRect.height, scrollOffset.left, scrollOffset.top, zoom).y))}px`,
                    }}
                    className="absolute z-40 w-56 p-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shadow-xl space-y-2 pointer-events-auto"
                  >
                    <div className="text-[11px] font-semibold text-[var(--theme-text-primary)]">
                      Pin Note (P{pageNumber})
                    </div>
                    <input
                      type="text"
                      autoFocus
                      value={pinDraftText}
                      onChange={(e) => setPinDraftText(e.target.value)}
                      placeholder="Key concept or reminder..."
                      className="w-full h-7 px-2 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-xs select-text"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPendingPinPos(null)}
                        className="h-6 px-2 rounded text-[11px] text-[var(--theme-text-muted)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-6 px-2.5 rounded bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Save Pin
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Floating Zoom Mode HUD Pill (Pinch / 1-Finger Pan / Interact Switch) */}
            {markupTool === 'off' && (isGestureLayerActive || isZoomedIn) && (
              <div
                data-testid="drive-viewer-zoom-hud"
                className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/82 text-white border border-white/15 shadow-lg backdrop-blur-md text-[11px]"
              >
                <span className="font-mono font-bold text-sky-300">{Math.round(zoom * 100)}%</span>
                <span className="text-slate-300 hidden sm:inline">
                  {isGestureLayerActive ? '· 2-finger pinch · 1-finger pan' : '· Interact mode'}
                </span>
                <button
                  type="button"
                  data-testid="drive-viewer-hud-mode-btn"
                  onClick={() => setZoomPanMode(isGestureLayerActive ? 'interact' : 'pan')}
                  className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/12 hover:bg-white/22 text-[10px] font-semibold cursor-pointer"
                >
                  {isGestureLayerActive ? (
                    <>
                      <MousePointerClick className="w-3 h-3" /> Interact
                    </>
                  ) : (
                    <>
                      <Hand className="w-3 h-3" /> Pan/Zoom
                    </>
                  )}
                </button>
                {isZoomedIn && (
                  <button
                    type="button"
                    data-testid="drive-viewer-hud-reset-btn"
                    onClick={handleResetZoom}
                    className="px-2 py-0.5 rounded-full bg-sky-500/80 hover:bg-sky-500 text-white text-[10px] font-bold cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
