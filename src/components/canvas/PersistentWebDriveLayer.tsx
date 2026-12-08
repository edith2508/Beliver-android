import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStudy } from '../../context/StudyContext';
import type { CanvasTab } from '../../types/study';
import { sanitizeExternalUrl, parseStudyUrl } from '../../lib/urlHelpers';
import {
  getRegisteredWebDriveSlot,
  registerWebDriveController,
  subscribeWebDriveSlots,
  type WebDriveSlotRegistration,
} from './webDriveSessionRegistry';

function SinglePersistentWebDriveHost({
  tab,
  occludedByModal,
  dividerDragActive,
}: {
  tab: CanvasTab;
  occludedByModal: boolean;
  dividerDragActive: boolean;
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
  } | null>(null);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const restoredForKeyRef = useRef<string>('');
  const wasVisibleRef = useRef<boolean>(false);
  const savedView = canvasWorkspace.tabViewStates?.[tab.id];

  const fallbackEmbedSrc = useMemo(() => {
    const safe = tab.url ? sanitizeExternalUrl(tab.url) : null;
    if (!safe) return '';
    return parseStudyUrl(safe)?.embedUrl || safe;
  }, [tab.url]);

  const effectiveEmbedSrc = slotReg?.embedSrc || fallbackEmbedSrc;
  const effectiveTitle = slotReg?.title || tab.title || 'Google Drive Viewer';
  const effectiveZoom = Math.max(0.4, Math.min(3.5, slotReg?.zoom ?? savedView?.docZoom ?? 1));
  const reloadNonce = slotReg?.reloadNonce ?? 0;
  const showFallback = Boolean(slotReg?.showFallback) || !effectiveEmbedSrc;
  const interactive = slotReg?.interactive ?? true;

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

  // Measure visible slot DOM rect continuously (offscreen / modal / another section hides portal without unmounting iframe)
  useEffect(() => {
    if (occludedByModal) {
      setSlotRect(null);
      return;
    }

    let rafId: number | null = null;
    let resizeObs: ResizeObserver | null = null;

    const measure = () => {
      if (occludedByModal) {
        setSlotRect(null);
        return;
      }
      const reg = getRegisteredWebDriveSlot(tab.id);
      setSlotReg(reg);
      if (!reg || reg.showFallback || !reg.el.isConnected) {
        setSlotRect(null);
        return;
      }
      const r = reg.el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) {
        setSlotRect(null);
        return;
      }
      const stageEl = reg.el.closest('[data-canvas-stage]');
      let clipPath: string | undefined;
      if (stageEl) {
        const sr = stageEl.getBoundingClientRect();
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
      setSlotRect((prev) => {
        const l = Math.round(r.left);
        const t = Math.round(r.top);
        const w = Math.round(r.width);
        const h = Math.round(r.height);
        const op = typeof reg.opacity === 'number' && Number.isFinite(reg.opacity) ? reg.opacity : 1;
        if (
          prev &&
          prev.left === l &&
          prev.top === t &&
          prev.width === w &&
          prev.height === h &&
          prev.zIndex === reg.zIndex &&
          prev.opacity === op &&
          prev.clipPath === clipPath
        ) {
          return prev;
        }
        return { left: l, top: t, width: w, height: h, zIndex: reg.zIndex, opacity: op, clipPath };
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
    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });

    const tickGeom = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (!getRegisteredWebDriveSlot(tab.id)) return;
      measure();
    }, 1500);

    return () => {
      unsubSlots();
      resizeObs?.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.clearInterval(tickGeom);
    };
  }, [tab.id, occludedByModal]);

  const isVisible = Boolean(slotRect) && !showFallback;

  // Restore scroll position on initial load AND whenever returning from hidden/off-screen state
  useEffect(() => {
    if (!isVisible || !scrollWrapRef.current) {
      wasVisibleRef.current = false;
      return;
    }
    const key = `${tab.id}:${effectiveEmbedSrc}`;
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
  }, [isVisible, tab.id, effectiveEmbedSrc, slotReg?.initialScrollLeft, slotReg?.initialScrollTop, savedView?.docScrollX, savedView?.docScrollY]);

  if (!effectiveEmbedSrc) return null;

  return (
    <div
      ref={hostRef}
      data-testid={`persistent-web-drive-host-${tab.id}`}
      data-disable-browser-zoom="true"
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
              visibility: 'visible',
              pointerEvents: interactive && !dividerDragActive ? 'auto' : 'none',
              touchAction: interactive && !dividerDragActive ? 'pan-x pan-y' : 'none',
              contain: 'layout style paint',
            }
          : {
              position: 'fixed',
              left: '0px',
              top: '0px',
              width: '720px',
              height: '540px',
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
        className="w-full h-full overflow-auto relative"
      >
        <div
          style={{
            width: `${Math.max(100, Math.round(effectiveZoom * 100))}%`,
            height: `${Math.max(100, Math.round(effectiveZoom * 100))}%`,
          }}
          className="relative"
        >
          <iframe
            key={`${tab.id}-${reloadNonce}-${effectiveEmbedSrc}`}
            src={effectiveEmbedSrc}
            title={effectiveTitle}
            allow="autoplay; fullscreen"
            allowFullScreen
            referrerPolicy="no-referrer-when-downgrade"
            onLoad={() => slotReg?.onLoad?.()}
            onError={() => slotReg?.onError?.()}
            style={{
              width: `${Math.round((1 / Math.max(0.4, effectiveZoom)) * 1000) / 10}%`,
              height: `${Math.round((1 / Math.max(0.4, effectiveZoom)) * 1000) / 10}%`,
              transform: `scale(${effectiveZoom})`,
              transformOrigin: 'top left',
            }}
            className="border-0 block bg-white dark:bg-slate-950"
          />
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

  const occluded =
    activeSection !== 'canvas' ||
    aiDrawerOpen ||
    settingsModalOpen ||
    backupModalOpen ||
    geminiVaultOpen ||
    pomodoroOverlayOpen ||
    windowNavigatorOpen ||
    canvasOverlayOpen ||
    launchpadMode !== 'closed';

  const [dividerDragActive, setDividerDragActive] = useState(false);

  useEffect(() => {
    const onDragState = (ev: Event) => {
      const ce = ev as CustomEvent<boolean>;
      setDividerDragActive(Boolean(ce.detail));
    };
    window.addEventListener('canvas:divider-drag', onDragState);
    return () => window.removeEventListener('canvas:divider-drag', onDragState);
  }, []);

  const webTabs = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind === 'web' && Boolean(t.url)),
    [canvasWorkspace.tabs]
  );

  if (webTabs.length === 0) return null;

  return (
    <div aria-hidden={occluded} className="pointer-events-none">
      {webTabs.map((tab) => (
        <SinglePersistentWebDriveHost
          key={tab.id}
          tab={tab}
          occludedByModal={occluded}
          dividerDragActive={dividerDragActive}
        />
      ))}
    </div>
  );
}
