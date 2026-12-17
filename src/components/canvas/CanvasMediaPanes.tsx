import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveApiUrl } from '../../lib/apiConfig';
import {
  AlertTriangle,
  ArrowRightToLine,
  Bookmark,
  BookmarkCheck,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  Globe,
  Hand,
  HardDrive,
  Highlighter,
  Home,
  Link2,
  Lock,
  Monitor,
  MousePointerClick,
  PenTool,
  Play,
  Plus,
  Quote,
  RotateCw,
  Search,
  Send,
  Sliders,
  Smartphone,
  Square,
  Star,
  StickyNote,
  Trash2,
  Underline,
  Undo2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  formatTimestampMMSS,
  parseTimestampInput,
  resolveVideoProgressKey,
} from '../../lib/canvasHelpers';
import { computeAnchoredZoomScroll } from '../../lib/canvasWindowManager';
import {
  BROWSER_HOME_SENTINEL,
  BROWSER_SEARCH_ENGINES,
  formatBrowserTabTitle,
  isBrowserHomeUrl,
  isGoogleAuthUrl,
  readBrowserBookmarks,
  readPreferredSearchEngine,
  resolveBrowserInputToUrl,
  toggleBrowserBookmarkList,
  writeBrowserBookmarks,
  writePreferredSearchEngine,
  type BrowserBookmark,
  type BrowserSearchEngineId,
} from '../../lib/canvasBrowserEngine';
import {
  isNativeBrowserAvailable,
  nativeBrowserFindInPage,
  nativeBrowserFindNext,
  nativeBrowserGoBack,
  nativeBrowserGoForward,
  nativeBrowserLoadUrl,
  nativeBrowserReload,
  nativeBrowserSetDesktopMode,
  nativeBrowserStop,
  openInExternalAndroidBrowser,
  subscribeNativeBrowserDownload,
  subscribeNativeBrowserState,
} from '../../lib/canvasBrowserBridge';
import {
  buildCrossResourceRelationships,
  canStepWebHistory,
  findExistingResourceMatch,
  initWebHistoryState,
  isKnownIframeBlockedHost,
  pushWebHistoryEntry,
  stepWebHistoryBack,
  stepWebHistoryForward,
  type WebHistorySnapshot,
} from '../../lib/resourceEngine';
import {
  classifyDriveUrl,
  isDirectVideoUrl,
  isInstitutionalAcademicHost,
  parseLaunchpadUrl,
  parseStudyUrl,
  sanitizeExternalUrl,
} from '../../lib/urlHelpers';
import { captureNativeScreenRegion, isNativeAndroid } from '../../lib/androidBridge';
import {
  analyzeFramePixelsForBlankPure,
  computeSlotCropRect,
  computeThumbLetterboxCropRect,
} from '../../lib/youtubeFrameCapture';
import type { CanvasTab, PdfHighlightAnnotation, StudyResource } from '../../types/study';
import { NoteTtsControlBar } from '../notes/NoteTtsControlBar';
import { CanvasBrowserHome } from './CanvasBrowserHome';
import { CanvasDedicatedBrowserPane } from './CanvasDedicatedBrowserPane';
import { CanvasDocPane } from './CanvasDocPane';
import { CanvasDriveViewer } from './CanvasDriveViewer';
import {
  getWebDriveController,
  notifyWebDriveSlotsLayoutMoved,
  registerWebDriveSlot,
} from './webDriveSessionRegistry';
import {
  getVideoCommandController,
  getVideoRuntimeSnapshot,
  notifyVideoSlotsLayoutMoved,
  registerVideoSlot,
  subscribeVideoRuntime,
  type VideoRuntimeSnapshot,
} from './youtubeSessionRegistry';

function escapeAttrAndHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isCanvasCtxBlank(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const imgData = ctx.getImageData(0, 0, Math.max(1, w), Math.max(1, h));
    return analyzeFramePixelsForBlankPure(imgData.data, imgData.width, imgData.height).isBlank;
  } catch {
    return false;
  }
}

async function normalizeFrameToJpegDataUrl(
  srcUrl: string,
  options?: { rejectBlank?: boolean; cropLetterbox4x3?: boolean }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(srcUrl)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const rawW = img.naturalWidth || 640;
      const rawH = img.naturalHeight || 360;
      const crop = options?.cropLetterbox4x3
        ? computeThumbLetterboxCropRect(rawW, rawH)
        : { sx: 0, sy: 0, sw: rawW, sh: rawH };
      const targetW = Math.min(860, crop.sw);
      const ratio = crop.sh / Math.max(1, crop.sw);
      const targetH = Math.max(120, Math.round(targetW * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(srcUrl);
        return;
      }
      ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, targetW, targetH);
      if (options?.rejectBlank !== false && isCanvasCtxBlank(ctx, targetW, targetH)) {
        reject(new Error('Captured frame was blank or black'));
        return;
      }
      try {
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch {
        resolve(srcUrl);
      }
    };
    img.onerror = () => reject(new Error('Could not decode video frame image'));
    img.src = srcUrl;
  });
}

let cachedLiveTabStream: MediaStream | null = null;
const liveTabCaptureListeners = new Set<() => void>();

function notifyLiveTabCaptureChanged() {
  liveTabCaptureListeners.forEach((fn) => fn());
}

function stopSharedLiveTabCapture() {
  if (cachedLiveTabStream) {
    cachedLiveTabStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
    cachedLiveTabStream = null;
    notifyLiveTabCaptureChanged();
  }
}

function hasActiveLiveTabCapture(): boolean {
  if (!cachedLiveTabStream) return false;
  const track = cachedLiveTabStream.getVideoTracks()[0];
  return Boolean(track && track.readyState === 'live');
}

async function captureYoutubeSlotLiveFrame(slotEl: HTMLElement | null): Promise<string | null> {
  if (
    !slotEl ||
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== 'function'
  ) {
    return null;
  }

  let stream = cachedLiveTabStream;
  let track = stream?.getVideoTracks()[0] || null;
  if (!stream || !track || track.readyState !== 'live') {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        displaySurface: 'browser',
        frameRate: 15,
      },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
    } as MediaStreamConstraints & Record<string, unknown>);
    track = stream.getVideoTracks()[0] || null;
    if (!track) return null;
    cachedLiveTabStream = stream;
    track.addEventListener('ended', () => {
      if (cachedLiveTabStream === stream) {
        cachedLiveTabStream = null;
        notifyLiveTabCaptureChanged();
      }
    });
    notifyLiveTabCaptureChanged();
  }

  const rect = slotEl.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return null;

  const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
  const surface = (settings as { displaySurface?: string }).displaySurface;
  let croppedViaRegion = false;

  const winWithCrop = window as unknown as {
    CropTarget?: { fromElement?: (el: Element) => Promise<unknown> };
  };
  const trackWithCrop = track as MediaStreamTrack & {
    cropTo?: (target: unknown) => Promise<void>;
  };

  if (
    surface === 'browser' &&
    typeof winWithCrop.CropTarget?.fromElement === 'function' &&
    typeof trackWithCrop.cropTo === 'function'
  ) {
    try {
      const target = await winWithCrop.CropTarget.fromElement(slotEl);
      await trackWithCrop.cropTo(target);
      croppedViaRegion = true;
    } catch {
      croppedViaRegion = false;
    }
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Frame read timeout')), 3000);
      const completeReady = () => {
        window.clearTimeout(timeout);
        void video
          .play()
          .then(() => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())))
          .catch(() => resolve());
      };
      if (video.readyState >= 2) {
        completeReady();
      } else {
        video.onloadeddata = completeReady;
      }
    });

    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (vw < 16 || vh < 16) {
      return null;
    }

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    let targetW = Math.min(860, sw);
    let targetH = Math.max(120, Math.round((targetW * sh) / Math.max(1, sw)));

    if (!croppedViaRegion && (surface === 'browser' || !surface)) {
      const computed = computeSlotCropRect(
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        window.innerWidth,
        window.innerHeight,
        vw,
        vh,
        860
      );
      if (computed) {
        sx = computed.sx;
        sy = computed.sy;
        sw = computed.sw;
        sh = computed.sh;
        targetW = computed.targetW;
        targetH = computed.targetH;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
    // Reject solid-black DRM/surface or blank unrendered live captures so pipeline falls through to storyboard frame
    if (isCanvasCtxBlank(ctx, targetW, targetH)) {
      return null;
    }
    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    video.onloadeddata = null;
    video.srcObject = null;
  }
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4] as const;

function formatLiveYoutubeQuality(raw?: string): string {
  if (!raw || raw === 'auto' || raw === 'default' || raw === 'unknown') return 'Auto';
  if (raw === 'hd2160') return '2160p';
  if (raw === 'hd1440') return '1440p';
  if (raw === 'hd1080') return '1080p';
  if (raw === 'hd720') return '720p';
  if (raw === 'large') return '480p';
  if (raw === 'medium') return '360p';
  if (raw === 'small') return '240p';
  if (raw === 'tiny') return '144p';
  return raw;
}

export function CanvasYoutubePane({
  tab,
  slotZIndex = 12,
  slotOpacity = 1,
  compactMini = false,
  disablePortalSlot = false,
  onFocusInStage,
}: {
  tab: CanvasTab;
  slotZIndex?: number;
  slotOpacity?: number;
  compactMini?: boolean;
  disablePortalSlot?: boolean;
  onFocusInStage?: () => void;
}) {
  const {
    canvasWorkspace,
    resources,
    notes,
    flashcards,
    mcqs,
    selectedNoteId,
    appendHtmlToNote,
    addVideoBookmark,
    deleteVideoBookmark,
    saveVideoProgress,
    updateVideoSession,
    saveOrFindUrlResource,
    updateCanvasTabMeta,
    openInCanvas,
    latestSyncCommand,
    showToast,
  } = useStudy();

  const progressKey = useMemo(() => resolveVideoProgressKey(tab), [tab]);
  const persisted = canvasWorkspace.videoSessions?.[progressKey];
  const directVideo = useMemo(() => (tab.url ? isDirectVideoUrl(tab.url) : false), [tab.url]);
  const parsed = useMemo(() => parseStudyUrl(tab.url || '', persisted?.seconds || 0), [tab.url, persisted?.seconds]);

  const savedResource = useMemo(
    () =>
      resources.find((r) => r.id === tab.entityId) ||
      (tab.url ? findExistingResourceMatch(resources, { url: tab.url }) : null),
    [resources, tab.entityId, tab.url]
  );

  const relatedItems = useMemo(() => {
    if (!savedResource) return [];
    const graph = buildCrossResourceRelationships({
      resources,
      notes,
      flashcards,
      mcqs,
      materialLinks: canvasWorkspace.materialLinks,
    });
    return graph.byId.get(savedResource.id) || [];
  }, [savedResource, resources, notes, flashcards, mcqs, canvasWorkspace.materialLinks]);

  const [runtime, setRuntime] = useState<VideoRuntimeSnapshot>(() =>
    getVideoRuntimeSnapshot(tab.id, persisted)
  );
  const [speedOpen, setSpeedOpen] = useState(false);
  const [bookmarkView, setBookmarkView] = useState<'closed' | 'list' | 'create'>('closed');
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [bookmarkTimeInput, setBookmarkTimeInput] = useState('');
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [capturingShot, setCapturingShot] = useState(false);
  const [liveCaptureActive, setLiveCaptureActive] = useState(() => hasActiveLiveTabCapture());

  const slotRef = useRef<HTMLDivElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const speedPopoverRef = useRef<HTMLDivElement | null>(null);
  const speedBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastSyncSeqRef = useRef(0);

  useEffect(() => {
    const syncCap = () => setLiveCaptureActive(hasActiveLiveTabCapture());
    liveTabCaptureListeners.add(syncCap);
    return () => {
      liveTabCaptureListeners.delete(syncCap);
    };
  }, []);

  // Sync runtime updates from PersistentYouTubeLayer
  useEffect(() => {
    setRuntime(getVideoRuntimeSnapshot(tab.id, persisted));
    return subscribeVideoRuntime(tab.id, () => {
      setRuntime(getVideoRuntimeSnapshot(tab.id, persisted));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, progressKey]);

  // Clean up persistent YouTube slot ONLY on unmount / tab change
  useEffect(() => {
    return () => {
      registerVideoSlot(tab.id, null);
    };
  }, [tab.id]);

  // Register/update geometry slot in-place for single persistent YouTube player instance (zero flash on focus/z-order updates)
  useEffect(() => {
    if (directVideo || disablePortalSlot) {
      registerVideoSlot(tab.id, null);
      return;
    }
    const el = slotRef.current;
    if (!el) return;
    registerVideoSlot(tab.id, {
      el,
      zIndex: slotZIndex,
      opacity: slotOpacity,
    });
    notifyVideoSlotsLayoutMoved();
  }, [directVideo, disablePortalSlot, tab.id, slotZIndex, slotOpacity]);

  // Close speed popover on outside click
  useEffect(() => {
    if (!speedOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (
        speedPopoverRef.current?.contains(target) ||
        speedBtnRef.current?.contains(target)
      ) {
        return;
      }
      setSpeedOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [speedOpen]);

  // Apply incoming sync seek commands targeting this video tab
  useEffect(() => {
    if (!latestSyncCommand) return;
    if (latestSyncCommand.seq <= lastSyncSeqRef.current) return;
    if (latestSyncCommand.targetTabId !== tab.id || latestSyncCommand.action !== 'seek-video') return;
    lastSyncSeqRef.current = latestSyncCommand.seq;
    const clamped = Math.max(0, Math.floor(latestSyncCommand.pageOrSec));
    if (directVideo && htmlVideoRef.current) {
      htmlVideoRef.current.currentTime = clamped;
    } else {
      getVideoCommandController(tab.id)?.seekTo(clamped);
    }
  }, [latestSyncCommand, tab.id, directVideo]);

  const handleChangeSpeed = (rateRaw: number) => {
    const rate = Math.max(0.25, Math.min(4, Number(rateRaw.toFixed(2))));
    if (directVideo && htmlVideoRef.current) {
      htmlVideoRef.current.playbackRate = rate;
      updateVideoSession(progressKey, { tabId: tab.id, playbackRate: rate });
      setRuntime((prev) => ({ ...prev, playbackRate: rate }));
      return;
    }
    const ctrl = getVideoCommandController(tab.id);
    if (ctrl) ctrl.setPlaybackRate(rate);
    else updateVideoSession(progressKey, { tabId: tab.id, playbackRate: rate });
  };

  const handleToggleMute = () => {
    const nextMuted = !runtime.muted;
    if (directVideo && htmlVideoRef.current) {
      htmlVideoRef.current.muted = nextMuted;
      updateVideoSession(progressKey, { tabId: tab.id, muted: nextMuted });
      setRuntime((prev) => ({ ...prev, muted: nextMuted }));
      return;
    }
    const ctrl = getVideoCommandController(tab.id);
    if (ctrl) ctrl.setMuted(nextMuted);
    else updateVideoSession(progressKey, { tabId: tab.id, muted: nextMuted });
  };

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVol)));
    if (directVideo && htmlVideoRef.current) {
      htmlVideoRef.current.volume = clamped / 100;
      htmlVideoRef.current.muted = clamped === 0;
      updateVideoSession(progressKey, { tabId: tab.id, volume: clamped, muted: clamped === 0 });
      setRuntime((prev) => ({ ...prev, volume: clamped, muted: clamped === 0 }));
      return;
    }
    const ctrl = getVideoCommandController(tab.id);
    if (ctrl) ctrl.setVolume(clamped);
    else updateVideoSession(progressKey, { tabId: tab.id, volume: clamped, muted: clamped === 0 });
  };

  const handleJumpBookmark = (secs: number) => {
    const clamped = Math.max(0, Math.floor(secs));
    if (directVideo && htmlVideoRef.current) {
      htmlVideoRef.current.currentTime = clamped;
      saveVideoProgress(progressKey, clamped, { allowZero: clamped === 0 });
      return;
    }
    const ctrl = getVideoCommandController(tab.id);
    if (ctrl) ctrl.seekTo(clamped);
    else saveVideoProgress(progressKey, clamped, { allowZero: clamped === 0 });
  };

  const getCurrentPlaybackSec = (): number => {
    if (directVideo && htmlVideoRef.current) {
      return Math.floor(htmlVideoRef.current.currentTime || 0);
    }
    return Math.floor(getVideoCommandController(tab.id)?.getSnapshot().currentSec ?? runtime.currentSec ?? 0);
  };

  const handleOpenCreateBookmark = () => {
    const sec = getCurrentPlaybackSec();
    setBookmarkTimeInput(formatTimestampMMSS(sec));
    setBookmarkLabel('');
    setBookmarkView('create');
  };

  const handleSubmitBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    const secs = bookmarkTimeInput.trim() ? parseTimestampInput(bookmarkTimeInput) : getCurrentPlaybackSec();
    const label = bookmarkLabel.trim() || `Bookmark ${formatTimestampMMSS(secs)}`;
    addVideoBookmark(tab.id, secs, label);
    setBookmarkLabel('');
    setBookmarkTimeInput('');
    setBookmarkView('list');
    showToast(`Bookmarked ${formatTimestampMMSS(secs)}`, 'success');
  };

  const handleCaptureTimestampToNote = () => {
    const secs = getCurrentPlaybackSec();
    const activeNote =
      canvasWorkspace.tabs
        .filter((t) => t.kind === 'note')
        .map((t) => notes.find((n) => n.id === t.entityId && !n.trashed))
        .find(Boolean) ||
      notes.find((n) => n.id === selectedNoteId && !n.trashed) ||
      notes.find((n) => !n.trashed);

    if (!activeNote) {
      showToast('Open or create a Note first to capture video timestamps', 'info');
      return;
    }

    const stamp = formatTimestampMMSS(secs);
    const safeUrl = tab.url ? sanitizeExternalUrl(tab.url) : null;
    const block = `<p><a href="#yt-seek-${secs}" data-yt-tab="${tab.id}" data-yt-sec="${secs}" data-yt-url="${safeUrl || ''}">[${stamp} · ${escapeAttrAndHtml(tab.title)}]</a> </p>`;
    appendHtmlToNote(activeNote.id, block);
    showToast(`Captured ${stamp} into "${activeNote.title || 'Note'}"`, 'success');
  };

  const handleCaptureScreenshotToNote = async () => {
    if (capturingShot) return;
    const activeNote =
      canvasWorkspace.tabs
        .filter((t) => t.kind === 'note')
        .map((t) => notes.find((n) => n.id === t.entityId && !n.trashed))
        .find(Boolean) ||
      notes.find((n) => n.id === selectedNoteId && !n.trashed) ||
      notes.find((n) => !n.trashed);

    if (!activeNote) {
      showToast('Open or create a Note first to save video screenshots', 'info');
      return;
    }

    const secs = getCurrentPlaybackSec();
    const stamp = formatTimestampMMSS(secs);
    const safeUrl = tab.url ? sanitizeExternalUrl(tab.url) : null;
    setCapturingShot(true);
    try {
      let dataUrl = '';
      let captureSource: 'video' | 'native_pixelcopy' | 'live_tab' | 'stream' | 'storyboard' | 'thumbnail' = 'video';

      if (directVideo && htmlVideoRef.current) {
        const vid = htmlVideoRef.current;
        if (vid.readyState >= 2 && vid.videoWidth >= 16) {
          const w = Math.min(860, vid.videoWidth || 640);
          const h = Math.max(120, Math.round(w * ((vid.videoHeight || 360) / Math.max(1, vid.videoWidth || 640))));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            try {
              ctx.drawImage(vid, 0, 0, w, h);
              if (!isCanvasCtxBlank(ctx, w, h)) {
                dataUrl = canvas.toDataURL('image/jpeg', 0.9);
                captureSource = 'video';
              }
            } catch {
              // Tainted CORS video stream; let fallback proceed instead of failing
            }
          }
        }
      } else if (parsed?.youtubeVideoId) {
        // Tier 1 (Android APK): Capture actual live hardware-composited video pixels via PixelCopy
        if (isNativeAndroid() && slotRef.current) {
          try {
            const rect = slotRef.current.getBoundingClientRect();
            const nativeShot = await captureNativeScreenRegion({
              x: rect.left,
              y: rect.top,
              width: rect.width,
              height: rect.height,
              viewportWidth: window.innerWidth,
              viewportHeight: window.innerHeight,
              maxWidth: 860,
              quality: 88,
            });
            if (nativeShot) {
              try {
                dataUrl = await normalizeFrameToJpegDataUrl(nativeShot, { rejectBlank: true });
                captureSource = 'native_pixelcopy';
              } catch {
                // PixelCopy produced a solid-black DRM surface or blank overlay; continue to storyboard
              }
            }
          } catch {
            // Fall through to live tab / timestamp frame extractor
          }
        }

        // Tier 2 (Web/Desktop): Live tab pixel capture cropped to exact player slot
        if (!dataUrl) {
          try {
            const liveFrame = await captureYoutubeSlotLiveFrame(slotRef.current);
            if (liveFrame) {
              dataUrl = liveFrame;
              captureSource = 'live_tab';
            }
          } catch {
            // User declined or iframe policy blocked display-capture; try server timestamp frame extractor
          }
        }

        // Tier 3: Server timestamp frame extractor (storyboard / stream seek at exact `secs`)
        if (!dataUrl) {
          const ytFrameUrl = resolveApiUrl(
            `/api/yt/frame?id=${encodeURIComponent(parsed.youtubeVideoId)}&t=${secs}`
          );
          if (ytFrameUrl) {
            try {
              const res = await fetch(ytFrameUrl);
              const json = (await res.json()) as {
                ok?: boolean;
                dataUrl?: string;
                frameSource?: 'stream' | 'storyboard' | 'thumbnail';
                error?: string;
              };
              if (res.ok && json.ok && json.dataUrl) {
                dataUrl = await normalizeFrameToJpegDataUrl(json.dataUrl, {
                  rejectBlank: true,
                  cropLetterbox4x3: json.frameSource === 'thumbnail',
                });
                captureSource = json.frameSource || 'thumbnail';
              }
            } catch {
              // Fall through to thumbnail proxy/normalized fallback
            }
          }
        }

        // Tier 4: Offline-normalized thumbnail fallback (prefers /api/yt/thumbnail & center-crops 4:3 bars)
        if (!dataUrl) {
          const thumbApi = resolveApiUrl(`/api/yt/thumbnail?id=${encodeURIComponent(parsed.youtubeVideoId)}`);
          if (thumbApi) {
            try {
              const r = await fetch(thumbApi);
              const json = (await r.json()) as { ok?: boolean; dataUrl?: string };
              if (r.ok && json.ok && json.dataUrl) {
                dataUrl = await normalizeFrameToJpegDataUrl(json.dataUrl, {
                  rejectBlank: true,
                  cropLetterbox4x3: true,
                });
                captureSource = 'thumbnail';
              }
            } catch {
              // Try direct ytimg candidates below
            }
          }
          if (!dataUrl) {
            let sawExplicitBlankFrame = false;
            for (const variant of ['mqdefault.jpg', 'hqdefault.jpg']) {
              const directThumb = `https://i.ytimg.com/vi/${encodeURIComponent(parsed.youtubeVideoId)}/${variant}`;
              try {
                dataUrl = await normalizeFrameToJpegDataUrl(directThumb, {
                  rejectBlank: true,
                  cropLetterbox4x3: variant === 'hqdefault.jpg',
                });
                captureSource = 'thumbnail';
                break;
              } catch (err) {
                if (err instanceof Error && err.message.includes('blank')) {
                  sawExplicitBlankFrame = true;
                }
              }
            }
            if (!dataUrl && !sawExplicitBlankFrame) {
              dataUrl = `https://i.ytimg.com/vi/${encodeURIComponent(parsed.youtubeVideoId)}/mqdefault.jpg`;
              captureSource = 'thumbnail';
            }
          }
        }
      }

      if (!dataUrl) {
        throw new Error('No non-blank video frame available to capture');
      }

      const figureHtml = `<figure class="my-2 block max-w-md" contenteditable="false" data-yt-capture-source="${captureSource}"><img src="${dataUrl}" alt="${escapeAttrAndHtml(tab.title)} frame at ${stamp}" class="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-700 block"/><figcaption data-yt-seek="${secs}" data-yt-tab-id="${escapeAttrAndHtml(tab.id)}" data-yt-url="${escapeAttrAndHtml(safeUrl || '')}" title="Jump to ${stamp}" style="text-decoration:none" class="mt-0.5 text-[10px] leading-tight font-mono text-slate-400 dark:text-slate-500 cursor-pointer select-none inline-block">${stamp}</figcaption></figure><p data-after-block="true"><br/></p>`;
      appendHtmlToNote(activeNote.id, figureHtml);
      if (captureSource === 'thumbnail') {
        showToast(
          `Saved cover thumbnail (${stamp}) — live frame capture unavailable in this preview`,
          'info'
        );
      } else {
        showToast(`Saved live video frame (${stamp}) to "${activeNote.title || 'Note'}"`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to capture screenshot', 'error');
    } finally {
      setCapturingShot(false);
    }
  };

  const handleSaveVideoToLibrary = () => {
    if (!tab.url) return;
    const saved = saveOrFindUrlResource({
      url: tab.url,
      title: tab.title,
      subjectId: tab.subjectId,
      topicId: tab.topicId,
      tags: ['youtube', 'lecture'],
    });
    if (saved) {
      updateCanvasTabMeta(tab.id, { entityId: saved.id, temporary: false, title: saved.title });
    }
  };

  const handleOpenRelatedItem = (rel: (typeof relatedItems)[number]) => {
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
  };

  if (!directVideo && (!parsed || !parsed.embedUrl)) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-xs text-[var(--theme-text-muted)]">
        Invalid video link for this tab.
      </div>
    );
  }

  const bookmarks = tab.videoBookmarks || [];
  const rate = runtime.playbackRate || 1;
  const muted = Boolean(runtime.muted);
  const volume = runtime.volume ?? 100;

  return (
    <div
      className="flex flex-col h-full min-h-0 bg-slate-950 text-white relative"
      data-testid={`youtube-pane-${tab.id}`}
    >
      {/* Persistent Slot Viewport (Direct HTML5 <video> OR PersistentYouTubeLayer slot target) */}
      <div className="flex-1 min-h-0 relative bg-slate-950">
        {directVideo && tab.url ? (
          <video
            ref={htmlVideoRef}
            src={sanitizeExternalUrl(tab.url) || undefined}
            controls
            playsInline
            onLoadedMetadata={(e) => {
              if ((persisted?.seconds || 0) > 2) {
                e.currentTarget.currentTime = persisted!.seconds;
              }
              if (persisted?.playbackRate && persisted.playbackRate > 0) {
                e.currentTarget.playbackRate = persisted.playbackRate;
              }
            }}
            onRateChange={(e) => {
              const actualRate = Number((e.currentTarget.playbackRate || 1).toFixed(2));
              setRuntime((prev) => ({ ...prev, playbackRate: actualRate }));
              updateVideoSession(progressKey, { tabId: tab.id, playbackRate: actualRate });
            }}
            onTimeUpdate={(e) => {
              const sec = Math.floor(e.currentTarget.currentTime || 0);
              if (sec > 0 && sec % 5 === 0) {
                saveVideoProgress(progressKey, sec);
              }
            }}
            className="w-full h-full object-contain bg-slate-950"
          />
        ) : disablePortalSlot ? (
          <div
            data-testid={`youtube-board-preview-${tab.id}`}
            className="w-full h-full bg-slate-900 flex flex-col items-center justify-center gap-2.5 p-4 text-center"
          >
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <Play className="w-4 h-4 fill-current" />
            </div>
            <div className="space-y-0.5 max-w-[260px]">
              <div className="text-xs font-semibold text-slate-100 truncate">{tab.title}</div>
              <div className="text-[11px] text-slate-400">
                Playing live on your active Split / Floating stage
              </div>
            </div>
            {onFocusInStage && (
              <button
                type="button"
                onClick={onFocusInStage}
                className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
              >
                Focus in Stage
              </button>
            )}
          </div>
        ) : (
          <div
            ref={slotRef}
            data-testid={`youtube-slot-${tab.id}`}
            className="w-full h-full bg-slate-900 flex items-center justify-center text-[11px] text-slate-300"
          >
            {tab.title}
          </div>
        )}

        {/* Related Linked Materials Popover */}
        {relatedOpen && relatedItems.length > 0 && (
          <div className="absolute left-2.5 bottom-2.5 z-30 w-68 max-w-[calc(100%-1.25rem)] max-h-[65%] rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl flex flex-col overflow-hidden text-xs">
            <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-sky-400" />
                Linked Materials ({relatedItems.length})
              </span>
              <button
                type="button"
                aria-label="Close linked materials"
                onClick={() => setRelatedOpen(false)}
                className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-2 overflow-y-auto space-y-1">
              {relatedItems.map((rel) => (
                <button
                  key={`${rel.kind}-${rel.id}`}
                  type="button"
                  onClick={() => handleOpenRelatedItem(rel)}
                  className="w-full px-2 py-1.5 rounded-lg hover:bg-slate-800 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="truncate font-medium text-slate-200">{rel.title}</span>
                  <span className="text-[10px] font-mono text-sky-400 shrink-0">{rel.subtitle}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Progressive Bookmark Window (Only mounted when user opens it) */}
        {bookmarkView !== 'closed' && (
          <div
            data-testid={`yt-bookmark-window-${tab.id}`}
            className="absolute right-2.5 bottom-2.5 z-30 w-72 max-w-[calc(100%-1.25rem)] max-h-[70%] rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl flex flex-col overflow-hidden text-xs"
          >
            {bookmarkView === 'list' ? (
              <>
                <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
                  <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                    <Bookmark className="w-3.5 h-3.5 text-indigo-400" />
                    Bookmarks ({bookmarks.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`yt-bookmark-add-btn-${tab.id}`}
                      onClick={handleOpenCreateBookmark}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add
                    </button>
                    <button
                      type="button"
                      aria-label="Close bookmarks"
                      onClick={() => setBookmarkView('closed')}
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="p-2 overflow-y-auto space-y-1">
                  {bookmarks.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-slate-400">
                      No bookmarks yet. Click + Add to mark the current timestamp.
                    </p>
                  ) : (
                    bookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-800/80 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleJumpBookmark(bm.seconds)}
                          className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                        >
                          <span className="font-mono text-[11px] font-semibold text-indigo-400 tabular-nums shrink-0">
                            {formatTimestampMMSS(bm.seconds)}
                          </span>
                          <span className="truncate text-slate-200">{bm.label}</span>
                        </button>
                        <button
                          type="button"
                          aria-label="Delete bookmark"
                          onClick={() => deleteVideoBookmark(tab.id, bm.id)}
                          className="opacity-60 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <form onSubmit={handleSubmitBookmark} className="p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setBookmarkView('list')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Back
                  </button>
                  <span className="font-semibold text-slate-100">New Bookmark</span>
                  <button
                    type="button"
                    aria-label="Close bookmarks"
                    onClick={() => setBookmarkView('closed')}
                    className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={bookmarkTimeInput}
                    onChange={(e) => setBookmarkTimeInput(e.target.value)}
                    aria-label="Timestamp"
                    placeholder="00:00"
                    className="w-16 px-2 py-1.5 rounded-lg border border-slate-700 bg-slate-800 font-mono text-[11px] text-white"
                  />
                  <input
                    type="text"
                    autoFocus
                    value={bookmarkLabel}
                    onChange={(e) => setBookmarkLabel(e.target.value)}
                    placeholder="Bookmark label..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs text-white"
                  />
                </div>
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBookmarkView('list')}
                    className="px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
        {/* Unified Speed Popover: Range Slider Bar on Top + Preset Value Buttons on Bottom */}
        {speedOpen && (
          <div
            ref={speedPopoverRef}
            data-testid={`yt-speed-popover-${tab.id}`}
            className="absolute left-2.5 bottom-2.5 z-30 w-72 max-w-[calc(100%-1.25rem)] rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl p-3 space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-indigo-400" />
                Playback Speed
              </span>
              <div className="flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded bg-indigo-600/30 border border-indigo-500/40 font-mono text-[11px] font-bold text-indigo-200 tabular-nums">
                  {Number(rate.toFixed(2))}x
                </span>
                <button
                  type="button"
                  aria-label="Close speed control"
                  onClick={() => setSpeedOpen(false)}
                  className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Top: Precise Scrollbar Speed Controller (0.25x - 4.00x) */}
            <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-800/90 border border-slate-700">
              <button
                type="button"
                aria-label="Decrease playback speed"
                onClick={() => handleChangeSpeed(Math.max(0.25, rate - 0.05))}
                className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[11px] font-mono font-bold text-slate-200 cursor-pointer"
              >
                -
              </button>
              <input
                type="range"
                aria-label="Precise playback speed slider"
                data-testid={`yt-speed-slider-${tab.id}`}
                min={0.25}
                max={4}
                step={0.05}
                value={Math.max(0.25, Math.min(4, rate))}
                onChange={(e) => handleChangeSpeed(Number(e.target.value))}
                className="flex-1 accent-indigo-500 h-1.5 cursor-pointer"
              />
              <button
                type="button"
                aria-label="Increase playback speed"
                onClick={() => handleChangeSpeed(Math.min(4, rate + 0.05))}
                className="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[11px] font-mono font-bold text-slate-200 cursor-pointer"
              >
                +
              </button>
            </div>

            {/* Bottom: Preset Speed Value Buttons */}
            <div className="grid grid-cols-5 gap-1">
              {PLAYBACK_RATES.map((preset) => {
                const active = Math.abs(rate - preset) < 0.01;
                return (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`yt-speed-preset-${preset}`}
                    onClick={() => handleChangeSpeed(preset)}
                    className={`py-1 rounded-md border font-mono text-[11px] font-semibold cursor-pointer tabular-nums transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    }`}
                  >
                    {preset}x
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Strict Single-Line Bottom Control Strip */}
      <div className="h-9 px-2.5 bg-slate-900 border-t border-slate-800 flex flex-nowrap items-center justify-between gap-1.5 shrink-0 text-xs overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          <button
            ref={speedBtnRef}
            type="button"
            data-testid={`yt-speed-btn-${tab.id}`}
            onClick={() => {
              setSpeedOpen((v) => !v);
              setBookmarkView('closed');
              setRelatedOpen(false);
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap shrink-0 ${
              speedOpen
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-slate-800 hover:bg-slate-700 text-indigo-300 border-slate-700'
            }`}
            title="Playback speed slider & presets (0.25x – 4x)"
          >
            <Gauge className="w-3 h-3 shrink-0" />
            <span className="tabular-nums">{Number(rate.toFixed(2))}x</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute video' : 'Mute video'}
            className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {!compactMini && (
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={100}
              value={muted ? 0 : volume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              className="w-14 accent-indigo-500 h-1 cursor-pointer hidden md:block shrink-0"
            />
          )}

          {!directVideo && (
            <span
              data-testid="yt-quality-badge"
              title="Live current video quality"
              className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10.5px] font-mono font-semibold text-emerald-400 whitespace-nowrap shrink-0"
            >
              {formatLiveYoutubeQuality(runtime.activeQuality)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-nowrap shrink-0">
          {!savedResource && tab.url && (
            <button
              type="button"
              onClick={handleSaveVideoToLibrary}
              title="Save video to Resource Library"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-700/80 hover:bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookmarkCheck className="w-3 h-3 shrink-0" />
              <span>Save</span>
            </button>
          )}

          {relatedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setRelatedOpen((v) => !v)}
              title="Open linked PDFs, notes, or practice sets"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                relatedOpen ? 'bg-sky-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              <Link2 className="w-3 h-3 shrink-0" />
              <span className="tabular-nums">{relatedItems.length}</span>
            </button>
          )}

          <button
            type="button"
            data-testid={`yt-screenshot-btn-${tab.id}`}
            disabled={capturingShot}
            onClick={() => void handleCaptureScreenshotToNote()}
            title="Capture live video frame into active note with clickable timestamp"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Camera className={`w-3 h-3 shrink-0 ${capturingShot ? 'animate-pulse text-amber-400' : liveCaptureActive ? 'text-emerald-400' : ''}`} />
            <span>{capturingShot ? 'Saving...' : 'Screenshot'}</span>
          </button>

          {liveCaptureActive && (
            <button
              type="button"
              onClick={stopSharedLiveTabCapture}
              title="Stop live frame capture share"
              className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-emerald-900/50 hover:bg-rose-900/60 border border-emerald-500/40 text-emerald-300 hover:text-rose-200 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Live</span>
              <X className="w-2.5 h-2.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleCaptureTimestampToNote}
            title="Capture timestamp jump-link into active note"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Clock className="w-3 h-3 shrink-0" />
            <span>Stamp Note</span>
          </button>

          <button
            type="button"
            data-testid={`yt-bookmark-toggle-${tab.id}`}
            onClick={() => {
              setSpeedOpen(false);
              setBookmarkView((v) => (v === 'closed' ? 'list' : 'closed'));
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              bookmarkView !== 'closed'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
            title="Open video bookmarks"
          >
            <Bookmark className="w-3 h-3 shrink-0" />
            <span>Bookmarks</span>
            {bookmarks.length > 0 && <span className="tabular-nums opacity-80">({bookmarks.length})</span>}
          </button>

          {tab.url && sanitizeExternalUrl(tab.url) && (
            <button
              type="button"
              data-testid={`yt-open-in-browser-${tab.id}`}
              onClick={() => {
                const targetUrl = tab.url ? sanitizeExternalUrl(tab.url) : null;
                if (!targetUrl) return;
                openInCanvas({
                  kind: 'web',
                  entityId: `browser-ext-yt-${Date.now()}`,
                  title: tab.title || 'YouTube',
                  url: targetUrl,
                  subjectId: tab.subjectId,
                  topicId: tab.topicId,
                  targetPane: 'split',
                });
              }}
              title="Open this YouTube link inside BELIVER Canvas Browser"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span>Browser</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const MIN_WEB_ZOOM = 0.4;
const MAX_WEB_ZOOM = 3.5;
const DRIVE_SESSION_ANNOT_KEY = 'beliver:drive-session-annots-v1';
const DRIVE_ANNOT_COLORS = ['#fde047', '#4ade80', '#38bdf8', '#fb7185', '#a78bfa', '#fb923c'] as const;

type DriveAnnotationTool = 'pan' | 'ink' | 'highlight' | 'area' | 'underline' | 'sticky';

interface DriveSessionAnnotation {
  id: string;
  page: number;
  kind: 'ink' | 'highlight' | 'area' | 'underline' | 'sticky';
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  color: string;
  pointsPct?: Array<{ x: number; y: number }>;
  noteText?: string;
}

function readDriveSessionAnnotsStore(): Record<string, DriveSessionAnnotation[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(DRIVE_SESSION_ANNOT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, DriveSessionAnnotation[]>) : {};
  } catch {
    return {};
  }
}

function writeDriveSessionAnnotsStore(store: Record<string, DriveSessionAnnotation[]>): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DRIVE_SESSION_ANNOT_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors for temporary session overlay
  }
}

function clampWebZoom(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Number(Math.max(MIN_WEB_ZOOM, Math.min(MAX_WEB_ZOOM, val)).toFixed(3));
}

function escapeDriveHtml(raw: string): string {
  return escapeAttrAndHtml(raw);
}

type CachedDriveProxy =
  | { status: 'loading' }
  | { status: 'ready'; kind: 'pdf' | 'image' | 'txt' | 'doc'; dataUrl: string; extractedText?: string }
  | { status: 'fallback'; reason?: string };

const driveProxyCache = new Map<string, CachedDriveProxy>();
const DRIVE_DOC_ANNOT_KEY_PREFIX = 'beliver:drive-doc-annots-v1:';

function readDriveDocAnnots(storageKey: string): PdfHighlightAnnotation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PdfHighlightAnnotation[]) : [];
  } catch {
    return [];
  }
}

export function CanvasWebBrowserPane({
  tab,
  slotZIndex = 14,
  slotOpacity = 1,
}: {
  tab: CanvasTab;
  slotZIndex?: number;
  slotOpacity?: number;
}) {
  const {
    canvasWorkspace,
    resources,
    notes,
    flashcards,
    mcqs,
    selectedNoteId,
    appendHtmlToNote,
    addNoteSourceRef,
    updateTabViewState,
    updateCanvasTabMeta,
    saveOrFindUrlResource,
    updateResource,
    openInCanvas,
    showToast,
  } = useStudy();

  const savedView = canvasWorkspace.tabViewStates?.[tab.id];
  const initialSnapshot = useMemo(
    () => initWebHistoryState(tab.url, savedView),
    [tab.url, savedView]
  );

  const isNativeAndroidBrowser = isNativeBrowserAvailable();
  const [searchEngine, setSearchEngine] = useState<BrowserSearchEngineId>(() =>
    readPreferredSearchEngine()
  );
  const [browserBookmarks, setBrowserBookmarks] = useState<BrowserBookmark[]>(() =>
    readBrowserBookmarks()
  );
  const [desktopMode, setDesktopMode] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [nativeState, setNativeState] = useState<{
    canGoBack: boolean;
    canGoForward: boolean;
    loading: boolean;
    progress: number;
    isSecure: boolean;
    error?: string;
  }>({
    canGoBack: false,
    canGoForward: false,
    loading: false,
    progress: 0,
    isSecure: true,
  });

  const [historySnap, setHistorySnap] = useState<WebHistorySnapshot>(initialSnapshot);
  const [addressDraft, setAddressDraft] = useState(() =>
    isBrowserHomeUrl(initialSnapshot.currentUrl) ? '' : initialSnapshot.currentUrl
  );
  const [addressExpanded, setAddressExpanded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [iframeLoading, setIframeLoading] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [forceEmbed, setForceEmbed] = useState(false);
  const [sessionMode, setSessionMode] = useState<'auto' | 'external'>('auto');
  const [companionNoteDraft, setCompanionNoteDraft] = useState('');
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [excerptDrawerOpen, setExcerptDrawerOpen] = useState(false);
  const [excerptDraft, setExcerptDraft] = useState('');
  const [selectedSlice, setSelectedSlice] = useState('');
  const [swipeHint, setSwipeHint] = useState<{ dir: 'prev' | 'next'; progress: number } | null>(null);
  const [flipFlash, setFlipFlash] = useState<{ dir: 'prev' | 'next'; page: number } | null>(null);

  // Collapsible temporary session PDF annotation Tools state
  const [toolsOpen, setToolsOpen] = useState(false);
  const [driveTool, setDriveTool] = useState<DriveAnnotationTool>('pan');
  const [driveAnnotColor, setDriveAnnotColor] = useState<string>('#fde047');
  const [annotsVisible, setAnnotsVisible] = useState(true);
  const [sessionAnnotStore, setSessionAnnotStore] = useState<Record<string, DriveSessionAnnotation[]>>(
    () => readDriveSessionAnnotsStore()
  );
  const [dragAnnotBox, setDragAnnotBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [inkAnnotDraft, setInkAnnotDraft] = useState<Array<{ x: number; y: number }> | null>(null);
  const [editingSticky, setEditingSticky] = useState<DriveSessionAnnotation | null>(null);
  const [stickyTextDraft, setStickyTextDraft] = useState('');
  const [forceInteractiveFrame, setForceInteractiveFrame] = useState(false);
  const [driveComfortTheme, setDriveComfortTheme] = useState<'normal' | 'sepia' | 'dim'>('normal');
  const [webTtsOpen, setWebTtsOpen] = useState(false);
  const [proxyState, setProxyState] = useState<CachedDriveProxy | null>(null);
  const [driveDocAnnots, setDriveDocAnnots] = useState<PdfHighlightAnnotation[]>([]);

  const paneRootRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const annotOverlayRef = useRef<HTMLDivElement | null>(null);
  const excerptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const flipTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const currentUrl = historySnap.currentUrl || tab.url || '';
  const isHomeView = isBrowserHomeUrl(currentUrl);
  const safeUrl = useMemo(
    () => (!isHomeView && currentUrl ? sanitizeExternalUrl(currentUrl) : null),
    [currentUrl, isHomeView]
  );
  const parsed = useMemo(() => (safeUrl ? parseStudyUrl(safeUrl) : null), [safeUrl]);
  const driveInfo = useMemo(() => classifyDriveUrl(safeUrl || ''), [safeUrl]);
  const driveDocAnnotStorageKey = `${DRIVE_DOC_ANNOT_KEY_PREFIX}${tab.id}:${safeUrl || 'blank'}`;

  useEffect(() => {
    setForceInteractiveFrame(false);
    setDriveDocAnnots(readDriveDocAnnots(driveDocAnnotStorageKey));
  }, [driveDocAnnotStorageKey]);

  // Subscribe to live native Android WebView navigation, progress, and downloads
  useEffect(() => {
    if (!isNativeAndroidBrowser) return;
    const unsubState = subscribeNativeBrowserState((ev) => {
      if (ev.tabId !== tab.id) return;
      setNativeState({
        canGoBack: Boolean(ev.canGoBack),
        canGoForward: Boolean(ev.canGoForward),
        loading: Boolean(ev.loading),
        progress: typeof ev.progress === 'number' ? ev.progress : 0,
        isSecure: Boolean(ev.isSecure),
        error: ev.error,
      });
      setIframeLoading(Boolean(ev.loading));
      if (ev.url && !isBrowserHomeUrl(ev.url)) {
        setAddressDraft(ev.url);
        updateCanvasTabMeta(tab.id, {
          url: ev.url,
          title: formatBrowserTabTitle(ev.title, ev.url),
        });
      }
    });
    const unsubDownload = subscribeNativeBrowserDownload((ev) => {
      if (ev.tabId !== tab.id) return;
      showToast(`Downloading "${ev.filename}" to Android Downloads`, 'success');
    });
    return () => {
      unsubState();
      unsubDownload();
    };
  }, [isNativeAndroidBrowser, tab.id, updateCanvasTabMeta, showToast]);

  // Proxy public Google Drive Docs/PDFs/Slides/Images through /api/drive/proxy so they adopt CanvasDocPane natively
  useEffect(() => {
    if (!driveInfo.isDocumentLike || !safeUrl || forceInteractiveFrame || sessionMode === 'external') {
      setProxyState(null);
      return;
    }
    const cached = driveProxyCache.get(safeUrl);
    if (cached && cached.status !== 'loading') {
      setProxyState(cached);
      return;
    }
    const driveProxyUrl = resolveApiUrl(`/api/drive/proxy?url=${encodeURIComponent(safeUrl)}`);
    if (!driveProxyUrl) {
      const fb: CachedDriveProxy = { status: 'fallback', reason: 'standalone_webview' };
      driveProxyCache.set(safeUrl, fb);
      setProxyState(fb);
      return;
    }
    let cancelled = false;
    setProxyState({ status: 'loading' });
    driveProxyCache.set(safeUrl, { status: 'loading' });
    fetch(driveProxyUrl)
      .then(async (r) => {
        const data = (await r.json()) as {
          ok?: boolean;
          kind?: 'pdf' | 'image' | 'txt' | 'doc';
          dataUrl?: string;
          extractedText?: string;
          reason?: string;
        };
        if (data.ok && data.dataUrl && data.kind) {
          const next: CachedDriveProxy = {
            status: 'ready',
            kind: data.kind,
            dataUrl: data.dataUrl,
            extractedText: data.extractedText,
          };
          driveProxyCache.set(safeUrl, next);
          if (!cancelled) setProxyState(next);
        } else {
          const fb: CachedDriveProxy = { status: 'fallback', reason: data.reason || 'auth_required' };
          driveProxyCache.set(safeUrl, fb);
          if (!cancelled) setProxyState(fb);
        }
      })
      .catch(() => {
        const fb: CachedDriveProxy = { status: 'fallback', reason: 'network_error' };
        driveProxyCache.set(safeUrl, fb);
        if (!cancelled) setProxyState(fb);
      });
    return () => {
      cancelled = true;
    };
  }, [driveInfo.isDocumentLike, safeUrl, forceInteractiveFrame, sessionMode]);

  const isBlockedHost = useMemo(
    () => (safeUrl ? isKnownIframeBlockedHost(safeUrl) : false),
    [safeUrl]
  );
  const isAcademic = useMemo(
    () => (safeUrl ? isInstitutionalAcademicHost(safeUrl) : false),
    [safeUrl]
  );

  const [zoom, setZoom] = useState<number>(() => clampWebZoom(savedView?.docZoom ?? 1));
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;

  const [drivePage, setDrivePage] = useState<number>(() => Math.max(1, savedView?.docPage || 1));
  const drivePageRef = useRef<number>(drivePage);
  drivePageRef.current = drivePage;

  // Drive Documents default to 'gesture' mode so 2-finger pinch zoom/reverse, L/R page flip, and Chrome zoom lock work immediately;
  // Folders / Sheets / Forms / General web default to 'interact' so clicking items inside Drive works directly.
  const [gestureMode, setGestureMode] = useState<'gesture' | 'interact'>(() =>
    driveInfo.isDocumentLike ? 'gesture' : 'interact'
  );

  const activePointersRef = useRef<Set<number>>(new Set());
  const touchPinchRef = useRef<{ startDist: number; startZoom: number; midX: number; midY: number } | null>(null);
  const pointerGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    startAtLeftEdge: boolean;
    startAtRightEdge: boolean;
    swipingFlip: boolean;
  } | null>(null);

  // Sync local address bar & zoom when tab changes externally
  useEffect(() => {
    const nextSnap = initWebHistoryState(tab.url, savedView);
    setHistorySnap(nextSnap);
    setAddressDraft(isBrowserHomeUrl(nextSnap.currentUrl) ? '' : nextSnap.currentUrl);
  }, [tab.id, tab.url, savedView]);

  useEffect(() => {
    setGestureMode(driveInfo.isDocumentLike && !isNativeAndroidBrowser ? 'gesture' : 'interact');
  }, [tab.id, driveInfo.isDocumentLike, isNativeAndroidBrowser]);

  useEffect(() => {
    return () => {
      if (scrollSaveTimerRef.current !== null) window.clearTimeout(scrollSaveTimerRef.current);
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    };
  }, []);

  const matchedResource = useMemo(
    () =>
      resources.find((r) => r.id === tab.entityId) ||
      (safeUrl ? findExistingResourceMatch(resources, { url: safeUrl }) : null),
    [resources, tab.entityId, safeUrl]
  );

  const relatedItems = useMemo(() => {
    if (!matchedResource) return [];
    const graph = buildCrossResourceRelationships({
      resources,
      notes,
      flashcards,
      mcqs,
      materialLinks: canvasWorkspace.materialLinks,
    });
    return graph.byId.get(matchedResource.id) || [];
  }, [matchedResource, resources, notes, flashcards, mcqs, canvasWorkspace.materialLinks]);

  const applyZoom = useCallback(
    (nextZoomRaw: number, focalViewportX?: number, focalViewportY?: number) => {
      const nextZ = clampWebZoom(nextZoomRaw);
      const oldZ = zoomRef.current;
      if (Math.abs(nextZ - oldZ) < 0.002) return;
      zoomRef.current = nextZ;
      setZoom(nextZ);
      updateTabViewState(tab.id, { docZoom: nextZ, docFitMode: 'custom' });

      const scrollEl = getWebDriveController(tab.id)?.getScrollContainer();
      if (scrollEl) {
        const fx = focalViewportX ?? scrollEl.clientWidth / 2;
        const fy = focalViewportY ?? scrollEl.clientHeight / 2;
        const nextScroll = computeAnchoredZoomScroll({
          oldZoom: oldZ,
          newZoom: nextZ,
          focalViewportX: fx,
          focalViewportY: fy,
          scrollLeft: scrollEl.scrollLeft,
          scrollTop: scrollEl.scrollTop,
        });
        window.requestAnimationFrame(() => {
          const cur = getWebDriveController(tab.id)?.getScrollContainer();
          if (!cur) return;
          cur.scrollLeft = nextScroll.scrollLeft;
          cur.scrollTop = nextScroll.scrollTop;
        });
      }
    },
    [tab.id, updateTabViewState]
  );

  const handleStepDrivePage = useCallback(
    (direction: 'prev' | 'next') => {
      const nextPage =
        direction === 'next' ? drivePageRef.current + 1 : Math.max(1, drivePageRef.current - 1);
      if (direction === 'prev' && drivePageRef.current <= 1) return;
      drivePageRef.current = nextPage;
      setDrivePage(nextPage);
      updateTabViewState(tab.id, { docPage: nextPage });
      getWebDriveController(tab.id)?.stepScrollPage(direction);
      setFlipFlash({ dir: direction, page: nextPage });
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = window.setTimeout(() => setFlipFlash(null), 480);
    },
    [tab.id, updateTabViewState]
  );

  const showFallback =
    !isHomeView &&
    (!safeUrl ||
      sessionMode === 'external' ||
      (!isNativeAndroidBrowser &&
        (iframeError || (isBlockedHost && !forceEmbed && parsed?.kind !== 'drive'))));

  const useNativeWebView =
    isNativeAndroidBrowser && !isHomeView && !showFallback && Boolean(safeUrl);

  const embedSrc = isNativeAndroidBrowser
    ? safeUrl || ''
    : parsed?.embedUrl || safeUrl || '';

  // Persist scroll positions from PersistentWebDriveLayer
  const handlePersistScroll = useCallback(
    (scrollLeft: number, scrollTop: number) => {
      if (scrollSaveTimerRef.current !== null) window.clearTimeout(scrollSaveTimerRef.current);
      scrollSaveTimerRef.current = window.setTimeout(() => {
        scrollSaveTimerRef.current = null;
        updateTabViewState(tab.id, { docScrollX: scrollLeft, docScrollY: scrollTop });
      }, 220);
    },
    [tab.id, updateTabViewState]
  );

  const handleSlotLoad = useCallback(() => setIframeLoading(false), []);
  const handleSlotError = useCallback(() => {
    setIframeLoading(false);
    setIframeError(true);
  }, []);

  // Temporary session-based annotation helpers (ephemeral per browser session, never modifies permanent library)
  const annotPageKey = `${tab.id}::${safeUrl || 'blank'}::p${drivePage}`;
  const currentPageAnnots = sessionAnnotStore[annotPageKey] || [];
  const isDrawingTool = driveTool !== 'pan';
  const effectiveInteractiveFrame = gestureMode === 'interact' && !isDrawingTool && !showFallback;

  const commitPageAnnots = useCallback(
    (updater: (prev: DriveSessionAnnotation[]) => DriveSessionAnnotation[]) => {
      setSessionAnnotStore((prev) => {
        const curList = prev[annotPageKey] || [];
        const nextList = updater(curList);
        const nextStore = { ...prev, [annotPageKey]: nextList };
        if (nextList.length === 0) delete nextStore[annotPageKey];
        writeDriveSessionAnnotsStore(nextStore);
        return nextStore;
      });
    },
    [annotPageKey]
  );

  const shouldAdoptDocViewer =
    Boolean(driveInfo.isDocumentLike) &&
    !forceInteractiveFrame &&
    sessionMode !== 'external' &&
    proxyState?.status === 'ready';

  const handleSaveAdoptedDriveAnnotations = useCallback(
    (nextList: PdfHighlightAnnotation[]) => {
      setDriveDocAnnots(nextList);
      try {
        window.sessionStorage.setItem(driveDocAnnotStorageKey, JSON.stringify(nextList));
      } catch {
        // ignore quota limits
      }
    },
    [driveDocAnnotStorageKey]
  );

  const adoptedDriveResource = useMemo<StudyResource | null>(() => {
    if (!shouldAdoptDocViewer || proxyState?.status !== 'ready') return null;
    const nowTs = Date.now();
    return {
      id: matchedResource?.id || `drive-doc-${tab.id}`,
      title: matchedResource?.title || tab.title || driveInfo.displayLabel,
      kind: proxyState.kind === 'txt' ? 'doc' : proxyState.kind,
      url: safeUrl || '',
      dataUrl: proxyState.dataUrl,
      extractedText: proxyState.extractedText || matchedResource?.extractedText || '',
      subjectId: tab.subjectId || matchedResource?.subjectId || '',
      topicId: tab.topicId || matchedResource?.topicId || '',
      pinned: matchedResource?.pinned ?? false,
      tags: matchedResource?.tags || ['drive'],
      annotations: driveDocAnnots,
      createdAt: matchedResource?.createdAt || nowTs,
      updatedAt: matchedResource?.updatedAt || nowTs,
    };
  }, [
    shouldAdoptDocViewer,
    proxyState,
    matchedResource,
    tab.id,
    tab.title,
    tab.subjectId,
    tab.topicId,
    driveInfo.displayLabel,
    safeUrl,
    driveDocAnnots,
  ]);

  // Clean up legacy web slot ONLY on unmount / tab change
  useEffect(() => {
    return () => {
      registerWebDriveSlot(tab.id, null);
    };
  }, [tab.id]);

  // Bind this pane's slot rectangle into the global PersistentWebDriveLayer in-place
  useEffect(() => {
    if (isHomeView || parsed?.kind === 'youtube' || shouldAdoptDocViewer) {
      registerWebDriveSlot(tab.id, null);
      return;
    }
    const el = slotRef.current;
    if (!el || !embedSrc) {
      registerWebDriveSlot(tab.id, null);
      return;
    }
    registerWebDriveSlot(tab.id, {
      el,
      zIndex: slotZIndex,
      opacity: slotOpacity,
      embedSrc,
      title: tab.title || parsed?.displayHost || 'Web Browser',
      zoom,
      reloadNonce,
      showFallback,
      interactive: effectiveInteractiveFrame,
      useNativeWebView,
      desktopMode,
      onLoad: handleSlotLoad,
      onError: handleSlotError,
      onScrollPersist: handlePersistScroll,
      initialScrollLeft: savedView?.docScrollX,
      initialScrollTop: savedView?.docScrollY,
    });
    notifyWebDriveSlotsLayoutMoved();
  }, [
    isHomeView,
    tab.id,
    tab.title,
    parsed?.kind,
    shouldAdoptDocViewer,
    parsed?.displayHost,
    embedSrc,
    slotZIndex,
    slotOpacity,
    zoom,
    reloadNonce,
    showFallback,
    effectiveInteractiveFrame,
    useNativeWebView,
    desktopMode,
    handleSlotLoad,
    handleSlotError,
    handlePersistScroll,
    savedView?.docScrollX,
    savedView?.docScrollY,
  ]);

  // Native non-passive listeners on Drive/Web viewer root & gesture overlay:
  // - Disable Chrome two-finger pinch browser zoom & Ctrl+wheel zoom strictly inside Drive Viewer
  // - Handle smooth 2-finger pinch zoom & reverse pinch zoom without pointer capture conflicts
  useEffect(() => {
    const slotEl = slotRef.current;
    const rootEl = paneRootRef.current;
    if (!slotEl && !rootEl) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const targetRect = (slotEl || rootEl)!.getBoundingClientRect();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      applyZoom(zoomRef.current * factor, e.clientX - targetRect.left, e.clientY - targetRect.top);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        if (pointerGestureRef.current && slotEl) {
          try {
            slotEl.releasePointerCapture(pointerGestureRef.current.pointerId);
          } catch {
            // ignore
          }
        }
        pointerGestureRef.current = null;
        setSwipeHint(null);
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const targetRect = (slotEl || rootEl)!.getBoundingClientRect();
        touchPinchRef.current = {
          startDist: Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
          startZoom: zoomRef.current,
          midX: (t0.clientX + t1.clientX) / 2 - targetRect.left,
          midY: (t0.clientY + t1.clientY) / 2 - targetRect.top,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        const targetRect = (slotEl || rootEl)!.getBoundingClientRect();
        if (!touchPinchRef.current) {
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          touchPinchRef.current = {
            startDist: Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
            startZoom: zoomRef.current,
            midX: (t0.clientX + t1.clientX) / 2 - targetRect.left,
            midY: (t0.clientY + t1.clientY) / 2 - targetRect.top,
          };
          return;
        }
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const targetZ = touchPinchRef.current.startZoom * (dist / touchPinchRef.current.startDist);
        applyZoom(targetZ, touchPinchRef.current.midX, touchPinchRef.current.midY);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) touchPinchRef.current = null;
    };

    const blockGesture = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const target = rootEl || slotEl!;
    target.addEventListener('wheel', onWheel, { passive: false });
    target.addEventListener('touchstart', onTouchStart, { passive: false });
    target.addEventListener('touchmove', onTouchMove, { passive: false });
    target.addEventListener('touchend', onTouchEnd, { passive: true });
    target.addEventListener('touchcancel', onTouchEnd, { passive: true });
    target.addEventListener('gesturestart', blockGesture, { passive: false });
    target.addEventListener('gesturechange', blockGesture, { passive: false });
    target.addEventListener('gestureend', blockGesture, { passive: false });

    return () => {
      target.removeEventListener('wheel', onWheel);
      target.removeEventListener('touchstart', onTouchStart);
      target.removeEventListener('touchmove', onTouchMove);
      target.removeEventListener('touchend', onTouchEnd);
      target.removeEventListener('touchcancel', onTouchEnd);
      target.removeEventListener('gesturestart', blockGesture);
      target.removeEventListener('gesturechange', blockGesture);
      target.removeEventListener('gestureend', blockGesture);
    };
  }, [applyZoom]);

  const commitHistorySnapshot = (nextSnap: WebHistorySnapshot, explicitTitle?: string) => {
    setHistorySnap(nextSnap);
    const nextIsHome = isBrowserHomeUrl(nextSnap.currentUrl);
    setAddressDraft(nextIsHome ? '' : nextSnap.currentUrl);
    setIframeError(false);
    setForceEmbed(false);
    setSessionMode('auto');
    updateTabViewState(tab.id, {
      webHistory: nextSnap.history,
      webHistoryIndex: nextSnap.index,
      docPage: 1,
      docScrollX: 0,
      docScrollY: 0,
    });
    const parsedNext = nextIsHome ? null : parseStudyUrl(nextSnap.currentUrl);
    updateCanvasTabMeta(tab.id, {
      url: nextSnap.currentUrl,
      title: nextIsHome
        ? 'Web Browser'
        : explicitTitle || parsedNext?.displayHost || formatBrowserTabTitle('', nextSnap.currentUrl),
    });
    if (nextIsHome) {
      setIframeLoading(false);
      return;
    }
    if (isNativeAndroidBrowser) {
      setIframeLoading(true);
      void nativeBrowserLoadUrl(tab.id, nextSnap.currentUrl);
    } else if (parsedNext && parsedNext.kind !== 'youtube' && !isKnownIframeBlockedHost(nextSnap.currentUrl)) {
      setIframeLoading(true);
    } else {
      setIframeLoading(false);
    }
  };

  // Switch cleanly to full persistent YouTube pane if user navigated into a YouTube watch/embed URL
  if (!isNativeAndroidBrowser && parsed?.kind === 'youtube') {
    return (
      <CanvasYoutubePane
        tab={{ ...tab, url: currentUrl }}
        slotZIndex={slotZIndex}
        slotOpacity={slotOpacity}
      />
    );
  }

  const historyCanStep = canStepWebHistory(historySnap);
  const canBack = isNativeAndroidBrowser
    ? nativeState.canGoBack || historyCanStep.canBack || !isHomeView
    : historyCanStep.canBack || !isHomeView;
  const canForward = isNativeAndroidBrowser
    ? nativeState.canGoForward || historyCanStep.canForward
    : historyCanStep.canForward;

  const isCurrentBookmarked = safeUrl
    ? browserBookmarks.some((b) => b.url.replace(/\/+$/, '') === safeUrl.replace(/\/+$/, ''))
    : false;

  const handleChangeSearchEngine = (engine: BrowserSearchEngineId) => {
    setSearchEngine(engine);
    writePreferredSearchEngine(engine);
  };

  const navigateBrowserInput = (rawInput: string) => {
    const resolved = resolveBrowserInputToUrl(rawInput, searchEngine);
    if (!resolved) {
      showToast('Enter a valid website URL or search keywords', 'error');
      return;
    }
    const nextSnap = pushWebHistoryEntry(historySnap, resolved.url);
    commitHistorySnapshot(nextSnap, resolved.displayLabel);
    setAddressExpanded(false);
  };

  const handleNavigateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = addressDraft.trim();
    if (!cleaned) {
      handleGoHome();
      return;
    }
    navigateBrowserInput(cleaned);
  };

  const handleGoHome = () => {
    setFindOpen(false);
    setFindQuery('');
    const nextSnap = pushWebHistoryEntry(historySnap, BROWSER_HOME_SENTINEL);
    commitHistorySnapshot(nextSnap, 'Web Browser');
  };

  const handleStepBack = () => {
    if (isNativeAndroidBrowser && nativeState.canGoBack) {
      void nativeBrowserGoBack(tab.id);
      return;
    }
    const prevSnap = stepWebHistoryBack(historySnap);
    if (prevSnap !== historySnap) {
      commitHistorySnapshot(prevSnap);
    } else if (!isHomeView) {
      handleGoHome();
    }
  };

  const handleStepForward = () => {
    if (isNativeAndroidBrowser && nativeState.canGoForward) {
      void nativeBrowserGoForward(tab.id);
      return;
    }
    const nextSnap = stepWebHistoryForward(historySnap);
    if (nextSnap !== historySnap) commitHistorySnapshot(nextSnap);
  };

  const handleReload = () => {
    if (isHomeView) return;
    if (isNativeAndroidBrowser) {
      if (nativeState.loading) {
        nativeBrowserStop(tab.id);
      } else {
        setIframeLoading(true);
        nativeBrowserReload(tab.id);
      }
      return;
    }
    setIframeError(false);
    setIframeLoading(true);
    setReloadNonce((n) => n + 1);
  };

  const handleToggleDesktopMode = () => {
    const next = !desktopMode;
    setDesktopMode(next);
    if (isNativeAndroidBrowser) {
      nativeBrowserSetDesktopMode(tab.id, next);
    }
    showToast(next ? 'Switched to Desktop site view' : 'Switched to Mobile site view', 'info');
  };

  const handleToggleBrowserBookmark = () => {
    if (!safeUrl) return;
    const { bookmarks: nextList, added } = toggleBrowserBookmarkList(browserBookmarks, {
      url: safeUrl,
      title: tab.title || parsed?.displayHost || safeUrl,
    });
    setBrowserBookmarks(nextList);
    writeBrowserBookmarks(nextList);
    showToast(added ? 'Bookmarked in Study Browser' : 'Removed from Study Browser bookmarks', 'info');
  };

  const handleRemoveBrowserBookmarkByUrl = (targetUrl: string) => {
    const { bookmarks: nextList } = toggleBrowserBookmarkList(browserBookmarks, {
      url: targetUrl,
      title: '',
    });
    setBrowserBookmarks(nextList);
    writeBrowserBookmarks(nextList);
  };

  const handleSaveToLibrary = () => {
    if (!safeUrl) return;
    const saved = saveOrFindUrlResource({
      url: safeUrl,
      title: tab.title && !tab.title.includes('.') ? tab.title : parsed?.displayHost || 'Saved Webpage',
      subjectId: tab.subjectId,
      topicId: tab.topicId,
      tags: [parsed?.kind === 'drive' ? 'drive' : isAcademic ? 'academic' : 'web'],
    });
    if (saved) {
      updateCanvasTabMeta(tab.id, { entityId: saved.id, temporary: false, title: saved.title });
    }
  };

  const handleTogglePinBookmark = () => {
    if (!safeUrl) return;
    if (matchedResource) {
      updateResource(matchedResource.id, { pinned: !matchedResource.pinned });
      showToast(matchedResource.pinned ? 'Removed bookmark star' : 'Pinned bookmark in Resource Library', 'info');
    } else {
      const saved = saveOrFindUrlResource({
        url: safeUrl,
        title: parsed?.displayHost || tab.title,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
        pinned: true,
        tags: [parsed?.kind === 'drive' ? 'drive' : 'web'],
      });
      if (saved) {
        updateCanvasTabMeta(tab.id, { entityId: saved.id, temporary: false, title: saved.title });
      }
    }
  };

  const resolveActiveNote = () =>
    canvasWorkspace.tabs
      .filter((t) => t.kind === 'note')
      .map((t) => notes.find((n) => n.id === t.entityId && !n.trashed))
      .find(Boolean) ||
    notes.find((n) => n.id === selectedNoteId && !n.trashed) ||
    notes.find((n) => !n.trashed);

  // Move selected Drive/Document text directly into the active opened Note (NO [Source] cite block!)
  const moveTextDirectlyToNote = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) {
      showToast('Select part of the notes first before moving', 'info');
      return;
    }
    const activeNote = resolveActiveNote();
    if (!activeNote) {
      showToast('Open or create a Note first to move selected text into', 'info');
      return;
    }
    const html = clean
      .split(/\n{2,}/)
      .map((blk) => `<p>${escapeDriveHtml(blk.trim()).replace(/\n/g, '<br/>')}</p>`)
      .join('');
    appendHtmlToNote(activeNote.id, html);
    showToast(`Moved selected notes into "${activeNote.title || 'Note'}"`, 'success');
  };

  const handleQuickMoveOrOpenDrawer = () => {
    const liveWindowSel = window.getSelection()?.toString().trim() || '';
    const liveTextSel = selectedSlice.trim();
    if (liveTextSel) {
      moveTextDirectlyToNote(liveTextSel);
      setSelectedSlice('');
      return;
    }
    if (liveWindowSel) {
      moveTextDirectlyToNote(liveWindowSel);
      window.getSelection()?.removeAllRanges();
      return;
    }
    setExcerptDrawerOpen((v) => !v);
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        showToast('Paste copied Drive text directly into the box below (Ctrl/Cmd+V)', 'info');
        return;
      }
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        showToast('Clipboard is empty — copy text from Drive first', 'info');
        return;
      }
      setExcerptDraft((prev) => (prev ? `${prev}\n\n${clip}` : clip));
      setSelectedSlice('');
      showToast('Pasted clipboard text — highlight the part to move or move all', 'success');
    } catch {
      showToast('Press Ctrl/Cmd+V inside the box below to paste Drive text', 'info');
    }
  };

  const handleCiteToNote = (customTakeaway?: string) => {
    if (!safeUrl) return;
    const activeNote = resolveActiveNote();
    if (!activeNote) {
      showToast('Open or create a Note first to cite this page', 'info');
      return;
    }

    const label = tab.title || parsed?.displayHost || 'Web Reference';
    if (matchedResource) {
      addNoteSourceRef(activeNote.id, {
        kind: 'resource',
        entityId: matchedResource.id,
        title: matchedResource.title,
        url: safeUrl,
        excerpt: customTakeaway?.trim() || undefined,
        insertCitationBlock: !customTakeaway,
      });
    }
    if (customTakeaway?.trim()) {
      appendHtmlToNote(
        activeNote.id,
        `<p><strong>${label}:</strong> ${customTakeaway.trim()} <a href="${safeUrl}" target="_blank" rel="noopener noreferrer">[Source]</a></p>`
      );
      setCompanionNoteDraft('');
      showToast(`Takeaway saved into "${activeNote.title || 'Note'}"`, 'success');
    } else {
      appendHtmlToNote(
        activeNote.id,
        `<p><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">[${parsed?.kind === 'drive' ? 'Drive' : 'Web'} · ${label}]</a></p>`
      );
      showToast(`Added citation to "${activeNote.title || 'Note'}"`, 'success');
    }
  };

  const syncTextareaSelection = () => {
    const ta = excerptTextareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart ?? 0;
    const end = ta.selectionEnd ?? 0;
    if (end > start) {
      setSelectedSlice(ta.value.slice(start, end));
    } else {
      setSelectedSlice('');
    }
  };

  // Gesture surface pointer handlers for L/R page flip + 1-finger scroll pan + double-tap zoom
  const handleGesturePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.add(e.pointerId);
    if (activePointersRef.current.size >= 2 || touchPinchRef.current) {
      if (pointerGestureRef.current) {
        try {
          e.currentTarget.releasePointerCapture(pointerGestureRef.current.pointerId);
        } catch {
          // ignore
        }
      }
      pointerGestureRef.current = null;
      setSwipeHint(null);
      return;
    }
    if (gestureMode !== 'gesture' || isDrawingTool || !e.isPrimary) return;

    // Double-tap toggle zoom (1.0x <-> 1.75x)
    const now = Date.now();
    const prevTap = lastTapRef.current;
    if (
      prevTap &&
      now - prevTap.time < 280 &&
      Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 28
    ) {
      lastTapRef.current = null;
      const rect = e.currentTarget.getBoundingClientRect();
      const targetZoom = zoomRef.current > 1.15 ? 1 : 1.75;
      applyZoom(targetZoom, e.clientX - rect.left, e.clientY - rect.top);
      return;
    }
    lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };

    const scrollEl = getWebDriveController(tab.id)?.getScrollContainer();
    const sLeft = scrollEl?.scrollLeft ?? 0;
    const sTop = scrollEl?.scrollTop ?? 0;
    const clientW = scrollEl?.clientWidth ?? slotRef.current?.clientWidth ?? 400;
    const scrollW = scrollEl?.scrollWidth ?? clientW;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer capture failures
    }
    pointerGestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: sLeft,
      scrollTop: sTop,
      startAtLeftEdge: zoomRef.current <= 1.05 || sLeft <= 6,
      startAtRightEdge: zoomRef.current <= 1.05 || sLeft + clientW >= scrollW - 6,
      swipingFlip: false,
    };
  };

  const handleGesturePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.size >= 2 || touchPinchRef.current) return;
    const sess = pointerGestureRef.current;
    if (!sess || sess.pointerId !== e.pointerId) return;
    const dx = e.clientX - sess.startX;
    const dy = e.clientY - sess.startY;
    const ctrl = getWebDriveController(tab.id);

    const canFlipPrev = sess.startAtLeftEdge && dx > 14 && drivePageRef.current > 1;
    const canFlipNext = sess.startAtRightEdge && dx < -14;

    if ((canFlipPrev || canFlipNext) && Math.abs(dx) > Math.abs(dy) * 1.15) {
      sess.swipingFlip = true;
      setSwipeHint({
        dir: dx > 0 ? 'prev' : 'next',
        progress: Math.min(1, Math.abs(dx) / 56),
      });
      return;
    }

    if (!sess.swipingFlip && ctrl) {
      ctrl.setScrollPosition(sess.scrollLeft - dx, sess.scrollTop - dy);
    }
  };

  const handleGesturePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    const sess = pointerGestureRef.current;
    if (sess && sess.pointerId === e.pointerId) {
      const dx = e.clientX - sess.startX;
      const dy = e.clientY - sess.startY;
      if (sess.swipingFlip && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        if (dx > 0 && drivePageRef.current > 1) {
          handleStepDrivePage('prev');
        } else if (dx < 0) {
          handleStepDrivePage('next');
        }
      }
      pointerGestureRef.current = null;
      setSwipeHint(null);
    }
  };

  // Temporary annotation overlay handlers
  const toAnnotPctCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = annotOverlayRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100)),
    };
  };

  const handleAnnotPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingTool || activePointersRef.current.size >= 2 || touchPinchRef.current) return;
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pt = toAnnotPctCoords(e);
    if (driveTool === 'sticky') {
      const ann: DriveSessionAnnotation = {
        id: `d-ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        page: drivePage,
        kind: 'sticky',
        xPct: Math.min(92, pt.x),
        yPct: Math.min(92, pt.y),
        wPct: 4,
        hPct: 4,
        color: driveAnnotColor,
        noteText: `Page ${drivePage} temp note`,
      };
      commitPageAnnots((prev) => [...prev, ann]);
      setEditingSticky(ann);
      setStickyTextDraft(ann.noteText || '');
      return;
    }
    if (driveTool === 'ink') {
      setInkAnnotDraft([pt]);
      return;
    }
    setDragAnnotBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handleAnnotPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingTool) return;
    if (driveTool === 'ink' && inkAnnotDraft) {
      const pt = toAnnotPctCoords(e);
      setInkAnnotDraft((prev) => (prev ? [...prev, pt] : null));
      return;
    }
    if (dragAnnotBox) {
      const pt = toAnnotPctCoords(e);
      setDragAnnotBox((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
    }
  };

  const handleAnnotPointerUp = () => {
    if (driveTool === 'ink' && inkAnnotDraft) {
      const pts = inkAnnotDraft;
      setInkAnnotDraft(null);
      if (pts.length < 2) return;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      commitPageAnnots((prev) => [
        ...prev,
        {
          id: `d-ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          page: drivePage,
          kind: 'ink',
          xPct: Math.min(...xs),
          yPct: Math.min(...ys),
          wPct: Math.max(1, Math.max(...xs) - Math.min(...xs)),
          hPct: Math.max(1, Math.max(...ys) - Math.min(...ys)),
          pointsPct: pts,
          color: driveAnnotColor,
        },
      ]);
      return;
    }
    if (dragAnnotBox) {
      const xPct = Math.min(dragAnnotBox.x1, dragAnnotBox.x2);
      const yPct = Math.min(dragAnnotBox.y1, dragAnnotBox.y2);
      const wPct = Math.abs(dragAnnotBox.x2 - dragAnnotBox.x1);
      const hPct = Math.abs(dragAnnotBox.y2 - dragAnnotBox.y1);
      setDragAnnotBox(null);
      if (wPct < 1.2 || (driveTool !== 'underline' && hPct < 1)) return;
      commitPageAnnots((prev) => [
        ...prev,
        {
          id: `d-ann-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          page: drivePage,
          kind: driveTool === 'underline' || driveTool === 'area' ? driveTool : 'highlight',
          xPct,
          yPct,
          wPct,
          hPct: driveTool === 'underline' ? Math.max(1.2, Math.min(hPct, 4)) : hPct,
          color: driveAnnotColor,
        },
      ]);
    }
  };

  const isDocLikeDrive = driveInfo.isDocumentLike;
  const showAddressBar = !isDocLikeDrive || addressExpanded;

  // Adopt full Document Viewer functionality seamlessly for proxied Drive Docs/PDFs/Slides/Images
  if (shouldAdoptDocViewer && adoptedDriveResource) {
    return (
      <CanvasDocPane
        resource={adoptedDriveResource}
        tabId={tab.id}
        onSaveAnnotationsOverride={handleSaveAdoptedDriveAnnotations}
        sourceKindLabel="Drive"
        driveBanner={{
          label: driveInfo.displayLabel,
          externalUrl: safeUrl || undefined,
          onSwitchToInteractiveFrame: () => setForceInteractiveFrame(true),
        }}
      />
    );
  }

  return (
    <div
      ref={paneRootRef}
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
        if (e.key === 'ArrowLeft' && drivePageRef.current > 1) {
          e.preventDefault();
          handleStepDrivePage('prev');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleStepDrivePage('next');
        }
      }}
      data-testid={parsed?.kind === 'drive' ? `drive-pane-${tab.id}` : `web-browser-pane-${tab.id}`}
      data-drive-version="v2"
      data-drive-comfort={driveComfortTheme}
      data-disable-browser-zoom="true"
      className="flex flex-col h-full min-h-0 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] relative focus:outline-none"
    >
      {/* Upgraded v2 Drive Studio Single-Line Horizontal-Scroll Header Bar */}
      <div
        data-testid={`drive-header-bar-${tab.id}`}
        className="px-2.5 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/95 backdrop-blur-md flex flex-nowrap items-center justify-between gap-2 overflow-x-auto scrollbar-none shrink-0 min-w-0 shadow-2xs"
      >
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          {/* v2 Drive Studio Badge + Address Toggle */}
          <button
            type="button"
            onClick={() => isDocLikeDrive && setAddressExpanded((v) => !v)}
            title={isDocLikeDrive ? 'Toggle Drive URL bar' : isHomeView ? 'Study Browser Home' : driveInfo.displayLabel}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-sky-500/35 bg-sky-500/10 text-[11px] font-extrabold text-sky-600 dark:text-sky-300 cursor-pointer shrink-0 whitespace-nowrap"
          >
            {driveInfo.isDrive ? (
              <HardDrive className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            ) : (
              <Globe className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            )}
            <span>{isHomeView ? 'Browser' : `${driveInfo.displayLabel} · v2`}</span>
          </button>

          {/* v2 Drive Studio Mode Switcher (Doc Studio vs Drive Frame) when proxied Doc Studio is available */}
          {driveInfo.isDrive && proxyState?.status === 'ready' && (
            <div
              data-testid={`drive-mode-switcher-${tab.id}`}
              className="inline-flex p-0.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shrink-0"
            >
              <button
                type="button"
                onClick={() => setForceInteractiveFrame(false)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                  !forceInteractiveFrame
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)]'
                }`}
                title="Switch to Native Document Studio v2"
              >
                Doc Studio
              </button>
              <button
                type="button"
                onClick={() => setForceInteractiveFrame(true)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                  forceInteractiveFrame
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)]'
                }`}
                title="Interactive Google Drive Embedded Frame"
              >
                Drive Frame
              </button>
            </div>
          )}

          {/* Back / Forward / Reload / Home */}
          <div className="inline-flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              aria-label="Browser back"
              disabled={!canBack}
              onClick={handleStepBack}
              className="p-1.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] disabled:opacity-35 hover:border-[var(--theme-border-strong)] cursor-pointer disabled:cursor-default"
              title="Back"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Browser forward"
              disabled={!canForward}
              onClick={handleStepForward}
              className="p-1.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] disabled:opacity-35 hover:border-[var(--theme-border-strong)] cursor-pointer disabled:cursor-default"
              title="Forward"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label={isNativeAndroidBrowser && nativeState.loading ? 'Stop loading' : 'Reload page'}
              disabled={isHomeView}
              onClick={handleReload}
              className="p-1.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] disabled:opacity-35 hover:border-[var(--theme-border-strong)] cursor-pointer disabled:cursor-default"
              title={isNativeAndroidBrowser && nativeState.loading ? 'Stop loading' : 'Reload page'}
            >
              {isNativeAndroidBrowser && nativeState.loading ? (
                <X className="w-3.5 h-3.5 text-rose-500" />
              ) : (
                <RotateCw className={`w-3.5 h-3.5 ${iframeLoading ? 'animate-spin text-[var(--theme-accent)]' : ''}`} />
              )}
            </button>
            <button
              type="button"
              aria-label="Browser home speed dial"
              data-testid={`browser-home-btn-${tab.id}`}
              onClick={handleGoHome}
              className={`p-1.5 rounded-md border cursor-pointer ${
                isHomeView
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-border-strong)]'
              }`}
              title="Browser Home & Quick Shortcuts"
            >
              <Home className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Unified Page Stepper for Drive Documents */}
          {isDocLikeDrive && (
            <div className="inline-flex items-center gap-1 text-xs border border-[var(--theme-border)] rounded-lg px-1.5 py-0.5 bg-[var(--theme-bg-surface)] shrink-0">
              <button
                type="button"
                aria-label="Previous Drive page"
                disabled={drivePage <= 1}
                onClick={() => handleStepDrivePage('prev')}
                className="p-0.5 disabled:opacity-35 cursor-pointer"
                title="Previous Page (or swipe right)"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] px-1 tabular-nums">P{drivePage}</span>
              <button
                type="button"
                aria-label="Next Drive page"
                onClick={() => handleStepDrivePage('next')}
                className="p-0.5 cursor-pointer"
                title="Next Page (or swipe left)"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Unified Scrollbar Zoom Slider (for Google Drive & document frames) */}
          {!isHomeView && driveInfo.isDrive && (
          <div className="inline-flex items-center gap-1 text-xs border border-[var(--theme-border)] rounded-lg px-2 py-0.5 bg-[var(--theme-bg-surface)] shrink-0">
            <button
              type="button"
              aria-label="Zoom out Drive viewer"
              onClick={() => applyZoom(zoom - 0.15)}
              className="p-0.5 hover:text-[var(--theme-accent)] cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              aria-label="Drive viewer zoom slider"
              data-testid={`drive-zoom-slider-${tab.id}`}
              min={MIN_WEB_ZOOM}
              max={MAX_WEB_ZOOM}
              step={0.05}
              value={zoom}
              onChange={(e) => applyZoom(Number(e.target.value))}
              className="w-20 sm:w-24 accent-indigo-600 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => applyZoom(1)}
              className="text-[11px] font-mono font-bold tabular-nums min-w-[36px] text-center cursor-pointer"
              title="Reset zoom to 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in Drive viewer"
              onClick={() => applyZoom(zoom + 0.15)}
              className="p-0.5 hover:text-[var(--theme-accent)] cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          )}
        </div>

        {/* Right Controls: Flip/Interact mode, Tools Toggle, Move to Note, Save, Cite, Open */}
        <div className="flex items-center gap-1 flex-nowrap shrink-0">
          {!showFallback && !isHomeView && !useNativeWebView && driveInfo.isDrive && (
            <div className="inline-flex p-0.5 rounded-lg bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setGestureMode('gesture');
                  setDriveTool('pan');
                }}
                title="2-finger pinch zoom & reverse, 1-finger pan & L/R page flip"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  gestureMode === 'gesture' && !isDrawingTool
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--theme-text-secondary)]'
                }`}
              >
                <Hand className="w-3 h-3 shrink-0" />
                <span>Flip/Pinch</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGestureMode('interact');
                  setDriveTool('pan');
                }}
                title="Click links, scroll inner frame, and select inside viewer"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  gestureMode === 'interact' && !isDrawingTool
                    ? 'bg-indigo-600 text-white'
                    : 'text-[var(--theme-text-secondary)]'
                }`}
              >
                <MousePointerClick className="w-3 h-3 shrink-0" />
                <span>Interact</span>
              </button>
            </div>
          )}

          {/* v2 Drive Reading Comfort Filter (Normal | Sepia | Dim) */}
          {!showFallback && !isHomeView && driveInfo.isDrive && (
            <div
              data-testid={`drive-comfort-filter-${tab.id}`}
              className="inline-flex p-0.5 rounded-lg bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] shrink-0"
            >
              {(
                [
                  { id: 'normal', label: 'Paper' },
                  { id: 'sepia', label: 'Sepia' },
                  { id: 'dim', label: 'Dim' },
                ] as const
              ).map((cf) => (
                <button
                  key={cf.id}
                  type="button"
                  data-testid={`drive-comfort-${cf.id}-${tab.id}`}
                  onClick={() => setDriveComfortTheme(cf.id)}
                  className={`px-1.5 py-0.5 rounded text-[10.5px] font-bold cursor-pointer whitespace-nowrap ${
                    driveComfortTheme === cf.id
                      ? 'bg-sky-600 text-white'
                      : 'text-[var(--theme-text-secondary)] hover:text-sky-500'
                  }`}
                  title={`${cf.label} reading comfort filter`}
                >
                  {cf.label}
                </button>
              ))}
            </div>
          )}

          {/* 5-Voice Studio Narrator Toggle */}
          <button
            type="button"
            data-testid={`drive-tts-toggle-${tab.id}`}
            onClick={() => setWebTtsOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              webTtsOpen
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-indigo-400'
            }`}
            title="Listen with 5-Voice Studio Narrator"
          >
            <Volume2 className="w-3 h-3 shrink-0" />
            <span>Listen</span>
          </button>

          {/* Temporary PDF Annotation Tools Toggle */}
          {!showFallback && !isHomeView && !useNativeWebView && driveInfo.isDrive && (
            <button
              type="button"
              data-testid={`drive-tools-toggle-${tab.id}`}
              onClick={() => setToolsOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                toolsOpen || isDrawingTool
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)]'
              }`}
              title="Open temporary session PDF annotation tools"
            >
              <Sliders className="w-3 h-3 shrink-0" />
              <span>Tools{currentPageAnnots.length > 0 ? ` (${currentPageAnnots.length})` : ''}</span>
            </button>
          )}

          <button
            type="button"
            data-testid={`drive-move-to-note-${tab.id}`}
            onClick={handleQuickMoveOrOpenDrawer}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
              excerptDrawerOpen || selectedSlice
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'border-emerald-400/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            }`}
            title="Select part of notes and move directly into opened Note"
          >
            <ArrowRightToLine className="w-3 h-3 shrink-0" />
            <span>Move to Note</span>
          </button>

          {/* Desktop / Mobile Site Mode Toggle & Find-in-Page for Web Browser */}
          {!isHomeView && !driveInfo.isDrive && (
            <>
              <button
                type="button"
                aria-label={desktopMode ? 'Switch to mobile site' : 'Switch to desktop site'}
                data-testid={`browser-desktop-toggle-${tab.id}`}
                onClick={handleToggleDesktopMode}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  desktopMode
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)]'
                }`}
                title={desktopMode ? 'Desktop Site ON (tap for Mobile)' : 'Mobile Site (tap for Desktop)'}
              >
                {desktopMode ? (
                  <Monitor className="w-3 h-3 shrink-0" />
                ) : (
                  <Smartphone className="w-3 h-3 shrink-0" />
                )}
                <span>{desktopMode ? 'Desktop' : 'Mobile'}</span>
              </button>

              {isNativeAndroidBrowser && (
                <button
                  type="button"
                  aria-label="Find in page"
                  onClick={() => {
                    const next = !findOpen;
                    setFindOpen(next);
                    if (!next) {
                      setFindQuery('');
                      nativeBrowserFindInPage(tab.id, '');
                    }
                  }}
                  className={`p-1.5 rounded-md border cursor-pointer shrink-0 ${
                    findOpen
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)]'
                  }`}
                  title="Find text on page"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {safeUrl && (
            <button
              type="button"
              onClick={handleToggleBrowserBookmark}
              data-testid={`browser-bookmark-btn-${tab.id}`}
              aria-label={isCurrentBookmarked ? 'Remove browser bookmark' : 'Bookmark page in browser'}
              title={isCurrentBookmarked ? 'Bookmarked in Study Browser' : 'Bookmark in Study Browser'}
              className={`p-1.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] cursor-pointer shrink-0 ${
                isCurrentBookmarked
                  ? 'text-amber-500 border-amber-400/50'
                  : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isCurrentBookmarked ? 'fill-amber-400' : ''}`} />
            </button>
          )}

          {safeUrl && (
            <button
              type="button"
              onClick={handleTogglePinBookmark}
              aria-label={matchedResource?.pinned ? 'Remove library star' : 'Pin in Resource Library'}
              title={matchedResource?.pinned ? 'Starred in Library' : 'Star / Pin to Resource Library'}
              className={`p-1.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] cursor-pointer shrink-0 ${
                matchedResource?.pinned ? 'text-amber-500 border-amber-400/50' : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${matchedResource?.pinned ? 'fill-amber-400' : ''}`} />
            </button>
          )}

          {safeUrl && !matchedResource && (
            <button
              type="button"
              onClick={handleSaveToLibrary}
              data-testid={`web-save-library-${tab.id}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              title="Save this Drive/web item into Resource Library"
            >
              <BookmarkCheck className="w-3 h-3 shrink-0" />
              <span>Save</span>
            </button>
          )}

          {matchedResource && relatedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setRelatedOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer shrink-0 ${
                relatedOpen
                  ? 'bg-[var(--theme-accent)] text-white border-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)]'
              }`}
              title="View linked materials"
            >
              <Link2 className="w-3 h-3 shrink-0" />
              <span className="tabular-nums">{relatedItems.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleCiteToNote()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-border-strong)] text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
            title="Cite URL link in active note"
          >
            <Quote className="w-3 h-3 shrink-0" />
            <span>Cite</span>
          </button>

          {safeUrl && (
            <button
              type="button"
              onClick={() => setSessionMode((m) => (m === 'external' ? 'auto' : 'external'))}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                showFallback
                  ? 'border-amber-400/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)]'
              }`}
              title="Switch to Companion External Session if page appears blank or restricted"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>{showFallback ? 'Companion' : 'Blocked?'}</span>
            </button>
          )}

          {safeUrl && (
            <button
              type="button"
              data-testid={`drive-open-in-browser-${tab.id}`}
              onClick={() =>
                openInCanvas({
                  kind: 'web',
                  entityId: `browser-ext-drive-${Date.now()}`,
                  title: tab.title || 'Google Drive',
                  url: safeUrl,
                  subjectId: tab.subjectId,
                  topicId: tab.topicId,
                  targetPane: 'split',
                })
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--theme-accent)] text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              title="Open inside BELIVER Canvas Browser"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span>Browser</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Single-Line Horizontal-Scroll Temporary Annotation Strip */}
      {toolsOpen && !showFallback && (
        <div
          data-testid={`drive-tools-strip-${tab.id}`}
          className="px-2 py-1 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0 min-w-0"
        >
          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
            Temp Layer (P{drivePage})
          </span>
          {(
            [
              { id: 'pan', label: 'Navigate', Icon: Hand },
              { id: 'ink', label: 'Ink', Icon: PenTool },
              { id: 'highlight', label: 'Mark', Icon: Highlighter },
              { id: 'area', label: 'Box', Icon: Square },
              { id: 'underline', label: 'Line', Icon: Underline },
              { id: 'sticky', label: 'Note', Icon: StickyNote },
            ] as Array<{ id: DriveAnnotationTool; label: string; Icon: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setDriveTool(id);
                if (id !== 'pan') setGestureMode('gesture');
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                driveTool === id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:border-indigo-400'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{label}</span>
            </button>
          ))}

          <div className="flex items-center gap-1 px-1.5 border-l border-[var(--theme-border)] shrink-0">
            {DRIVE_ANNOT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Select annotation color ${c}`}
                onClick={() => setDriveAnnotColor(c)}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 rounded-full border cursor-pointer shrink-0 ${
                  driveAnnotColor === c
                    ? 'ring-2 ring-offset-1 ring-indigo-500 border-slate-900'
                    : 'border-slate-900/30'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            disabled={currentPageAnnots.length === 0}
            onClick={() => commitPageAnnots((prev) => prev.slice(0, -1))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            title="Undo last temporary mark on this page"
          >
            <Undo2 className="w-3 h-3 shrink-0" /> Undo
          </button>

          <button
            type="button"
            disabled={currentPageAnnots.length === 0}
            onClick={() => commitPageAnnots(() => [])}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-300/60 dark:border-rose-700/60 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[11px] font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            title="Clear temporary marks on current page"
          >
            <Trash2 className="w-3 h-3 shrink-0" /> Clear P{drivePage}
          </button>

          <button
            type="button"
            onClick={() => setAnnotsVisible((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            title={annotsVisible ? 'Hide temporary overlay' : 'Show temporary overlay'}
          >
            {annotsVisible ? <Eye className="w-3 h-3 shrink-0" /> : <EyeOff className="w-3 h-3 shrink-0" />}
            <span>{annotsVisible ? 'Visible' : 'Hidden'}</span>
          </button>
        </div>
      )}

      {/* Smart Omni-Bar: Accepts any Website URL or Web Search Query */}
      {showAddressBar && (
        <form
          onSubmit={handleNavigateSubmit}
          className="px-2 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex items-center gap-1.5 shrink-0"
        >
          <select
            aria-label="Search engine"
            data-testid={`browser-engine-select-${tab.id}`}
            value={searchEngine}
            onChange={(e) => handleChangeSearchEngine(e.target.value as BrowserSearchEngineId)}
            className="px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold text-[var(--theme-text-secondary)] focus:outline-none focus:border-[var(--theme-accent)] shrink-0 cursor-pointer"
          >
            {BROWSER_SEARCH_ENGINES.map((eng) => (
              <option key={eng.id} value={eng.id}>
                {eng.shortLabel}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-0 flex items-center">
            {safeUrl?.startsWith('https://') ? (
              <Lock className="w-3 h-3 text-emerald-500 absolute left-2.5 pointer-events-none" />
            ) : (
              <Search className="w-3 h-3 text-[var(--theme-text-muted)] absolute left-2.5 pointer-events-none" />
            )}
            <input
              type="text"
              aria-label="Browser address or search bar"
              data-testid={`web-address-input-${tab.id}`}
              value={addressDraft}
              onChange={(e) => setAddressDraft(e.target.value)}
              placeholder="Search the web or enter URL (e.g. wikipedia.org, ncert.nic.in)..."
              className="w-full pl-7 pr-7 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-mono text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-accent)]"
            />
            {addressDraft && (
              <button
                type="button"
                aria-label="Clear address bar"
                onClick={() => setAddressDraft('')}
                className="absolute right-1.5 p-0.5 text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="submit"
            data-testid={`web-address-go-${tab.id}`}
            className="px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer shrink-0"
          >
            Go
          </button>
        </form>
      )}

      {/* Native Android Find-in-Page Strip */}
      {findOpen && isNativeAndroidBrowser && !isHomeView && (
        <div className="px-2 py-1 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-1.5 shrink-0">
          <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
          <input
            type="text"
            aria-label="Find text on webpage"
            value={findQuery}
            onChange={(e) => {
              const q = e.target.value;
              setFindQuery(q);
              nativeBrowserFindInPage(tab.id, q);
            }}
            placeholder="Find on page..."
            className="flex-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
          />
          <button
            type="button"
            aria-label="Previous match"
            onClick={() => nativeBrowserFindNext(tab.id, false)}
            className="p-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] cursor-pointer"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Next match"
            onClick={() => nativeBrowserFindNext(tab.id, true)}
            className="p-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] cursor-pointer"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Close find bar"
            onClick={() => {
              setFindOpen(false);
              setFindQuery('');
              nativeBrowserFindInPage(tab.id, '');
            }}
            className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Google Account OAuth helper banner (Google blocks embedded WebView OAuth by policy) */}
      {isNativeAndroidBrowser && safeUrl && isGoogleAuthUrl(safeUrl) && (
        <div className="px-3 py-1.5 border-b border-amber-400/40 bg-amber-500/10 flex items-center justify-between gap-2 text-[11px] shrink-0">
          <span className="text-amber-800 dark:text-amber-200 font-medium truncate">
            Google blocks account sign-in inside embedded views. Open in Chrome if sign-in fails.
          </span>
          <button
            type="button"
            onClick={() => void openInExternalAndroidBrowser(safeUrl)}
            className="px-2.5 py-1 rounded-md bg-amber-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Open in Chrome
          </button>
        </div>
      )}

      {/* Upgraded 5-Voice Studio Narrator for Fallback/Interactive Drive & Web Pages */}
      {webTtsOpen && (
        <NoteTtsControlBar
          noteId={tab.id}
          noteTitle={tab.title || driveInfo.displayLabel}
          contentHtml=""
          editorEl={null}
          plainTextPages={(() => {
            const raw =
              excerptDraft.trim() ||
              companionNoteDraft.trim() ||
              matchedResource?.extractedText ||
              `${tab.title || driveInfo.displayLabel}. Paste or select text inside Move to Note drawer to narrate specific excerpts.`;
            const chunks = raw
              .split(/\n{3,}|---+/)
              .map((s) => s.trim())
              .filter(Boolean);
            return chunks.length > 0 ? chunks : [raw];
          })()}
          activePage={drivePage}
          selectionText={selectedSlice || undefined}
          sourceKindLabel={driveInfo.isDrive ? 'Drive' : 'Web'}
          onClose={() => setWebTtsOpen(false)}
        />
      )}

      {/* Real-time top load progress bar */}
      {(iframeLoading || nativeState.loading || proxyState?.status === 'loading') && !showFallback && !isHomeView && (
        <div className="h-0.5 w-full bg-[var(--theme-border)] overflow-hidden shrink-0">
          <div
            style={{
              width: `${
                isNativeAndroidBrowser && nativeState.progress > 0
                  ? Math.max(12, Math.min(100, nativeState.progress))
                  : 42
              }%`,
            }}
            className="h-full bg-[var(--theme-accent)] transition-all duration-300"
          />
        </div>
      )}

      {/* Main Content Stage: Flex Split between Viewer Slot and Optional Non-Overlapping Side Drawers */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Persistent Slot Container + Transparent Gesture Overlay */}
        <div className="flex-1 min-w-0 min-h-0 relative flex flex-col">
          {isHomeView ? (
            <CanvasBrowserHome
              tabId={tab.id}
              searchEngine={searchEngine}
              onChangeSearchEngine={handleChangeSearchEngine}
              bookmarks={browserBookmarks}
              onNavigateInput={navigateBrowserInput}
              onRemoveBookmark={handleRemoveBrowserBookmarkByUrl}
              isNativeAndroidBrowser={isNativeAndroidBrowser}
            />
          ) : showFallback ? (
            <div
              data-testid={`web-fallback-${tab.id}`}
              className="flex-1 overflow-y-auto p-6 flex items-center justify-center bg-[var(--theme-bg-surface)]"
            >
              <div className="w-full max-w-lg rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] p-6 space-y-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                    {parsed?.kind === 'drive' ? (
                      <HardDrive className="w-5 h-5 text-sky-500" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-amber-500" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="font-display font-bold text-sm text-[var(--theme-text-primary)]">
                      {iframeError
                        ? 'Inline Preview Blocked by Host'
                        : isBlockedHost
                          ? 'External Session Recommended'
                          : !safeUrl
                            ? 'Enter a Study URL Above'
                            : 'Companion Study Session'}
                    </h3>
                    <p className="text-xs text-[var(--theme-text-muted)] leading-relaxed">
                      {safeUrl
                        ? `${parsed?.displayHost || 'This site'} restricts embedded web frames in desktop browsers (X-Frame-Options / CSP). Open it externally here — or open it directly inside the BELIVER Android APK where native browsing works without frame limits.`
                        : 'Enter any search query, Wikipedia, arXiv, Google Drive, or website URL in the address bar above.'}
                    </p>
                    {safeUrl && (
                      <div className="text-[11px] font-mono text-[var(--theme-text-muted)] truncate pt-0.5">
                        {safeUrl}
                      </div>
                    )}
                  </div>
                </div>

                {safeUrl && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openInCanvas({
                          kind: 'web',
                          entityId: `browser-ext-session-${Date.now()}`,
                          title: tab.title || 'Web Page',
                          url: safeUrl,
                          subjectId: tab.subjectId,
                          topicId: tab.topicId,
                          targetPane: 'split',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open in BELIVER Browser
                    </button>
                    {!matchedResource && (
                      <button
                        type="button"
                        onClick={handleSaveToLibrary}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold cursor-pointer"
                      >
                        <BookmarkCheck className="w-3.5 h-3.5 text-emerald-500" /> Save Link
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setForceEmbed(true);
                        setSessionMode('auto');
                        setIframeError(false);
                        setIframeLoading(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium text-[var(--theme-text-secondary)] cursor-pointer"
                    >
                      Try Inline Frame Anyway
                    </button>
                  </div>
                )}

                {safeUrl && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!companionNoteDraft.trim()) return;
                      moveTextDirectlyToNote(companionNoteDraft);
                      setCompanionNoteDraft('');
                    }}
                    className="pt-3 border-t border-[var(--theme-border)] space-y-2"
                  >
                    <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                      Move Text to Active Study Note
                    </label>
                    <div className="flex items-start gap-2">
                      <textarea
                        rows={2}
                        value={companionNoteDraft}
                        onChange={(e) => setCompanionNoteDraft(e.target.value)}
                        placeholder="Paste or type section notes to move directly into your active Study Note..."
                        className="flex-1 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs resize-none focus:outline-none focus:border-[var(--theme-accent)]"
                      />
                      <button
                        type="submit"
                        disabled={!companionNoteDraft.trim()}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" /> Move
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          ) : (
            <div
              ref={slotRef}
              data-testid={`web-drive-slot-${tab.id}`}
              data-disable-browser-zoom="true"
              onPointerDown={handleGesturePointerDown}
              onPointerMove={handleGesturePointerMove}
              onPointerUp={handleGesturePointerUpOrCancel}
              onPointerCancel={handleGesturePointerUpOrCancel}
              style={{ touchAction: effectiveInteractiveFrame ? 'pan-x pan-y' : 'none' }}
              className="flex-1 w-full h-full relative bg-[var(--theme-bg-surface)] select-none overflow-hidden"
            >
              {/* Temporary Session-Based PDF Annotation Layer (positioned above Drive viewport slot) */}
              <div
                ref={annotOverlayRef}
                data-testid={`drive-annot-layer-${tab.id}`}
                onPointerDown={handleAnnotPointerDown}
                onPointerMove={handleAnnotPointerMove}
                onPointerUp={handleAnnotPointerUp}
                style={{
                  zIndex: Math.max(25, slotZIndex + 6),
                  touchAction: isDrawingTool ? 'none' : undefined,
                }}
                className={`absolute inset-0 ${
                  isDrawingTool ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'
                }`}
              >
                {annotsVisible && (
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full pointer-events-none">
                    {currentPageAnnots.map((ann) => {
                      if (ann.kind === 'ink' && ann.pointsPct && ann.pointsPct.length > 1) {
                        const d = ann.pointsPct.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                        return (
                          <path
                            key={ann.id}
                            d={d}
                            fill="none"
                            stroke={ann.color}
                            strokeWidth={0.75}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.9}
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
                            strokeWidth={0.85}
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
                            strokeWidth={0.5}
                          />
                        );
                      }
                      if (ann.kind === 'sticky') return null;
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
                    {dragAnnotBox && (
                      <rect
                        x={Math.min(dragAnnotBox.x1, dragAnnotBox.x2)}
                        y={Math.min(dragAnnotBox.y1, dragAnnotBox.y2)}
                        width={Math.abs(dragAnnotBox.x2 - dragAnnotBox.x1)}
                        height={Math.abs(dragAnnotBox.y2 - dragAnnotBox.y1)}
                        fill={driveAnnotColor}
                        fillOpacity={0.28}
                        stroke="#0f172a"
                        strokeWidth={0.35}
                        strokeDasharray="1 1"
                      />
                    )}
                    {inkAnnotDraft && inkAnnotDraft.length > 1 && (
                      <path
                        d={inkAnnotDraft.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
                        fill="none"
                        stroke={driveAnnotColor}
                        strokeWidth={0.75}
                        strokeLinecap="round"
                      />
                    )}
                  </svg>
                )}

                {annotsVisible &&
                  currentPageAnnots
                    .filter((a) => a.kind === 'sticky')
                    .map((ann) => (
                      <button
                        key={ann.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingSticky(ann);
                          setStickyTextDraft(ann.noteText || '');
                        }}
                        style={{
                          left: `${ann.xPct}%`,
                          top: `${ann.yPct}%`,
                          backgroundColor: ann.color,
                        }}
                        title={ann.noteText || 'Edit temporary note'}
                        className="pointer-events-auto absolute -translate-y-1/2 w-5 h-5 rounded-md border border-slate-900/40 shadow-sm flex items-center justify-center text-slate-900 cursor-pointer hover:scale-110 transition-transform"
                      >
                        <StickyNote className="w-3 h-3" />
                      </button>
                    ))}
              </div>

              {/* Sticky Note Popover Editor */}
              {editingSticky && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{ zIndex: Math.max(35, slotZIndex + 10) }}
                  className="absolute right-3 bottom-3 w-64 max-w-[calc(100%-1.5rem)] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-2xl p-2.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[11px] text-amber-600 dark:text-amber-400">
                      Session Sticky Note (P{editingSticky.page})
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingSticky(null)}
                      className="p-0.5 text-[var(--theme-text-muted)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={stickyTextDraft}
                    onChange={(e) => setStickyTextDraft(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs resize-none focus:outline-none focus:border-indigo-500"
                    placeholder="Write temporary note..."
                  />
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        commitPageAnnots((prev) => prev.filter((a) => a.id !== editingSticky.id));
                        setEditingSticky(null);
                      }}
                      className="px-2 py-1 rounded-md text-rose-500 hover:bg-rose-500/10 text-[11px] font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        commitPageAnnots((prev) =>
                          prev.map((a) =>
                            a.id === editingSticky.id ? { ...a, noteText: stickyTextDraft } : a
                          )
                        );
                        setEditingSticky(null);
                      }}
                      className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              )}

              {swipeHint && (
                <div
                  style={{
                    zIndex: Math.max(32, slotZIndex + 8),
                    opacity: Math.max(0.45, swipeHint.progress),
                  }}
                  className={`pointer-events-none absolute top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-xl bg-slate-900/90 text-white text-xs font-bold shadow-xl border border-white/15 ${
                    swipeHint.dir === 'prev' ? 'left-4' : 'right-4'
                  }`}
                >
                  {swipeHint.dir === 'prev'
                    ? `← Page ${Math.max(1, drivePage - 1)}`
                    : `Page ${drivePage + 1} →`}
                </div>
              )}

              {flipFlash && !swipeHint && (
                <div
                  style={{ zIndex: Math.max(32, slotZIndex + 8) }}
                  className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-900/85 text-white text-[11px] font-mono font-bold shadow-lg border border-white/15"
                >
                  {flipFlash.dir === 'prev' ? `← Page ${flipFlash.page}` : `Page ${flipFlash.page} →`}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Flex-Sibling Drive Select & Move-to-Note Excerpt Drawer (never occluded by fixed iframe) */}
        {excerptDrawerOpen && (
          <aside className="w-72 max-w-[46%] border-l border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] p-3 flex flex-col gap-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Select &amp; Move to Note
              </span>
              <button
                type="button"
                aria-label="Close excerpt drawer"
                onClick={() => setExcerptDrawerOpen(false)}
                className="p-0.5 text-[var(--theme-text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-[var(--theme-text-muted)] leading-relaxed">
              Copy or paste Drive notes below, select any part of the text, and move just that selection directly into your open Note.
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer"
              >
                <ClipboardPaste className="w-3 h-3 text-indigo-500" /> Paste Clipboard
              </button>
              {excerptDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setExcerptDraft('');
                    setSelectedSlice('');
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              ref={excerptTextareaRef}
              value={excerptDraft}
              onChange={(e) => {
                setExcerptDraft(e.target.value);
                syncTextareaSelection();
              }}
              onSelect={syncTextareaSelection}
              onKeyUp={syncTextareaSelection}
              onMouseUp={syncTextareaSelection}
              placeholder="Paste Drive text here, then highlight the lines you want to move..."
              className="flex-1 min-h-[140px] w-full px-2.5 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs leading-relaxed resize-none focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              disabled={!excerptDraft.trim()}
              onClick={() => {
                const payload = selectedSlice.trim() || excerptDraft.trim();
                moveTextDirectlyToNote(payload);
                if (selectedSlice.trim()) {
                  setSelectedSlice('');
                } else {
                  setExcerptDraft('');
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
            >
              <ArrowRightToLine className="w-3.5 h-3.5" />
              {selectedSlice.trim() ? 'Move Selected Part to Note' : 'Move All to Note'}
            </button>
          </aside>
        )}

        {/* Flex-Sibling Linked Materials Drawer */}
        {relatedOpen && relatedItems.length > 0 && (
          <aside className="w-64 max-w-[44%] border-l border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] p-2.5 space-y-1.5 overflow-y-auto shrink-0">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                Connected Study Items
              </span>
              <button
                type="button"
                aria-label="Close connected items"
                onClick={() => setRelatedOpen(false)}
                className="p-0.5 text-[var(--theme-text-muted)] cursor-pointer"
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
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--theme-bg-surface)] flex items-center justify-between gap-2 text-left text-xs cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 truncate font-medium">
                  <FileText className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
                  <span className="truncate">{rel.title}</span>
                </span>
                <span className="text-[10px] font-mono text-[var(--theme-text-muted)] shrink-0">{rel.subtitle}</span>
              </button>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}

export function CanvasDrivePane({
  tab,
  slotZIndex,
  slotOpacity,
  disablePortalSlot,
  onFocusInStage,
}: {
  tab: CanvasTab;
  slotZIndex?: number;
  slotOpacity?: number;
  disablePortalSlot?: boolean;
  onFocusInStage?: () => void;
}) {
  return (
    <CanvasDriveViewer
      tab={tab}
      slotZIndex={slotZIndex}
      slotOpacity={slotOpacity}
      disablePortalSlot={disablePortalSlot}
      onFocusInStage={onFocusInStage}
    />
  );
}

export function CanvasWebPane({
  tab,
  slotZIndex,
  slotOpacity,
  disablePortalSlot,
  onFocusInStage,
}: {
  tab: CanvasTab;
  slotZIndex?: number;
  slotOpacity?: number;
  disablePortalSlot?: boolean;
  onFocusInStage?: () => void;
}) {
  // Explicit BELIVER Browser windows (entityId starting with "browser-") ALWAYS stay in CanvasDedicatedBrowserPane,
  // keeping Browser YouTube & Browser Drive cleanly separate from the dedicated Canvas Drive Viewer & YouTube Player.
  const isExplicitBrowser = Boolean(tab.entityId && tab.entityId.startsWith('browser-'));
  const isExplicitDrive = Boolean(tab.entityId && tab.entityId.startsWith('drive-'));
  const isDriveUrl = !isExplicitBrowser && Boolean(tab.url && classifyDriveUrl(tab.url).isDrive);
  if (isExplicitDrive || isDriveUrl) {
    return (
      <CanvasDriveViewer
        tab={tab}
        slotZIndex={slotZIndex}
        slotOpacity={slotOpacity}
        disablePortalSlot={disablePortalSlot}
        onFocusInStage={onFocusInStage}
      />
    );
  }
  return (
    <CanvasDedicatedBrowserPane
      tab={tab}
      slotZIndex={slotZIndex}
      slotOpacity={slotOpacity}
      disablePortalSlot={disablePortalSlot}
      onFocusInStage={onFocusInStage}
    />
  );
}
