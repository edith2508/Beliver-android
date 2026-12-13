import React, { useEffect, useRef, useState } from 'react';
import { AppWindow, Columns2, Maximize2, X } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { setNativeWebViewOverlayLock } from '../canvas/webDriveSessionRegistry';
import type { CanvasTabKind } from '../../types/study';

export interface CardLaunchPayload {
  kind: CanvasTabKind;
  entityId: string;
  title: string;
  url?: string;
  subjectId?: string;
  topicId?: string;
}

export interface CardLaunchMenuRequest {
  payload: CardLaunchPayload;
  x: number;
  y: number;
}

type DragListener = (payload: CardLaunchPayload | null) => void;
type MenuListener = (req: CardLaunchMenuRequest | null) => void;

let activeDragPayload: CardLaunchPayload | null = null;
const dragListeners = new Set<DragListener>();
const menuListeners = new Set<MenuListener>();

export function getActiveCardDragPayload(): CardLaunchPayload | null {
  return activeDragPayload;
}

export function setActiveCardDragPayload(payload: CardLaunchPayload | null): void {
  activeDragPayload = payload;
  for (const fn of dragListeners) fn(payload);
}

export function subscribeActiveCardDrag(listener: DragListener): () => void {
  dragListeners.add(listener);
  return () => {
    dragListeners.delete(listener);
  };
}

export function useActiveCardDragPayload(): CardLaunchPayload | null {
  const [payload, setPayload] = useState<CardLaunchPayload | null>(activeDragPayload);
  useEffect(() => subscribeActiveCardDrag(setPayload), []);
  return payload;
}

export function openCardLaunchMenu(payload: CardLaunchPayload, x: number, y: number): void {
  for (const fn of menuListeners) fn({ payload, x, y });
}

export function closeCardLaunchMenu(): void {
  for (const fn of menuListeners) fn(null);
}

export function readCardPayloadFromDataTransfer(
  dt: DataTransfer | null | undefined
): CardLaunchPayload | null {
  if (dt) {
    try {
      const raw = dt.getData('text/BeliverLaunchPayload');
      if (raw) {
        const parsed = JSON.parse(raw) as CardLaunchPayload;
        if (parsed && parsed.kind && parsed.entityId) return parsed;
      }
    } catch {
      // Fall back to shared module payload below
    }
  }
  return activeDragPayload;
}

export interface CardLaunchInteractionOptions {
  /** Allow parent Launchpad modal to hide backdrop while dragging onto stage */
  onDragChange?: (payload: CardLaunchPayload | null) => void;
  /** Disable opening the long-press menu (e.g. inside checkboxes/buttons) */
  ignoreInteractiveChildren?: boolean;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('button, a, input, select, textarea, [data-no-card-launch="true"]')
  );
}

/**
 * React hook returning zero-flicker drag + long-press (420ms, scroll-safe) + context-menu props
 * for any study card across Launchpad, Resource Library, Notes, and Study Studio.
 */
export function useCardCanvasLaunchProps(
  payload: CardLaunchPayload,
  opts?: CardLaunchInteractionOptions
) {
  const pressTimerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const clearTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    startPosRef.current = null;
  };

  useEffect(() => clearTimer, []);

  return {
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      clearTimer();
      try {
        e.dataTransfer.effectAllowed = 'copyMove';
        e.dataTransfer.setData('text/BeliverLaunchPayload', JSON.stringify(payload));
      } catch {
        // Ignore browser quirks
      }
      setActiveCardDragPayload(payload);
      opts?.onDragChange?.(payload);
    },
    onDragEnd: () => {
      clearTimer();
      setActiveCardDragPayload(null);
      opts?.onDragChange?.(null);
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (opts?.ignoreInteractiveChildren && isInteractiveTarget(e.target)) return;
      clearTimer();
      const x = e.clientX;
      const y = e.clientY;
      startPosRef.current = { x, y };
      pressTimerRef.current = window.setTimeout(() => {
        pressTimerRef.current = null;
        startPosRef.current = null;
        suppressClickUntilRef.current = Date.now() + 420;
        openCardLaunchMenu(payload, x, y);
      }, 420);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (pressTimerRef.current === null || !startPosRef.current) return;
      const dx = e.clientX - startPosRef.current.x;
      const dy = e.clientY - startPosRef.current.y;
      if (dx * dx + dy * dy > 64) {
        clearTimer();
      }
    },
    onPointerUp: clearTimer,
    onPointerCancel: clearTimer,
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
      if (opts?.ignoreInteractiveChildren && isInteractiveTarget(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      clearTimer();
      openCardLaunchMenu(payload, e.clientX, e.clientY);
    },
    onClickCapture: (e: React.MouseEvent<HTMLElement>) => {
      if (Date.now() < suppressClickUntilRef.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}

export interface LaunchableCardProps extends React.HTMLAttributes<HTMLDivElement> {
  payload: CardLaunchPayload;
  onDragChange?: (payload: CardLaunchPayload | null) => void;
  ignoreInteractiveChildren?: boolean;
}

export function LaunchableCard({
  payload,
  onDragChange,
  ignoreInteractiveChildren = true,
  className,
  children,
  onMouseEnter,
  ...rest
}: LaunchableCardProps) {
  const launchProps = useCardCanvasLaunchProps(payload, {
    onDragChange,
    ignoreInteractiveChildren,
  });

  return (
    <div
      {...rest}
      {...launchProps}
      onMouseEnter={onMouseEnter}
      className={className}
    >
      {children}
    </div>
  );
}

/**
 * Global sleek glassmorphic Card Launch menu mounted once in AppShell.
 */
export function CardLaunchMenuHost() {
  const { openMaterialInOpenCanvas, setCanvasLauncherOpen } = useStudy();
  const [request, setRequest] = useState<CardLaunchMenuRequest | null>(null);

  useEffect(() => {
    const listener: MenuListener = (next) => setRequest(next);
    menuListeners.add(listener);
    return () => {
      menuListeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    setNativeWebViewOverlayLock('card-launch-menu', Boolean(request));
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRequest(null);
    };
    const onScroll = () => setRequest(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [request]);

  useEffect(() => {
    return () => {
      setNativeWebViewOverlayLock('card-launch-menu', false);
    };
  }, []);

  if (!request) return null;

  const menuW = 240;
  const menuH = 196;
  const left = Math.max(
    10,
    Math.min(request.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - menuW - 12)
  );
  const top = Math.max(
    10,
    Math.min(request.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - menuH - 12)
  );

  const launch = (destination: 'focus' | 'split' | 'floating') => {
    openMaterialInOpenCanvas({
      ...request.payload,
      destination,
    });
    setCanvasLauncherOpen(false);
    setRequest(null);
  };

  return (
    <div
      data-testid="card-launch-context-backdrop"
      onClick={() => setRequest(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        setRequest(null);
      }}
      className="fixed inset-0 z-[140]"
    >
      <div
        role="menu"
        aria-label={`Open ${request.payload.title} in Canvas`}
        data-testid="card-launch-context-menu"
        onClick={(e) => e.stopPropagation()}
        style={{ left, top, width: menuW }}
        className="fixed rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)]/95 backdrop-blur-xl shadow-2xl p-1.5 text-[var(--theme-text-primary)] animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="px-2.5 py-1.5 border-b border-[var(--theme-border)] flex items-center justify-between gap-2 mb-1">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Open in Canvas
            </div>
            <div className="text-xs font-semibold truncate">{request.payload.title}</div>
          </div>
          <button
            type="button"
            aria-label="Dismiss launch menu"
            onClick={() => setRequest(null)}
            className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          role="menuitem"
          data-testid="card-launch-opt-split"
          onClick={() => launch('split')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--theme-accent)] hover:text-white transition-colors cursor-pointer text-left"
        >
          <Columns2 className="w-3.5 h-3.5 shrink-0" />
          <span>Open in Split View</span>
        </button>

        <button
          type="button"
          role="menuitem"
          data-testid="card-launch-opt-focus"
          onClick={() => launch('focus')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--theme-accent)] hover:text-white transition-colors cursor-pointer text-left"
        >
          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          <span>Focus Window</span>
        </button>

        <button
          type="button"
          role="menuitem"
          data-testid="card-launch-opt-floating"
          onClick={() => launch('floating')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--theme-accent)] hover:text-white transition-colors cursor-pointer text-left"
        >
          <AppWindow className="w-3.5 h-3.5 shrink-0" />
          <span>Open Floating Window</span>
        </button>
      </div>
    </div>
  );
}
