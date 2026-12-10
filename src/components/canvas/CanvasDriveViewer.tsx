import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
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
  PenTool,
  Presentation,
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
import { classifyDriveUrl, parseStudyUrl, sanitizeExternalUrl } from '../../lib/urlHelpers';
import type { CanvasTab, ResourceKind, StudyResource } from '../../types/study';
import { NoteTtsControlBar } from '../notes/NoteTtsControlBar';
import { CanvasDocPane } from './CanvasDocPane';
import {
  getWebDriveController,
  notifyWebDriveSlotsLayoutMoved,
  registerWebDriveSlot,
} from './webDriveSessionRegistry';

type DriveComfortMode = 'original' | 'warm' | 'dim';
type DriveViewEngine = 'live' | 'reader' | 'companion';
type DriveMarkupTool = 'off' | 'highlight' | 'pen' | 'pin';

interface DriveMarkupStroke {
  id: string;
  tool: 'highlight' | 'pen';
  color: string;
  points: Array<{ x: number; y: number }>;
}

interface DriveMarkupPin {
  id: string;
  x: number;
  y: number;
  page: number;
  text: string;
  createdAt: number;
}

interface DriveMarkupStore {
  strokes: DriveMarkupStroke[];
  pins: DriveMarkupPin[];
}

interface ProxyDocPayload {
  kind: ResourceKind;
  dataUrl?: string;
  extractedText?: string;
  filename?: string;
}

const DRIVE_MARKUP_STORAGE_KEY = 'beliver.drive.markup.v1';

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
    return {
      strokes: Array.isArray(parsed?.strokes) ? parsed.strokes : [],
      pins: Array.isArray(parsed?.pins) ? parsed.pins : [],
    };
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
    resources,
    notes,
    canvasWorkspace,
    updateTabViewState,
    updateCanvasTabMeta,
    saveOrFindUrlResource,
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
    return typeof v === 'number' && v >= 0.5 && v <= 2.4 ? v : 1;
  });
  const [pageNumber, setPageNumber] = useState<number>(() => {
    const p = savedView?.docPage;
    return typeof p === 'number' && p >= 1 ? p : 1;
  });
  const [comfortMode, setComfortMode] = useState<DriveComfortMode>('original');
  const [viewEngine, setViewEngine] = useState<DriveViewEngine>('live');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);

  // Optional proxy reader state (for public Drive PDFs / docs / images)
  const [proxyStatus, setProxyStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [proxyDoc, setProxyDoc] = useState<ProxyDocPayload | null>(null);

  // Study tools: Markup, Listen (TTS), Capture Drawer
  const [markupTool, setMarkupTool] = useState<DriveMarkupTool>('off');
  const [markupColor, setMarkupColor] = useState<string>('#f59e0b');
  const [ttsOpen, setTtsOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureText, setCaptureText] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Markup data persisted per Drive file/URL
  const markupKey = useMemo(() => {
    const cls = classifyDriveUrl(currentUrl);
    return cls.fileId ? `id-${cls.fileId}` : `tab-${tab.id}`;
  }, [currentUrl, tab.id]);

  const [markupData, setMarkupData] = useState<DriveMarkupStore>(() => loadDriveMarkup(markupKey));
  const [draftStroke, setDraftStroke] = useState<DriveMarkupStroke | null>(null);
  const [pendingPinPos, setPendingPinPos] = useState<{ x: number; y: number } | null>(null);
  const [pinDraftText, setPinDraftText] = useState('');

  const slotHostRef = useRef<HTMLDivElement | null>(null);
  const markupSurfaceRef = useRef<HTMLDivElement | null>(null);

  // Sync external tab.url updates
  useEffect(() => {
    if (initialSafeUrl && initialSafeUrl !== currentUrl) {
      setCurrentUrl(initialSafeUrl);
      setUrlDraft(initialSafeUrl);
      setFrameLoaded(false);
      setFrameFailed(false);
    }
  }, [initialSafeUrl, currentUrl]);

  // Reload markup when Drive file changes
  useEffect(() => {
    setMarkupData(loadDriveMarkup(markupKey));
  }, [markupKey]);

  const updateMarkup = useCallback(
    (updater: (prev: DriveMarkupStore) => DriveMarkupStore) => {
      setMarkupData((prev) => {
        const next = updater(prev);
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

  // Find whether this Drive file is already in the Application Library
  const linkedResource = useMemo(() => {
    const clean = currentUrl.toLowerCase();
    return resources.find(
      (r) =>
        (r.id && r.id === tab.entityId) ||
        (r.url && r.url.toLowerCase() === clean) ||
        (driveInfo.fileId && r.url && r.url.includes(driveInfo.fileId))
    );
  }, [resources, tab.entityId, currentUrl, driveInfo.fileId]);

  // Pick a sensible default note for Capture drawer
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

  // Attempt lightweight proxy fetch for document-like public Drive files so user can switch to Native Reader Studio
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

  // Build synthetic StudyResource when in Reader Studio mode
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
      annotations: linkedResource?.annotations,
    };
  }, [proxyDoc, linkedResource, tab.id, tab.title, tab.subjectId, tab.topicId, driveInfo.displayLabel, currentUrl]);

  // Persist zoom & page into Canvas tab view state
  useEffect(() => {
    updateTabViewState(tab.id, { docZoom: zoom, docPage: pageNumber });
  }, [tab.id, zoom, pageNumber, updateTabViewState]);

  const showLiveFrame = viewEngine === 'live' && !frameFailed && Boolean(embedSrc);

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
      interactive: markupTool === 'off',
      useNativeWebView: false,
      onLoad: () => {
        setFrameLoaded(true);
        setFrameFailed(false);
      },
      onError: () => {
        setFrameFailed(true);
      },
      onScrollPersist: (scrollLeft, scrollTop) => {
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
    updateTabViewState,
    savedView?.docScrollX,
    savedView?.docScrollY,
  ]);

  // Notify slot positioning when drawers or sidebars resize the host container
  useEffect(() => {
    const el = slotHostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      notifyWebDriveSlotsLayoutMoved();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [captureOpen, ttsOpen, viewEngine]);

  const handleStepPage = useCallback(
    (direction: 'prev' | 'next') => {
      setPageNumber((prev) => (direction === 'next' ? prev + 1 : Math.max(1, prev - 1)));
      getWebDriveController(tab.id)?.stepScrollPage(direction);
    },
    [tab.id]
  );

  const handleZoomDelta = useCallback((delta: number) => {
    setZoom((prev) => Math.max(0.6, Math.min(2.4, Math.round((prev + delta) * 100) / 100)));
  }, []);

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
      title: tab.title || driveInfo.displayLabel,
      subjectId: tab.subjectId,
      topicId: tab.topicId,
      tags: ['drive', driveInfo.driveKind],
    });
    if (saved) {
      showToast(`Saved "${saved.title}" to Library.`, 'success');
    }
  }, [currentUrl, tab.title, tab.subjectId, tab.topicId, driveInfo, saveOrFindUrlResource, showToast]);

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

  // Markup surface pointer interactions
  const getRelativePoint = useCallback((clientX: number, clientY: number) => {
    const rect = markupSurfaceRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  }, []);

  const handleMarkupPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (markupTool === 'off') return;
      const pt = getRelativePoint(e.clientX, e.clientY);
      if (!pt) return;
      if (markupTool === 'pin') {
        setPendingPinPos(pt);
        setPinDraftText('');
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftStroke({
        id: `stroke-${Date.now()}`,
        tool: markupTool,
        color: markupColor,
        points: [pt],
      });
    },
    [markupTool, markupColor, getRelativePoint]
  );

  const handleMarkupPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draftStroke) return;
      const pt = getRelativePoint(e.clientX, e.clientY);
      if (!pt) return;
      setDraftStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
    },
    [draftStroke, getRelativePoint]
  );

  const handleMarkupPointerUp = useCallback(() => {
    if (!draftStroke) return;
    if (draftStroke.points.length >= 2) {
      updateMarkup((prev) => ({ ...prev, strokes: [...prev.strokes, draftStroke] }));
    }
    setDraftStroke(null);
  }, [draftStroke, updateMarkup]);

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
      updateMarkup((prev) => ({ ...prev, pins: [...prev.pins, nextPin] }));
      setPendingPinPos(null);
      setPinDraftText('');
      showToast('Note pin added to Drive page.', 'success');
    },
    [pendingPinPos, pinDraftText, pageNumber, updateMarkup, showToast]
  );

  const handleUndoMarkup = useCallback(() => {
    updateMarkup((prev) => {
      if (prev.strokes.length > 0) {
        return { ...prev, strokes: prev.strokes.slice(0, -1) };
      }
      if (prev.pins.length > 0) {
        return { ...prev, pins: prev.pins.slice(0, -1) };
      }
      return prev;
    });
  }, [updateMarkup]);

  const handleClearMarkup = useCallback(() => {
    updateMarkup(() => ({ strokes: [], pins: [] }));
    showToast('Cleared Drive page annotations.', 'info');
  }, [updateMarkup, showToast]);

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

  const allStrokes = draftStroke ? [...markupData.strokes, draftStroke] : markupData.strokes;

  return (
    <div
      data-testid="canvas-drive-viewer"
      data-drive-tab-id={tab.id}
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

        {/* Page Stepper + Zoom (shown in Live Drive mode) */}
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
                onClick={() => handleZoomDelta(-0.15)}
                title="Zoom out"
                aria-label="Zoom out"
                className="h-7 w-5 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="Reset zoom to 100%"
                className="px-1 h-7 text-[10px] font-mono tabular-nums text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => handleZoomDelta(0.15)}
                title="Zoom in"
                aria-label="Zoom in"
                className="h-7 w-5 inline-flex items-center justify-center hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
              >
                <ZoomIn className="w-3 h-3" />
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
              onClick={() => setMarkupTool((t) => (t === 'off' ? 'highlight' : 'off'))}
              title="Toggle Drive markup overlay"
              className={`shrink-0 h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                markupTool !== 'off'
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-500'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-base)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Mark</span>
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

        {/* Open in Browser (for full Chrome/Drive web actions) */}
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

      {/* Optional Markup Sub-Toolbar */}
      {viewEngine === 'live' && markupTool !== 'off' && (
        <div className="shrink-0 px-3 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">Drive Markup:</span>
          {(
            [
              { id: 'highlight', label: 'Highlight', icon: Highlighter },
              { id: 'pen', label: 'Ink Pen', icon: PenTool },
              { id: 'pin', label: 'Note Pin', icon: StickyNote },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMarkupTool(id)}
              className={`h-6 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                markupTool === id
                  ? 'bg-[var(--theme-accent)] text-white'
                  : 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)]'
              }`}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          ))}

          <div className="inline-flex items-center gap-1 ml-1">
            {['#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#a855f7'].map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setMarkupColor(swatch)}
                aria-label={`Select color ${swatch}`}
                style={{ backgroundColor: swatch }}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  markupColor === swatch ? 'ring-2 ring-offset-1 ring-[var(--theme-text-primary)] scale-110' : ''
                }`}
              />
            ))}
          </div>

          <div className="flex-1" />

          <button
            type="button"
            onClick={handleUndoMarkup}
            disabled={markupData.strokes.length === 0 && markupData.pins.length === 0}
            className="h-6 px-2 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3 h-3" />
            Undo
          </button>
          <button
            type="button"
            onClick={handleClearMarkup}
            disabled={markupData.strokes.length === 0 && markupData.pins.length === 0}
            className="h-6 px-2 rounded border border-red-500/30 bg-red-500/10 text-red-500 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
          <button
            type="button"
            onClick={() => setMarkupTool('off')}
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
              sourceKindLabel={driveInfo.displayLabel}
              driveBanner={{
                label: `${driveInfo.displayLabel} — Native Reader Studio`,
                externalUrl: currentUrl,
                onSwitchToInteractiveFrame: () => setViewEngine('live'),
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

              {/* Reading Comfort Overlay */}
              {comfortMode !== 'original' && (
                <div className={`absolute inset-0 pointer-events-none z-20 ${comfortTintClass}`} />
              )}

              {/* Drive Markup & Note Pins Overlay */}
              {(markupTool !== 'off' || allStrokes.length > 0 || markupData.pins.length > 0) && (
                <div
                  ref={markupSurfaceRef}
                  onPointerDown={handleMarkupPointerDown}
                  onPointerMove={handleMarkupPointerMove}
                  onPointerUp={handleMarkupPointerUp}
                  className={`absolute inset-0 z-30 ${
                    markupTool !== 'off' ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'
                  }`}
                >
                  <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                    {allStrokes.map((stroke) => {
                      const d = stroke.points
                        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(pt.x * 100).toFixed(2)} ${(pt.y * 100).toFixed(2)}`)
                        .join(' ');
                      return (
                        <path
                          key={stroke.id}
                          d={d}
                          fill="none"
                          stroke={stroke.color}
                          strokeWidth={stroke.tool === 'highlight' ? 2.4 : 0.65}
                          strokeOpacity={stroke.tool === 'highlight' ? 0.36 : 0.9}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      );
                    })}
                  </svg>

                  {/* Saved Page Note Pins */}
                  {markupData.pins.map((pin) => (
                    <div
                      key={pin.id}
                      style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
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
                              updateMarkup((prev) => ({
                                ...prev,
                                pins: prev.pins.filter((p) => p.id !== pin.id),
                              }))
                            }
                            className="text-red-500 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <p className="leading-snug whitespace-pre-wrap">{pin.text}</p>
                      </div>
                    </div>
                  ))}

                  {/* Pending Pin Input Popover */}
                  {pendingPinPos && (
                    <form
                      onSubmit={handleCommitPin}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        left: `${Math.min(72, Math.max(8, pendingPinPos.x * 100))}%`,
                        top: `${Math.min(78, Math.max(8, pendingPinPos.y * 100))}%`,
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
                  <div className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                    Pinned Notes ({markupData.pins.length})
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
    </div>
  );
}
