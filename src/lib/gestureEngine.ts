/**
 * Centralized Touch & Gesture Conflict-Resolution Engine
 * Prevents gesture fighting between video controls, text selection, stylus ink,
 * scrollable content, PDF zoom/pan, split dividers, window drag/resize,
 * spatial canvas navigation, and extended virtual viewport panning.
 */

export type GestureScope =
  | 'video-player'
  | 'editor-text'
  | 'stylus-ink'
  | 'scrollable-content'
  | 'pdf-zoom'
  | 'split-divider'
  | 'window-drag'
  | 'window-resize'
  | 'spatial-canvas'
  | 'extended-viewport-pan'
  | 'edge-reveal';

export const GESTURE_SCOPE_PRIORITY: Record<GestureScope, number> = {
  'video-player': 100,
  'stylus-ink': 95,
  'editor-text': 90,
  'window-resize': 85,
  'split-divider': 82,
  'window-drag': 78,
  'pdf-zoom': 72,
  'scrollable-content': 60,
  'edge-reveal': 55,
  'spatial-canvas': 45,
  'extended-viewport-pan': 35,
};

export interface TargetDescriptor {
  tagName?: string;
  isContentEditable?: boolean;
  explicitScope?: GestureScope | null;
  hasOverflowScroll?: {
    canScrollY: boolean;
    canScrollX: boolean;
    scrollTop: number;
    maxScrollTop: number;
    scrollLeft: number;
    maxScrollLeft: number;
  };
  isInteractiveControl?: boolean;
}

export interface GestureResolution {
  owner: GestureScope | 'native-control' | null;
  allowDrag: boolean;
  allowPan: boolean;
  allowTextSelect: boolean;
  reason: string;
}

const INTERACTIVE_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'BUTTON',
  'A',
  'LABEL',
  'VIDEO',
  'AUDIO',
  'IFRAME',
]);

/**
 * Pure scope conflict resolver testable without a DOM.
 */
export function resolveGestureOwnershipPure(
  descriptor: TargetDescriptor,
  candidateScopes: GestureScope[],
  direction?: 'horizontal' | 'vertical' | 'pinch' | null
): GestureResolution {
  if (candidateScopes.length === 0) {
    return {
      owner: null,
      allowDrag: false,
      allowPan: false,
      allowTextSelect: true,
      reason: 'no-candidate-scopes',
    };
  }

  const tag = (descriptor.tagName || '').toUpperCase();

  if (descriptor.explicitScope && candidateScopes.includes(descriptor.explicitScope)) {
    const scope = descriptor.explicitScope;
    if (scope === 'video-player') {
      return { owner: 'video-player', allowDrag: false, allowPan: false, allowTextSelect: false, reason: 'explicit-video' };
    }
    if (scope === 'stylus-ink') {
      return { owner: 'stylus-ink', allowDrag: false, allowPan: false, allowTextSelect: false, reason: 'explicit-stylus' };
    }
    if (scope === 'window-resize') {
      return { owner: 'window-resize', allowDrag: true, allowPan: false, allowTextSelect: false, reason: 'explicit-resize' };
    }
    if (scope === 'split-divider') {
      return { owner: 'split-divider', allowDrag: true, allowPan: false, allowTextSelect: false, reason: 'explicit-divider' };
    }
    if (scope === 'window-drag') {
      return { owner: 'window-drag', allowDrag: true, allowPan: false, allowTextSelect: false, reason: 'explicit-window-drag' };
    }
    if (scope === 'edge-reveal') {
      return { owner: 'edge-reveal', allowDrag: true, allowPan: true, allowTextSelect: false, reason: 'explicit-edge-reveal' };
    }
  }

  // Native inputs, buttons, and contentEditable surfaces always win over canvas/drag/pan
  if (descriptor.isContentEditable || tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') {
    return {
      owner: candidateScopes.includes('editor-text') ? 'editor-text' : 'native-control',
      allowDrag: false,
      allowPan: false,
      allowTextSelect: true,
      reason: 'native-editable-or-input',
    };
  }

  if (descriptor.isInteractiveControl || INTERACTIVE_TAGS.has(tag)) {
    return {
      owner: 'native-control',
      allowDrag: false,
      allowPan: false,
      allowTextSelect: false,
      reason: 'native-interactive-control',
    };
  }

  // Yield viewport horizontal pan if inner container can still scroll in gesture direction
  if (
    descriptor.hasOverflowScroll &&
    candidateScopes.includes('scrollable-content')
  ) {
    const { canScrollX, canScrollY } = descriptor.hasOverflowScroll;
    if (direction === 'vertical' && canScrollY) {
      return {
        owner: 'scrollable-content',
        allowDrag: false,
        allowPan: false,
        allowTextSelect: true,
        reason: 'inner-vertical-scroll',
      };
    }
    if (direction === 'horizontal' && canScrollX) {
      return {
        owner: 'scrollable-content',
        allowDrag: false,
        allowPan: false,
        allowTextSelect: true,
        reason: 'inner-horizontal-scroll',
      };
    }
  }

  const sorted = [...candidateScopes].sort(
    (a, b) => (GESTURE_SCOPE_PRIORITY[b] ?? 0) - (GESTURE_SCOPE_PRIORITY[a] ?? 0)
  );
  const top = sorted[0];

  return {
    owner: top,
    allowDrag:
      top === 'window-drag' ||
      top === 'window-resize' ||
      top === 'split-divider' ||
      top === 'edge-reveal',
    allowPan:
      top === 'extended-viewport-pan' ||
      top === 'spatial-canvas' ||
      top === 'pdf-zoom' ||
      top === 'edge-reveal',
    allowTextSelect: top === 'editor-text' || top === 'scrollable-content',
    reason: `priority:${top}`,
  };
}

/**
 * Inspect real DOM Event target chain to build a TargetDescriptor safely.
 */
export function inspectDomTargetForGesture(target: EventTarget | null): TargetDescriptor {
  if (typeof HTMLElement === 'undefined' || !(target instanceof Element)) {
    return {};
  }
  const el = target as HTMLElement;
  const scopedEl = el.closest('[data-gesture-scope]') as HTMLElement | null;
  const explicitScope = (scopedEl?.dataset?.gestureScope as GestureScope | undefined) || null;
  const interactiveEl = el.closest(
    'button, a, input, textarea, select, option, [role="button"], [role="slider"], [data-no-gesture="true"]'
  );
  const editableEl = el.closest('[contenteditable="true"]');

  let canScrollY = false;
  let canScrollX = false;
  let scrollTop = 0;
  let maxScrollTop = 0;
  let scrollLeft = 0;
  let maxScrollLeft = 0;

  let cur: HTMLElement | null = el;
  while (cur && cur !== document.body) {
    const style = typeof window !== 'undefined' ? window.getComputedStyle(cur) : null;
    if (style) {
      const ovY = style.overflowY;
      const ovX = style.overflowX;
      if ((ovY === 'auto' || ovY === 'scroll') && cur.scrollHeight > cur.clientHeight + 2) {
        canScrollY = true;
        scrollTop = cur.scrollTop;
        maxScrollTop = cur.scrollHeight - cur.clientHeight;
      }
      if ((ovX === 'auto' || ovX === 'scroll') && cur.scrollWidth > cur.clientWidth + 2) {
        canScrollX = true;
        scrollLeft = cur.scrollLeft;
        maxScrollLeft = cur.scrollWidth - cur.clientWidth;
      }
      if (canScrollY || canScrollX) break;
    }
    cur = cur.parentElement;
  }

  return {
    tagName: el.tagName,
    isContentEditable: Boolean(editableEl),
    explicitScope,
    isInteractiveControl: Boolean(interactiveEl),
    hasOverflowScroll:
      canScrollX || canScrollY
        ? { canScrollX, canScrollY, scrollTop, maxScrollTop, scrollLeft, maxScrollLeft }
        : undefined,
  };
}

export function getTouchSlopPx(pointerType: string = 'touch'): number {
  if (pointerType === 'mouse') return 4;
  if (pointerType === 'pen') return 3;
  return 7;
}

export function exceededTouchSlop(
  dx: number,
  dy: number,
  pointerType: string = 'touch'
): boolean {
  const slop = getTouchSlopPx(pointerType);
  return Math.hypot(dx, dy) >= slop;
}

export type DirectionalIntent = 'horizontal' | 'vertical' | 'diagonal' | 'undecided';

export function detectDirectionalIntent(
  dx: number,
  dy: number,
  pointerType: string = 'touch'
): DirectionalIntent {
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const minSlop = getTouchSlopPx(pointerType);
  if (Math.max(adx, ady) < minSlop) return 'undecided';
  if (adx > ady * 1.35) return 'horizontal';
  if (ady > adx * 1.35) return 'vertical';
  return 'diagonal';
}

/**
 * Protects mobile OS / browser edge back-forward navigation gestures.
 * Any touch starting within edgeMarginPx of physical screen edges yields to system nav.
 */
export function shouldBlockEdgeForSystemNav(
  clientX: number,
  viewportWidth: number,
  pointerType: string = 'touch',
  edgeMarginPx = 14
): boolean {
  if (pointerType !== 'touch') return false;
  if (viewportWidth <= 0) return false;
  return clientX <= edgeMarginPx || clientX >= viewportWidth - edgeMarginPx;
}

export interface FlickEvaluation {
  triggered: boolean;
  direction: 'left' | 'right' | 'up' | 'down' | null;
  velocityPxPerSec: number;
}

export function evaluateFlickGesture(params: {
  dx: number;
  dy: number;
  elapsedMs: number;
  velocityThresholdPxPerSec?: number;
  minDistancePx?: number;
}): FlickEvaluation {
  const elapsedSec = Math.max(0.016, params.elapsedMs / 1000);
  const vx = params.dx / elapsedSec;
  const vy = params.dy / elapsedSec;
  const vThresh = params.velocityThresholdPxPerSec ?? 460;
  const minDist = params.minDistancePx ?? 48;

  if (Math.abs(params.dx) >= Math.abs(params.dy)) {
    const absVx = Math.abs(vx);
    const triggered =
      Math.abs(params.dx) >= minDist &&
      (absVx >= vThresh || Math.abs(params.dx) >= 120);
    return {
      triggered,
      direction: triggered ? (params.dx < 0 ? 'left' : 'right') : null,
      velocityPxPerSec: absVx,
    };
  }

  const absVy = Math.abs(vy);
  const triggered =
    Math.abs(params.dy) >= minDist &&
    (absVy >= vThresh || Math.abs(params.dy) >= 120);
  return {
    triggered,
    direction: triggered ? (params.dy < 0 ? 'up' : 'down') : null,
    velocityPxPerSec: absVy,
  };
}

export interface PinchTransformInput {
  startDist: number;
  currentDist: number;
  startZoom: number;
  minZoom?: number;
  maxZoom?: number;
  focalX: number;
  focalY: number;
  startPanX: number;
  startPanY: number;
  startFocalX: number;
  startFocalY: number;
}

export function computePinchZoomTransform(input: PinchTransformInput): {
  zoom: number;
  panX: number;
  panY: number;
} {
  const minZ = input.minZoom ?? 0.35;
  const maxZ = input.maxZoom ?? 3.0;
  const safeStartDist = Math.max(8, input.startDist);
  const ratio = Math.max(0.15, input.currentDist / safeStartDist);
  const nextZoom = Math.min(maxZ, Math.max(minZ, Number((input.startZoom * ratio).toFixed(4))));
  const scaleFactor = nextZoom / Math.max(0.05, input.startZoom);

  // Focal-point invariant pinch zoom + midpoint translation
  const worldFocalX = (input.startFocalX - input.startPanX) / Math.max(0.05, input.startZoom);
  const worldFocalY = (input.startFocalY - input.startPanY) / Math.max(0.05, input.startZoom);
  const panX = Math.round((input.focalX - worldFocalX * nextZoom) * 100) / 100;
  const panY = Math.round((input.focalY - worldFocalY * nextZoom) * 100) / 100;

  void scaleFactor;
  return { zoom: nextZoom, panX, panY };
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Safely releases pointer capture and attaches window blur/visibility cleanup
 * so drags and resizes can never get stuck.
 */
export function attachSafePointerSession(params: {
  element: HTMLElement | null;
  pointerId: number;
  onMove: (e: PointerEvent) => void;
  onEnd: (reason: 'up' | 'cancel' | 'blur' | 'lostcapture') => void;
  ignoreLostCapture?: boolean;
}): () => void {
  const { element, pointerId, onMove, onEnd, ignoreLostCapture = false } = params;
  let ended = false;

  try {
    if (!ignoreLostCapture && element && typeof element.setPointerCapture === 'function') {
      element.setPointerCapture(pointerId);
    }
  } catch {
    // Ignore unsupported synthetic pointerIds
  }

  const cleanup = (reason: 'up' | 'cancel' | 'blur' | 'lostcapture') => {
    if (ended) return;
    ended = true;
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleCancel);
    window.removeEventListener('blur', handleBlur);
    if (element) {
      if (!ignoreLostCapture) {
        element.removeEventListener('lostpointercapture', handleLost);
      }
      try {
        if (
          typeof element.hasPointerCapture === 'function' &&
          element.hasPointerCapture(pointerId)
        ) {
          element.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore already released capture
      }
    }
    onEnd(reason);
  };

  const handleMove = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    onMove(e);
  };
  const handleUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    cleanup('up');
  };
  const handleCancel = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    cleanup('cancel');
  };
  const handleBlur = () => cleanup('blur');
  const handleLost = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    cleanup('lostcapture');
  };

  window.addEventListener('pointermove', handleMove);
  window.addEventListener('pointerup', handleUp);
  window.addEventListener('pointercancel', handleCancel);
  window.addEventListener('blur', handleBlur);
  if (element && !ignoreLostCapture) {
    element.addEventListener('lostpointercapture', handleLost);
  }

  return () => cleanup('cancel');
}
