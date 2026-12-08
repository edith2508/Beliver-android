import type {
  CanvasBoardCardLayout,
  CanvasBoardConnector,
  CanvasBoardCustomNode,
  CanvasBoardCustomNodeKind,
  CanvasBoardSticky,
  CanvasBoardTemplateId,
  CanvasBoardViewport,
  CanvasBoardZone,
  CanvasStickyColor,
  CanvasStudyBoard,
  CanvasTab,
  CanvasTabKind,
  CanvasWorkspaceState,
} from '../types/study';

export const MIN_BOARD_ZOOM = 0.35;
export const MAX_BOARD_ZOOM = 1.6;
export const DEFAULT_BOARD_ID = 'board-main';

export interface BoardHistorySnapshot {
  cards: CanvasBoardCardLayout[];
  stickies: CanvasBoardSticky[];
  nodes: CanvasBoardCustomNode[];
  zones: CanvasBoardZone[];
  connectors: CanvasBoardConnector[];
}

export interface BoardHistoryStack {
  past: BoardHistorySnapshot[];
  future: BoardHistorySnapshot[];
}

export function clampBoardZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Number(Math.min(MAX_BOARD_ZOOM, Math.max(MIN_BOARD_ZOOM, zoom)).toFixed(3));
}

export function getDefaultCardSize(kind: CanvasTabKind): { w: number; h: number } {
  switch (kind) {
    case 'youtube':
      return { w: 460, h: 380 };
    case 'note':
      return { w: 460, h: 520 };
    case 'a4':
      return { w: 470, h: 520 };
    case 'doc':
      return { w: 470, h: 540 };
    case 'web':
      return { w: 460, h: 440 };
    case 'flashcard':
      return { w: 420, h: 440 };
    case 'mcq':
      return { w: 450, h: 490 };
    case 'quiz':
      return { w: 460, h: 520 };
    case 'mindmap':
      return { w: 620, h: 520 };
    case 'slides':
      return { w: 560, h: 460 };
    case 'cheatsheet':
      return { w: 500, h: 540 };
    case 'spatial':
      return { w: 620, h: 520 };
    default:
      return { w: 440, h: 460 };
  }
}

export function createDefaultBoard(
  id = DEFAULT_BOARD_ID,
  name = 'Main Study Desk',
  meta?: { topicId?: string; subjectId?: string }
): CanvasStudyBoard {
  return {
    id,
    name,
    topicId: meta?.topicId,
    subjectId: meta?.subjectId,
    viewport: { panX: 0, panY: 0, zoom: 1 },
    cards: [],
    stickies: [],
    nodes: [],
    zones: [],
    connectors: [],
    updatedAt: Date.now(),
  };
}

export function computeAutoLayoutPositions(
  tabs: CanvasTab[],
  options?: { startX?: number; startY?: number; gapX?: number; gapY?: number; maxCols?: number }
): CanvasBoardCardLayout[] {
  const startX = options?.startX ?? 48;
  const startY = options?.startY ?? 48;
  const gapX = options?.gapX ?? 36;
  const gapY = options?.gapY ?? 36;
  const usableTabs = tabs.filter((t) => t.kind !== 'launchpad');
  if (usableTabs.length === 0) return [];

  const maxCols = options?.maxCols ?? (usableTabs.length <= 4 ? 2 : 3);
  const layouts: CanvasBoardCardLayout[] = [];
  let curX = startX;
  let curY = startY;
  let rowMaxH = 0;

  usableTabs.forEach((tab, idx) => {
    const col = idx % maxCols;
    if (col === 0 && idx > 0) {
      curX = startX;
      curY += rowMaxH + gapY;
      rowMaxH = 0;
    }
    const { w, h } = getDefaultCardSize(tab.kind);
    layouts.push({
      tabId: tab.id,
      x: curX,
      y: curY,
      w,
      h,
      zIndex: 10 + idx,
      collapsed: false,
    });
    curX += w + gapX;
    if (h > rowMaxH) rowMaxH = h;
  });

  return layouts;
}

export function getMaxCardZIndex(board: CanvasStudyBoard): number {
  let maxZ = 10;
  for (const c of board.cards) {
    if (c.zIndex > maxZ) maxZ = c.zIndex;
  }
  for (const s of board.stickies) {
    if (s.zIndex > maxZ) maxZ = s.zIndex;
  }
  for (const n of board.nodes || []) {
    if (n.zIndex > maxZ) maxZ = n.zIndex;
  }
  return maxZ;
}

export function findNonOverlappingPlacement(
  board: CanvasStudyBoard,
  size: { w: number; h: number },
  preferredOrigin = { x: 48, y: 48 }
): { x: number; y: number } {
  const occupied = [
    ...board.cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.collapsed ? 44 : c.h })),
    ...board.stickies.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h })),
    ...(board.nodes || []).map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.collapsed ? 42 : n.h })),
  ];

  const overlaps = (rx: number, ry: number) =>
    occupied.some(
      (o) =>
        rx < o.x + o.w + 24 &&
        rx + size.w + 24 > o.x &&
        ry < o.y + o.h + 24 &&
        ry + size.h + 24 > o.y
    );

  for (let row = 0; row < 10; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const candX = Math.max(24, Math.round(preferredOrigin.x + col * (size.w + 36)));
      const candY = Math.max(24, Math.round(preferredOrigin.y + row * (size.h + 36)));
      if (!overlaps(candX, candY)) {
        return { x: candX, y: candY };
      }
    }
  }

  const maxY = occupied.reduce((m, o) => Math.max(m, o.y + o.h), 24);
  return { x: Math.max(24, Math.round(preferredOrigin.x)), y: Math.round(maxY + 36) };
}

export function ensureBoardHasCardForTab(
  board: CanvasStudyBoard,
  tab: CanvasTab,
  preferredOrigin?: { x: number; y: number }
): CanvasStudyBoard {
  if (tab.kind === 'launchpad') return board;
  if (board.cards.some((c) => c.tabId === tab.id)) return board;

  const size = getDefaultCardSize(tab.kind);
  const pos = findNonOverlappingPlacement(board, size, preferredOrigin);
  const nextCard: CanvasBoardCardLayout = {
    tabId: tab.id,
    x: pos.x,
    y: pos.y,
    w: size.w,
    h: size.h,
    zIndex: getMaxCardZIndex(board) + 1,
    collapsed: false,
  };
  return {
    ...board,
    cards: [...board.cards, nextCard],
    updatedAt: Date.now(),
  };
}

export function tidyBoardLayout(
  board: CanvasStudyBoard,
  tabs: CanvasTab[]
): CanvasStudyBoard {
  const cardTabIds = new Set(board.cards.map((c) => c.tabId));
  const targetTabs = tabs.filter(
    (t) => t.kind !== 'launchpad' && (cardTabIds.size === 0 || cardTabIds.has(t.id))
  );
  const arranged = computeAutoLayoutPositions(targetTabs);
  return {
    ...board,
    cards: arranged,
    viewport: { panX: 0, panY: 0, zoom: 1 },
    updatedAt: Date.now(),
  };
}

export function computeFocalBoardZoom(
  viewport: CanvasBoardViewport,
  nextZoomRaw: number,
  focalScreenX: number,
  focalScreenY: number
): CanvasBoardViewport {
  const oldZoom = clampBoardZoom(viewport.zoom);
  const nextZoom = clampBoardZoom(nextZoomRaw);
  if (oldZoom === nextZoom) return viewport;

  const boardX = (focalScreenX - viewport.panX) / oldZoom;
  const boardY = (focalScreenY - viewport.panY) / oldZoom;

  return {
    zoom: nextZoom,
    panX: Math.round(focalScreenX - boardX * nextZoom),
    panY: Math.round(focalScreenY - boardY * nextZoom),
  };
}

export function computeFitViewport(
  board: CanvasStudyBoard,
  stageWidth: number,
  stageHeight: number,
  padding = 56
): CanvasBoardViewport {
  const rects = [
    ...board.cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.collapsed ? 44 : c.h })),
    ...board.stickies.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h })),
    ...(board.nodes || []).map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.collapsed ? 42 : n.h })),
    ...board.zones.map((z) => ({ x: z.x, y: z.y, w: z.w, h: z.collapsed ? 52 : z.h })),
  ];

  if (rects.length === 0 || stageWidth <= 80 || stageHeight <= 80) {
    return { panX: 0, panY: 0, zoom: 1 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const r of rects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y + r.h > maxY) maxY = r.y + r.h;
  }

  const contentW = Math.max(100, maxX - minX);
  const contentH = Math.max(100, maxY - minY);
  const availW = Math.max(160, stageWidth - padding * 2);
  const availH = Math.max(160, stageHeight - padding * 2);

  const zoom = clampBoardZoom(Math.min(1, availW / contentW, availH / contentH));
  const scaledW = contentW * zoom;
  const scaledH = contentH * zoom;

  const panX = Math.round((stageWidth - scaledW) / 2 - minX * zoom);
  const panY = Math.round((stageHeight - scaledH) / 2 - minY * zoom);

  return { panX, panY, zoom };
}

export function screenToBoardCoords(
  viewport: CanvasBoardViewport,
  screenX: number,
  screenY: number
): { x: number; y: number } {
  const z = clampBoardZoom(viewport.zoom);
  return {
    x: Math.round((screenX - viewport.panX) / z),
    y: Math.round((screenY - viewport.panY) / z),
  };
}

export function clampBoardViewportPan(
  viewport: CanvasBoardViewport,
  board?: CanvasStudyBoard | null,
  stageSize?: { width: number; height: number }
): CanvasBoardViewport {
  const zoom = clampBoardZoom(viewport.zoom);
  const viewW = stageSize?.width && stageSize.width > 120 ? stageSize.width : 1000;
  const viewH = stageSize?.height && stageSize.height > 120 ? stageSize.height : 640;

  let minX = -1200;
  let minY = -1200;
  let maxX = 2800;
  let maxY = 2400;

  if (board) {
    const rects = [
      ...board.cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.collapsed ? 44 : c.h })),
      ...board.stickies.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h })),
      ...(board.nodes || []).map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.collapsed ? 42 : n.h })),
      ...board.zones.map((z) => ({ x: z.x, y: z.y, w: z.w, h: z.collapsed ? 52 : z.h })),
    ];
    for (const r of rects) {
      if (r.x - 1000 < minX) minX = r.x - 1000;
      if (r.y - 1000 < minY) minY = r.y - 1000;
      if (r.x + r.w + 1000 > maxX) maxX = r.x + r.w + 1000;
      if (r.y + r.h + 1000 > maxY) maxY = r.y + r.h + 1000;
    }
  }

  // Ensure at least a generous margin of the world remains reachable inside viewport
  const minPanX = Math.round(viewW * 0.2 - maxX * zoom);
  const maxPanX = Math.round(viewW * 0.8 - minX * zoom);
  const minPanY = Math.round(viewH * 0.2 - maxY * zoom);
  const maxPanY = Math.round(viewH * 0.8 - minY * zoom);

  return {
    zoom,
    panX: Math.round(Math.min(maxPanX, Math.max(minPanX, Number.isFinite(viewport.panX) ? viewport.panX : 0))),
    panY: Math.round(Math.min(maxPanY, Math.max(minPanY, Number.isFinite(viewport.panY) ? viewport.panY : 0))),
  };
}

export function getBoardNodeRect(
  board: CanvasStudyBoard,
  nodeId: string
): { x: number; y: number; w: number; h: number } | null {
  const card = board.cards.find((c) => c.tabId === nodeId);
  if (card) {
    return { x: card.x, y: card.y, w: card.w, h: card.collapsed ? 44 : card.h };
  }
  const sticky = board.stickies.find((s) => s.id === nodeId);
  if (sticky) {
    return { x: sticky.x, y: sticky.y, w: sticky.w, h: sticky.h };
  }
  const custom = (board.nodes || []).find((n) => n.id === nodeId);
  if (custom) {
    return { x: custom.x, y: custom.y, w: custom.w, h: custom.collapsed ? 42 : custom.h };
  }
  return null;
}

export function computeConnectorGeometry(
  fromRect: { x: number; y: number; w: number; h: number },
  toRect: { x: number; y: number; w: number; h: number }
): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  pathD: string;
  midX: number;
  midY: number;
} {
  const fcx = fromRect.x + fromRect.w / 2;
  const fcy = fromRect.y + fromRect.h / 2;
  const tcx = toRect.x + toRect.w / 2;
  const tcy = toRect.y + toRect.h / 2;

  const dx = tcx - fcx;
  const dy = tcy - fcy;

  let x1 = fcx;
  let y1 = fcy;
  let x2 = tcx;
  let y2 = tcy;
  let c1x = fcx;
  let c1y = fcy;
  let c2x = tcx;
  let c2y = tcy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) {
      x1 = fromRect.x + fromRect.w;
      x2 = toRect.x;
    } else {
      x1 = fromRect.x;
      x2 = toRect.x + toRect.w;
    }
    const offset = Math.max(48, Math.abs(x2 - x1) * 0.45);
    c1x = dx >= 0 ? x1 + offset : x1 - offset;
    c1y = y1;
    c2x = dx >= 0 ? x2 - offset : x2 + offset;
    c2y = y2;
  } else {
    if (dy >= 0) {
      y1 = fromRect.y + fromRect.h;
      y2 = toRect.y;
    } else {
      y1 = fromRect.y;
      y2 = toRect.y + toRect.h;
    }
    const offset = Math.max(48, Math.abs(y2 - y1) * 0.45);
    c1x = x1;
    c1y = dy >= 0 ? y1 + offset : y1 - offset;
    c2x = x2;
    c2y = dy >= 0 ? y2 - offset : y2 + offset;
  }

  return {
    x1,
    y1,
    x2,
    y2,
    pathD: `M ${Math.round(x1)} ${Math.round(y1)} C ${Math.round(c1x)} ${Math.round(c1y)}, ${Math.round(
      c2x
    )} ${Math.round(c2y)}, ${Math.round(x2)} ${Math.round(y2)}`,
    midX: Math.round((x1 + x2) / 2),
    midY: Math.round((y1 + y2) / 2),
  };
}

export function createStickyNote(params: {
  x: number;
  y: number;
  color?: CanvasStickyColor;
  text?: string;
  zIndex?: number;
}): CanvasBoardSticky {
  return {
    id: `sticky-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: params.text ?? '',
    color: params.color ?? 'amber',
    x: Math.round(params.x),
    y: Math.round(params.y),
    w: 240,
    h: 170,
    zIndex: params.zIndex ?? 40,
  };
}

export function createBoardCustomNode(params: {
  kind: CanvasBoardCustomNodeKind;
  x: number;
  y: number;
  title?: string;
  content?: string;
  color?: CanvasStickyColor;
  sourceCitation?: string;
  imageUrl?: string;
  zIndex?: number;
}): CanvasBoardCustomNode {
  const defaults: Record<CanvasBoardCustomNodeKind, { title: string; content: string; w: number; h: number }> = {
    mindmap: { title: 'Core Concept', content: 'Key definition & branch links', w: 260, h: 150 },
    formula: { title: 'Formula Block', content: 'Net Cash Flow = Operating + Investing + Financing', w: 290, h: 160 },
    excerpt: { title: 'PDF Excerpt', content: 'Paste or cite exact exam standard provision...', w: 300, h: 185 },
    text: { title: 'Study Note Card', content: 'Summary points & key traps...', w: 260, h: 170 },
    image: { title: 'Diagram Reference', content: '', w: 300, h: 220 },
  };
  const d = defaults[params.kind];
  return {
    id: `bnode-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: params.kind,
    title: params.title ?? d.title,
    content: params.content ?? d.content,
    color: params.color ?? (params.kind === 'formula' ? 'violet' : params.kind === 'excerpt' ? 'emerald' : 'sky'),
    sourceCitation: params.sourceCitation,
    imageUrl: params.imageUrl,
    x: Math.round(params.x),
    y: Math.round(params.y),
    w: d.w,
    h: d.h,
    zIndex: params.zIndex ?? 38,
    collapsed: false,
  };
}

export function createBoardZone(params: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  title?: string;
  color?: CanvasStickyColor;
}): CanvasBoardZone {
  return {
    id: `zone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: params.title || 'Study Cluster',
    color: params.color ?? 'sky',
    x: Math.round(params.x),
    y: Math.round(params.y),
    w: Math.round(params.w ?? 540),
    h: Math.round(params.h ?? 420),
    collapsed: false,
  };
}

export function isRectInsideZone(
  rect: { x: number; y: number; w: number; h: number },
  zone: CanvasBoardZone
): boolean {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return cx >= zone.x && cx <= zone.x + zone.w && cy >= zone.y && cy <= zone.y + zone.h;
}

export function getChildrenInsideZone(
  board: CanvasStudyBoard,
  zoneId: string
): { cardTabIds: string[]; stickyIds: string[]; nodeIds: string[] } {
  const zone = board.zones.find((z) => z.id === zoneId);
  if (!zone) return { cardTabIds: [], stickyIds: [], nodeIds: [] };
  const cardTabIds = board.cards
    .filter((c) => isRectInsideZone({ x: c.x, y: c.y, w: c.w, h: c.collapsed ? 44 : c.h }, zone))
    .map((c) => c.tabId);
  const stickyIds = board.stickies
    .filter((s) => isRectInsideZone({ x: s.x, y: s.y, w: s.w, h: s.h }, zone))
    .map((s) => s.id);
  const nodeIds = (board.nodes || [])
    .filter((n) => isRectInsideZone({ x: n.x, y: n.y, w: n.w, h: n.collapsed ? 42 : n.h }, zone))
    .map((n) => n.id);
  return { cardTabIds, stickyIds, nodeIds };
}

export function toggleBoardZoneCollapse(
  board: CanvasStudyBoard,
  zoneId: string
): CanvasStudyBoard {
  return {
    ...board,
    zones: board.zones.map((z) => (z.id === zoneId ? { ...z, collapsed: !z.collapsed } : z)),
    updatedAt: Date.now(),
  };
}

export function moveBoardZoneWithChildren(
  board: CanvasStudyBoard,
  zoneId: string,
  dx: number,
  dy: number,
  childCache?: { cardTabIds: string[]; stickyIds: string[]; nodeIds: string[] }
): CanvasStudyBoard {
  if (dx === 0 && dy === 0) return board;
  const children = childCache || getChildrenInsideZone(board, zoneId);
  const cardSet = new Set(children.cardTabIds);
  const stickySet = new Set(children.stickyIds);
  const nodeSet = new Set(children.nodeIds);

  return {
    ...board,
    zones: board.zones.map((z) =>
      z.id === zoneId ? { ...z, x: Math.round(z.x + dx), y: Math.round(z.y + dy) } : z
    ),
    cards: board.cards.map((c) =>
      cardSet.has(c.tabId) ? { ...c, x: Math.round(c.x + dx), y: Math.round(c.y + dy) } : c
    ),
    stickies: board.stickies.map((s) =>
      stickySet.has(s.id) ? { ...s, x: Math.round(s.x + dx), y: Math.round(s.y + dy) } : s
    ),
    nodes: (board.nodes || []).map((n) =>
      nodeSet.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n
    ),
    updatedAt: Date.now(),
  };
}

export function findNodesInMarqueeRect(
  board: CanvasStudyBoard,
  marquee: { x: number; y: number; w: number; h: number }
): { cardTabIds: string[]; stickyIds: string[]; nodeIds: string[] } {
  const norm = {
    x: marquee.w < 0 ? marquee.x + marquee.w : marquee.x,
    y: marquee.h < 0 ? marquee.y + marquee.h : marquee.y,
    w: Math.abs(marquee.w),
    h: Math.abs(marquee.h),
  };
  return {
    cardTabIds: board.cards
      .filter((c) =>
        doBoardRectsOverlap(norm, { x: c.x, y: c.y, w: c.w, h: c.collapsed ? 44 : c.h }, 2)
      )
      .map((c) => c.tabId),
    stickyIds: board.stickies
      .filter((s) => doBoardRectsOverlap(norm, { x: s.x, y: s.y, w: s.w, h: s.h }, 2))
      .map((s) => s.id),
    nodeIds: (board.nodes || [])
      .filter((n) =>
        doBoardRectsOverlap(norm, { x: n.x, y: n.y, w: n.w, h: n.collapsed ? 42 : n.h }, 2)
      )
      .map((n) => n.id),
  };
}

export function batchMoveBoardNodes(
  board: CanvasStudyBoard,
  selectedIds: Set<string>,
  dx: number,
  dy: number
): CanvasStudyBoard {
  if (selectedIds.size === 0 || (dx === 0 && dy === 0)) return board;
  return {
    ...board,
    cards: board.cards.map((c) =>
      selectedIds.has(c.tabId) ? { ...c, x: Math.round(c.x + dx), y: Math.round(c.y + dy) } : c
    ),
    stickies: board.stickies.map((s) =>
      selectedIds.has(s.id) ? { ...s, x: Math.round(s.x + dx), y: Math.round(s.y + dy) } : s
    ),
    nodes: (board.nodes || []).map((n) =>
      selectedIds.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n
    ),
    updatedAt: Date.now(),
  };
}

export function batchDeleteBoardNodes(
  board: CanvasStudyBoard,
  selectedIds: Set<string>
): CanvasStudyBoard {
  if (selectedIds.size === 0) return board;
  return {
    ...board,
    cards: board.cards.filter((c) => !selectedIds.has(c.tabId)),
    stickies: board.stickies.filter((s) => !selectedIds.has(s.id)),
    nodes: (board.nodes || []).filter((n) => !selectedIds.has(n.id)),
    zones: board.zones.filter((z) => !selectedIds.has(z.id)),
    connectors: board.connectors.filter(
      (cn) => !selectedIds.has(cn.fromId) && !selectedIds.has(cn.toId)
    ),
    updatedAt: Date.now(),
  };
}

export function applyBoardTemplate(
  board: CanvasStudyBoard,
  tabs: CanvasTab[],
  templateId: CanvasBoardTemplateId
): CanvasStudyBoard {
  const usable = tabs.filter((t) => t.kind !== 'launchpad');
  if (templateId === 'mindmap') {
    const zone = createBoardZone({ x: 60, y: 40, w: 960, h: 640, title: 'Concept Mind Map', color: 'violet' });
    const center = createBoardCustomNode({
      kind: 'mindmap',
      x: 410,
      y: 260,
      title: 'Central Topic Core',
      content: 'Anchor definitions, scope & applicability rules',
      color: 'violet',
    });
    const branches = [
      createBoardCustomNode({ kind: 'formula', x: 90, y: 110, title: 'Key Rule / Formula', color: 'sky' }),
      createBoardCustomNode({ kind: 'excerpt', x: 710, y: 110, title: 'Source Citation', color: 'emerald' }),
      createBoardCustomNode({ kind: 'text', x: 90, y: 420, title: 'Common Exam Traps', color: 'rose' }),
      createBoardCustomNode({ kind: 'text', x: 710, y: 420, title: 'Practical Illustrations', color: 'amber' }),
    ];
    const connectors: CanvasBoardConnector[] = branches.map((b, idx) => ({
      id: `cn-tmpl-${Date.now()}-${idx}`,
      fromId: center.id,
      toId: b.id,
    }));
    const arrangedCards = computeAutoLayoutPositions(usable, { startX: 1080, startY: 60, maxCols: 2 });
    return {
      ...board,
      zones: [zone],
      nodes: [center, ...branches],
      stickies: [],
      cards: arrangedCards,
      connectors,
      viewport: { panX: 0, panY: 0, zoom: 0.9 },
      updatedAt: Date.now(),
    };
  }

  if (templateId === 'lecture-synthesis') {
    const leftZone = createBoardZone({ x: 40, y: 40, w: 540, h: 680, title: '1. Lecture & Reference', color: 'sky' });
    const rightZone = createBoardZone({ x: 620, y: 40, w: 540, h: 680, title: '2. Synthesis & Key Notes', color: 'emerald' });
    const summaryNode = createBoardCustomNode({
      kind: 'text',
      x: 660,
      y: 110,
      title: 'Lecture Key Takeaways',
      content: '1. Core principle\n2. Worked problem steps\n3. Revision anchor',
      color: 'emerald',
    });
    const sticky = createStickyNote({
      x: 660,
      y: 310,
      color: 'amber',
      text: 'Action item: Cross-check example with ICAI module page',
    });
    const ytOrDocTabs = usable.filter((t) => t.kind === 'youtube' || t.kind === 'doc');
    const noteTabs = usable.filter((t) => t.kind !== 'youtube' && t.kind !== 'doc');
    const cards: CanvasBoardCardLayout[] = [
      ...ytOrDocTabs.slice(0, 2).map((t, idx) => ({
        tabId: t.id,
        x: 70,
        y: 110 + idx * 300,
        w: 470,
        h: 270,
        zIndex: 12 + idx,
      })),
      ...noteTabs.slice(0, 1).map((t, idx) => ({
        tabId: t.id,
        x: 660,
        y: 500 + idx * 240,
        w: 470,
        h: 200,
        zIndex: 15 + idx,
      })),
    ];
    return {
      ...board,
      zones: [leftZone, rightZone],
      nodes: [summaryNode],
      stickies: [sticky],
      cards,
      connectors: [],
      viewport: { panX: 0, panY: 0, zoom: 0.9 },
      updatedAt: Date.now(),
    };
  }

  // exam-revision
  const formulaZone = createBoardZone({ x: 40, y: 40, w: 420, h: 520, title: 'Must-Remember Formulas', color: 'violet' });
  const drillZone = createBoardZone({ x: 500, y: 40, w: 620, h: 520, title: 'Active Recall & Past Traps', color: 'rose' });
  const f1 = createBoardCustomNode({
    kind: 'formula',
    x: 70,
    y: 110,
    title: 'High-Yield Formula #1',
    content: 'Write critical ratio / threshold / section trigger',
    color: 'violet',
  });
  const trap = createBoardCustomNode({
    kind: 'text',
    x: 540,
    y: 110,
    title: 'Exam Trap Checklist',
    content: 'Verify date cutoff, exception clauses & unit conversions.',
    color: 'rose',
  });
  const cards = computeAutoLayoutPositions(usable, { startX: 40, startY: 600, maxCols: 3 });
  return {
    ...board,
    zones: [formulaZone, drillZone],
    nodes: [f1, trap],
    stickies: [],
    cards,
    connectors: [{ id: `cn-rev-${Date.now()}`, fromId: f1.id, toId: trap.id }],
    viewport: { panX: 0, panY: 0, zoom: 0.9 },
    updatedAt: Date.now(),
  };
}

export function captureBoardSnapshot(board: CanvasStudyBoard): BoardHistorySnapshot {
  return {
    cards: board.cards.map((c) => ({ ...c })),
    stickies: board.stickies.map((s) => ({ ...s })),
    nodes: (board.nodes || []).map((n) => ({ ...n })),
    zones: board.zones.map((z) => ({ ...z })),
    connectors: board.connectors.map((cn) => ({ ...cn })),
  };
}

export function pushBoardHistory(
  stack: BoardHistoryStack,
  snapshot: BoardHistorySnapshot,
  maxDepth = 25
): BoardHistoryStack {
  return {
    past: [...stack.past.slice(-(maxDepth - 1)), snapshot],
    future: [],
  };
}

export function undoBoardHistory(
  board: CanvasStudyBoard,
  stack: BoardHistoryStack
): { board: CanvasStudyBoard; stack: BoardHistoryStack } {
  if (stack.past.length === 0) return { board, stack };
  const prev = stack.past[stack.past.length - 1];
  const current = captureBoardSnapshot(board);
  return {
    board: {
      ...board,
      ...prev,
      updatedAt: Date.now(),
    },
    stack: {
      past: stack.past.slice(0, -1),
      future: [current, ...stack.future.slice(0, 24)],
    },
  };
}

export function redoBoardHistory(
  board: CanvasStudyBoard,
  stack: BoardHistoryStack
): { board: CanvasStudyBoard; stack: BoardHistoryStack } {
  if (stack.future.length === 0) return { board, stack };
  const next = stack.future[0];
  const current = captureBoardSnapshot(board);
  return {
    board: {
      ...board,
      ...next,
      updatedAt: Date.now(),
    },
    stack: {
      past: [...stack.past.slice(-24), current],
      future: stack.future.slice(1),
    },
  };
}

export function removeTabReferencesFromBoards(
  boards: CanvasStudyBoard[],
  tabId: string
): CanvasStudyBoard[] {
  return boards.map((b) => ({
    ...b,
    cards: b.cards.filter((c) => c.tabId !== tabId),
    connectors: b.connectors.filter((cn) => cn.fromId !== tabId && cn.toId !== tabId),
  }));
}

export function ensureWorkspaceBoards(state: CanvasWorkspaceState): {
  boards: CanvasStudyBoard[];
  activeBoardId: string;
} {
  const validTabIds = new Set(state.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const rawBoards = Array.isArray(state.boards) ? state.boards : [];

  if (rawBoards.length === 0) {
    const baseBoard = createDefaultBoard(DEFAULT_BOARD_ID, 'Main Study Desk');
    baseBoard.cards = computeAutoLayoutPositions(state.tabs);
    return {
      boards: [baseBoard],
      activeBoardId: baseBoard.id,
    };
  }

  const sanitized: CanvasStudyBoard[] = rawBoards.map((b) => {
    const cards = (Array.isArray(b.cards) ? b.cards : [])
      .filter((c) => validTabIds.has(c.tabId))
      .map((c, idx) => ({
        ...c,
        x: Number.isFinite(c.x) ? c.x : 48 + idx * 40,
        y: Number.isFinite(c.y) ? c.y : 48 + idx * 40,
        w: Math.max(280, Number.isFinite(c.w) ? c.w : 440),
        h: Math.max(220, Number.isFinite(c.h) ? c.h : 420),
        zIndex: Number.isFinite(c.zIndex) ? c.zIndex : 10 + idx,
      }));
    const stickies = Array.isArray(b.stickies) ? b.stickies : [];
    const nodes = Array.isArray(b.nodes) ? b.nodes : [];
    const validNodes = new Set([
      ...cards.map((c) => c.tabId),
      ...stickies.map((s) => s.id),
      ...nodes.map((n) => n.id),
    ]);
    const connectors: CanvasBoardConnector[] = (Array.isArray(b.connectors) ? b.connectors : []).filter(
      (cn) => validNodes.has(cn.fromId) && validNodes.has(cn.toId) && cn.fromId !== cn.toId
    );
    return {
      ...b,
      viewport: {
        panX: Number.isFinite(b.viewport?.panX) ? b.viewport.panX : 0,
        panY: Number.isFinite(b.viewport?.panY) ? b.viewport.panY : 0,
        zoom: clampBoardZoom(b.viewport?.zoom ?? 1),
      },
      cards,
      stickies,
      nodes,
      zones: Array.isArray(b.zones) ? b.zones : [],
      connectors,
      updatedAt: Number.isFinite(b.updatedAt) ? b.updatedAt : Date.now(),
    };
  });

  const activeBoardId =
    state.activeBoardId && sanitized.some((b) => b.id === state.activeBoardId)
      ? state.activeBoardId
      : sanitized[0].id;

  return {
    boards: sanitized,
    activeBoardId,
  };
}

export type BoardResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export function clampBoardCardResize(
  card: { x: number; y: number; w: number; h: number },
  edge: BoardResizeEdge,
  deltaX: number,
  deltaY: number,
  minW = 280,
  minH = 220
): { x: number; y: number; w: number; h: number } {
  let { x, y, w, h } = card;

  if (edge.includes('e')) {
    w = Math.max(minW, Math.round(card.w + deltaX));
  }
  if (edge.includes('s')) {
    h = Math.max(minH, Math.round(card.h + deltaY));
  }
  if (edge.includes('w')) {
    const nextW = Math.max(minW, Math.round(card.w - deltaX));
    const appliedDx = card.w - nextW;
    x = Math.round(card.x + appliedDx);
    w = nextW;
  }
  if (edge.includes('n')) {
    const nextH = Math.max(minH, Math.round(card.h - deltaY));
    const appliedDy = card.h - nextH;
    y = Math.round(card.y + appliedDy);
    h = nextH;
  }

  return { x, y, w, h };
}

export function doBoardRectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  minOverlapPx = 8
): boolean {
  const overlapW = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const overlapH = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return overlapW > minOverlapPx && overlapH > minOverlapPx;
}

export function findOverlappingCardsForTab(
  cards: CanvasBoardCardLayout[],
  tabId: string
): CanvasBoardCardLayout[] {
  const target = cards.find((c) => c.tabId === tabId);
  if (!target) return [];
  const targetRect = {
    x: target.x,
    y: target.y,
    w: target.w,
    h: target.collapsed ? 44 : target.h,
  };
  return cards
    .filter((c) => c.tabId !== tabId)
    .filter((c) =>
      doBoardRectsOverlap(targetRect, {
        x: c.x,
        y: c.y,
        w: c.w,
        h: c.collapsed ? 44 : c.h,
      })
    )
    .sort((a, b) => b.zIndex - a.zIndex);
}

export function sendBoardCardToBack(
  board: CanvasStudyBoard,
  tabId: string
): CanvasStudyBoard {
  const others = board.cards.filter((c) => c.tabId !== tabId);
  if (others.length === 0) return board;
  const minZ = others.reduce((m, c) => Math.min(m, c.zIndex), others[0].zIndex);
  const nextZ = minZ - 1;
  if (nextZ >= 1) {
    return {
      ...board,
      cards: board.cards.map((c) => (c.tabId === tabId ? { ...c, zIndex: nextZ } : c)),
      updatedAt: Date.now(),
    };
  }
  const ordered = [
    ...board.cards.filter((c) => c.tabId === tabId),
    ...[...board.cards.filter((c) => c.tabId !== tabId)].sort((a, b) => a.zIndex - b.zIndex),
  ];
  return {
    ...board,
    cards: ordered.map((c, idx) => ({ ...c, zIndex: 10 + idx })),
    updatedAt: Date.now(),
  };
}

export function cycleOverlapFocus(
  board: CanvasStudyBoard,
  tabId: string
): { board: CanvasStudyBoard; nextFrontTabId: string | null } {
  const overlapping = findOverlappingCardsForTab(board.cards, tabId);
  if (overlapping.length === 0) return { board, nextFrontTabId: null };
  const targetSibling = overlapping[0];
  const maxZ = getMaxCardZIndex(board);
  return {
    nextFrontTabId: targetSibling.tabId,
    board: {
      ...board,
      cards: board.cards.map((c) =>
        c.tabId === targetSibling.tabId ? { ...c, zIndex: maxZ + 1 } : c
      ),
      updatedAt: Date.now(),
    },
  };
}

export function cascadeOverlappingCluster(
  board: CanvasStudyBoard,
  seedTabId: string,
  offsetStep = 36
): CanvasStudyBoard {
  const overlapping = findOverlappingCardsForTab(board.cards, seedTabId);
  if (overlapping.length === 0) return board;
  const seed = board.cards.find((c) => c.tabId === seedTabId);
  if (!seed) return board;

  const cluster = [seed, ...overlapping].sort((a, b) => a.zIndex - b.zIndex);
  const baseX = Math.min(...cluster.map((c) => c.x));
  const baseY = Math.min(...cluster.map((c) => c.y));
  const baseZ = getMaxCardZIndex(board) + 1;

  const updates = new Map<string, { x: number; y: number; zIndex: number }>();
  cluster.forEach((c, idx) => {
    updates.set(c.tabId, {
      x: Math.round(baseX + idx * offsetStep),
      y: Math.round(baseY + idx * offsetStep),
      zIndex: baseZ + idx,
    });
  });

  return {
    ...board,
    cards: board.cards.map((c) => {
      const upd = updates.get(c.tabId);
      return upd ? { ...c, ...upd } : c;
    }),
    updatedAt: Date.now(),
  };
}

export function snapBoardCoord(val: number, gridSize = 24): number {
  if (!Number.isFinite(val) || gridSize <= 1) return Math.round(val || 0);
  return Math.round(val / gridSize) * gridSize;
}

export function snapBoardRect<T extends { x: number; y: number }>(
  rect: T,
  enabled: boolean,
  gridSize = 24
): T {
  if (!enabled) return rect;
  return {
    ...rect,
    x: snapBoardCoord(rect.x, gridSize),
    y: snapBoardCoord(rect.y, gridSize),
  };
}

export function bringBoardStickyToFront(
  board: CanvasStudyBoard,
  stickyId: string
): CanvasStudyBoard {
  const target = board.stickies.find((s) => s.id === stickyId);
  if (!target) return board;
  const maxZ = getMaxCardZIndex(board);
  if (
    target.zIndex >= maxZ &&
    board.stickies.filter((s) => s.zIndex === maxZ).length <= 1 &&
    !board.cards.some((c) => c.zIndex >= maxZ)
  ) {
    return board;
  }
  return {
    ...board,
    stickies: board.stickies.map((s) => (s.id === stickyId ? { ...s, zIndex: maxZ + 1 } : s)),
    updatedAt: Date.now(),
  };
}

export function bringBoardCustomNodeToFront(
  board: CanvasStudyBoard,
  nodeId: string
): CanvasStudyBoard {
  const target = (board.nodes || []).find((n) => n.id === nodeId);
  if (!target) return board;
  const maxZ = getMaxCardZIndex(board);
  return {
    ...board,
    nodes: (board.nodes || []).map((n) => (n.id === nodeId ? { ...n, zIndex: maxZ + 1 } : n)),
    updatedAt: Date.now(),
  };
}

export function toggleAllBoardCardsCollapsed(
  board: CanvasStudyBoard,
  collapsed?: boolean
): CanvasStudyBoard {
  if (board.cards.length === 0) return board;
  const targetState =
    collapsed !== undefined ? collapsed : board.cards.some((c) => !c.collapsed);
  return {
    ...board,
    cards: board.cards.map((c) => ({ ...c, collapsed: targetState })),
    updatedAt: Date.now(),
  };
}
