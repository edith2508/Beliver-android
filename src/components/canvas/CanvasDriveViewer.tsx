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
  HardDrive,
  Highlighter,
  Link2,
  ListChecks,
  Moon,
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
  computeAnchoredDriveZoom,
  computeDriveContentGeometry,
  computeOneFingerPanScroll,
  computeTwoFingerDistance,
  computeTwoFingerMidpoint,
  contentNormalizedToViewportPx,
  DRIVE_MAX_ZOOM,
  DRIVE_MIN_ZOOM,
  DRIVE_ZOOM_PRESETS,
  drawSmoothStrokeOnCanvas,
  findStrokesHitByEraser,
  getEraserPixelRadius,
  screenPointToContentNormalized,
  type DriveMarkupPin,
  type DriveMarkupSize,
  type DriveMarkupStroke,
  type DriveMarkupTool,
  type DrivePoint,
} from '../../lib/driveViewerEngine';
import {
  computeCommittedPinchScroll,
  computeFreeflowPinchPreview,
  computeWheelZoomMultiplier,
} from '../../lib/docZoomEngine';
import {
  clearDriveTabAllMarkup,
  clearDriveTabPageMarkup,
  getDriveTabAllPins,
  getDriveTabMarkedPages,
  getDriveTabPageMarkup,
  getDriveTabTotalMarkupCounts,
  mutateDriveTabPageMarkup,
  redoDriveTabPageMarkup,
  subscribeDriveSessionMarkup,
  undoDriveTabPageMarkup,
  type DrivePageMarkupSnapshot,
} from '../../lib/driveSessionMarkupRegistry';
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
  disablePortalSlot = false,
  onFocusInStage,
}: {
  tab: CanvasTab;
  slotZIndex?: number;
  slotOpacity?: number;
  disablePortalSlot?: boolean;
  onFocusInStage?: () => void;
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
    return typeof v === 'number' && v >= DRIVE_MIN_ZOOM && v <= DRIVE_MAX_ZOOM ? clampDriveZoom(v) : 1;
  });
  const [frameInteractUnlocked, setFrameInteractUnlocked] = useState(false);
  const [zoomPopoverOpen, setZoomPopoverOpen] = useState(false);
  const [zoomPopoverPos, setZoomPopoverPos] = useState<{ left: number; top: number } | null>(null);
  const [spacePanHeld, setSpacePanHeld] = useState(false);
  const [scrollOffset, setScrollOffset] = useState<{ left: number; top: number }>({
    left: savedView?.docScrollX || 0,
    top: savedView?.docScrollY || 0,
  });
  const [pageNumber, setPageNumber] = useState<number>(() => {
    const p = savedView?.docPage;
    return typeof p === 'number' && p >= 1 ? p : 1;
  });
  const [pageJumpEditing, setPageJumpEditing] = useState(false);
  const [pageJumpDraft, setPageJumpDraft] = useState('');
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

  // Upgraded Study Markup Studio: Pen, Highlight, Eraser, Note Pin (strictly per-page, temporary per active Drive window)
  const [markupTool, setMarkupTool] = useState<DriveMarkupTool>('off');
  const [markupColor, setMarkupColor] = useState<string>('#ef4444');
  const [markupSize, setMarkupSize] = useState<DriveMarkupSize>('md');
  const [ttsOpen, setTtsOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureText, setCaptureText] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Reader annotations key (for optional Native Reader Studio)
  const markupKey = useMemo(() => {
    const cls = classifyDriveUrl(currentUrl);
    return resolveDriveMarkupStorageKey(currentUrl, tab.id, cls.fileId);
  }, [currentUrl, tab.id]);

  // Temporary in-memory per-page markup state subscribed to volatile driveSessionMarkupRegistry
  const [markupVersion, setMarkupVersion] = useState(0);
  useEffect(() => {
    return subscribeDriveSessionMarkup(tab.id, () => {
      setMarkupVersion((v) => v + 1);
    });
  }, [tab.id]);

  const pageMarkupBucket = useMemo(() => {
    void markupVersion;
    return getDriveTabPageMarkup(tab.id, pageNumber);
  }, [tab.id, pageNumber, markupVersion]);

  const markedPages = useMemo(() => {
    void markupVersion;
    return getDriveTabMarkedPages(tab.id);
  }, [tab.id, markupVersion]);

  const allSessionPins = useMemo(() => {
    void markupVersion;
    return getDriveTabAllPins(tab.id);
  }, [tab.id, markupVersion]);

  const totalMarkupCounts = useMemo(() => {
    void markupVersion;
    return getDriveTabTotalMarkupCounts(tab.id);
  }, [tab.id, markupVersion]);

  const [readerAnnotations, setReaderAnnotations] = useState<PdfHighlightAnnotation[]>(() =>
    loadDriveReaderAnnotations(markupKey)
  );
  const [pendingPinPos, setPendingPinPos] = useState<{ x: number; y: number } | null>(null);
  const [pinDraftText, setPinDraftText] = useState('');
  const [eraserCursor, setEraserCursor] = useState<DrivePoint | null>(null);

  const driveRootRef = useRef<HTMLDivElement | null>(null);
  const slotHostRef = useRef<HTMLDivElement | null>(null);
  const markupCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayHostRef = useRef<HTMLDivElement | null>(null);
  const zoomTriggerRef = useRef<HTMLButtonElement | null>(null);
  const zoomPopoverRef = useRef<HTMLDivElement | null>(null);
  const [overlayRect, setOverlayRect] = useState<OverlayRect | null>(null);
  const overlayRectRef = useRef<OverlayRect | null>(overlayRect);
  overlayRectRef.current = overlayRect;

  // Live stroke / eraser refs (zero React re-render overhead during active pointer sweep!)
  const liveStrokeRef = useRef<DriveMarkupStroke | null>(null);
  const activeMarkupPointerIdRef = useRef<number | null>(null);
  const eraserSwipeActiveRef = useRef<boolean>(false);
  const eraserSnapshotPushedRef = useRef<boolean>(false);
  const pageMarkupBucketRef = useRef(pageMarkupBucket);
  pageMarkupBucketRef.current = pageMarkupBucket;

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
    startMidX: number;
    startMidY: number;
    currMidX: number;
    currMidY: number;
    originInStageX: number;
    originInStageY: number;
    lastEffectiveZoom: number;
    lastRelScale: number;
    lastTx: number;
    lastTy: number;
  } | null>(null);
  const panOriginRef = useRef<{
    pointerId: number;
    pointerType: string;
    startClientX: number;
    startClientY: number;
    startScrollLeft: number;
    startScrollTop: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const touchUnlockTimerRef = useRef<number | null>(null);
  const wheelGestureRef = useRef<{
    startZoom: number;
    targetZoom: number;
    originInStageX: number;
    originInStageY: number;
    anchorViewX: number;
    anchorViewY: number;
    timerId: number | null;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (touchUnlockTimerRef.current !== null) {
        window.clearTimeout(touchUnlockTimerRef.current);
      }
    };
  }, []);

  // Item #18: Keep Drive markup visible behind the blurred AI Assist backdrop and non-modal Launchpad
  const portalOccluded =
    activeSection !== 'canvas' ||
    settingsModalOpen ||
    backupModalOpen ||
    geminiVaultOpen ||
    pomodoroOverlayOpen ||
    windowNavigatorOpen ||
    canvasOverlayOpen ||
    launchpadMode === 'modal';

  // Sync external tab.url updates
  useEffect(() => {
    if (initialSafeUrl && initialSafeUrl !== currentUrl) {
      clearDriveTabAllMarkup(tab.id);
      setCurrentUrl(initialSafeUrl);
      setUrlDraft(initialSafeUrl);
      setFrameLoaded(false);
      setFrameFailed(false);
      setPageNumber(1);
    }
  }, [initialSafeUrl, currentUrl, tab.id]);

  // Reload fallback reader annotations when Drive file changes (temporary markup stays volatile in memory!)
  useEffect(() => {
    setReaderAnnotations(loadDriveReaderAnnotations(markupKey));
  }, [markupKey]);

  const commitPageMarkupChange = useCallback(
    (updater: (prev: DrivePageMarkupSnapshot) => DrivePageMarkupSnapshot, recordUndo = true) => {
      mutateDriveTabPageMarkup(tab.id, pageNumberRef.current, updater, recordUndo);
    },
    [tab.id]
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
  const isZoomedIn = zoom > 1.005;
  const isZoomedOut = zoom < 0.995;
  const isZoomChanged = isZoomedIn || isZoomedOut;
  const isGestureLayerActive =
    showLiveFrame &&
    markupTool === 'off' &&
    (spacePanHeld || !frameInteractUnlocked);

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

  // Unmount-only slot teardown so zoom/scroll/focus updates NEVER flash or teleport the Drive iframe
  useEffect(() => {
    return () => {
      registerWebDriveSlot(tab.id, null);
    };
  }, [tab.id]);

  // Register & update persistent Drive viewport slot in-place (zero-reload & zero-flash across zoom/scroll/focus)
  useEffect(() => {
    if (disablePortalSlot) {
      registerWebDriveSlot(tab.id, null);
      return;
    }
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
      initialScrollLeft: scrollOffsetRef.current.left,
      initialScrollTop: scrollOffsetRef.current.top,
    });
    notifyWebDriveSlotsLayoutMoved();
  }, [
    disablePortalSlot,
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
  ]);

  // Measure slotHostRef rect so our portal overlay (Zoom/Pan + Markup Canvas + Comfort Tint)
  // always renders CLEANLY ABOVE PersistentWebDriveLayer (never buried behind the iframe!)
  useEffect(() => {
    if (!showLiveFrame || portalOccluded || disablePortalSlot) {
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
    for (const stroke of pageMarkupBucketRef.current.strokes) {
      drawSmoothStrokeOnCanvas(ctx, stroke, overlayRect.width, overlayRect.height, sLeft, sTop, curZoom);
    }
    if (liveStrokeRef.current && (liveStrokeRef.current.page ?? activePage) === activePage) {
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
  }, [redrawMarkupCanvas, pageMarkupBucket, pageNumber, zoom, scrollOffset, overlayRect]);

  const handleStepPage = useCallback(
    (direction: 'prev' | 'next') => {
      setPendingPinPos(null);
      setPageJumpEditing(false);
      setPageNumber((prev) => (direction === 'next' ? prev + 1 : Math.max(1, prev - 1)));
      getWebDriveController(tab.id)?.stepScrollPage(direction);
    },
    [tab.id]
  );

  const handleJumpToPage = useCallback((targetPage: number) => {
    const safePage = Math.max(1, Math.min(9999, Math.floor(targetPage)));
    setPendingPinPos(null);
    setPageJumpEditing(false);
    setPageNumber(safePage);
  }, []);

  const applyAnchoredZoom = useCallback(
    (targetZoom: number, anchor?: { x: number; y: number }) => {
      const clampedTarget = clampDriveZoom(targetZoom);
      const rect = overlayRect || slotHostRef.current?.getBoundingClientRect();
      const vw = rect && rect.width > 16 ? rect.width : 800;
      const vh = rect && rect.height > 16 ? rect.height : 600;
      const anchorX = anchor ? anchor.x : vw * 0.5;
      const anchorY = anchor ? anchor.y : vh * 0.5;

      const res = computeAnchoredDriveZoom({
        startZoom: zoomRef.current,
        targetZoom: clampedTarget,
        startScrollLeft: scrollOffsetRef.current.left,
        startScrollTop: scrollOffsetRef.current.top,
        anchorX,
        anchorY,
        viewportWidth: vw,
        viewportHeight: vh,
      });

      zoomRef.current = res.zoom;
      setZoom(res.zoom);
      setFrameInteractUnlocked(false);
      window.requestAnimationFrame(() => {
        applyScrollPosition(res.scrollLeft, res.scrollTop);
      });
    },
    [overlayRect, applyScrollPosition]
  );

  const handleZoomDelta = useCallback(
    (delta: number) => {
      applyAnchoredZoom(zoomRef.current + delta);
    },
    [applyAnchoredZoom]
  );

  const handleResetZoom = useCallback(() => {
    getWebDriveController(tab.id)?.setLiveTransform(null);
    zoomRef.current = 1;
    setZoom(1);
    setFrameInteractUnlocked(false);
    setZoomPopoverOpen(false);
    applyScrollPosition(0, 0);
  }, [tab.id, applyScrollPosition]);

  const toggleZoomPopover = useCallback(() => {
    setZoomPopoverOpen((prev) => {
      if (prev) return false;
      const btn = zoomTriggerRef.current;
      if (btn) {
        const r = btn.getBoundingClientRect();
        const menuW = 248;
        const left = Math.max(10, Math.min(window.innerWidth - menuW - 10, Math.round(r.left + r.width * 0.5 - menuW * 0.5)));
        const top = Math.min(window.innerHeight - 250, Math.round(r.bottom + 6));
        setZoomPopoverPos({ left, top });
      }
      return true;
    });
  }, []);

  useEffect(() => {
    if (!zoomPopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        (zoomPopoverRef.current && target && zoomPopoverRef.current.contains(target)) ||
        (zoomTriggerRef.current && target && zoomTriggerRef.current.contains(target))
      ) {
        return;
      }
      setZoomPopoverOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomPopoverOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [zoomPopoverOpen]);

  const handleSwitchDriveUrl = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const safe = sanitizeExternalUrl(urlDraft);
      if (!safe) {
        showToast('Enter a valid Google Drive or Docs URL.', 'error');
        return;
      }
      const cls = classifyDriveUrl(safe);
      if (safe !== currentUrl) {
        clearDriveTabAllMarkup(tab.id);
        setPageNumber(1);
        zoomRef.current = 1;
        setZoom(1);
        applyScrollPosition(0, 0);
      }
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
    [urlDraft, currentUrl, tab.id, tab.title, applyScrollPosition, updateCanvasTabMeta, showToast]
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

  // ── Freeflow 60fps Two-Finger Pinch + Simultaneous Pan + Natural Interact ────

  const handleGesturePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isGestureLayerActive || !overlayRect) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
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
        // Cancel any active 1-finger pan/tap cleanly and start GPU pinch + pan at ANY zoom % (incl. 100%)
        panOriginRef.current = null;
        if (wheelGestureRef.current?.timerId) {
          window.clearTimeout(wheelGestureRef.current.timerId);
          wheelGestureRef.current = null;
        }
        const mid = computeTwoFingerMidpoint(pointers[0], pointers[1]);
        const curZoom = zoomRef.current;
        const geom = computeDriveContentGeometry(curZoom, overlayRect.width, overlayRect.height);
        const startMidX = mid.x - overlayRect.left;
        const startMidY = mid.y - overlayRect.top;
        const originInStageX =
          startMidX + (geom.scrollable ? scrollOffsetRef.current.left : 0) - geom.offsetX;
        const originInStageY =
          startMidY + (geom.scrollable ? scrollOffsetRef.current.top : 0) - geom.offsetY;

        pinchOriginRef.current = {
          startDistance: computeTwoFingerDistance(pointers[0], pointers[1]),
          startZoom: curZoom,
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
          startMidX,
          startMidY,
          currMidX: startMidX,
          currMidY: startMidY,
          originInStageX,
          originInStageY,
          lastEffectiveZoom: curZoom,
          lastRelScale: 1,
          lastTx: 0,
          lastTy: 0,
        };
      } else if (pointers.length === 1) {
        // Check double-tap on touch (100% <-> 175%)
        const now = Date.now();
        const prevTap = lastTapRef.current;
        if (
          e.pointerType !== 'mouse' &&
          prevTap &&
          now - prevTap.time < 280 &&
          Math.hypot(pt.x - prevTap.x, pt.y - prevTap.y) < 32
        ) {
          lastTapRef.current = null;
          if (Math.abs(zoomRef.current - 1) > 0.05) {
            handleResetZoom();
          } else {
            applyAnchoredZoom(1.75, {
              x: pt.x - overlayRect.left,
              y: pt.y - overlayRect.top,
            });
          }
          return;
        }
        lastTapRef.current = { time: now, x: pt.x, y: pt.y };

        // Start 1-finger pan or click-to-interact detection
        panOriginRef.current = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          startClientX: pt.x,
          startClientY: pt.y,
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
          moved: false,
        };
      }
    },
    [isGestureLayerActive, overlayRect, handleResetZoom, applyAnchoredZoom]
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
        const currMidX = mid.x - overlayRect.left;
        const currMidY = mid.y - overlayRect.top;
        const pOrigin = pinchOriginRef.current;

        const preview = computeFreeflowPinchPreview({
          startZoom: pOrigin.startZoom,
          scaleFactor: currentDist / Math.max(12, pOrigin.startDistance),
          minZoom: DRIVE_MIN_ZOOM,
          maxZoom: DRIVE_MAX_ZOOM,
          originInStageX: pOrigin.originInStageX,
          originInStageY: pOrigin.originInStageY,
          panDeltaX: currMidX - pOrigin.startMidX,
          panDeltaY: currMidY - pOrigin.startMidY,
        });

        pOrigin.currMidX = currMidX;
        pOrigin.currMidY = currMidY;
        pOrigin.lastEffectiveZoom = preview.effectiveZoom;
        pOrigin.lastRelScale = preview.relScale;
        pOrigin.lastTx = preview.tx;
        pOrigin.lastTy = preview.ty;

        // Pure GPU transform at 60fps — ZERO React re-renders during pinch!
        getWebDriveController(tab.id)?.setLiveTransform({
          relScale: preview.relScale,
          tx: preview.tx,
          ty: preview.ty,
        });
        if (zoomTriggerRef.current) {
          zoomTriggerRef.current.textContent = `${Math.round(preview.effectiveZoom * 100)}%`;
        }
        return;
      }

      if (pointers.length === 1 && panOriginRef.current && panOriginRef.current.pointerId === e.pointerId) {
        const dx = e.clientX - panOriginRef.current.startClientX;
        const dy = e.clientY - panOriginRef.current.startClientY;
        if (Math.hypot(dx, dy) > 5) {
          panOriginRef.current.moved = true;
        }
        if (panOriginRef.current.moved && zoomRef.current > 1.005) {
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
      }
    },
    [isGestureLayerActive, overlayRect, tab.id, applyScrollPosition]
  );

  const handleGesturePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      activeGesturePointersRef.current.delete(e.pointerId);
      const remaining = Array.from(activeGesturePointersRef.current.entries());

      if (remaining.length < 2 && pinchOriginRef.current) {
        const settled = pinchOriginRef.current;
        pinchOriginRef.current = null;
        getWebDriveController(tab.id)?.setLiveTransform(null);

        if (overlayRect) {
          const nextGeom = computeDriveContentGeometry(
            settled.lastEffectiveZoom,
            overlayRect.width,
            overlayRect.height
          );
          const nextScroll = computeCommittedPinchScroll({
            originInStageX: settled.originInStageX,
            originInStageY: settled.originInStageY,
            relScale: settled.lastRelScale,
            targetViewportX: settled.currMidX,
            targetViewportY: settled.currMidY,
            stagePaddingLeft: 0,
            stagePaddingTop: 0,
            nextContentWidth: nextGeom.contentWidth,
            nextContentHeight: nextGeom.contentHeight,
            viewportWidth: overlayRect.width,
            viewportHeight: overlayRect.height,
          });
          zoomRef.current = settled.lastEffectiveZoom;
          setZoom(settled.lastEffectiveZoom);
          window.requestAnimationFrame(() => {
            applyScrollPosition(nextScroll.scrollLeft, nextScroll.scrollTop);
          });
        }
      }

      if (remaining.length === 1) {
        const [id, pt] = remaining[0];
        panOriginRef.current = {
          pointerId: id,
          pointerType: e.pointerType,
          startClientX: pt.x,
          startClientY: pt.y,
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
          moved: true,
        };
        return;
      }

      if (remaining.length === 0) {
        const endedPan = panOriginRef.current;
        panOriginRef.current = null;
        // Clean click/tap without drag -> unlock Drive iframe directly so user can click/scroll inside without any mode button
        if (endedPan && !endedPan.moved && !spacePanHeld) {
          setFrameInteractUnlocked(true);
          if (touchUnlockTimerRef.current !== null) {
            window.clearTimeout(touchUnlockTimerRef.current);
            touchUnlockTimerRef.current = null;
          }
          // On touch devices (which never fire onMouseLeave), re-arm pinch surface after brief interaction window
          if (endedPan.pointerType !== 'mouse') {
            touchUnlockTimerRef.current = window.setTimeout(() => {
              touchUnlockTimerRef.current = null;
              setFrameInteractUnlocked(false);
            }, 3500);
          }
        }
      }
    },
    [tab.id, overlayRect, applyScrollPosition, spacePanHeld]
  );

  const gestureSurfaceElRef = useRef<HTMLDivElement | null>(null);

  const hasOverlayRect = Boolean(overlayRect);

  // Smooth 60fps Ctrl/Cmd+Wheel (Trackpad Pinch) working continuously through 100% + natural scroll
  useEffect(() => {
    const gestureEl = gestureSurfaceElRef.current;
    if (!gestureEl || !isGestureLayerActive || !hasOverlayRect) return;

    const commitWheelZoom = () => {
      const wg = wheelGestureRef.current;
      const activeRect = overlayRectRef.current;
      if (!wg || !activeRect) return;
      wheelGestureRef.current = null;
      getWebDriveController(tab.id)?.setLiveTransform(null);
      const nextZ = clampDriveZoom(wg.targetZoom);
      const nextGeom = computeDriveContentGeometry(nextZ, activeRect.width, activeRect.height);
      const nextScroll = computeCommittedPinchScroll({
        originInStageX: wg.originInStageX,
        originInStageY: wg.originInStageY,
        relScale: nextZ / wg.startZoom,
        targetViewportX: wg.anchorViewX,
        targetViewportY: wg.anchorViewY,
        stagePaddingLeft: 0,
        stagePaddingTop: 0,
        nextContentWidth: nextGeom.contentWidth,
        nextContentHeight: nextGeom.contentHeight,
        viewportWidth: activeRect.width,
        viewportHeight: activeRect.height,
      });
      zoomRef.current = nextZ;
      setZoom(nextZ);
      window.requestAnimationFrame(() => {
        applyScrollPosition(nextScroll.scrollLeft, nextScroll.scrollTop);
      });
    };

    const onGestureWheel = (e: WheelEvent) => {
      const activeRect = overlayRectRef.current;
      if (!activeRect) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const mult = computeWheelZoomMultiplier(e.deltaY, e.deltaMode);
        const anchorViewX = e.clientX - activeRect.left;
        const anchorViewY = e.clientY - activeRect.top;

        if (!wheelGestureRef.current) {
          const curZ = zoomRef.current;
          const geom = computeDriveContentGeometry(curZ, activeRect.width, activeRect.height);
          wheelGestureRef.current = {
            startZoom: curZ,
            targetZoom: clampDriveZoom(curZ * mult),
            originInStageX: anchorViewX + (geom.scrollable ? scrollOffsetRef.current.left : 0) - geom.offsetX,
            originInStageY: anchorViewY + (geom.scrollable ? scrollOffsetRef.current.top : 0) - geom.offsetY,
            anchorViewX,
            anchorViewY,
            timerId: null,
          };
        } else {
          if (wheelGestureRef.current.timerId !== null) {
            window.clearTimeout(wheelGestureRef.current.timerId);
          }
          wheelGestureRef.current.targetZoom = clampDriveZoom(wheelGestureRef.current.targetZoom * mult);
          wheelGestureRef.current.anchorViewX = anchorViewX;
          wheelGestureRef.current.anchorViewY = anchorViewY;
        }

        const wg = wheelGestureRef.current;
        const preview = computeFreeflowPinchPreview({
          startZoom: wg.startZoom,
          scaleFactor: wg.targetZoom / wg.startZoom,
          minZoom: DRIVE_MIN_ZOOM,
          maxZoom: DRIVE_MAX_ZOOM,
          originInStageX: wg.originInStageX,
          originInStageY: wg.originInStageY,
          panDeltaX: 0,
          panDeltaY: 0,
        });
        getWebDriveController(tab.id)?.setLiveTransform({
          relScale: preview.relScale,
          tx: preview.tx,
          ty: preview.ty,
        });
        if (zoomTriggerRef.current) {
          zoomTriggerRef.current.textContent = `${Math.round(preview.effectiveZoom * 100)}%`;
        }
        wg.timerId = window.setTimeout(commitWheelZoom, 140);
      } else if (zoomRef.current > 1.005) {
        e.preventDefault();
        const nextScroll = computeOneFingerPanScroll({
          startScrollLeft: scrollOffsetRef.current.left,
          startScrollTop: scrollOffsetRef.current.top,
          deltaX: -e.deltaX,
          deltaY: -e.deltaY,
          zoom: zoomRef.current,
          viewportWidth: activeRect.width,
          viewportHeight: activeRect.height,
        });
        applyScrollPosition(nextScroll.scrollLeft, nextScroll.scrollTop);
      } else if (!spacePanHeld) {
        // Normal vertical wheel at 100% yields seamlessly into Drive iframe scroll
        setFrameInteractUnlocked(true);
      }
    };
    gestureEl.addEventListener('wheel', onGestureWheel, { passive: false });
    return () => {
      if (wheelGestureRef.current?.timerId) {
        window.clearTimeout(wheelGestureRef.current.timerId);
        wheelGestureRef.current = null;
      }
      gestureEl.removeEventListener('wheel', onGestureWheel);
    };
  }, [isGestureLayerActive, hasOverlayRect, tab.id, applyScrollPosition, spacePanHeld]);

  useEffect(() => {
    const rootEl = driveRootRef.current;
    if (!rootEl || viewEngine !== 'live') return;
    const onRootWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = overlayRect || slotHostRef.current?.getBoundingClientRect();
        const mult = computeWheelZoomMultiplier(e.deltaY, e.deltaMode);
        applyAnchoredZoom(
          zoomRef.current * mult,
          rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : undefined
        );
      }
    };
    rootEl.addEventListener('wheel', onRootWheel, { passive: false });
    return () => {
      rootEl.removeEventListener('wheel', onRootWheel);
    };
  }, [viewEngine, overlayRect, applyAnchoredZoom]);

  // ── Upgraded Markup Canvas Handlers (Pen, Highlight, Eraser, Note Pin) ──────

  const eraseAtViewportPoint = useCallback(
    (viewportX: number, viewportY: number) => {
      if (!overlayRect) return;
      const radiusPx = getEraserPixelRadius(markupSize);
      const currentBucket = pageMarkupBucketRef.current;
      const hitStrokeIds = findStrokesHitByEraser({
        strokes: currentBucket.strokes,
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
      for (const pin of currentBucket.pins) {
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
      commitPageMarkupChange(
        (prev) => ({
          strokes: prev.strokes.filter((s) => !hitStrokeIds.has(s.id)),
          pins: prev.pins.filter((p) => !hitPinIds.has(p.id)),
        }),
        shouldRecordUndo
      );
    },
    [overlayRect, markupSize, commitPageMarkupChange]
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
        commitPageMarkupChange((prev) => ({ ...prev, strokes: [...prev.strokes, finished] }), true);
      }
    },
    [commitPageMarkupChange]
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
      commitPageMarkupChange((prev) => ({ ...prev, pins: [...prev.pins, nextPin] }), true);
      setPendingPinPos(null);
      setPinDraftText('');
      showToast(`Temporary note pin added on Page ${pageNumber}.`, 'success');
    },
    [pendingPinPos, pinDraftText, pageNumber, commitPageMarkupChange, showToast]
  );

  const handleUndoMarkup = useCallback(() => {
    undoDriveTabPageMarkup(tab.id, pageNumberRef.current);
  }, [tab.id]);

  const handleRedoMarkup = useCallback(() => {
    redoDriveTabPageMarkup(tab.id, pageNumberRef.current);
  }, [tab.id]);

  const handleClearMarkup = useCallback(() => {
    const activePage = pageNumberRef.current;
    if (clearDriveTabPageMarkup(tab.id, activePage)) {
      showToast(`Cleared temporary markup on Page ${activePage}.`, 'info');
    }
  }, [tab.id, showToast]);

  const handleClearAllSessionMarkup = useCallback(() => {
    if (clearDriveTabAllMarkup(tab.id)) {
      showToast('Cleared all temporary Drive markup for this window.', 'info');
    }
  }, [tab.id, showToast]);

  const handleExportPinsToNote = useCallback(() => {
    const pinsToExport = getDriveTabAllPins(tab.id);
    if (pinsToExport.length === 0) return;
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
    const syntheticMarks: PdfHighlightAnnotation[] = pinsToExport.map((p) => ({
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
    showToast(`Exported ${pinsToExport.length} Drive note pin(s) to study note.`, 'success');
  }, [
    tab.id,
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
        if (zoomPopoverOpen) {
          setZoomPopoverOpen(false);
          return;
        }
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

      if (e.code === 'Space' && !e.repeat && markupTool === 'off') {
        e.preventDefault();
        setSpacePanHeld(true);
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
        } else if (key === '=' || key === '+') {
          e.preventDefault();
          handleZoomDelta(0.25);
        } else if (key === '-' || key === '_') {
          e.preventDefault();
          handleZoomDelta(-0.25);
        } else if (key === '0') {
          e.preventDefault();
          handleResetZoom();
        }
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          handleZoomDelta(0.25);
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          handleZoomDelta(-0.25);
        } else if (e.key === '0') {
          e.preventDefault();
          handleResetZoom();
        } else if (e.key === 'PageDown') {
          e.preventDefault();
          handleStepPage('next');
        } else if (e.key === 'PageUp') {
          e.preventDefault();
          handleStepPage('prev');
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePanHeld(false);
      }
    };
    const onBlur = () => setSpacePanHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    activeSection,
    viewEngine,
    pendingPinPos,
    zoomPopoverOpen,
    markupTool,
    handleUndoMarkup,
    handleRedoMarkup,
    handleZoomDelta,
    handleResetZoom,
    handleStepPage,
  ]);

  const ttsPlainTextPages = useMemo(() => {
    if (proxyDoc?.extractedText) {
      return proxyDoc.extractedText
        .split(/\f|\n{3,}/)
        .map((chunk) => chunk.trim())
        .filter(Boolean);
    }
    const pinTexts = allSessionPins.map((p) => `Page ${p.page} note: ${p.text}`);
    const fallback = [captureText.trim(), ...pinTexts].filter(Boolean);
    return fallback.length > 0
      ? fallback
      : [`${tab.title || driveInfo.displayLabel}. Paste excerpts into Drive Capture to listen aloud.`];
  }, [proxyDoc?.extractedText, allSessionPins, captureText, tab.title, driveInfo.displayLabel]);

  const comfortTintClass =
    comfortMode === 'warm'
      ? 'bg-amber-200/18 mix-blend-multiply'
      : comfortMode === 'dim'
        ? 'bg-slate-950/28'
        : '';

  const pageStrokes = pageMarkupBucket.strokes;
  const pagePins = pageMarkupBucket.pins;
  const canUndoPage = pageMarkupBucket.undoStack.length > 0 || pageStrokes.length > 0 || pagePins.length > 0;
  const canRedoPage = pageMarkupBucket.redoStack.length > 0;
  const hasPageMarkup = pageStrokes.length > 0 || pagePins.length > 0;
  const hasAnySessionMarkup = totalMarkupCounts.totalStrokes > 0 || totalMarkupCounts.totalPins > 0;
  const eraserRadiusPx = getEraserPixelRadius(markupSize);

  const shouldRenderPortal =
    Boolean(overlayRect) &&
    showLiveFrame &&
    !portalOccluded &&
    (comfortMode !== 'original' || isGestureLayerActive || markupTool !== 'off' || hasPageMarkup);

  return (
    <div
      ref={driveRootRef}
      onMouseLeave={() => {
        if (frameInteractUnlocked) setFrameInteractUnlocked(false);
      }}
      data-testid="canvas-drive-viewer"
      data-drive-tab-id={tab.id}
      data-drive-page={pageNumber}
      data-drive-zoom={zoom.toFixed(2)}
      data-drive-gesture-active={isGestureLayerActive ? 'true' : 'false'}
      data-drive-markup-tool={markupTool}
      data-drive-markup-storage="session-temp"
      data-drive-stroke-count={pageStrokes.length}
      data-drive-pin-count={pagePins.length}
      data-drive-total-stroke-count={totalMarkupCounts.totalStrokes}
      data-drive-marked-pages={markedPages.map((m) => m.page).join(',')}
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
                data-testid="drive-viewer-page-prev"
                onClick={() => handleStepPage('prev')}
                title="Previous page (PageUp)"
                aria-label="Previous page"
                className="h-7 w-5 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              {pageJumpEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number.parseInt(pageJumpDraft, 10);
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      handleJumpToPage(parsed);
                    } else {
                      setPageJumpEditing(false);
                    }
                  }}
                  className="inline-flex items-center"
                >
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    autoFocus
                    data-testid="drive-viewer-page-jump-input"
                    value={pageJumpDraft}
                    onChange={(e) => setPageJumpDraft(e.target.value)}
                    onBlur={() => {
                      const parsed = Number.parseInt(pageJumpDraft, 10);
                      if (Number.isFinite(parsed) && parsed >= 1) {
                        handleJumpToPage(parsed);
                      } else {
                        setPageJumpEditing(false);
                      }
                    }}
                    className="w-11 h-6 px-1 text-center text-[11px] font-mono tabular-nums bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] focus:outline-none select-text"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  data-testid="drive-viewer-page-indicator"
                  onClick={() => {
                    setPageJumpDraft(String(pageNumber));
                    setPageJumpEditing(true);
                  }}
                  title="Click to jump to a specific page (markup is stored per page)"
                  className="px-1.5 h-7 text-[11px] font-mono tabular-nums text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer inline-flex items-center gap-1"
                >
                  <span>P{pageNumber}</span>
                  {hasPageMarkup && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-amber-500"
                      title={`Page ${pageNumber} has temporary markup`}
                    />
                  )}
                </button>
              )}
              <button
                type="button"
                data-testid="drive-viewer-page-next"
                onClick={() => handleStepPage('next')}
                title="Next page (PageDown)"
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
                onClick={() => handleZoomDelta(-0.25)}
                disabled={zoom <= DRIVE_MIN_ZOOM + 0.001}
                title="Zoom out (-)"
                aria-label="Zoom out"
                className="h-7 w-6 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] disabled:opacity-35 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                ref={zoomTriggerRef}
                type="button"
                data-testid="drive-viewer-zoom-preset-trigger"
                onClick={toggleZoomPopover}
                onDoubleClick={handleResetZoom}
                title="Click for zoom presets & slider · Double-click to reset to 100%"
                className={`px-1.5 h-7 text-[11px] font-mono tabular-nums hover:bg-[var(--theme-bg-elevated)] cursor-pointer transition-colors ${
                  isZoomChanged ? 'text-sky-500 font-bold' : 'text-[var(--theme-text-primary)]'
                }`}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                data-testid="drive-viewer-zoom-in"
                onClick={() => handleZoomDelta(0.25)}
                disabled={zoom >= DRIVE_MAX_ZOOM - 0.001}
                title="Zoom in (+)"
                aria-label="Zoom in"
                className="h-7 w-6 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] disabled:opacity-35 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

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
          className="shrink-0 px-2.5 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-1.5 flex-nowrap overflow-x-auto no-scrollbar"
        >
          <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)] shrink-0">Markup:</span>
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
              className={`shrink-0 whitespace-nowrap h-6 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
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
            <div className="shrink-0 inline-flex items-center rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-0.5 ml-0.5">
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
            <div className="shrink-0 inline-flex items-center gap-1 ml-0.5">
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

          <div className="flex-1 min-w-[8px]" />

          {/* Per-Page Temporary Session Badge + Marked Pages Quick-Jump */}
          <span
            data-testid="drive-markup-temp-badge"
            title="Per-page temporary markup — stored in memory only while this Drive window stays open in Canvas Study"
            className="shrink-0 whitespace-nowrap h-6 px-2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-[10px] font-semibold inline-flex items-center gap-1"
          >
            P{pageNumber} · Temp
          </span>

          {markedPages.length > 0 && (
            <div
              data-testid="drive-markup-pages-strip"
              className="shrink-0 inline-flex items-center gap-1 max-w-[180px] overflow-x-auto no-scrollbar"
            >
              {markedPages.map((mp) => {
                const count = mp.strokeCount + mp.pinCount;
                const active = mp.page === pageNumber;
                return (
                  <button
                    key={mp.page}
                    type="button"
                    data-testid={`drive-markup-page-pill-${mp.page}`}
                    onClick={() => handleJumpToPage(mp.page)}
                    title={`Jump to Page ${mp.page} (${mp.strokeCount} strokes, ${mp.pinCount} pins)`}
                    className={`shrink-0 h-5 px-1.5 rounded text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--theme-accent)] text-white'
                        : 'border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                    }`}
                  >
                    P{mp.page}·{count}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            data-testid="drive-markup-undo"
            onClick={handleUndoMarkup}
            disabled={!canUndoPage}
            title={`Undo on Page ${pageNumber} (Ctrl+Z)`}
            className="shrink-0 whitespace-nowrap h-6 px-2 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3 h-3" />
            Undo
          </button>
          <button
            type="button"
            data-testid="drive-markup-redo"
            onClick={handleRedoMarkup}
            disabled={!canRedoPage}
            title={`Redo on Page ${pageNumber} (Ctrl+Shift+Z)`}
            className="shrink-0 whitespace-nowrap h-6 px-2 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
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
            className="shrink-0 whitespace-nowrap h-6 px-2 rounded border border-red-500/30 bg-red-500/10 text-red-500 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear P{pageNumber}
          </button>
          {hasAnySessionMarkup && markedPages.length > 1 && (
            <button
              type="button"
              data-testid="drive-markup-clear-all"
              onClick={handleClearAllSessionMarkup}
              title="Clear temporary markup across all pages in this Drive window"
              className="shrink-0 whitespace-nowrap h-6 px-2 rounded border border-red-500/25 bg-transparent hover:bg-red-500/10 text-red-500 text-[10px] font-semibold cursor-pointer"
            >
              Clear All ({markedPages.length}p)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMarkupTool('off');
              setEraserCursor(null);
            }}
            className="shrink-0 whitespace-nowrap h-6 px-2 rounded bg-[var(--theme-bg-base)] border border-[var(--theme-border)] text-[11px] font-semibold cursor-pointer"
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
                {disablePortalSlot ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-[var(--theme-text-muted)]">
                    <DriveIcon className="w-7 h-7 text-emerald-500/80" />
                    <span className="text-xs font-semibold text-[var(--theme-text-primary)] truncate max-w-[240px]">
                      {tab.title || driveInfo.displayLabel}
                    </span>
                    <span className="text-[11px]">Active live on your Split / Floating stage</span>
                    {onFocusInStage && (
                      <button
                        type="button"
                        onClick={onFocusInStage}
                        className="mt-1 px-3 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Focus in Stage
                      </button>
                    )}
                  </div>
                ) : (
                  !frameLoaded && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none text-[var(--theme-text-muted)]">
                      <DriveIcon className="w-7 h-7 text-emerald-500/75" />
                      <span className="text-xs font-medium">Loading {driveInfo.displayLabel}…</span>
                    </div>
                  )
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

              {allSessionPins.length > 0 && (
                <div className="pt-2 border-t border-[var(--theme-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                      Temp Session Pins ({allSessionPins.length})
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
                    {allSessionPins.map((pin) => (
                      <div
                        key={pin.id}
                        className="p-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-[var(--theme-text-muted)]">
                          <button
                            type="button"
                            onClick={() => handleJumpToPage(pin.page)}
                            className="font-mono hover:text-[var(--theme-accent)] cursor-pointer"
                          >
                            Page {pin.page}
                          </button>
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
              zIndex: slotZIndex + 1,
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
                ref={gestureSurfaceElRef}
                data-testid="drive-viewer-gesture-surface"
                onPointerDown={handleGesturePointerDown}
                onPointerMove={handleGesturePointerMove}
                onPointerUp={handleGesturePointerEnd}
                onPointerCancel={handleGesturePointerEnd}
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
                              commitPageMarkupChange(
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
                      Temp Pin Note (P{pageNumber})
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
          </div>,
          document.body
        )}

      {/* Zoom Presets & Precision Slider Popover (Portaled strictly above iframes) */}
      {zoomPopoverOpen &&
        zoomPopoverPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={zoomPopoverRef}
            data-testid="drive-viewer-zoom-popover"
            style={{
              position: 'fixed',
              left: `${zoomPopoverPos.left}px`,
              top: `${zoomPopoverPos.top}px`,
              zIndex: Math.max(slotZIndex + 40, 260),
            }}
            className="w-[248px] rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)]/98 backdrop-blur-xl shadow-2xl p-3 space-y-2.5 text-[var(--theme-text-primary)]"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                Drive Zoom
              </span>
              <span className="text-xs font-mono font-bold text-[var(--theme-accent)] tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
            </div>

            <input
              type="range"
              data-testid="drive-viewer-zoom-slider"
              min={Math.round(DRIVE_MIN_ZOOM * 100)}
              max={Math.round(DRIVE_MAX_ZOOM * 100)}
              step={5}
              value={Math.round(zoom * 100)}
              onChange={(e) => applyAnchoredZoom(Number(e.target.value) / 100)}
              aria-label="Drive zoom percentage"
              className="w-full accent-[var(--theme-accent)] cursor-pointer"
            />

            <div className="grid grid-cols-5 gap-1">
              {DRIVE_ZOOM_PRESETS.map((preset) => {
                const active = Math.abs(zoom - preset) < 0.02;
                return (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`drive-viewer-zoom-preset-${Math.round(preset * 100)}`}
                    onClick={() => {
                      applyAnchoredZoom(preset);
                      setZoomPopoverOpen(false);
                    }}
                    className={`h-7 rounded-md text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--theme-accent)] text-white'
                        : 'border border-[var(--theme-border)] bg-[var(--theme-bg-base)] hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                    }`}
                  >
                    {Math.round(preset * 100)}%
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-[var(--theme-border)]/70">
              <span className="text-[10px] text-[var(--theme-text-muted)]">
                Keys: + / − / 0 · Hold Space to pan
              </span>
              <button
                type="button"
                data-testid="drive-viewer-zoom-reset"
                onClick={handleResetZoom}
                className="h-6 px-2 rounded-md bg-[var(--theme-bg-elevated)] hover:bg-[var(--theme-accent)] hover:text-white text-[10px] font-semibold cursor-pointer transition-colors"
              >
                Fit 100%
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
