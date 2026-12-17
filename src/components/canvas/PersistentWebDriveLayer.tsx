import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStudy } from '../../context/StudyContext';
import type { CanvasTab } from '../../types/study';
import { sanitizeExternalUrl, parseStudyUrl } from '../../lib/urlHelpers';
import {
  clearBrowserPaneTabs,
  computeNativeWebViewOccluders,
  computeNativeWebViewRect,
  evaluateInnerBrowserTabsLifecycle,
  getInnerBrowserActivitySnapshot,
  isBrowserHomeUrl,
  makeNativeBrowserTabPrefix,
  readBrowserPaneTabs,
  subscribeInnerBrowserActivity,
  type NativeWebViewOccluderCandidate,
  type NativeWebViewOccluderRect,
} from '../../lib/canvasBrowserEngine';
import { computeDriveContentGeometry, DRIVE_MAX_ZOOM } from '../../lib/driveViewerEngine';
import { pruneDriveSessionMarkupToTabs } from '../../lib/driveSessionMarkupRegistry';
import { consumeInnerTabTransferredFlag } from '../../lib/canvasBrowserWindowBus';
import {
  isNativeBrowserAvailable,
  nativeBrowserCloseByPrefix,
  nativeBrowserCloseTab,
  nativeBrowserHideAll,
  nativeBrowserHideTab,
  nativeBrowserTrimMemory,
  subscribeNativeBrowserResumed,
  syncNativeBrowserSlot,
} from '../../lib/canvasBrowserBridge';
import {
  resolveGlobalNativeWebViewHideState,
  resolveNativeTabCleanupKeys,
  resolveSlotNativeWebViewAction,
} from '../../lib/nativeWebViewLifecycle';
import {
  evaluateWindowLifecyclePlan,
  getWindowActivitySnapshot,
  pruneWindowActivityRegistry,
  recordWindowTabsActive,
  subscribeWindowActivity,
  type WindowLifecycleTier,
} from '../../lib/windowLifecycleEngine';
import {
  getDeviceMemorySnapshot,
  subscribeDeviceMemoryTelemetry,
  type DeviceMemorySnapshot,
} from '../../lib/deviceMemoryTelemetry';
import {
  getRegisteredWebDriveSlot,
  hasActiveNativeWebViewOverlayLock,
  registerWebDriveController,
  subscribeNativeWebViewOverlayLocks,
  subscribeWebDriveSlots,
  type WebDriveSlotRegistration,
} from './webDriveSessionRegistry';

function collectLiveNativeOccluders(
  slotRect: { x: number; y: number; width: number; height: number },
  slotZIndex: number
): NativeWebViewOccluderRect[] {
  if (typeof document === 'undefined') return [];
  const candidates: NativeWebViewOccluderCandidate[] = [];

  const pushEl = (el: Element, zIndex: number, radius: number) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    candidates.push({
      rect: { x: r.left, y: r.top, width: r.width, height: r.height },
      zIndex,
      radius,
    });
  };

  // All visible floating windows with a higher zIndex than this browser slot
  const floatingNodes = document.querySelectorAll('[data-testid^="floating-window-"]');
  for (let i = 0; i < floatingNodes.length; i += 1) {
    const node = floatingNodes[i];
    const zAttr = Number(node.getAttribute('data-floating-z'));
    const zVal = Number.isFinite(zAttr) && zAttr > 0 ? zAttr : 40;
    pushEl(node, zVal, 16);
  }

  // Bottom Dock tucked upper-arrow grab button & expanded tray (always above split & floating windows)
  const dockGrab = document.querySelector('[data-testid="canvas-bottom-dock-grab"]');
  if (dockGrab) pushEl(dockGrab, 180, 14);
  const dockTray = document.querySelector('[data-testid="canvas-bottom-dock-tray"]');
  if (dockTray) pushEl(dockTray, 180, 16);

  // Floating edge rail, top split drop dock, floating Launchpad, and aero snap overlays
  const launchpadFloat = document.querySelector('[data-testid="launchpad-float-window"]');
  if (launchpadFloat) pushEl(launchpadFloat, 175, 16);
  const edgeRail = document.querySelector('[data-testid="floating-edge-sidebar"]');
  if (edgeRail) pushEl(edgeRail, 175, 14);
  const splitDockBar = document.querySelector('[data-testid="floating-split-dock-bar"]');
  if (splitDockBar) pushEl(splitDockBar, 175, 16);
  const aeroSnaps = document.querySelectorAll(
    '[data-testid^="floating-aero-snap-"], [data-testid^="floating-edge-dock-preview-"]'
  );
  for (let i = 0; i < aeroSnaps.length; i += 1) {
    pushEl(aeroSnaps[i], 190, 16);
  }
  const hapticBanner = document.querySelector('[data-testid="floating-edge-haptic-banner"]');
  if (hapticBanner) pushEl(hapticBanner, 193, 999);

  return computeNativeWebViewOccluders(slotRect, slotZIndex, candidates);
}

function serializeOccluders(list: NativeWebViewOccluderRect[]): string {
  if (list.length === 0) return '';
  return list.map((o) => `${o.x},${o.y},${o.width},${o.height},${o.radius}`).join(';');
}

function SinglePersistentWebDriveHost({
  tab,
  lifecycleTier,
  occludedByModal,
  aiDrawerOpen,
  appBackgrounded,
  nativeOverlayLocked,
  layoutTransformActive,
  nativeResumeTick,
}: {
  tab: CanvasTab;
  lifecycleTier: WindowLifecycleTier;
  occludedByModal: boolean;
  aiDrawerOpen: boolean;
  appBackgrounded: boolean;
  nativeOverlayLocked: boolean;
  layoutTransformActive: boolean;
  nativeResumeTick: number;
}) {
  const { canvasWorkspace } = useStudy();
  const [slotReg, setSlotReg] = useState<WebDriveSlotRegistration | null>(() =>
    getRegisteredWebDriveSlot(tab.id)
  );
  const [slotRect, setSlotRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    zIndex: number;
    opacity: number;
    clipPath?: string;
    isFloatingSlot: boolean;
    stageLeft?: number;
    stageTop?: number;
    stageRight?: number;
    stageBottom?: number;
    occluders: NativeWebViewOccluderRect[];
    occluderSig: string;
  } | null>(null);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const stageTransformRef = useRef<HTMLDivElement | null>(null);
  const restoredForKeyRef = useRef<string>('');
  const wasVisibleRef = useRef<boolean>(false);
  const activeNativeKeyRef = useRef<string | null>(null);
  const lastNativeSyncSigRef = useRef<string>('');
  const prevForceHiddenRef = useRef<boolean>(false);
  const prevResumeTickRef = useRef<number>(nativeResumeTick);
  const savedView = canvasWorkspace.tabViewStates?.[tab.id];

  const fallbackEmbedSrc = useMemo(() => {
    if (isBrowserHomeUrl(tab.url)) return '';
    const safe = tab.url ? sanitizeExternalUrl(tab.url) : null;
    if (!safe) return '';
    return parseStudyUrl(safe)?.embedUrl || safe;
  }, [tab.url]);

  // Note: use nullish coalescing so an explicit empty embedSrc (e.g. Browser Home tab) hides cleanly
  const effectiveEmbedSrc = slotReg ? slotReg.embedSrc : fallbackEmbedSrc;
  const effectiveTitle = slotReg?.title || tab.title || 'Web Browser';
  const effectiveZoom = Math.max(0.4, Math.min(DRIVE_MAX_ZOOM, slotReg?.zoom ?? savedView?.docZoom ?? 1));
  const reloadNonce = slotReg?.reloadNonce ?? 0;
  const showFallback = Boolean(slotReg?.showFallback) || !effectiveEmbedSrc;
  const interactive = slotReg?.interactive ?? true;
  const useNativeWebView = Boolean(slotReg?.useNativeWebView) && isNativeBrowserAvailable();
  const effectiveNativeKey = slotReg?.nativeTabKey || tab.id;

  // Register scroll controller for external page-step / pan restore commands
  useEffect(() => {
    registerWebDriveController(tab.id, {
      getScrollContainer: () => scrollWrapRef.current,
      stepScrollPage: (direction) => {
        const el = scrollWrapRef.current;
        if (!el) return;
        const stepH = Math.max(220, Math.round(el.clientHeight * 0.88));
        const delta = direction === 'next' ? stepH : -stepH;
        el.scrollBy({ top: delta, behavior: 'smooth' });
      },
      setScrollPosition: (left, top) => {
        const el = scrollWrapRef.current;
        if (!el) return;
        el.scrollLeft = Math.max(0, left);
        el.scrollTop = Math.max(0, top);
      },
      setLiveTransform: (transform) => {
        const el = stageTransformRef.current;
        if (!el) return;
        if (!transform) {
          el.style.transform = '';
          el.style.willChange = '';
          return;
        }
        el.style.willChange = 'transform';
        el.style.transformOrigin = '0 0';
        el.style.transform = `translate3d(${transform.tx.toFixed(2)}px, ${transform.ty.toFixed(2)}px, 0) scale(${transform.relScale.toFixed(4)})`;
      },
    });
    return () => {
      registerWebDriveController(tab.id, null);
    };
  }, [tab.id]);

  // Block Chrome browser two-finger pinch zoom & trackpad Ctrl+wheel zoom on Drive host
  useEffect(() => {
    const hostEl = hostRef.current;
    if (!hostEl) return;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const blockGesture = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };

    hostEl.addEventListener('wheel', onWheel, { passive: false });
    hostEl.addEventListener('touchmove', onTouchMove, { passive: false });
    hostEl.addEventListener('gesturestart', blockGesture, { passive: false });
    hostEl.addEventListener('gesturechange', blockGesture, { passive: false });
    hostEl.addEventListener('gestureend', blockGesture, { passive: false });
    return () => {
      hostEl.removeEventListener('wheel', onWheel);
      hostEl.removeEventListener('touchmove', onTouchMove);
      hostEl.removeEventListener('gesturestart', blockGesture);
      hostEl.removeEventListener('gesturechange', blockGesture);
      hostEl.removeEventListener('gestureend', blockGesture);
    };
  }, []);

  // Measure visible slot DOM rect ONLY for foreground windows (warm-cached tabs stay frozen with ZERO polling!)
  useEffect(() => {
    if (occludedByModal || lifecycleTier !== 'foreground') {
      setSlotRect(null);
      return;
    }

    let rafId: number | null = null;
    let transformLoopRafId: number | null = null;
    let resizeObs: ResizeObserver | null = null;
    const isNative = isNativeBrowserAvailable();

    const measure = () => {
      if (occludedByModal || lifecycleTier !== 'foreground') {
        setSlotRect(null);
        return;
      }
      const reg = getRegisteredWebDriveSlot(tab.id);
      setSlotReg(reg);
      if (!reg || reg.showFallback || !reg.embedSrc || !reg.el.isConnected) {
        setSlotRect(null);
        return;
      }
      const r = reg.el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) {
        setSlotRect(null);
        return;
      }
      const isFloatingSlot = Boolean(reg.el.closest('[data-testid^="floating-window-"]'));
      const stageEl = reg.el.closest('[data-canvas-stage]');
      let clipPath: string | undefined;
      let stageLeft: number | undefined;
      let stageTop: number | undefined;
      let stageRight: number | undefined;
      let stageBottom: number | undefined;
      if (stageEl) {
        const sr = stageEl.getBoundingClientRect();
        stageLeft = Math.round(sr.left);
        stageTop = Math.round(sr.top);
        stageRight = Math.round(sr.right);
        stageBottom = Math.round(sr.bottom);
        if (r.right <= sr.left || r.left >= sr.right || r.bottom <= sr.top || r.top >= sr.bottom) {
          setSlotRect(null);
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
      const op = typeof reg.opacity === 'number' && Number.isFinite(reg.opacity) ? reg.opacity : 1;

      const occluders =
        isNative && reg.useNativeWebView
          ? collectLiveNativeOccluders({ x: l, y: t, width: w, height: h }, reg.zIndex)
          : [];
      const occluderSig = serializeOccluders(occluders);

      setSlotRect((prev) => {
        if (
          prev &&
          prev.left === l &&
          prev.top === t &&
          prev.width === w &&
          prev.height === h &&
          prev.zIndex === reg.zIndex &&
          prev.opacity === op &&
          prev.clipPath === clipPath &&
          prev.isFloatingSlot === isFloatingSlot &&
          prev.stageLeft === stageLeft &&
          prev.stageTop === stageTop &&
          prev.stageRight === stageRight &&
          prev.stageBottom === stageBottom &&
          prev.occluderSig === occluderSig
        ) {
          return prev;
        }
        return {
          left: l,
          top: t,
          width: w,
          height: h,
          zIndex: reg.zIndex,
          opacity: op,
          clipPath,
          isFloatingSlot,
          stageLeft,
          stageTop,
          stageRight,
          stageBottom,
          occluders,
          occluderSig,
        };
      });
    };

    const syncObserver = () => {
      if (resizeObs) {
        resizeObs.disconnect();
        resizeObs = null;
      }
      const reg = getRegisteredWebDriveSlot(tab.id);
      setSlotReg(reg);
      if (reg?.el && typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(measure);
        resizeObs.observe(reg.el);
        const stageEl = reg.el.closest('[data-canvas-stage]');
        if (stageEl) resizeObs.observe(stageEl);
      }
      measure();
    };

    syncObserver();
    const unsubSlots = subscribeWebDriveSlots(syncObserver);

    const onScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('orientationchange', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });

    // During live window drag/resize or split-divider drag on web, track slot rect at 60fps so the iframe never lags or escapes its frame
    if (layoutTransformActive && !isNative) {
      const pump = () => {
        measure();
        transformLoopRafId = requestAnimationFrame(pump);
      };
      transformLoopRafId = requestAnimationFrame(pump);
    }

    // Low-power fallback layout & occluder sync ONLY for active foreground tabs
    // (ResizeObserver + scroll/resize + slot bus events handle immediate updates at 0% idle CPU)
    const tickMs = isNative ? 2200 : 2500;
    const tickGeom = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (!getRegisteredWebDriveSlot(tab.id)) {
        setSlotRect(null);
        return;
      }
      measure();
    }, tickMs);

    return () => {
      unsubSlots();
      resizeObs?.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (transformLoopRafId !== null) cancelAnimationFrame(transformLoopRafId);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('orientationchange', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.clearInterval(tickGeom);
    };
  }, [tab.id, lifecycleTier, occludedByModal, layoutTransformActive]);

  const isVisible = Boolean(slotRect) && !showFallback && Boolean(effectiveEmbedSrc);

  // Zero-leak synchronization of native Android Chromium WebView bounds & geometric cutouts
  useEffect(() => {
    if (!isNativeBrowserAvailable()) return;

    const currentlyForceHidden =
      occludedByModal ||
      aiDrawerOpen ||
      nativeOverlayLocked ||
      layoutTransformActive ||
      appBackgrounded;

    // Reset cached sync signature when returning from global hide or Android onResume
    // so identical viewport coordinates still re-apply visibility to native views.
    if (
      (prevForceHiddenRef.current && !currentlyForceHidden) ||
      prevResumeTickRef.current !== nativeResumeTick
    ) {
      lastNativeSyncSigRef.current = '';
    }
    prevForceHiddenRef.current = currentlyForceHidden;
    prevResumeTickRef.current = nativeResumeTick;

    const clipped = slotRect
      ? computeNativeWebViewRect({
          slotLeft: slotRect.left,
          slotTop: slotRect.top,
          slotWidth: slotRect.width,
          slotHeight: slotRect.height,
          stageLeft: slotRect.stageLeft,
          stageTop: slotRect.stageTop,
          stageRight: slotRect.stageRight,
          stageBottom: slotRect.stageBottom,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        })
      : { x: 0, y: 0, width: 0, height: 0, visible: false };

    const textZoom = Math.round(effectiveZoom * 100);
    const desktopMode = Boolean(slotReg?.desktopMode);
    const cornerRadius = slotRect?.isFloatingSlot ? 14 : 0;
    const nextSyncSig = slotRect
      ? `${effectiveNativeKey}|${effectiveEmbedSrc}|${clipped.x},${clipped.y},${clipped.width},${clipped.height}|${window.innerWidth}x${window.innerHeight}|${slotRect.zIndex}|${textZoom}|${desktopMode ? 1 : 0}|${cornerRadius}|${slotRect.occluderSig}`
      : '';

    const decision = resolveSlotNativeWebViewAction({
      useNativeWebView,
      isVisible,
      hasSlotRect: Boolean(slotRect),
      occludedByModal,
      aiDrawerOpen,
      nativeOverlayLocked,
      layoutTransformActive,
      appBackgrounded,
      interactive,
      embedSrc: effectiveEmbedSrc,
      clippedVisible: clipped.visible,
      activeNativeKey: activeNativeKeyRef.current,
      targetNativeKey: effectiveNativeKey,
      lastSyncSig: lastNativeSyncSigRef.current,
      nextSyncSig,
    });

    if (decision.kind === 'hide') {
      for (const k of decision.keysToHide) {
        nativeBrowserHideTab(k);
      }
      if (tab.id && !decision.keysToHide.includes(tab.id)) {
        nativeBrowserHideTab(tab.id);
      }
      activeNativeKeyRef.current = null;
      lastNativeSyncSigRef.current = '';
      return;
    }

    if (decision.kind === 'skip' || !slotRect) {
      return;
    }

    if (decision.hidePreviousKey) {
      nativeBrowserHideTab(decision.hidePreviousKey);
    }

    activeNativeKeyRef.current = decision.syncKey;
    lastNativeSyncSigRef.current = decision.syncSig;

    syncNativeBrowserSlot({
      tabId: decision.syncKey,
      url: effectiveEmbedSrc,
      x: clipped.x,
      y: clipped.y,
      width: clipped.width,
      height: clipped.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      visible: true,
      zIndex: slotRect.zIndex,
      textZoom,
      desktopMode,
      cornerRadius,
      occluders: slotRect.occluders,
    });
  }, [
    useNativeWebView,
    tab.id,
    effectiveNativeKey,
    effectiveEmbedSrc,
    isVisible,
    slotRect,
    occludedByModal,
    aiDrawerOpen,
    nativeOverlayLocked,
    layoutTransformActive,
    appBackgrounded,
    interactive,
    effectiveZoom,
    slotReg?.desktopMode,
    nativeResumeTick,
  ]);

  // Release native Android Chromium WebView memory immediately when this host sleeps or closes,
  // while PRESERVING persisted inner tabs in localStorage so waking up resumes the exact last task!
  // (Genuine permanent tab closes clean up localStorage in the parent PersistentWebDriveLayer.)
  useEffect(() => {
    const isWebKind = tab.kind === 'web';
    return () => {
      if (isNativeBrowserAvailable()) {
        const persistedIds = isWebKind ? readBrowserPaneTabs(tab.id).tabs.map((inner) => inner.id) : [];
        const plan = resolveNativeTabCleanupKeys({
          tabId: tab.id,
          persistedInnerIds: persistedIds,
          activeNativeKey: activeNativeKeyRef.current,
          prefix: makeNativeBrowserTabPrefix(tab.id),
          isTransferred: consumeInnerTabTransferredFlag,
        });
        for (const key of plan.individualKeysToClose) {
          nativeBrowserCloseTab(key);
        }
        if (plan.closePrefix) {
          nativeBrowserCloseByPrefix(makeNativeBrowserTabPrefix(tab.id));
        }
      }
    };
  }, [tab.id, tab.kind]);

  // Restore scroll position on initial load AND whenever returning from hidden/off-screen state
  useEffect(() => {
    if (useNativeWebView || !isVisible || !scrollWrapRef.current) {
      wasVisibleRef.current = false;
      return;
    }
    const key = `${tab.id}:${effectiveNativeKey}:${effectiveEmbedSrc}`;
    const justBecameVisible = !wasVisibleRef.current;
    wasVisibleRef.current = true;
    if (restoredForKeyRef.current === key && !justBecameVisible) return;
    restoredForKeyRef.current = key;
    const targetLeft = slotReg?.initialScrollLeft ?? savedView?.docScrollX ?? 0;
    const targetTop = slotReg?.initialScrollTop ?? savedView?.docScrollY ?? 0;
    if (targetLeft > 0 || targetTop > 0) {
      window.requestAnimationFrame(() => {
        const el = scrollWrapRef.current;
        if (!el) return;
        if (el.scrollLeft === 0 && targetLeft > 0) el.scrollLeft = targetLeft;
        if (el.scrollTop === 0 && targetTop > 0) el.scrollTop = targetTop;
      });
    }
  }, [
    useNativeWebView,
    isVisible,
    tab.id,
    effectiveNativeKey,
    effectiveEmbedSrc,
    slotReg?.initialScrollLeft,
    slotReg?.initialScrollTop,
    savedView?.docScrollX,
    savedView?.docScrollY,
  ]);

  if (!effectiveEmbedSrc || useNativeWebView) return null;

  const viewportW = Math.max(1, Math.round(slotRect?.width || 800));
  const viewportH = Math.max(1, Math.round(slotRect?.height || 600));
  const zoomGeom = computeDriveContentGeometry(effectiveZoom, viewportW, viewportH);
  const isZoomedOut = zoomGeom.scale < 0.99;
  const isScaled = Math.abs(zoomGeom.scale - 1) > 0.005;

  return (
    <div
      ref={hostRef}
      data-testid={`persistent-web-drive-host-${tab.id}`}
      data-lifecycle-tier={lifecycleTier}
      data-disable-browser-zoom="true"
      data-drive-stage-scale={zoomGeom.scale.toFixed(2)}
      data-drive-stage-width={zoomGeom.contentWidth}
      data-drive-stage-height={zoomGeom.contentHeight}
      style={
        isVisible && slotRect
          ? {
              position: 'fixed',
              left: `${slotRect.left}px`,
              top: `${slotRect.top}px`,
              width: `${slotRect.width}px`,
              height: `${slotRect.height}px`,
              zIndex: slotRect.zIndex,
              clipPath: slotRect.clipPath,
              opacity: slotRect.opacity,
              borderBottomLeftRadius: slotRect.isFloatingSlot ? '14px' : undefined,
              borderBottomRightRadius: slotRect.isFloatingSlot ? '14px' : undefined,
              visibility: 'visible',
              pointerEvents: interactive && !layoutTransformActive ? 'auto' : 'none',
              touchAction: interactive && !layoutTransformActive ? 'pan-x pan-y' : 'none',
              contain: 'layout style paint',
            }
          : {
              position: 'fixed',
              left: '-9999px',
              top: '-9999px',
              width: '1px',
              height: '1px',
              zIndex: -1,
              opacity: 0,
              visibility: 'hidden',
              pointerEvents: 'none',
              contain: 'strict',
            }
      }
      className="overflow-hidden bg-[var(--theme-bg-surface)]"
    >
      <div
        ref={scrollWrapRef}
        onScroll={(e) => {
          if (!isVisible) return;
          slotReg?.onScrollPersist?.(e.currentTarget.scrollLeft, e.currentTarget.scrollTop);
        }}
        className={`w-full h-full overflow-auto relative transition-colors ${
          isZoomedOut ? 'bg-slate-900/12 dark:bg-black/40' : ''
        }`}
      >
        <div
          style={{
            width: `${Math.max(viewportW, zoomGeom.contentWidth)}px`,
            height: `${Math.max(viewportH, zoomGeom.contentHeight)}px`,
          }}
          className="relative"
        >
          <div
            ref={stageTransformRef}
            data-testid={`persistent-web-drive-stage-${tab.id}`}
            style={{
              position: 'absolute',
              left: `${zoomGeom.offsetX}px`,
              top: `${zoomGeom.offsetY}px`,
              width: `${zoomGeom.contentWidth}px`,
              height: `${zoomGeom.contentHeight}px`,
              overflow: 'hidden',
              transformOrigin: '0 0',
            }}
            className={isZoomedOut ? 'rounded-md shadow-lg ring-1 ring-black/15 dark:ring-white/15' : ''}
          >
            <iframe
              key={`${effectiveNativeKey}-${reloadNonce}-${effectiveEmbedSrc}`}
              src={effectiveEmbedSrc}
              title={effectiveTitle}
              allow="autoplay; fullscreen"
              allowFullScreen
              referrerPolicy="no-referrer-when-downgrade"
              onLoad={() => slotReg?.onLoad?.()}
              onError={() => slotReg?.onError?.()}
              style={{
                width: `${viewportW}px`,
                height: `${viewportH}px`,
                transform: isScaled ? `scale(${zoomGeom.scale})` : 'none',
                transformOrigin: 'top left',
                willChange: isScaled ? 'transform' : undefined,
                filter: slotReg?.filterCss || undefined,
              }}
              data-comfort-filter={slotReg?.filterCss ? 'active' : 'original'}
              className="border-0 block bg-white dark:bg-slate-950 transition-[filter] duration-150"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PersistentWebDriveLayer() {
  const {
    activeSection,
    canvasWorkspace,
    aiDrawerOpen,
    settingsModalOpen,
    backupModalOpen,
    geminiVaultOpen,
    pomodoroOverlayOpen,
    launchpadMode,
    windowNavigatorOpen,
    canvasOverlayOpen,
  } = useStudy();

  const [dividerDragActive, setDividerDragActive] = useState(false);
  const [windowTransformActive, setWindowTransformActive] = useState(false);
  const [externalOverlayOpen, setExternalOverlayOpen] = useState(false);
  const [nativeMenuOverlayLocked, setNativeMenuOverlayLocked] = useState<boolean>(() =>
    hasActiveNativeWebViewOverlayLock()
  );

  const [appBackgrounded, setAppBackgrounded] = useState<boolean>(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const [nativeResumeTick, setNativeResumeTick] = useState<number>(0);

  const layoutTransformActive = dividerDragActive || windowTransformActive;

  // Item #18: Do NOT hide live background Drive/Web panes when AI Assist opens so the blurred
  // AI Assist glass backdrop softly displays the real workspace content on Web; however, native
  // Android WebViews live in an Activity overlay above HTML so they MUST hide during AI Assist.
  const { occludedByModal: occluded, shouldHideAllNative } = resolveGlobalNativeWebViewHideState({
    activeSection,
    settingsModalOpen,
    backupModalOpen,
    geminiVaultOpen,
    pomodoroOverlayOpen,
    launchpadMode,
    windowNavigatorOpen,
    canvasOverlayOpen,
    externalOverlayOpen,
    aiDrawerOpen,
    nativeMenuOverlayLocked,
    layoutTransformActive,
    appBackgrounded,
  });

  useEffect(() => {
    const syncLocks = () => {
      const active = hasActiveNativeWebViewOverlayLock();
      setNativeMenuOverlayLocked(active);
      if (active && isNativeBrowserAvailable()) {
        nativeBrowserHideAll();
      }
    };
    syncLocks();
    return subscribeNativeWebViewOverlayLocks(syncLocks);
  }, []);

  useEffect(() => {
    const onDragState = (ev: Event) => {
      const ce = ev as CustomEvent<boolean>;
      setDividerDragActive(Boolean(ce.detail));
    };
    const onWindowTransform = (ev: Event) => {
      const ce = ev as CustomEvent<boolean>;
      setWindowTransformActive(Boolean(ce.detail));
    };
    const onOverlayChange = (ev: Event) => {
      const ce = ev as CustomEvent<boolean>;
      setExternalOverlayOpen(Boolean(ce.detail));
    };
    window.addEventListener('canvas:divider-drag', onDragState);
    window.addEventListener('canvas:window-transform', onWindowTransform);
    window.addEventListener('canvas:overlay-change', onOverlayChange);
    return () => {
      window.removeEventListener('canvas:divider-drag', onDragState);
      window.removeEventListener('canvas:window-transform', onWindowTransform);
      window.removeEventListener('canvas:overlay-change', onOverlayChange);
    };
  }, []);

  // Immediately hide all native Android WebViews whenever any BELIVER overlay/modal/drawer/menu/transform opens or section switches
  useEffect(() => {
    if (shouldHideAllNative && isNativeBrowserAvailable()) {
      nativeBrowserHideAll();
    }
  }, [shouldHideAllNative]);

  const [deviceMemory, setDeviceMemory] = useState<DeviceMemorySnapshot>(() =>
    getDeviceMemorySnapshot()
  );
  const [lifecycleClockMs, setLifecycleClockMs] = useState<number>(() => Date.now());
  const [activityVersion, setActivityVersion] = useState<number>(0);
  const [innerActivityVersion, setInnerActivityVersion] = useState<number>(0);
  const prevWebTabIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const syncTelemetry = () => {
      setDeviceMemory(getDeviceMemorySnapshot());
      setLifecycleClockMs(Date.now());
    };
    const unsubTelemetry = subscribeDeviceMemoryTelemetry(syncTelemetry);
    const unsubActivity = subscribeWindowActivity(() => {
      setActivityVersion((v) => v + 1);
    });
    const unsubInnerActivity = subscribeInnerBrowserActivity(() => {
      setInnerActivityVersion((v) => v + 1);
    });
    const unsubNativeResumed = subscribeNativeBrowserResumed(() => {
      setNativeResumeTick((v) => v + 1);
    });
    const onVisChange = () => {
      const hidden = document.visibilityState === 'hidden';
      setAppBackgrounded(hidden);
      setLifecycleClockMs(Date.now());
      if (hidden && isNativeBrowserAvailable()) {
        nativeBrowserHideAll();
      } else if (!hidden) {
        setNativeResumeTick((v) => v + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      unsubTelemetry();
      unsubActivity();
      unsubInnerActivity();
      unsubNativeResumed();
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  const webTabs = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind === 'web'),
    [canvasWorkspace.tabs]
  );

  // Permanently clear persisted inner-tab storage ONLY when a web tab is genuinely closed (removed from workspace.tabs)
  useEffect(() => {
    const currentIds = new Set(webTabs.map((t) => t.id));
    for (const prevId of prevWebTabIdsRef.current) {
      if (!currentIds.has(prevId)) {
        if (isNativeBrowserAvailable()) {
          nativeBrowserCloseByPrefix(makeNativeBrowserTabPrefix(prevId));
          nativeBrowserCloseTab(prevId);
        }
        clearBrowserPaneTabs(prevId);
      }
    }
    prevWebTabIdsRef.current = currentIds;
    pruneWindowActivityRegistry(new Set(canvasWorkspace.tabs.map((t) => t.id)));
  }, [webTabs, canvasWorkspace.tabs]);

  // Evaluate graceful RAM-adaptive 5-state lifecycle policy (with Cold-Start Lazy Boot)
  const lifecyclePlan = useMemo(
    () =>
      evaluateWindowLifecyclePlan({
        workspace: canvasWorkspace,
        inCanvasSection: activeSection === 'canvas',
        appBackgrounded,
        appBackgroundedSinceMs: deviceMemory.appBackgroundedSinceMs,
        isNativeAndroid: isNativeBrowserAvailable(),
        hardwareTier: deviceMemory.hardwareTier,
        pressureLevel: deviceMemory.pressureLevel,
        lastActiveAtMap: getWindowActivitySnapshot(),
        nowMs: lifecycleClockMs,
      }),
    [
      canvasWorkspace,
      activeSection,
      appBackgrounded,
      deviceMemory.appBackgroundedSinceMs,
      deviceMemory.hardwareTier,
      deviceMemory.pressureLevel,
      lifecycleClockMs,
      activityVersion,
    ]
  );

  // Refresh shared LRU active timestamps for currently foreground web tabs
  useEffect(() => {
    const fgIds = webTabs
      .filter((t) => lifecyclePlan.tierByTabId[t.id] === 'foreground')
      .map((t) => t.id);
    if (fgIds.length > 0) {
      recordWindowTabsActive(fgIds);
    }
  }, [webTabs, lifecyclePlan.tierByTabId]);

  // Automatically purge temporary per-page Drive markup for any Drive tab closed from Canvas Study
  useEffect(() => {
    const activeTabIds = new Set(canvasWorkspace.tabs.map((t) => t.id));
    pruneDriveSessionMarkupToTabs(activeTabIds);
  }, [canvasWorkspace.tabs]);

  // Sleep-sweep timer: ONLY runs when >=1 web tab is sitting in warm-cached with a finite sleep timeout
  const hasWarmWebTabs = useMemo(
    () => webTabs.some((t) => lifecyclePlan.tierByTabId[t.id] === 'warm-cached'),
    [webTabs, lifecyclePlan.tierByTabId]
  );

  useEffect(() => {
    if (!hasWarmWebTabs || lifecyclePlan.budget.warmSleepAfterMs <= 0) return;
    const sweepMs = Math.min(20_000, Math.max(8_000, Math.floor(lifecyclePlan.budget.warmSleepAfterMs / 6)));
    const timer = window.setInterval(() => {
      setLifecycleClockMs(Date.now());
    }, sweepMs);
    return () => window.clearInterval(timer);
  }, [hasWarmWebTabs, lifecyclePlan.budget.warmSleepAfterMs]);

  const mountedWebTabs = useMemo(() => {
    const allowed = new Set(lifecyclePlan.mountedWebTabIds);
    return webTabs.filter((t) => allowed.has(t.id));
  }, [webTabs, lifecyclePlan.mountedWebTabIds]);

  // Enforce RAM-adaptive native Android Chromium WebView pool budget across BOTH
  // outer browser windows AND their internal multi-tab sub-tabs (never leaking 12 WebViews per window!)
  const mountedNativeKeySig = useMemo(
    () =>
      `${lifecyclePlan.budget.maxNativeWebViews}|${lifecyclePlan.mountedWebTabIds.join(',')}|${lifecyclePlan.protectedTabIds.join(',')}|${innerActivityVersion}|${deviceMemory.pressureLevel}`,
    [
      lifecyclePlan.budget.maxNativeWebViews,
      lifecyclePlan.mountedWebTabIds,
      lifecyclePlan.protectedTabIds,
      innerActivityVersion,
      deviceMemory.pressureLevel,
    ]
  );

  useEffect(() => {
    if (!isNativeBrowserAvailable()) return;
    if (mountedWebTabs.length === 0) {
      nativeBrowserTrimMemory([], lifecyclePlan.budget.maxNativeWebViews, []);
      return;
    }
    const keepTokens: string[] = [];
    const protectedTokens: string[] = [];
    const protectedSet = new Set(lifecyclePlan.protectedTabIds);
    const innerActivity = getInnerBrowserActivitySnapshot();
    const now = Date.now();

    for (const t of mountedWebTabs) {
      const paneState = readBrowserPaneTabs(t.id, t.url, t.title);
      const innerPlan = evaluateInnerBrowserTabsLifecycle({
        tabs: paneState.tabs,
        activeTabId: paneState.activeTabId,
        lastActiveAtMap: innerActivity,
        hardwareTier: deviceMemory.hardwareTier,
        pressureLevel: deviceMemory.pressureLevel,
        nowMs: now,
        warmSleepAfterMs: lifecyclePlan.budget.warmSleepAfterMs,
      });

      keepTokens.push(t.id);
      for (const liveInnerId of innerPlan.keepLiveInnerTabIds) {
        keepTokens.push(liveInnerId);
      }

      if (protectedSet.has(t.id)) {
        protectedTokens.push(t.id);
        for (const protInnerId of innerPlan.protectedInnerTabIds) {
          protectedTokens.push(protInnerId);
        }
      }
    }
    nativeBrowserTrimMemory(keepTokens, lifecyclePlan.budget.maxNativeWebViews, protectedTokens);
  }, [
    mountedNativeKeySig,
    mountedWebTabs,
    lifecyclePlan.budget.maxNativeWebViews,
    lifecyclePlan.budget.warmSleepAfterMs,
    lifecyclePlan.protectedTabIds,
    deviceMemory.hardwareTier,
    deviceMemory.pressureLevel,
  ]);

  // If all web tabs are closed, guarantee zero lingering native WebViews
  useEffect(() => {
    if (webTabs.length === 0 && isNativeBrowserAvailable()) {
      nativeBrowserHideAll();
    }
  }, [webTabs.length]);

  if (mountedWebTabs.length === 0) return null;

  return (
    <div aria-hidden={occluded} className="pointer-events-none">
      {mountedWebTabs.map((tab) => (
        <SinglePersistentWebDriveHost
          key={tab.id}
          tab={tab}
          lifecycleTier={lifecyclePlan.tierByTabId[tab.id] || 'foreground'}
          occludedByModal={occluded}
          aiDrawerOpen={aiDrawerOpen}
          appBackgrounded={appBackgrounded}
          nativeOverlayLocked={nativeMenuOverlayLocked}
          layoutTransformActive={layoutTransformActive}
          nativeResumeTick={nativeResumeTick}
        />
      ))}
    </div>
  );
}

