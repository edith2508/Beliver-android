import { resolveVideoProgressKey, sortCanvasTabsWithPins } from './canvasHelpers';
import { ensureWorkspaceBoards } from './canvasBoardEngine';
import { clampFloatingRect, type PaneIndex4, type WorkspaceBounds } from './canvasWindowManager';
import type {
  CanvasArrangementSuggestion,
  CanvasExtendedWindow,
  CanvasExtendedWing,
  CanvasFloatingWindow,
  CanvasLayoutMode,
  CanvasPresentationMode,
  CanvasSplitBranchNode,
  CanvasSplitLeafNode,
  CanvasSplitNode,
  CanvasTab,
  CanvasTabKind,
  CanvasVirtualViewport,
  CanvasWindowMetric,
  CanvasWorkspaceLayoutSnapshot,
  CanvasWorkspaceState,
} from '../types/study';

export interface ContentMinSize {
  minW: number;
  minH: number;
}

export const MIN_CONTENT_DIMENSIONS: Record<CanvasTabKind, ContentMinSize> = {
  note: { minW: 260, minH: 220 },
  a4: { minW: 300, minH: 260 },
  doc: { minW: 270, minH: 240 },
  youtube: { minW: 280, minH: 180 },
  web: { minW: 290, minH: 220 },
  spatial: { minW: 320, minH: 240 },
  flashcard: { minW: 260, minH: 220 },
  mcq: { minW: 280, minH: 240 },
  quiz: { minW: 280, minH: 240 },
  mindmap: { minW: 290, minH: 220 },
  slides: { minW: 280, minH: 200 },
  cheatsheet: { minW: 260, minH: 200 },
  launchpad: { minW: 300, minH: 260 },
};

export interface SplitLeafRect {
  leafId: string;
  tabId: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

let nodeSeq = 0;
export function nextSplitNodeId(prefix = 'snode'): string {
  nodeSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${nodeSeq}-${Math.random().toString(36).slice(2, 5)}`;
}

export function createSplitLeaf(tabId: string | null, id?: string): CanvasSplitLeafNode {
  return {
    id: id || nextSplitNodeId('leaf'),
    type: 'leaf',
    tabId,
  };
}

export function collectSplitLeaves(node?: CanvasSplitNode | null): CanvasSplitLeafNode[] {
  if (!node) return [];
  if (node.type === 'leaf') return [node];
  return [...collectSplitLeaves(node.children[0]), ...collectSplitLeaves(node.children[1])];
}

export function findLeafById(node: CanvasSplitNode | undefined | null, leafId: string): CanvasSplitLeafNode | null {
  if (!node) return null;
  if (node.type === 'leaf') return node.id === leafId ? node : null;
  return findLeafById(node.children[0], leafId) || findLeafById(node.children[1], leafId);
}

export function findLeafByTabId(node: CanvasSplitNode | undefined | null, tabId: string): CanvasSplitLeafNode | null {
  if (!node) return null;
  if (node.type === 'leaf') return node.tabId === tabId ? node : null;
  return findLeafByTabId(node.children[0], tabId) || findLeafByTabId(node.children[1], tabId);
}

export function findBranchById(
  node: CanvasSplitNode | undefined | null,
  branchId: string
): CanvasSplitBranchNode | null {
  if (!node || node.type === 'leaf') return null;
  if (node.id === branchId) return node;
  return findBranchById(node.children[0], branchId) || findBranchById(node.children[1], branchId);
}

export function setLeafTab(node: CanvasSplitNode, leafId: string, tabId: string | null): CanvasSplitNode {
  if (node.type === 'leaf') {
    return node.id === leafId ? { ...node, tabId } : node;
  }
  return {
    ...node,
    children: [setLeafTab(node.children[0], leafId, tabId), setLeafTab(node.children[1], leafId, tabId)],
  };
}

export function swapLeafTabs(node: CanvasSplitNode, leafIdA: string, leafIdB: string): CanvasSplitNode {
  if (leafIdA === leafIdB) return node;
  const leafA = findLeafById(node, leafIdA);
  const leafB = findLeafById(node, leafIdB);
  if (!leafA || !leafB) return node;
  const tabA = leafA.tabId;
  const tabB = leafB.tabId;
  let next = setLeafTab(node, leafIdA, tabB);
  next = setLeafTab(next, leafIdB, tabA);
  return next;
}

export function splitLeafWithTab(
  root: CanvasSplitNode,
  targetLeafId: string,
  newTabId: string | null,
  direction: 'row' | 'col',
  insertFirst = false,
  initialRatio = 50
): { root: CanvasSplitNode; newLeafId: string } {
  const newLeaf = createSplitLeaf(newTabId);
  const ratio = Math.min(82, Math.max(18, Math.round(initialRatio * 10) / 10));

  const walk = (node: CanvasSplitNode): CanvasSplitNode => {
    if (node.type === 'leaf') {
      if (node.id !== targetLeafId) return node;
      return {
        id: nextSplitNodeId('branch'),
        type: 'branch',
        direction,
        ratio,
        children: insertFirst ? [newLeaf, node] : [node, newLeaf],
      };
    }
    return {
      ...node,
      children: [walk(node.children[0]), walk(node.children[1])],
    };
  };

  return { root: walk(root), newLeafId: newLeaf.id };
}

export function removeLeafFromSplit(node: CanvasSplitNode, leafId: string): CanvasSplitNode | null {
  if (node.type === 'leaf') {
    return node.id === leafId ? null : node;
  }
  const [left, right] = node.children;
  if (left.type === 'leaf' && left.id === leafId) return right;
  if (right.type === 'leaf' && right.id === leafId) return left;

  const nextLeft = removeLeafFromSplit(left, leafId);
  if (nextLeft !== left) {
    return nextLeft ? { ...node, children: [nextLeft, right] } : right;
  }
  const nextRight = removeLeafFromSplit(right, leafId);
  if (nextRight !== right) {
    return nextRight ? { ...node, children: [left, nextRight] } : left;
  }
  return node;
}

export function removeTabIdFromSplit(node: CanvasSplitNode, tabId: string): CanvasSplitNode | null {
  const leaf = findLeafByTabId(node, tabId);
  if (!leaf) return node;
  return removeLeafFromSplit(node, leaf.id);
}

export function computeSubtreeMinSize(
  node: CanvasSplitNode,
  tabMap: Map<string, CanvasTab>
): ContentMinSize {
  if (node.type === 'leaf') {
    const tab = node.tabId ? tabMap.get(node.tabId) : undefined;
    if (!tab) return { minW: 240, minH: 180 };
    return MIN_CONTENT_DIMENSIONS[tab.kind] || { minW: 260, minH: 200 };
  }
  const a = computeSubtreeMinSize(node.children[0], tabMap);
  const b = computeSubtreeMinSize(node.children[1], tabMap);
  if (node.direction === 'row') {
    return {
      minW: a.minW + b.minW + 8,
      minH: Math.max(a.minH, b.minH),
    };
  }
  return {
    minW: Math.max(a.minW, b.minW),
    minH: a.minH + b.minH + 8,
  };
}

export function clampBranchRatioForBounds(
  branch: CanvasSplitBranchNode,
  proposedRatio: number,
  branchBounds: WorkspaceBounds,
  tabMap: Map<string, CanvasTab>
): number {
  const aMin = computeSubtreeMinSize(branch.children[0], tabMap);
  const bMin = computeSubtreeMinSize(branch.children[1], tabMap);
  const totalAxis = branch.direction === 'row' ? branchBounds.width : branchBounds.height;
  const reqA = branch.direction === 'row' ? aMin.minW : aMin.minH;
  const reqB = branch.direction === 'row' ? bMin.minW : bMin.minH;

  if (!Number.isFinite(totalAxis) || totalAxis <= 60) {
    return Math.min(85, Math.max(15, Math.round(proposedRatio * 10) / 10));
  }

  let minPct = (reqA / totalAxis) * 100;
  let maxPct = 100 - (reqB / totalAxis) * 100;

  if (minPct > maxPct) {
    // Graceful proportional split if container is tighter than combined minimums
    const sum = reqA + reqB;
    const balanced = sum > 0 ? (reqA / sum) * 100 : 50;
    return Math.min(82, Math.max(18, Math.round(balanced * 10) / 10));
  }

  minPct = Math.max(12, minPct);
  maxPct = Math.min(88, maxPct);
  const clamped = Math.min(maxPct, Math.max(minPct, proposedRatio));
  return Math.round(clamped * 10) / 10;
}

export function updateSplitBranchRatio(
  root: CanvasSplitNode,
  branchId: string,
  proposedRatio: number,
  tabs: CanvasTab[],
  stageBounds: WorkspaceBounds
): CanvasSplitNode {
  const tabMap = new Map(tabs.map((t) => [t.id, t]));

  const walk = (node: CanvasSplitNode, curBounds: WorkspaceBounds): CanvasSplitNode => {
    if (node.type === 'leaf') return node;
    if (node.id === branchId) {
      const clamped = clampBranchRatioForBounds(node, proposedRatio, curBounds, tabMap);
      return { ...node, ratio: clamped };
    }
    const firstBounds: WorkspaceBounds =
      node.direction === 'row'
        ? { width: (curBounds.width * node.ratio) / 100, height: curBounds.height }
        : { width: curBounds.width, height: (curBounds.height * node.ratio) / 100 };
    const secondBounds: WorkspaceBounds =
      node.direction === 'row'
        ? { width: (curBounds.width * (100 - node.ratio)) / 100, height: curBounds.height }
        : { width: curBounds.width, height: (curBounds.height * (100 - node.ratio)) / 100 };

    return {
      ...node,
      children: [walk(node.children[0], firstBounds), walk(node.children[1], secondBounds)],
    };
  };

  return walk(root, stageBounds);
}

export function computeSplitTreeRects(
  root: CanvasSplitNode | undefined | null,
  bounds: WorkspaceBounds
): SplitLeafRect[] {
  if (!root) return [];
  const results: SplitLeafRect[] = [];
  const walk = (node: CanvasSplitNode, x: number, y: number, w: number, h: number) => {
    if (node.type === 'leaf') {
      results.push({ leafId: node.id, tabId: node.tabId, x, y, w, h });
      return;
    }
    const r = Math.min(88, Math.max(12, node.ratio)) / 100;
    if (node.direction === 'row') {
      const w0 = w * r;
      walk(node.children[0], x, y, w0, h);
      walk(node.children[1], x + w0, y, w - w0, h);
    } else {
      const h0 = h * r;
      walk(node.children[0], x, y, w, h0);
      walk(node.children[1], x, y + h0, w, h - h0);
    }
  };
  walk(root, 0, 0, Math.max(1, bounds.width), Math.max(1, bounds.height));
  return results;
}

export interface AdaptiveElasticFitResult {
  adaptedTree: CanvasSplitNode;
  overflowTabIds: string[];
  wasAdapted: boolean;
}

export function solveElasticWorkspaceFit(params: {
  splitTree: CanvasSplitNode;
  tabs: CanvasTab[];
  bounds: WorkspaceBounds;
  activeSplitLeafId?: string;
}): AdaptiveElasticFitResult {
  const { splitTree, tabs, bounds, activeSplitLeafId } = params;
  const tabMap = new Map(tabs.map((t) => [t.id, t]));
  let working = splitTree;
  const overflowTabIds: string[] = [];

  const fitsBounds = (node: CanvasSplitNode): boolean => {
    const req = computeSubtreeMinSize(node, tabMap);
    const leaves = collectSplitLeaves(node);
    if (leaves.length <= 1) return true;
    // Narrow mobile/tablet guard + content minimum width/height check
    if (bounds.width < 640 && leaves.length > 1) return false;
    return req.minW <= bounds.width + 16 && req.minH <= bounds.height + 16;
  };

  let guard = 0;
  while (!fitsBounds(working) && guard < 12) {
    guard += 1;
    const leaves = collectSplitLeaves(working);
    if (leaves.length <= 1) break;
    // Prefer offloading non-active, right/bottom-most leaves first
    const candidate =
      [...leaves].reverse().find((l) => l.id !== activeSplitLeafId) || leaves[leaves.length - 1];
    if (candidate.tabId) {
      overflowTabIds.push(candidate.tabId);
    }
    const pruned = removeLeafFromSplit(working, candidate.id);
    if (!pruned) break;
    working = pruned;
  }

  return {
    adaptedTree: working,
    overflowTabIds,
    wasAdapted: overflowTabIds.length > 0,
  };
}

export function buildSplitTreeFromLegacy(params: {
  layoutMode: CanvasLayoutMode;
  paneTabIds: Array<string | null>;
  splitRatio?: number;
  secondarySplitRatio?: number;
  tripleLayoutOrientation?: 'left-stack' | 'right-stack';
  quadRatios?: { colPct: number; leftRowPct: number; rightRowPct: number };
}): CanvasSplitNode {
  const p0 = params.paneTabIds[0] ?? null;
  const p1 = params.paneTabIds[1] ?? null;
  const p2 = params.paneTabIds[2] ?? null;
  const p3 = params.paneTabIds[3] ?? null;
  const r1 = Math.min(85, Math.max(15, Number(params.splitRatio) || 54));
  const r2 = Math.min(80, Math.max(20, Number(params.secondarySplitRatio) || 50));

  if (params.layoutMode === 'single') {
    return createSplitLeaf(p0, 'leaf-0');
  }
  if (params.layoutMode === 'dual-h') {
    return {
      id: 'branch-root',
      type: 'branch',
      direction: 'col',
      ratio: r1,
      children: [createSplitLeaf(p0, 'leaf-0'), createSplitLeaf(p1, 'leaf-1')],
    };
  }
  if (params.layoutMode === 'triple-col') {
    return {
      id: 'branch-root',
      type: 'branch',
      direction: 'row',
      ratio: Math.min(60, Math.max(20, r1)),
      children: [
        createSplitLeaf(p0, 'leaf-0'),
        {
          id: 'branch-right',
          type: 'branch',
          direction: 'row',
          ratio: 50,
          children: [createSplitLeaf(p1, 'leaf-1'), createSplitLeaf(p2, 'leaf-2')],
        },
      ],
    };
  }
  if (params.layoutMode === 'triple-row') {
    return {
      id: 'branch-root',
      type: 'branch',
      direction: 'col',
      ratio: Math.min(60, Math.max(20, r1)),
      children: [
        createSplitLeaf(p0, 'leaf-0'),
        {
          id: 'branch-bottom',
          type: 'branch',
          direction: 'col',
          ratio: 50,
          children: [createSplitLeaf(p1, 'leaf-1'), createSplitLeaf(p2, 'leaf-2')],
        },
      ],
    };
  }
  if (params.layoutMode === 'triple') {
    const stackNode: CanvasSplitBranchNode = {
      id: 'branch-stack',
      type: 'branch',
      direction: 'col',
      ratio: r2,
      children: [createSplitLeaf(p1, 'leaf-1'), createSplitLeaf(p2, 'leaf-2')],
    };
    const isRightStack = params.tripleLayoutOrientation === 'right-stack';
    return {
      id: 'branch-root',
      type: 'branch',
      direction: 'row',
      ratio: r1,
      children: isRightStack
        ? [createSplitLeaf(p0, 'leaf-0'), stackNode]
        : [stackNode, createSplitLeaf(p0, 'leaf-0')],
    };
  }
  if (params.layoutMode === 'quad') {
    const qr = params.quadRatios || { colPct: 50, leftRowPct: 50, rightRowPct: 50 };
    return {
      id: 'branch-root',
      type: 'branch',
      direction: 'row',
      ratio: qr.colPct,
      children: [
        {
          id: 'branch-left',
          type: 'branch',
          direction: 'col',
          ratio: qr.leftRowPct,
          children: [createSplitLeaf(p0, 'leaf-0'), createSplitLeaf(p2, 'leaf-2')],
        },
        {
          id: 'branch-right',
          type: 'branch',
          direction: 'col',
          ratio: qr.rightRowPct,
          children: [createSplitLeaf(p1, 'leaf-1'), createSplitLeaf(p3, 'leaf-3')],
        },
      ],
    };
  }

  // dual-v or oneplus-focus
  return {
    id: 'branch-root',
    type: 'branch',
    direction: 'row',
    ratio: params.layoutMode === 'oneplus-focus' ? Math.max(60, r1) : r1,
    children: [createSplitLeaf(p0, 'leaf-0'), createSplitLeaf(p1, 'leaf-1')],
  };
}

export function deriveLegacyFieldsFromSplitTree(
  splitTree: CanvasSplitNode,
  activeSplitLeafId?: string,
  prevLayoutMode?: CanvasLayoutMode
): {
  paneTabIds: [string | null, string | null, string | null, string | null];
  activePaneIndex: PaneIndex4;
  layoutMode: CanvasLayoutMode;
} {
  const leaves = collectSplitLeaves(splitTree);
  const paneTabIds: [string | null, string | null, string | null, string | null] = [
    leaves[0]?.tabId ?? null,
    leaves[1]?.tabId ?? null,
    leaves[2]?.tabId ?? null,
    leaves[3]?.tabId ?? null,
  ];
  const activeIdxRaw = leaves.findIndex((l) => l.id === activeSplitLeafId);
  const activePaneIndex: PaneIndex4 =
    activeIdxRaw === 1 ? 1 : activeIdxRaw === 2 ? 2 : activeIdxRaw === 3 ? 3 : 0;

  let layoutMode: CanvasLayoutMode = prevLayoutMode || 'dual-v';
  if (leaves.length <= 1) layoutMode = 'single';
  else if (leaves.length === 2) {
    layoutMode =
      splitTree.type === 'branch' && splitTree.direction === 'col'
        ? 'dual-h'
        : prevLayoutMode === 'oneplus-focus'
          ? 'oneplus-focus'
          : 'dual-v';
  } else if (leaves.length === 3) {
    layoutMode = 'triple';
  } else {
    layoutMode = 'quad';
  }

  return { paneTabIds, activePaneIndex, layoutMode };
}

export function sanitizeSplitTreeAgainstTabs(
  node: CanvasSplitNode,
  validTabIds: Set<string>
): CanvasSplitNode {
  if (node.type === 'leaf') {
    return {
      ...node,
      tabId: node.tabId && validTabIds.has(node.tabId) ? node.tabId : null,
    };
  }
  return {
    ...node,
    ratio: Math.min(88, Math.max(12, Number(node.ratio) || 50)),
    children: [
      sanitizeSplitTreeAgainstTabs(node.children[0], validTabIds),
      sanitizeSplitTreeAgainstTabs(node.children[1], validTabIds),
    ],
  };
}

export function computeSupportingTabIds(params: {
  tabs: CanvasTab[];
  splitTree: CanvasSplitNode;
  floatingWindows?: CanvasFloatingWindow[];
  extendedWindows?: CanvasExtendedWindow[];
  explicitSupportingIds?: string[];
}): string[] {
  const validIds = new Set(params.tabs.filter((t) => t.kind !== 'launchpad').map((t) => t.id));
  const stageTabIds = new Set(
    collectSplitLeaves(params.splitTree)
      .map((l) => l.tabId)
      .filter((id): id is string => Boolean(id))
  );
  const floatingIds = new Set((params.floatingWindows || []).map((f) => f.tabId));
  const extendedIds = new Set((params.extendedWindows || []).map((e) => e.tabId));

  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const id of params.explicitSupportingIds || []) {
    if (
      validIds.has(id) &&
      !stageTabIds.has(id) &&
      !floatingIds.has(id) &&
      !extendedIds.has(id) &&
      !seen.has(id)
    ) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const t of params.tabs) {
    if (t.kind === 'launchpad') continue;
    if (
      !stageTabIds.has(t.id) &&
      !floatingIds.has(t.id) &&
      !extendedIds.has(t.id) &&
      !seen.has(t.id)
    ) {
      seen.add(t.id);
      ordered.push(t.id);
    }
  }
  return ordered;
}

export function migrateCanvasWorkspaceV2ToV3(
  raw?: Partial<CanvasWorkspaceState> | null
): CanvasWorkspaceState {
  const rawTabs = Array.isArray(raw?.tabs)
    ? raw!.tabs.filter(
        (t) =>
          !(
            t.kind === 'web' &&
            t.temporary &&
            (t.url || '').includes('en.wikipedia.org/wiki/Main_Page')
          )
      )
    : [];
  let tabs = sortCanvasTabsWithPins(rawTabs);

  const rawLayoutMode: CanvasLayoutMode = raw?.layoutMode || 'dual-v';
  const rawPanes = Array.isArray(raw?.paneTabIds) ? raw!.paneTabIds : [tabs[0]?.id || null, null, null, null];
  const normalizedPanes: [string | null, string | null, string | null, string | null] = [
    rawPanes[0] || null,
    rawPanes[1] || null,
    rawPanes[2] || null,
    rawPanes[3] || null,
  ];

  // Ensure boards exist before creating a spatial tab if migrating from Canvas 2.0 board mode
  const hasExplicitEmptyBoards = Array.isArray(raw?.boards) && raw!.boards.length === 0;
  const ensuredBoards = hasExplicitEmptyBoards
    ? { boards: [] as NonNullable<CanvasWorkspaceState['boards']>, activeBoardId: '' }
    : ensureWorkspaceBoards({
        tabs,
        paneTabIds: normalizedPanes,
        activePaneIndex: 0,
        layoutMode: rawLayoutMode,
        splitRatio: raw?.splitRatio || 54,
        boards: raw?.boards,
        activeBoardId: raw?.activeBoardId,
      } as CanvasWorkspaceState);

  const wasLegacyBoardMode = !raw?.canvasV3MigratedAt && raw?.viewMode === 'board';
  if (wasLegacyBoardMode) {
    const activeBoard =
      ensuredBoards.boards.find((b) => b.id === ensuredBoards.activeBoardId) || ensuredBoards.boards[0];
    if (activeBoard && !tabs.some((t) => t.kind === 'spatial' && t.entityId === activeBoard.id)) {
      const spatialTab: CanvasTab = {
        id: `ctab-spatial-${activeBoard.id}`,
        kind: 'spatial',
        entityId: activeBoard.id,
        title: activeBoard.name || 'Spatial Desk',
        subjectId: activeBoard.subjectId,
        topicId: activeBoard.topicId,
        pinned: false,
      };
      tabs = sortCanvasTabsWithPins([spatialTab, ...tabs]);
      normalizedPanes[0] = spatialTab.id;
    }
  }

  const validIds = new Set(tabs.map((t) => t.id));
  const floatingWindows: CanvasFloatingWindow[] = (
    Array.isArray(raw?.floatingWindows) ? raw!.floatingWindows : []
  ).filter((fw) => fw && validIds.has(fw.tabId));

  let splitTree: CanvasSplitNode;
  if (raw?.splitTree) {
    splitTree = sanitizeSplitTreeAgainstTabs(raw.splitTree, validIds);
  } else {
    splitTree = buildSplitTreeFromLegacy({
      layoutMode: wasLegacyBoardMode ? 'single' : rawLayoutMode,
      paneTabIds: normalizedPanes,
      splitRatio: raw?.splitRatio,
      secondarySplitRatio: raw?.secondarySplitRatio,
      tripleLayoutOrientation: raw?.tripleLayoutOrientation,
      quadRatios: raw?.quadRatios,
    });
  }

  const leaves = collectSplitLeaves(splitTree);
  const activeSplitLeafId =
    raw?.activeSplitLeafId && leaves.some((l) => l.id === raw.activeSplitLeafId)
      ? raw.activeSplitLeafId
      : leaves[0]?.id || 'leaf-0';

  const presentationMode: CanvasPresentationMode =
    raw?.presentationMode === 'focus' || raw?.presentationMode === 'split' || raw?.presentationMode === 'freeform'
      ? raw.presentationMode
      : leaves.length <= 1
        ? 'focus'
        : 'split';

  const legacySync = deriveLegacyFieldsFromSplitTree(splitTree, activeSplitLeafId, rawLayoutMode);
  const stageTabIdSet = new Set(
    leaves.map((l) => l.tabId).filter((id): id is string => Boolean(id))
  );
  const floatingIdSet = new Set(floatingWindows.map((f) => f.tabId));
  const extendedWindows: CanvasExtendedWindow[] = (
    Array.isArray(raw?.extendedWindows) ? raw!.extendedWindows : []
  ).filter(
    (ew) => ew && validIds.has(ew.tabId) && !stageTabIdSet.has(ew.tabId) && !floatingIdSet.has(ew.tabId)
  );
  const supportingTabIds = computeSupportingTabIds({
    tabs,
    splitTree,
    floatingWindows,
    extendedWindows,
    explicitSupportingIds: raw?.supportingTabIds,
  });

  const expandedNodeId =
    raw?.expandedNodeId && findLeafById(splitTree, raw.expandedNodeId) ? raw.expandedNodeId : null;

  return {
    ...(raw as CanvasWorkspaceState),
    tabs,
    paneTabIds: legacySync.paneTabIds,
    activePaneIndex: legacySync.activePaneIndex,
    layoutMode: legacySync.layoutMode,
    splitRatio: Math.min(85, Math.max(15, Number(raw?.splitRatio) || 54)),
    secondarySplitRatio: Math.min(80, Math.max(20, Number(raw?.secondarySplitRatio) || 50)),
    tripleLayoutOrientation: raw?.tripleLayoutOrientation === 'right-stack' ? 'right-stack' : 'left-stack',
    viewMode: 'studio',
    presentationMode,
    splitTree,
    activeSplitLeafId,
    expandedNodeId,
    supportingTabIds,
    extendedWindows,
    virtualViewport: raw?.virtualViewport || {
      offsetX: 0,
      offsetY: 0,
      activeWing: 'center',
      focusedExtendedTabId: null,
    },
    windowMetrics: raw?.windowMetrics || {},
    hibernatedTabIds: Array.isArray(raw?.hibernatedTabIds)
      ? raw!.hibernatedTabIds.filter((id) => validIds.has(id))
      : [],
    canvasV3MigratedAt: raw?.canvasV3MigratedAt || Date.now(),
    boards: ensuredBoards.boards,
    activeBoardId: ensuredBoards.activeBoardId,
    floatingWindows,
    closedTabs: Array.isArray(raw?.closedTabs) ? raw!.closedTabs.slice(0, 15) : [],
    savedWorkspaces: Array.isArray(raw?.savedWorkspaces) ? raw!.savedWorkspaces : [],
    recentlyOpened: Array.isArray(raw?.recentlyOpened) ? raw!.recentlyOpened.slice(0, 20) : [],
    tabViewStates: raw?.tabViewStates || {},
    favoriteLaunchIds: Array.isArray(raw?.favoriteLaunchIds) ? raw!.favoriteLaunchIds : [],
    recentLaunchIds: Array.isArray(raw?.recentLaunchIds) ? raw!.recentLaunchIds.slice(0, 20) : [],
    materialLinks: Array.isArray(raw?.materialLinks) ? raw!.materialLinks : [],
    syncRules: Array.isArray(raw?.syncRules) ? raw!.syncRules : [],
    topicQuests: raw?.topicQuests || {},
    videoProgressMap: raw?.videoProgressMap || {},
    videoSessions: raw?.videoSessions || {},
    videoAudioPolicy: raw?.videoAudioPolicy || 'pause-others',
    autoFloatPlayingVideo: raw?.autoFloatPlayingVideo !== false,
    autoFloatPausedVideo: Boolean(raw?.autoFloatPausedVideo),
    layoutHistory: Array.isArray(raw?.layoutHistory) ? raw!.layoutHistory.slice(-20) : [],
    layoutFuture: Array.isArray(raw?.layoutFuture) ? raw!.layoutFuture.slice(0, 20) : [],
  };
}

export function captureFluidSnapshot(state: CanvasWorkspaceState): CanvasWorkspaceLayoutSnapshot {
  return {
    layoutMode: state.layoutMode,
    paneTabIds: [...state.paneTabIds] as [string | null, string | null, string | null, string | null],
    activePaneIndex: state.activePaneIndex,
    splitRatio: state.splitRatio,
    secondarySplitRatio: state.secondarySplitRatio,
    tripleLayoutOrientation: state.tripleLayoutOrientation,
    quadRatios: state.quadRatios ? { ...state.quadRatios } : undefined,
    viewMode: state.viewMode,
    presentationMode: state.presentationMode,
    splitTree: state.splitTree ? structuredClone(state.splitTree) : undefined,
    activeSplitLeafId: state.activeSplitLeafId,
    supportingTabIds: [...(state.supportingTabIds || [])],
    extendedWindows: (state.extendedWindows || []).map((w) => ({ ...w })),
    virtualViewport: state.virtualViewport ? { ...state.virtualViewport } : undefined,
    windowMetrics: state.windowMetrics ? structuredClone(state.windowMetrics) : undefined,
  };
}

export function pushFluidHistory(
  prev: CanvasWorkspaceState,
  next: CanvasWorkspaceState
): CanvasWorkspaceState {
  const prevSnap = captureFluidSnapshot(prev);
  const nextSnap = captureFluidSnapshot(next);
  if (JSON.stringify(prevSnap) === JSON.stringify(nextSnap)) {
    return next;
  }
  const history = [...(prev.layoutHistory || []), prevSnap].slice(-20);
  return {
    ...next,
    layoutHistory: history,
    layoutFuture: [],
  };
}

export function syncFluidState(state: CanvasWorkspaceState): CanvasWorkspaceState {
  const splitTree =
    state.splitTree ||
    buildSplitTreeFromLegacy({
      layoutMode: state.layoutMode,
      paneTabIds: state.paneTabIds,
      splitRatio: state.splitRatio,
      secondarySplitRatio: state.secondarySplitRatio,
      tripleLayoutOrientation: state.tripleLayoutOrientation,
      quadRatios: state.quadRatios,
    });
  const validIds = new Set(state.tabs.map((t) => t.id));

  // Deduplicate floating windows & drop stale IDs not in tabs
  const seenFloatIds = new Set<string>();
  const floatingWindows = (state.floatingWindows || []).filter((fw) => {
    if (!validIds.has(fw.tabId) || seenFloatIds.has(fw.tabId)) return false;
    seenFloatIds.add(fw.tabId);
    return true;
  });
  const floatingSet = new Set(floatingWindows.map((f) => f.tabId));

  // Deduplicate splitTree leaf tabIds and ensure no leaf duplicates a floating window or missing tab
  const seenStageIds = new Set<string>();
  const deduplicateLeaves = (node: CanvasSplitNode): CanvasSplitNode => {
    if (node.type === 'leaf') {
      if (!node.tabId) return node;
      if (!validIds.has(node.tabId) || floatingSet.has(node.tabId) || seenStageIds.has(node.tabId)) {
        return { ...node, tabId: null };
      }
      seenStageIds.add(node.tabId);
      return node;
    }
    return {
      ...node,
      children: [deduplicateLeaves(node.children[0]), deduplicateLeaves(node.children[1])],
    };
  };
  const cleanSplitTree = deduplicateLeaves(splitTree);
  const cleanLeaves = collectSplitLeaves(cleanSplitTree);
  const activeSplitLeafId =
    state.activeSplitLeafId && cleanLeaves.some((l) => l.id === state.activeSplitLeafId)
      ? state.activeSplitLeafId
      : cleanLeaves[0]?.id || 'leaf-0';
  const legacy = deriveLegacyFieldsFromSplitTree(cleanSplitTree, activeSplitLeafId, state.layoutMode);
  const stageTabIdSet = new Set(cleanLeaves.map((l) => l.tabId).filter(Boolean) as string[]);

  const seenExtIds = new Set<string>();
  const extendedWindows = (state.extendedWindows || []).filter((ew) => {
    if (!validIds.has(ew.tabId) || stageTabIdSet.has(ew.tabId) || floatingSet.has(ew.tabId) || seenExtIds.has(ew.tabId)) {
      return false;
    }
    seenExtIds.add(ew.tabId);
    return true;
  });
  const extendedSet = new Set(extendedWindows.map((e) => e.tabId));

  const supportingTabIds = computeSupportingTabIds({
    tabs: state.tabs,
    splitTree: cleanSplitTree,
    floatingWindows,
    extendedWindows,
    explicitSupportingIds: state.supportingTabIds,
  });
  const expandedNodeId =
    state.expandedNodeId && findLeafById(cleanSplitTree, state.expandedNodeId) ? state.expandedNodeId : null;
  const presentationMode: CanvasPresentationMode =
    cleanLeaves.length <= 1 ? (state.presentationMode === 'freeform' ? 'freeform' : 'focus') : 'split';

  const hibernatedTabIds = (state.hibernatedTabIds || []).filter(
    (id) => !stageTabIdSet.has(id) && !floatingSet.has(id) && !extendedSet.has(id)
  );

  const curVv = state.virtualViewport || { offsetX: 0, offsetY: 0, activeWing: 'center', focusedExtendedTabId: null };
  const virtualViewport: CanvasVirtualViewport =
    extendedWindows.length === 0
      ? { offsetX: 0, offsetY: 0, activeWing: 'center', focusedExtendedTabId: null }
      : {
          ...curVv,
          focusedExtendedTabId:
            curVv.focusedExtendedTabId && extendedSet.has(curVv.focusedExtendedTabId)
              ? curVv.focusedExtendedTabId
              : null,
        };

  return reconcileHibernationLifecycle({
    ...state,
    splitTree: cleanSplitTree,
    activeSplitLeafId,
    expandedNodeId,
    presentationMode,
    floatingWindows,
    supportingTabIds,
    extendedWindows,
    virtualViewport,
    hibernatedTabIds,
    paneTabIds: legacy.paneTabIds,
    activePaneIndex: legacy.activePaneIndex,
    layoutMode: legacy.layoutMode,
    viewMode: 'studio',
  });
}

export function reconcileHibernationLifecycle(
  state: CanvasWorkspaceState,
  maxLiveBackgroundTabs = 6
): CanvasWorkspaceState {
  const leaves = state.splitTree ? collectSplitLeaves(state.splitTree) : [];
  const activeTabIds = new Set<string>();
  for (const l of leaves) {
    if (l.tabId) activeTabIds.add(l.tabId);
  }
  for (const fw of state.floatingWindows || []) {
    if (!fw.minimized) activeTabIds.add(fw.tabId);
  }
  for (const ew of state.extendedWindows || []) {
    activeTabIds.add(ew.tabId);
  }

  // Never hibernate active playing video sessions
  const playingVideoTabIds = new Set<string>();
  for (const tab of state.tabs) {
    if (tab.kind === 'youtube') {
      const key = resolveVideoProgressKey(tab);
      const sess = state.videoSessions?.[key];
      if (sess?.playbackState === 'playing') {
        playingVideoTabIds.add(tab.id);
      }
    }
  }

  const backgroundCandidates = (state.supportingTabIds || []).filter(
    (id) => !activeTabIds.has(id) && !playingVideoTabIds.has(id)
  );

  const currentHibernated = new Set(
    (state.hibernatedTabIds || []).filter((id) => !activeTabIds.has(id) && !playingVideoTabIds.has(id))
  );

  if (backgroundCandidates.length > maxLiveBackgroundTabs) {
    const excess = backgroundCandidates.slice(maxLiveBackgroundTabs);
    for (const id of excess) currentHibernated.add(id);
  }

  const nextHibernated = Array.from(currentHibernated);
  if (
    nextHibernated.length === (state.hibernatedTabIds || []).length &&
    nextHibernated.every((id, idx) => id === (state.hibernatedTabIds || [])[idx])
  ) {
    return state;
  }

  return {
    ...state,
    hibernatedTabIds: nextHibernated,
  };
}

export function moveTabToSupportingPure(
  state: CanvasWorkspaceState,
  tabId: string
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  let splitTree = migrated.splitTree!;
  const leaves = collectSplitLeaves(splitTree);
  const targetLeaf = leaves.find((l) => l.tabId === tabId);

  if (targetLeaf) {
    if (leaves.length > 1) {
      splitTree = removeLeafFromSplit(splitTree, targetLeaf.id) || createSplitLeaf(null);
    } else {
      // Single pane: promote first supporting tab onto stage if available, otherwise keep empty focus stage
      const nextFallback = (migrated.supportingTabIds || []).find((id) => id !== tabId) || null;
      splitTree = createSplitLeaf(nextFallback);
    }
  }

  const floatingWindows = (migrated.floatingWindows || []).filter((fw) => fw.tabId !== tabId);
  const extendedWindows = (migrated.extendedWindows || []).filter((ew) => ew.tabId !== tabId);
  const nextSupporting = [tabId, ...(migrated.supportingTabIds || []).filter((id) => id !== tabId)];

  return pushFluidHistory(
    migrated,
    syncFluidState({
      ...migrated,
      splitTree,
      floatingWindows,
      extendedWindows,
      supportingTabIds: nextSupporting,
      expandedNodeId: migrated.expandedNodeId === targetLeaf?.id ? null : migrated.expandedNodeId,
    })
  );
}

export function promoteSupportingTabPure(
  state: CanvasWorkspaceState,
  tabId: string,
  action: 'focus' | 'split' | 'swap-primary'
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  let splitTree = migrated.splitTree!;
  const leaves = collectSplitLeaves(splitTree);
  const floatingWindows = (migrated.floatingWindows || []).filter((fw) => fw.tabId !== tabId);
  let nextSupporting = (migrated.supportingTabIds || []).filter((id) => id !== tabId);

  if (action === 'focus') {
    const displaced = leaves.map((l) => l.tabId).filter((id): id is string => Boolean(id && id !== tabId));
    splitTree = createSplitLeaf(tabId, leaves[0]?.id || 'leaf-0');
    nextSupporting = [...displaced, ...nextSupporting];
    return pushFluidHistory(
      migrated,
      syncFluidState({
        ...migrated,
        presentationMode: 'focus',
        splitTree,
        activeSplitLeafId: splitTree.id,
        floatingWindows,
        supportingTabIds: nextSupporting,
        expandedNodeId: null,
      })
    );
  }

  if (action === 'swap-primary') {
    const primaryLeaf = leaves.find((l) => l.id === migrated.activeSplitLeafId) || leaves[0];
    if (primaryLeaf) {
      const displaced = primaryLeaf.tabId;
      splitTree = setLeafTab(splitTree, primaryLeaf.id, tabId);
      if (displaced && displaced !== tabId) {
        nextSupporting = [displaced, ...nextSupporting];
      }
      return pushFluidHistory(
        migrated,
        syncFluidState({
          ...migrated,
          splitTree,
          activeSplitLeafId: primaryLeaf.id,
          floatingWindows,
          supportingTabIds: nextSupporting,
        })
      );
    }
  }

  // 'split': if primary leaf is empty, fill it; otherwise split active leaf side-by-side
  const existingLeaf = findLeafByTabId(splitTree, tabId);
  if (existingLeaf) {
    return syncFluidState({
      ...migrated,
      activeSplitLeafId: existingLeaf.id,
      floatingWindows,
      supportingTabIds: nextSupporting,
    });
  }

  const targetLeaf =
    leaves.find((l) => l.tabId === null) ||
    leaves.find((l) => l.id === migrated.activeSplitLeafId) ||
    leaves[leaves.length - 1];

  if (!targetLeaf) {
    splitTree = createSplitLeaf(tabId);
    return pushFluidHistory(
      migrated,
      syncFluidState({
        ...migrated,
        splitTree,
        activeSplitLeafId: splitTree.id,
        floatingWindows,
        supportingTabIds: nextSupporting,
      })
    );
  }

  if (targetLeaf.tabId === null) {
    splitTree = setLeafTab(splitTree, targetLeaf.id, tabId);
    return pushFluidHistory(
      migrated,
      syncFluidState({
        ...migrated,
        splitTree,
        activeSplitLeafId: targetLeaf.id,
        floatingWindows,
        supportingTabIds: nextSupporting,
      })
    );
  }

  const splitRes = splitLeafWithTab(splitTree, targetLeaf.id, tabId, 'row', false, 50);
  return pushFluidHistory(
    migrated,
    syncFluidState({
      ...migrated,
      presentationMode: 'split',
      splitTree: splitRes.root,
      activeSplitLeafId: splitRes.newLeafId,
      floatingWindows,
      supportingTabIds: nextSupporting,
      expandedNodeId: null,
    })
  );
}

export function applyFluidDropPure(
  state: CanvasWorkspaceState,
  params: {
    tabId: string;
    sourceLeafId?: string;
    targetLeafId: string;
    zone: 'left' | 'right' | 'top' | 'bottom' | 'center';
    conflictResolution?: 'swap' | 'replace';
  }
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  let splitTree = migrated.splitTree!;
  const leaves = collectSplitLeaves(splitTree);
  const targetLeaf = leaves.find((l) => l.id === params.targetLeafId);
  if (!targetLeaf) return migrated;

  const sourceLeaf =
    (params.sourceLeafId && leaves.find((l) => l.id === params.sourceLeafId)) ||
    leaves.find((l) => l.tabId === params.tabId);

  const floatingWindows = (migrated.floatingWindows || []).filter((fw) => fw.tabId !== params.tabId);

  if (params.zone === 'center') {
    if (sourceLeaf && sourceLeaf.id === targetLeaf.id) return migrated;
    if (sourceLeaf && params.conflictResolution !== 'replace') {
      splitTree = swapLeafTabs(splitTree, sourceLeaf.id, targetLeaf.id);
      return pushFluidHistory(
        migrated,
        syncFluidState({
          ...migrated,
          splitTree,
          activeSplitLeafId: targetLeaf.id,
          floatingWindows,
        })
      );
    }
    const displaced = targetLeaf.tabId;
    if (sourceLeaf) {
      splitTree = removeLeafFromSplit(splitTree, sourceLeaf.id) || splitTree;
    }
    splitTree = setLeafTab(splitTree, targetLeaf.id, params.tabId);
    const nextSupporting = displaced
      ? [displaced, ...(migrated.supportingTabIds || []).filter((id) => id !== params.tabId)]
      : (migrated.supportingTabIds || []).filter((id) => id !== params.tabId);
    return pushFluidHistory(
      migrated,
      syncFluidState({
        ...migrated,
        splitTree,
        activeSplitLeafId: targetLeaf.id,
        floatingWindows,
        supportingTabIds: nextSupporting,
      })
    );
  }

  // Edge drop: if dragging from another leaf and dropping next to self with 1 leaf, noop
  if (sourceLeaf && sourceLeaf.id === targetLeaf.id && leaves.length <= 1) return migrated;

  // If target leaf is empty, just place inside it directly
  if (targetLeaf.tabId === null) {
    if (sourceLeaf && sourceLeaf.id !== targetLeaf.id) {
      splitTree = removeLeafFromSplit(splitTree, sourceLeaf.id) || splitTree;
    }
    splitTree = setLeafTab(splitTree, targetLeaf.id, params.tabId);
    return pushFluidHistory(
      migrated,
      syncFluidState({
        ...migrated,
        splitTree,
        activeSplitLeafId: targetLeaf.id,
        floatingWindows,
      })
    );
  }

  if (sourceLeaf && sourceLeaf.id !== targetLeaf.id) {
    const pruned = removeLeafFromSplit(splitTree, sourceLeaf.id);
    if (pruned) splitTree = pruned;
  }

  const direction: 'row' | 'col' = params.zone === 'left' || params.zone === 'right' ? 'row' : 'col';
  const insertFirst = params.zone === 'left' || params.zone === 'top';
  const splitRes = splitLeafWithTab(splitTree, targetLeaf.id, params.tabId, direction, insertFirst, 50);

  return pushFluidHistory(
    migrated,
    syncFluidState({
      ...migrated,
      presentationMode: 'split',
      splitTree: splitRes.root,
      activeSplitLeafId: splitRes.newLeafId,
      floatingWindows,
      expandedNodeId: null,
    })
  );
}

export function toggleExpandSplitNodePure(
  state: CanvasWorkspaceState,
  leafId: string
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  const nextExpanded = migrated.expandedNodeId === leafId ? null : leafId;
  return {
    ...migrated,
    expandedNodeId: nextExpanded,
    activeSplitLeafId: leafId,
  };
}

export function suggestWorkspaceArrangements(params: {
  tabs: CanvasTab[];
  splitTree?: CanvasSplitNode;
  supportingTabIds?: string[];
  bounds: WorkspaceBounds;
}): CanvasArrangementSuggestion[] {
  const studyTabs = params.tabs.filter((t) => t.kind !== 'launchpad');
  if (studyTabs.length === 0) return [];

  const findByKinds = (kinds: CanvasTabKind[], exclude = new Set<string>()) =>
    studyTabs.find((t) => kinds.includes(t.kind) && !exclude.has(t.id));

  const pickRestSupporting = (visibleIds: Set<string>) =>
    studyTabs.filter((t) => !visibleIds.has(t.id)).map((t) => t.id);

  const suggestions: CanvasArrangementSuggestion[] = [];
  const wideScreen = params.bounds.width >= 960;

  // 1. Deep Focus Stage (always available)
  const primaryCandidate =
    findByKinds(['note', 'doc', 'youtube', 'a4', 'spatial', 'web']) || studyTabs[0];
  suggestions.push({
    id: 'arr-focus-stage',
    label: 'Deep Focus Stage',
    description: `Focus cleanly on "${primaryCandidate.title}" with remaining ${Math.max(0, studyTabs.length - 1)} in Supporting Shelf`,
    presentationMode: 'focus',
    splitTree: createSplitLeaf(primaryCandidate.id, 'leaf-focus'),
    supportingTabIds: pickRestSupporting(new Set([primaryCandidate.id])),
    floatingTabIds: [],
  });

  if (studyTabs.length >= 2) {
    // 2. Video Lecture + Notes / Drafting Pair
    const videoTab = findByKinds(['youtube']);
    const noteOrA4 = findByKinds(['note', 'a4'], videoTab ? new Set([videoTab.id]) : new Set());
    if (videoTab && noteOrA4) {
      const vis = new Set([videoTab.id, noteOrA4.id]);
      suggestions.push({
        id: 'arr-lecture-notes',
        label: 'Lecture + Notes Split',
        description: wideScreen
          ? 'Side-by-side lecture stream and live note-taking'
          : 'Stacked lecture player above active note editor',
        presentationMode: 'split',
        splitTree: {
          id: 'arr-branch-lec',
          type: 'branch',
          direction: wideScreen ? 'row' : 'col',
          ratio: wideScreen ? 46 : 42,
          children: [
            createSplitLeaf(videoTab.id, 'arr-lec-0'),
            createSplitLeaf(noteOrA4.id, 'arr-lec-1'),
          ],
        },
        supportingTabIds: pickRestSupporting(vis),
        floatingTabIds: [],
      });
    }

    // 3. Reading / Drive Reference + Capture
    const sourceTab = findByKinds(['doc', 'web', 'youtube']) || studyTabs[0];
    const captureTab =
      findByKinds(['note', 'a4', 'mindmap', 'cheatsheet'], new Set([sourceTab.id])) ||
      studyTabs.find((t) => t.id !== sourceTab.id)!;
    if (sourceTab && captureTab) {
      const vis = new Set([sourceTab.id, captureTab.id]);
      suggestions.push({
        id: 'arr-research-pair',
        label: 'Source + Synthesis Pair',
        description: `Pair "${sourceTab.title}" beside "${captureTab.title}"`,
        presentationMode: 'split',
        splitTree: {
          id: 'arr-branch-res',
          type: 'branch',
          direction: wideScreen ? 'row' : 'col',
          ratio: 52,
          children: [
            createSplitLeaf(sourceTab.id, 'arr-res-0'),
            createSplitLeaf(captureTab.id, 'arr-res-1'),
          ],
        },
        supportingTabIds: pickRestSupporting(vis),
        floatingTabIds: [],
      });
    }
  }

  // 4. Tri-Pane Study Matrix (when 3+ tabs and desktop width)
  if (studyTabs.length >= 3 && wideScreen) {
    const t0 = findByKinds(['youtube', 'doc', 'web']) || studyTabs[0];
    const used = new Set([t0.id]);
    const t1 = findByKinds(['note', 'a4'], used) || studyTabs.find((t) => !used.has(t.id))!;
    used.add(t1.id);
    const t2 =
      findByKinds(['flashcard', 'mcq', 'quiz', 'mindmap', 'cheatsheet', 'doc'], used) ||
      studyTabs.find((t) => !used.has(t.id))!;
    used.add(t2.id);

    suggestions.push({
      id: 'arr-tri-matrix',
      label: '3-Pane Research Matrix',
      description: 'Primary reference left with two stacked companion panes right',
      presentationMode: 'split',
      splitTree: {
        id: 'arr-branch-tri-root',
        type: 'branch',
        direction: 'row',
        ratio: 48,
        children: [
          createSplitLeaf(t0.id, 'arr-tri-0'),
          {
            id: 'arr-branch-tri-stack',
            type: 'branch',
            direction: 'col',
            ratio: 52,
            children: [
              createSplitLeaf(t1.id, 'arr-tri-1'),
              createSplitLeaf(t2.id, 'arr-tri-2'),
            ],
          },
        ],
      },
      supportingTabIds: pickRestSupporting(used),
      floatingTabIds: [],
    });
  }

  // 5. Spatial Desk + Active Companion
  const spatialTab = findByKinds(['spatial']);
  if (spatialTab && studyTabs.length >= 2) {
    const companion = studyTabs.find((t) => t.id !== spatialTab.id)!;
    const vis = new Set([spatialTab.id, companion.id]);
    suggestions.push({
      id: 'arr-spatial-companion',
      label: 'Spatial Desk + Companion',
      description: 'Spatial Workspace canvas beside focused reading or note pane',
      presentationMode: 'split',
      splitTree: {
        id: 'arr-branch-sp',
        type: 'branch',
        direction: wideScreen ? 'row' : 'col',
        ratio: 58,
        children: [
          createSplitLeaf(spatialTab.id, 'arr-sp-0'),
          createSplitLeaf(companion.id, 'arr-sp-1'),
        ],
      },
      supportingTabIds: pickRestSupporting(vis),
      floatingTabIds: [],
    });
  }

  return suggestions;
}

export function applyArrangementSuggestionPure(
  state: CanvasWorkspaceState,
  suggestion: CanvasArrangementSuggestion,
  bounds: WorkspaceBounds
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  const floatTabs = suggestion.floatingTabIds
    .map((id, idx) => {
      const existing = (migrated.floatingWindows || []).find((f) => f.tabId === id);
      if (existing) return existing;
      return {
        tabId: id,
        ...clampFloatingRect(
          { x: Math.max(24, bounds.width - 420 - idx * 24), y: 24 + idx * 24, w: 380, h: 280 },
          bounds
        ),
        zIndex: 42 + idx,
      };
    });

  return pushFluidHistory(
    migrated,
    syncFluidState({
      ...migrated,
      presentationMode: suggestion.presentationMode,
      splitTree: suggestion.splitTree,
      activeSplitLeafId: collectSplitLeaves(suggestion.splitTree)[0]?.id || 'leaf-0',
      supportingTabIds: suggestion.supportingTabIds,
      floatingWindows: floatTabs,
      expandedNodeId: null,
    })
  );
}

export function setPresentationModePure(
  state: CanvasWorkspaceState,
  mode: CanvasPresentationMode
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  if (mode === 'focus') {
    const leaves = collectSplitLeaves(migrated.splitTree!);
    const activeLeaf =
      leaves.find((l) => l.id === migrated.activeSplitLeafId) ||
      leaves.find((l) => Boolean(l.tabId)) ||
      leaves[0];
    const keepTabId = activeLeaf?.tabId || migrated.tabs[0]?.id || null;
    const displaced = leaves
      .map((l) => l.tabId)
      .filter((id): id is string => Boolean(id && id !== keepTabId));
    const singleTree = createSplitLeaf(keepTabId, activeLeaf?.id || 'leaf-0');
    return pushFluidHistory(
      migrated,
      syncFluidState({
        ...migrated,
        presentationMode: 'focus',
        splitTree: singleTree,
        activeSplitLeafId: singleTree.id,
        supportingTabIds: [...displaced, ...(migrated.supportingTabIds || []).filter((id) => id !== keepTabId)],
        expandedNodeId: null,
      })
    );
  }

  if (mode === 'split') {
    const leaves = collectSplitLeaves(migrated.splitTree!);
    if (leaves.length >= 2) {
      return syncFluidState({ ...migrated, presentationMode: 'split', expandedNodeId: null });
    }
    const primaryTabId = leaves[0]?.tabId || null;
    const secondTabId =
      (migrated.supportingTabIds || []).find((id) => id !== primaryTabId) ||
      migrated.tabs.find((t) => t.kind !== 'launchpad' && t.id !== primaryTabId)?.id ||
      null;
    if (secondTabId) {
      const splitRes = splitLeafWithTab(
        migrated.splitTree || createSplitLeaf(primaryTabId, 'leaf-0'),
        leaves[0]?.id || 'leaf-0',
        secondTabId,
        'row',
        false,
        52
      );
      return pushFluidHistory(
        migrated,
        syncFluidState({
          ...migrated,
          presentationMode: 'split',
          splitTree: splitRes.root,
          activeSplitLeafId: leaves[0]?.id || 'leaf-0',
          supportingTabIds: (migrated.supportingTabIds || []).filter((id) => id !== secondTabId),
          expandedNodeId: null,
        })
      );
    }
    return syncFluidState({ ...migrated, presentationMode: 'split', expandedNodeId: null });
  }

  return syncFluidState({ ...migrated, presentationMode: mode });
}

export function openItemInFluidWorkspace(
  prev: CanvasWorkspaceState,
  params: {
    kind: CanvasTabKind;
    entityId: string;
    title: string;
    url?: string;
    subjectId?: string;
    topicId?: string;
    temporary?: boolean;
    targetPane?:
      | 'active-pane'
      | 'new-pane'
      | 'floating'
      | 'new-tab'
      | 'supporting'
      | 'extended'
      | 'active'
      | 'split'
      | 'triple';
    bounds?: WorkspaceBounds;
  }
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const bounds = params.bounds || { width: 1100, height: 680 };

  const existing = migrated.tabs.find(
    (t) =>
      t.kind === params.kind &&
      t.entityId === params.entityId &&
      (!params.url || t.url === params.url)
  );

  const tab: CanvasTab = existing || {
    id:
      params.kind === 'launchpad'
        ? 'ctab-launchpad'
        : `ctab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: params.kind,
    entityId: params.entityId,
    title: params.title,
    url: params.url,
    subjectId: params.subjectId,
    topicId: params.topicId,
    temporary: params.temporary,
    pinned: false,
  };

  const tabs = existing ? migrated.tabs : sortCanvasTabsWithPins([...migrated.tabs, tab]);
  let splitTree = migrated.splitTree!;
  let activeSplitLeafId = migrated.activeSplitLeafId;
  let floatingWindows = [...(migrated.floatingWindows || [])];
  let supportingTabIds = [...(migrated.supportingTabIds || [])];
  let extendedWindows = [...(migrated.extendedWindows || [])];
  let windowMetrics: Record<string, CanvasWindowMetric> = { ...(migrated.windowMetrics || {}) };
  let virtualViewport = migrated.virtualViewport;
  let presentationMode = migrated.presentationMode || 'focus';

  const dest = params.targetPane || 'active-pane';

  if (dest === 'extended') {
    const existingLeaf = findLeafByTabId(splitTree, tab.id);
    if (existingLeaf) {
      const leaves = collectSplitLeaves(splitTree);
      if (leaves.length > 1) {
        splitTree = removeLeafFromSplit(splitTree, existingLeaf.id) || splitTree;
      } else {
        splitTree = createSplitLeaf(supportingTabIds[0] || null, existingLeaf.id);
        if (supportingTabIds[0]) supportingTabIds = supportingTabIds.slice(1);
      }
    }
    floatingWindows = floatingWindows.filter((f) => f.tabId !== tab.id);
    supportingTabIds = supportingTabIds.filter((id) => id !== tab.id);
    const hasExt = extendedWindows.find((ew) => ew.tabId === tab.id);
    if (!hasExt) {
      const dims = getDefaultExtendedWindowSize(tab, bounds, windowMetrics);
      const rightOrder = extendedWindows.filter((e) => e.wing === 'right').length;
      extendedWindows.push({
        tabId: tab.id,
        wing: 'right',
        order: rightOrder,
        w: dims.w,
        h: dims.h,
        lastUpdatedAt: Date.now(),
      });
      windowMetrics[tab.id] = { w: dims.w, h: dims.h, lastRegion: 'extended', updatedAt: Date.now() };
    }
    const nextDraft = syncFluidState({
      ...migrated,
      tabs,
      splitTree,
      activeSplitLeafId,
      expandedNodeId: null,
      presentationMode,
      floatingWindows,
      supportingTabIds,
      extendedWindows,
      windowMetrics,
      virtualViewport,
    });
    const centered = glideToRevealExtendedWindowPure(nextDraft, tab.id, bounds);
    return pushFluidHistory(migrated, centered);
  } else if (dest === 'floating') {
    extendedWindows = extendedWindows.filter((e) => e.tabId !== tab.id);
    const already = floatingWindows.find((fw) => fw.tabId === tab.id);
    if (already) {
      const maxZ = Math.max(40, ...floatingWindows.map((f) => f.zIndex));
      floatingWindows = floatingWindows.map((fw) =>
        fw.tabId === tab.id ? { ...fw, minimized: false, zIndex: maxZ + 1 } : fw
      );
    } else {
      const idx = floatingWindows.length;
      const savedMetric = windowMetrics[tab.id];
      const defaultW =
        savedMetric?.w || (tab.kind === 'youtube' ? 400 : Math.min(540, Math.round(bounds.width * 0.52)));
      const defaultH =
        savedMetric?.h || (tab.kind === 'youtube' ? 320 : Math.min(460, Math.round(bounds.height * 0.68)));
      const rect = clampFloatingRect(
        { x: 56 + (idx % 5) * 24, y: 32 + (idx % 5) * 24, w: defaultW, h: defaultH },
        bounds
      );
      const maxZ = Math.max(40, ...floatingWindows.map((f) => f.zIndex));
      floatingWindows.push({
        tabId: tab.id,
        ...rect,
        zIndex: maxZ + 1,
        minimized: false,
        maximized: false,
      });
    }
    supportingTabIds = supportingTabIds.filter((id) => id !== tab.id);
  } else if (dest === 'supporting') {
    extendedWindows = extendedWindows.filter((e) => e.tabId !== tab.id);
    const existingLeaf = findLeafByTabId(splitTree, tab.id);
    if (!existingLeaf) {
      floatingWindows = floatingWindows.filter((f) => f.tabId !== tab.id);
      supportingTabIds = [tab.id, ...supportingTabIds.filter((id) => id !== tab.id)];
    } else {
      activeSplitLeafId = existingLeaf.id;
    }
  } else if (dest === 'new-pane' || dest === 'split' || dest === 'triple') {
    extendedWindows = extendedWindows.filter((e) => e.tabId !== tab.id);
    floatingWindows = floatingWindows.filter((f) => f.tabId !== tab.id);
    supportingTabIds = supportingTabIds.filter((id) => id !== tab.id);
    const existingLeaf = findLeafByTabId(splitTree, tab.id);
    if (existingLeaf) {
      activeSplitLeafId = existingLeaf.id;
    } else {
      const leaves = collectSplitLeaves(splitTree);
      const emptyLeaf = leaves.find((l) => l.tabId === null);
      if (emptyLeaf) {
        splitTree = setLeafTab(splitTree, emptyLeaf.id, tab.id);
        activeSplitLeafId = emptyLeaf.id;
      } else {
        const targetLeaf =
          leaves.find((l) => l.id === activeSplitLeafId) || leaves[leaves.length - 1] || createSplitLeaf(null);
        const res = splitLeafWithTab(splitTree, targetLeaf.id, tab.id, 'row', false, 50);
        splitTree = res.root;
        activeSplitLeafId = res.newLeafId;
        presentationMode = 'split';
      }
    }
  } else {
    // active / active-pane / new-tab
    extendedWindows = extendedWindows.filter((e) => e.tabId !== tab.id);
    floatingWindows = floatingWindows.filter((f) => f.tabId !== tab.id);
    supportingTabIds = supportingTabIds.filter((id) => id !== tab.id);
    const existingLeaf = findLeafByTabId(splitTree, tab.id);
    if (existingLeaf) {
      activeSplitLeafId = existingLeaf.id;
    } else {
      const leaves = collectSplitLeaves(splitTree);
      const targetLeaf =
        leaves.find((l) => l.id === activeSplitLeafId) ||
        leaves.find((l) => l.tabId === null) ||
        leaves[0];
      if (!targetLeaf) {
        splitTree = createSplitLeaf(tab.id, 'leaf-0');
        activeSplitLeafId = splitTree.id;
      } else {
        const displacedId = targetLeaf.tabId;
        splitTree = setLeafTab(splitTree, targetLeaf.id, tab.id);
        activeSplitLeafId = targetLeaf.id;
        if (displacedId && displacedId !== tab.id) {
          supportingTabIds = [displacedId, ...supportingTabIds];
        }
      }
    }
  }

  const recentlyOpened =
    params.kind === 'launchpad'
      ? migrated.recentlyOpened || []
      : [
          {
            kind: tab.kind,
            entityId: tab.entityId,
            title: tab.title,
            url: tab.url,
            subjectId: tab.subjectId,
            topicId: tab.topicId,
            openedAt: Date.now(),
          },
          ...(migrated.recentlyOpened || []).filter(
            (r) => !(r.kind === tab.kind && r.entityId === tab.entityId && r.url === tab.url)
          ),
        ].slice(0, 20);

  return pushFluidHistory(
    migrated,
    syncFluidState({
      ...migrated,
      tabs,
      splitTree,
      activeSplitLeafId,
      expandedNodeId: null,
      presentationMode,
      floatingWindows,
      supportingTabIds,
      extendedWindows,
      windowMetrics,
      recentlyOpened,
      hibernatedTabIds: (migrated.hibernatedTabIds || []).filter((id) => id !== tab.id),
    })
  );
}

export function closeTabInFluidWorkspace(
  prev: CanvasWorkspaceState,
  tabId: string
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const closing = migrated.tabs.find((t) => t.id === tabId);
  if (!closing) return migrated;

  const remainingTabs = migrated.tabs.filter((t) => t.id !== tabId);
  const nextFloating = (migrated.floatingWindows || []).filter((f) => f.tabId !== tabId);
  const nextExtended = (migrated.extendedWindows || []).filter((e) => e.tabId !== tabId);
  let nextSupporting = (migrated.supportingTabIds || []).filter((id) => id !== tabId);

  let nextTree = migrated.splitTree!;
  const leaf = findLeafByTabId(nextTree, tabId);
  if (leaf) {
    const leaves = collectSplitLeaves(nextTree);
    if (leaves.length > 1) {
      nextTree = removeLeafFromSplit(nextTree, leaf.id) || createSplitLeaf(null);
    } else {
      const replacementId =
        nextSupporting[0] ||
        nextExtended[0]?.tabId ||
        remainingTabs.find((t) => t.kind !== 'launchpad' && !nextFloating.some((f) => f.tabId === t.id))?.id ||
        null;
      if (replacementId) {
        nextSupporting = nextSupporting.filter((id) => id !== replacementId);
      }
      nextTree = createSplitLeaf(replacementId, leaf.id);
    }
  }

  const closedTabs = [closing, ...(migrated.closedTabs || []).filter((c) => c.id !== tabId)].slice(0, 15);
  return pushFluidHistory(
    migrated,
    pruneOrphanTabViewStatesPure(
      syncFluidState({
        ...migrated,
        tabs: remainingTabs,
        splitTree: nextTree,
        floatingWindows: nextFloating,
        extendedWindows: nextExtended,
        supportingTabIds: nextSupporting,
        closedTabs,
        expandedNodeId: migrated.expandedNodeId === leaf?.id ? null : migrated.expandedNodeId,
        hibernatedTabIds: (migrated.hibernatedTabIds || []).filter((id) => id !== tabId),
      })
    )
  );
}

export function pruneOrphanTabViewStatesPure(state: CanvasWorkspaceState): CanvasWorkspaceState {
  const retainIds = new Set<string>([
    ...state.tabs.map((t) => t.id),
    ...(state.closedTabs || []).map((t) => t.id),
  ]);
  const prevViews = state.tabViewStates || {};
  const prevMetrics = state.windowMetrics || {};
  let viewsChanged = false;
  let metricsChanged = false;

  const nextViews: Record<string, (typeof prevViews)[string]> = {};
  for (const [k, v] of Object.entries(prevViews)) {
    if (retainIds.has(k)) nextViews[k] = v;
    else viewsChanged = true;
  }

  const nextMetrics: Record<string, CanvasWindowMetric> = {};
  for (const [k, v] of Object.entries(prevMetrics)) {
    if (retainIds.has(k)) nextMetrics[k] = v;
    else metricsChanged = true;
  }

  if (!viewsChanged && !metricsChanged) return state;
  return {
    ...state,
    tabViewStates: viewsChanged ? nextViews : state.tabViewStates,
    windowMetrics: metricsChanged ? nextMetrics : state.windowMetrics,
  };
}

export function floatTabInFluidWorkspace(
  prev: CanvasWorkspaceState,
  tabId: string,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const tab = migrated.tabs.find((t) => t.id === tabId);
  if (!tab) return migrated;

  const existing = (migrated.floatingWindows || []).find((f) => f.tabId === tabId);
  let nextFloating = [...(migrated.floatingWindows || [])];
  const maxZ = Math.max(40, ...nextFloating.map((f) => f.zIndex));

  if (existing) {
    nextFloating = nextFloating.map((fw) =>
      fw.tabId === tabId ? { ...fw, minimized: false, zIndex: maxZ + 1 } : fw
    );
  } else {
    const idx = nextFloating.length;
    const w = tab.kind === 'youtube' ? 400 : Math.min(540, Math.round(bounds.width * 0.5));
    const h = tab.kind === 'youtube' ? 320 : Math.min(440, Math.round(bounds.height * 0.66));
    const rect = clampFloatingRect(
      { x: Math.max(16, Math.round((bounds.width - w) / 2) + (idx % 4) * 20), y: 36 + (idx % 4) * 20, w, h },
      bounds
    );
    nextFloating.push({
      tabId,
      ...rect,
      zIndex: maxZ + 1,
      minimized: false,
      maximized: false,
    });
  }

  let nextTree = migrated.splitTree!;
  let nextSupporting = (migrated.supportingTabIds || []).filter((id) => id !== tabId);
  const leaf = findLeafByTabId(nextTree, tabId);
  if (leaf) {
    const leaves = collectSplitLeaves(nextTree);
    if (leaves.length > 1) {
      nextTree = removeLeafFromSplit(nextTree, leaf.id) || createSplitLeaf(null);
    } else {
      const replacement = nextSupporting[0] || null;
      if (replacement) nextSupporting = nextSupporting.filter((id) => id !== replacement);
      nextTree = createSplitLeaf(replacement, leaf.id);
    }
  }

  return pushFluidHistory(
    migrated,
    syncFluidState({
      ...migrated,
      splitTree: nextTree,
      floatingWindows: nextFloating,
      supportingTabIds: nextSupporting,
      expandedNodeId: migrated.expandedNodeId === leaf?.id ? null : migrated.expandedNodeId,
    })
  );
}

export function dockFloatingInFluidWorkspace(
  prev: CanvasWorkspaceState,
  tabId: string,
  target: 'split' | 'supporting' | 'focus' = 'split',
  opts?: { leafId?: string; zone?: 'left' | 'right' | 'top' | 'bottom' | 'center' }
): CanvasWorkspaceState {
  const migrated = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);
  const existingFw = (migrated.floatingWindows || []).find((f) => f.tabId === tabId);
  const nextMetrics = existingFw && !existingFw.maximized
    ? {
        ...(migrated.windowMetrics || {}),
        [tabId]: { w: existingFw.w, h: existingFw.h, lastRegion: 'floating' as const, updatedAt: Date.now() },
      }
    : migrated.windowMetrics;
  const withoutFloat: CanvasWorkspaceState = {
    ...migrated,
    floatingWindows: (migrated.floatingWindows || []).filter((f) => f.tabId !== tabId),
    supportingTabIds: (migrated.supportingTabIds || []).filter((id) => id !== tabId),
    windowMetrics: nextMetrics,
  };
  if (opts?.leafId) {
    return applyFluidDropPure(withoutFloat, {
      tabId,
      targetLeafId: opts.leafId,
      zone: opts.zone || 'right',
      conflictResolution: opts.zone === 'center' ? 'replace' : 'swap',
    });
  }
  if (target === 'supporting') {
    return pushFluidHistory(
      migrated,
      syncFluidState({
        ...withoutFloat,
        supportingTabIds: [tabId, ...withoutFloat.supportingTabIds!],
      })
    );
  }
  return promoteSupportingTabPure(withoutFloat, tabId, target === 'focus' ? 'focus' : 'split');
}

export function undoFluidWorkspace(state: CanvasWorkspaceState): CanvasWorkspaceState {
  const history = state.layoutHistory || [];
  if (history.length === 0) return state;
  const target = history[history.length - 1];
  const currentSnap = captureFluidSnapshot(state);
  const validIds = new Set(state.tabs.map((t) => t.id));
  const splitTree = target.splitTree
    ? sanitizeSplitTreeAgainstTabs(target.splitTree, validIds)
    : buildSplitTreeFromLegacy({
        layoutMode: target.layoutMode,
        paneTabIds: target.paneTabIds,
        splitRatio: target.splitRatio,
        secondarySplitRatio: target.secondarySplitRatio,
        tripleLayoutOrientation: target.tripleLayoutOrientation,
        quadRatios: target.quadRatios,
      });

  return syncFluidState({
    ...state,
    splitTree,
    activeSplitLeafId: target.activeSplitLeafId ?? state.activeSplitLeafId,
    presentationMode: target.presentationMode ?? state.presentationMode,
    supportingTabIds: target.supportingTabIds ?? state.supportingTabIds,
    extendedWindows: target.extendedWindows ?? state.extendedWindows,
    virtualViewport: target.virtualViewport ?? state.virtualViewport,
    windowMetrics: target.windowMetrics ?? state.windowMetrics,
    expandedNodeId: null,
    layoutHistory: history.slice(0, -1),
    layoutFuture: [currentSnap, ...(state.layoutFuture || []).slice(0, 19)],
  });
}

export function redoFluidWorkspace(state: CanvasWorkspaceState): CanvasWorkspaceState {
  const future = state.layoutFuture || [];
  if (future.length === 0) return state;
  const target = future[0];
  const currentSnap = captureFluidSnapshot(state);
  const validIds = new Set(state.tabs.map((t) => t.id));
  const splitTree = target.splitTree
    ? sanitizeSplitTreeAgainstTabs(target.splitTree, validIds)
    : buildSplitTreeFromLegacy({
        layoutMode: target.layoutMode,
        paneTabIds: target.paneTabIds,
        splitRatio: target.splitRatio,
        secondarySplitRatio: target.secondarySplitRatio,
        tripleLayoutOrientation: target.tripleLayoutOrientation,
        quadRatios: target.quadRatios,
      });

  return syncFluidState({
    ...state,
    splitTree,
    activeSplitLeafId: target.activeSplitLeafId ?? state.activeSplitLeafId,
    presentationMode: target.presentationMode ?? state.presentationMode,
    supportingTabIds: target.supportingTabIds ?? state.supportingTabIds,
    extendedWindows: target.extendedWindows ?? state.extendedWindows,
    virtualViewport: target.virtualViewport ?? state.virtualViewport,
    windowMetrics: target.windowMetrics ?? state.windowMetrics,
    expandedNodeId: null,
    layoutHistory: [...(state.layoutHistory || []).slice(-19), currentSnap],
    layoutFuture: future.slice(1),
  });
}

// ---------------------------------------------------------------------------
// Canvas 3.1 Extended Virtual Canvas Multitasking Engine
// ---------------------------------------------------------------------------

export interface ExtendedVirtualRect {
  tabId: string;
  wing: CanvasExtendedWing;
  order: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ExtendedVirtualStageGeometry {
  rects: ExtendedVirtualRect[];
  minOffsetX: number;
  maxOffsetX: number;
  minOffsetY: number;
  maxOffsetY: number;
}

export function getDefaultExtendedWindowSize(
  tab: CanvasTab | undefined,
  bounds: WorkspaceBounds,
  windowMetrics?: Record<string, CanvasWindowMetric>
): { w: number; h: number } {
  const safeW = Math.max(320, bounds.width || 1100);
  const safeH = Math.max(240, bounds.height || 660);
  const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 280, minH: 220 };
  const saved = tab ? windowMetrics?.[tab.id] : undefined;

  const preferredW = saved?.w || (tab?.kind === 'youtube' ? Math.round(safeW * 0.52) : Math.round(safeW * 0.62));
  const preferredH = saved?.h || Math.round(safeH * 0.92);

  const w = Math.min(Math.max(mins.minW, safeW - 24), Math.max(mins.minW, preferredW));
  const h = Math.min(Math.max(mins.minH, safeH - 16), Math.max(mins.minH, preferredH));
  return { w: Math.round(w), h: Math.round(h) };
}

/**
 * Computes spatial coordinates for all Extended Virtual Canvas wings relative to
 * the primary Focus/Split Stage origin (0, 0, bounds.width, bounds.height).
 * Bounds clamping guarantees NO extended window can ever be unreachable off-screen.
 */
export function computeExtendedVirtualGeometry(
  state: CanvasWorkspaceState,
  bounds: WorkspaceBounds
): ExtendedVirtualStageGeometry {
  const safeW = Math.max(320, bounds.width || 1100);
  const safeH = Math.max(240, bounds.height || 660);
  const gap = 20;
  const list = state.extendedWindows || [];

  const rightList = list.filter((w) => w.wing === 'right').sort((a, b) => a.order - b.order);
  const leftList = list.filter((w) => w.wing === 'left').sort((a, b) => a.order - b.order);
  const bottomList = list.filter((w) => w.wing === 'bottom').sort((a, b) => a.order - b.order);
  const topList = list.filter((w) => w.wing === 'top').sort((a, b) => a.order - b.order);

  const rects: ExtendedVirtualRect[] = [];

  let rightCursor = safeW + gap;
  for (const win of rightList) {
    const tab = state.tabs.find((t) => t.id === win.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 200 };
    const w = Math.min(safeW - 20, Math.max(mins.minW, Math.round(win.w || safeW * 0.62)));
    const h = Math.min(safeH - 12, Math.max(mins.minH, Math.round(win.h || safeH * 0.92)));
    const y = Math.round((safeH - h) / 2);
    rects.push({ tabId: win.tabId, wing: 'right', order: win.order, x: rightCursor, y, w, h });
    rightCursor += w + gap;
  }

  let leftCursor = -gap;
  for (const win of leftList) {
    const tab = state.tabs.find((t) => t.id === win.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 200 };
    const w = Math.min(safeW - 20, Math.max(mins.minW, Math.round(win.w || safeW * 0.62)));
    const h = Math.min(safeH - 12, Math.max(mins.minH, Math.round(win.h || safeH * 0.92)));
    const x = leftCursor - w;
    const y = Math.round((safeH - h) / 2);
    rects.push({ tabId: win.tabId, wing: 'left', order: win.order, x, y, w, h });
    leftCursor = x - gap;
  }

  let bottomCursor = safeH + gap;
  for (const win of bottomList) {
    const tab = state.tabs.find((t) => t.id === win.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 200 };
    const w = Math.min(safeW - 24, Math.max(mins.minW, Math.round(win.w || safeW * 0.85)));
    const h = Math.min(safeH - 16, Math.max(mins.minH, Math.round(win.h || safeH * 0.72)));
    const x = Math.round((safeW - w) / 2);
    rects.push({ tabId: win.tabId, wing: 'bottom', order: win.order, x, y: bottomCursor, w, h });
    bottomCursor += h + gap;
  }

  let topCursor = -gap;
  for (const win of topList) {
    const tab = state.tabs.find((t) => t.id === win.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 200 };
    const w = Math.min(safeW - 24, Math.max(mins.minW, Math.round(win.w || safeW * 0.85)));
    const h = Math.min(safeH - 16, Math.max(mins.minH, Math.round(win.h || safeH * 0.72)));
    const x = Math.round((safeW - w) / 2);
    const y = topCursor - h;
    rects.push({ tabId: win.tabId, wing: 'top', order: win.order, x, y, w, h });
    topCursor = y - gap;
  }

  // offsetX shifts world horizontally: worldX + offsetX = screenX.
  // To bring right-most rect (rect.x + rect.w) to screen right (safeW - 12), offsetX = (safeW - 12) - (rect.x + rect.w).
  const maxRightX = rightList.length > 0 ? Math.max(...rects.filter((r) => r.wing === 'right').map((r) => r.x + r.w)) : safeW;
  const minLeftX = leftList.length > 0 ? Math.min(...rects.filter((r) => r.wing === 'left').map((r) => r.x)) : 0;
  const maxBottomY = bottomList.length > 0 ? Math.max(...rects.filter((r) => r.wing === 'bottom').map((r) => r.y + r.h)) : safeH;
  const minTopY = topList.length > 0 ? Math.min(...rects.filter((r) => r.wing === 'top').map((r) => r.y)) : 0;

  return {
    rects,
    minOffsetX: rightList.length > 0 ? Math.min(0, safeW - 12 - maxRightX) : 0,
    maxOffsetX: leftList.length > 0 ? Math.max(0, 12 - minLeftX) : 0,
    minOffsetY: bottomList.length > 0 ? Math.min(0, safeH - 12 - maxBottomY) : 0,
    maxOffsetY: topList.length > 0 ? Math.max(0, 12 - minTopY) : 0,
  };
}

export function moveTabToExtendedPure(
  state: CanvasWorkspaceState,
  tabId: string,
  opts?: { wing?: CanvasExtendedWing; w?: number; h?: number; bounds?: WorkspaceBounds; reveal?: boolean }
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  const tab = migrated.tabs.find((t) => t.id === tabId);
  if (!tab) return migrated;

  const bounds = opts?.bounds || { width: 1100, height: 680 };
  const wing: CanvasExtendedWing = opts?.wing || 'right';
  const windowMetrics: Record<string, CanvasWindowMetric> = { ...(migrated.windowMetrics || {}) };

  // Record existing dimensions before moving so dimensions persist across workspace transitions
  const existingFloat = (migrated.floatingWindows || []).find((f) => f.tabId === tabId);
  const existingExt = (migrated.extendedWindows || []).find((e) => e.tabId === tabId);
  if (existingFloat && !existingFloat.maximized) {
    windowMetrics[tabId] = {
      w: existingFloat.w,
      h: existingFloat.h,
      lastRegion: 'floating',
      updatedAt: Date.now(),
    };
  } else if (existingExt) {
    windowMetrics[tabId] = {
      w: existingExt.w,
      h: existingExt.h,
      lastRegion: 'extended',
      updatedAt: Date.now(),
    };
  } else {
    const leafRect = computeSplitTreeRects(migrated.splitTree, bounds).find((r) => r.tabId === tabId);
    if (leafRect) {
      windowMetrics[tabId] = {
        w: Math.round(leafRect.w),
        h: Math.round(leafRect.h),
        lastRegion: 'stage',
        updatedAt: Date.now(),
      };
    }
  }

  let splitTree = migrated.splitTree!;
  let nextSupporting = (migrated.supportingTabIds || []).filter((id) => id !== tabId);
  const floatingWindows = (migrated.floatingWindows || []).filter((f) => f.tabId !== tabId);

  const leaf = findLeafByTabId(splitTree, tabId);
  if (leaf) {
    const leaves = collectSplitLeaves(splitTree);
    if (leaves.length > 1) {
      splitTree = removeLeafFromSplit(splitTree, leaf.id) || createSplitLeaf(null);
    } else {
      const fallback = nextSupporting[0] || null;
      if (fallback) nextSupporting = nextSupporting.filter((id) => id !== fallback);
      splitTree = createSplitLeaf(fallback, leaf.id);
    }
  }

  const dims = getDefaultExtendedWindowSize(tab, bounds, windowMetrics);
  const w = opts?.w ? Math.round(opts.w) : dims.w;
  const h = opts?.h ? Math.round(opts.h) : dims.h;
  const withoutThis = (migrated.extendedWindows || []).filter((e) => e.tabId !== tabId);
  const wingCount = withoutThis.filter((e) => e.wing === wing).length;
  const nextExtended: CanvasExtendedWindow[] = [
    ...withoutThis,
    {
      tabId,
      wing,
      order: wingCount,
      w,
      h,
      lastUpdatedAt: Date.now(),
    },
  ];
  windowMetrics[tabId] = { w, h, lastRegion: 'extended', updatedAt: Date.now() };

  let next = syncFluidState({
    ...migrated,
    splitTree,
    floatingWindows,
    supportingTabIds: nextSupporting,
    extendedWindows: nextExtended,
    windowMetrics,
    expandedNodeId: migrated.expandedNodeId === leaf?.id ? null : migrated.expandedNodeId,
  });

  if (opts?.reveal) {
    next = glideToRevealExtendedWindowPure(next, tabId, bounds);
  }
  return pushFluidHistory(migrated, next);
}

export function glideVirtualViewportPure(
  state: CanvasWorkspaceState,
  input: {
    offsetX?: number;
    offsetY?: number;
    deltaX?: number;
    deltaY?: number;
    snapToNearest?: boolean;
  },
  bounds: WorkspaceBounds
): CanvasWorkspaceState {
  const geom = computeExtendedVirtualGeometry(state, bounds);
  const cur = state.virtualViewport || { offsetX: 0, offsetY: 0, activeWing: 'center', focusedExtendedTabId: null };
  let nextX =
    input.offsetX !== undefined ? input.offsetX : cur.offsetX + (input.deltaX || 0);
  let nextY =
    input.offsetY !== undefined ? input.offsetY : cur.offsetY + (input.deltaY || 0);

  nextX = Math.min(geom.maxOffsetX, Math.max(geom.minOffsetX, Math.round(nextX)));
  nextY = Math.min(geom.maxOffsetY, Math.max(geom.minOffsetY, Math.round(nextY)));

  // Determine focused extended window & active wing
  const centerX = bounds.width / 2;
  const centerY = bounds.height / 2;
  const stageDist = Math.hypot(bounds.width / 2 + nextX - centerX, bounds.height / 2 + nextY - centerY);

  let bestRect: ExtendedVirtualRect | null = null;
  let bestDist = stageDist;
  for (const r of geom.rects) {
    const rx = r.x + r.w / 2 + nextX;
    const ry = r.y + r.h / 2 + nextY;
    const d = Math.hypot(rx - centerX, ry - centerY);
    if (d < bestDist) {
      bestDist = d;
      bestRect = r;
    }
  }

  if (input.snapToNearest && bestRect) {
    nextX = Math.min(geom.maxOffsetX, Math.max(geom.minOffsetX, Math.round(centerX - (bestRect.x + bestRect.w / 2))));
    nextY = Math.min(geom.maxOffsetY, Math.max(geom.minOffsetY, Math.round(centerY - (bestRect.y + bestRect.h / 2))));
  }

  const activeWing: 'center' | CanvasExtendedWing =
    Math.abs(nextX) < 32 && Math.abs(nextY) < 32
      ? 'center'
      : bestRect
        ? bestRect.wing
        : nextX < -24
          ? 'right'
          : nextX > 24
            ? 'left'
            : 'center';

  if (
    cur.offsetX === nextX &&
    cur.offsetY === nextY &&
    cur.activeWing === activeWing &&
    cur.focusedExtendedTabId === (activeWing === 'center' ? null : bestRect?.tabId || null)
  ) {
    return state;
  }

  return {
    ...state,
    virtualViewport: {
      offsetX: nextX,
      offsetY: nextY,
      activeWing,
      focusedExtendedTabId: activeWing === 'center' ? null : bestRect?.tabId || null,
    },
  };
}

export function glideToRevealExtendedWindowPure(
  state: CanvasWorkspaceState,
  tabId: string | null,
  bounds: WorkspaceBounds
): CanvasWorkspaceState {
  if (!tabId) {
    return glideVirtualViewportPure(state, { offsetX: 0, offsetY: 0 }, bounds);
  }
  const geom = computeExtendedVirtualGeometry(state, bounds);
  const target = geom.rects.find((r) => r.tabId === tabId);
  if (!target) {
    return glideVirtualViewportPure(state, { offsetX: 0, offsetY: 0 }, bounds);
  }
  const targetOffsetX = Math.round(bounds.width / 2 - (target.x + target.w / 2));
  const targetOffsetY = Math.round(bounds.height / 2 - (target.y + target.h / 2));
  return {
    ...state,
    virtualViewport: {
      offsetX: Math.min(geom.maxOffsetX, Math.max(geom.minOffsetX, targetOffsetX)),
      offsetY: Math.min(geom.maxOffsetY, Math.max(geom.minOffsetY, targetOffsetY)),
      activeWing: target.wing,
      focusedExtendedTabId: tabId,
    },
  };
}

export function promoteExtendedTabPure(
  state: CanvasWorkspaceState,
  tabId: string,
  action: 'focus' | 'split' | 'swap-primary' | 'reveal-in-place',
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  if (action === 'reveal-in-place') {
    return glideToRevealExtendedWindowPure(migrated, tabId, bounds);
  }

  const extItem = (migrated.extendedWindows || []).find((e) => e.tabId === tabId);
  const windowMetrics: Record<string, CanvasWindowMetric> = { ...(migrated.windowMetrics || {}) };
  if (extItem) {
    windowMetrics[tabId] = {
      w: extItem.w,
      h: extItem.h,
      lastRegion: 'extended',
      updatedAt: Date.now(),
    };
  }

  const withoutExt = (migrated.extendedWindows || []).filter((e) => e.tabId !== tabId);

  if (action === 'split') {
    const promoted = promoteSupportingTabPure(
      {
        ...migrated,
        extendedWindows: withoutExt,
        windowMetrics,
      },
      tabId,
      'split'
    );
    return glideVirtualViewportPure(promoted, { offsetX: 0, offsetY: 0 }, bounds);
  }

  // focus / swap-primary: swap displaced primary stage window into the vacated extended wing cleanly
  const leaves = collectSplitLeaves(migrated.splitTree!);
  const primaryLeaf = leaves.find((l) => l.id === migrated.activeSplitLeafId) || leaves[0];
  const displacedId = primaryLeaf?.tabId;

  let nextExtended = [...withoutExt];
  if (displacedId && displacedId !== tabId && extItem) {
    const displacedTab = migrated.tabs.find((t) => t.id === displacedId);
    const leafRect = computeSplitTreeRects(migrated.splitTree, bounds).find((r) => r.tabId === displacedId);
    const dims = getDefaultExtendedWindowSize(displacedTab, bounds, windowMetrics);
    const w = leafRect ? Math.max(dims.w, Math.round(leafRect.w)) : dims.w;
    const h = leafRect ? Math.max(dims.h, Math.round(leafRect.h)) : dims.h;
    windowMetrics[displacedId] = { w, h, lastRegion: 'stage', updatedAt: Date.now() };
    nextExtended.push({
      tabId: displacedId,
      wing: extItem.wing,
      order: extItem.order,
      w,
      h,
      lastUpdatedAt: Date.now(),
    });
  }

  const nextTree =
    action === 'focus'
      ? createSplitLeaf(tabId, primaryLeaf?.id || 'leaf-0')
      : primaryLeaf
        ? setLeafTab(migrated.splitTree!, primaryLeaf.id, tabId)
        : createSplitLeaf(tabId, 'leaf-0');

  return pushFluidHistory(
    migrated,
    glideVirtualViewportPure(
      syncFluidState({
        ...migrated,
        presentationMode: action === 'focus' ? 'focus' : migrated.presentationMode,
        splitTree: nextTree,
        activeSplitLeafId: primaryLeaf?.id || 'leaf-0',
        extendedWindows: nextExtended,
        windowMetrics,
        expandedNodeId: null,
      }),
      { offsetX: 0, offsetY: 0 },
      bounds
    )
  );
}

export function resizeExtendedWindowPure(
  state: CanvasWorkspaceState,
  tabId: string,
  w: number,
  h: number,
  bounds: WorkspaceBounds
): CanvasWorkspaceState {
  const tab = state.tabs.find((t) => t.id === tabId);
  const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 200 };
  const safeW = Math.min(Math.max(mins.minW, bounds.width - 20), Math.max(mins.minW, Math.round(w)));
  const safeH = Math.min(Math.max(mins.minH, bounds.height - 12), Math.max(mins.minH, Math.round(h)));
  return {
    ...state,
    extendedWindows: (state.extendedWindows || []).map((ew) =>
      ew.tabId === tabId ? { ...ew, w: safeW, h: safeH, lastUpdatedAt: Date.now() } : ew
    ),
    windowMetrics: {
      ...(state.windowMetrics || {}),
      [tabId]: { w: safeW, h: safeH, lastRegion: 'extended', updatedAt: Date.now() },
    },
  };
}

export function recoverAllOffscreenWindowsPure(
  state: CanvasWorkspaceState,
  bounds: WorkspaceBounds
): CanvasWorkspaceState {
  const safeBoundsW = Math.max(320, bounds.width || 1100);
  const safeBoundsH = Math.max(240, bounds.height || 660);

  const clampedFloats = (state.floatingWindows || []).map((fw) => {
    if (fw.maximized) return fw;
    const tab = state.tabs.find((t) => t.id === fw.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 180 };
    const rect = clampFloatingRect(fw, bounds, mins.minW, mins.minH);
    return { ...fw, ...rect, minimized: false };
  });

  const clampedExtended = (state.extendedWindows || []).map((ew) => {
    const tab = state.tabs.find((t) => t.id === ew.tabId);
    const mins = tab ? MIN_CONTENT_DIMENSIONS[tab.kind] : { minW: 260, minH: 200 };
    return {
      ...ew,
      w: Math.min(safeBoundsW - 20, Math.max(mins.minW, ew.w)),
      h: Math.min(safeBoundsH - 12, Math.max(mins.minH, ew.h)),
    };
  });

  return {
    ...state,
    floatingWindows: clampedFloats,
    extendedWindows: clampedExtended,
    virtualViewport: {
      offsetX: 0,
      offsetY: 0,
      activeWing: 'center',
      focusedExtendedTabId: null,
    },
  };
}

// ---------------------------------------------------------------------------
// Open Canvas Track & Overview Orchestration (Canvas Studio 3.0)
// ---------------------------------------------------------------------------

export interface OpenCanvasTrackItem {
  tabId: string;
  tab: CanvasTab;
  region: 'left' | 'stage' | 'right' | 'floating' | 'supporting';
  wing?: CanvasExtendedWing;
  order: number;
  w: number;
  h: number;
  isFocused: boolean;
}

export function buildOpenCanvasTrackItems(
  state: CanvasWorkspaceState,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): OpenCanvasTrackItem[] {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  const tabMap = new Map(migrated.tabs.map((t) => [t.id, t]));
  const geom = computeExtendedVirtualGeometry(migrated, bounds);
  const stageRects = computeSplitTreeRects(migrated.splitTree, bounds);
  const activeWing = migrated.virtualViewport?.activeWing || 'center';
  const focusedExtId = migrated.virtualViewport?.focusedExtendedTabId || null;

  const items: OpenCanvasTrackItem[] = [];

  const leftRects = geom.rects
    .filter((r) => r.wing === 'left')
    .sort((a, b) => b.order - a.order);
  for (const r of leftRects) {
    const tab = tabMap.get(r.tabId);
    if (!tab) continue;
    items.push({
      tabId: tab.id,
      tab,
      region: 'left',
      wing: 'left',
      order: r.order,
      w: r.w,
      h: r.h,
      isFocused: activeWing === 'left' && focusedExtId === tab.id,
    });
  }

  stageRects.forEach((sr, idx) => {
    if (!sr.tabId) return;
    const tab = tabMap.get(sr.tabId);
    if (!tab) return;
    items.push({
      tabId: tab.id,
      tab,
      region: 'stage',
      order: idx,
      w: Math.round(sr.w),
      h: Math.round(sr.h),
      isFocused: activeWing === 'center' && migrated.activeSplitLeafId === sr.leafId,
    });
  });

  const rightRects = geom.rects
    .filter((r) => r.wing === 'right' || r.wing === 'top' || r.wing === 'bottom')
    .sort((a, b) => a.order - b.order);
  for (const r of rightRects) {
    const tab = tabMap.get(r.tabId);
    if (!tab) continue;
    items.push({
      tabId: tab.id,
      tab,
      region: 'right',
      wing: r.wing,
      order: r.order,
      w: r.w,
      h: r.h,
      isFocused: activeWing !== 'center' && focusedExtId === tab.id,
    });
  }

  (migrated.floatingWindows || []).forEach((fw, idx) => {
    const tab = tabMap.get(fw.tabId);
    if (!tab) return;
    items.push({
      tabId: tab.id,
      tab,
      region: 'floating',
      order: idx,
      w: fw.w,
      h: fw.h,
      isFocused: false,
    });
  });

  (migrated.supportingTabIds || []).forEach((tid, idx) => {
    const tab = tabMap.get(tid);
    if (!tab) return;
    items.push({
      tabId: tab.id,
      tab,
      region: 'supporting',
      order: idx,
      w: 320,
      h: 240,
      isFocused: false,
    });
  });

  return items;
}

export interface BundleOpenItemInput {
  kind: CanvasTabKind;
  entityId: string;
  title: string;
  url?: string;
  subjectId?: string;
  topicId?: string;
}

/**
 * Opens an ordered bundle of study artifacts using OxygenOS Open Canvas placement:
 * - Item 1 fills the primary pane
 * - Item 2 splits side-by-side cleanly on Center Stage
 * - Item 3+ park neatly onto the Right Extended Open Canvas track at full readable widths
 *   (no squished sub-threshold split panes).
 */
export function openBundleInOpenCanvas(
  prev: CanvasWorkspaceState,
  items: BundleOpenItemInput[],
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  if (items.length === 0) return prev;
  let next = prev.splitTree ? prev : migrateCanvasWorkspaceV2ToV3(prev);

  const uniqueItems: BundleOpenItemInput[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const k = `${it.kind}:${it.entityId}:${it.url || ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    uniqueItems.push(it);
  }

  const first = uniqueItems[0];
  next = openItemInFluidWorkspace(next, {
    kind: first.kind,
    entityId: first.entityId,
    title: first.title,
    url: first.url,
    subjectId: first.subjectId,
    topicId: first.topicId,
    targetPane: 'active-pane',
    bounds,
  });

  // Ensure item 1 is focused solo first when opening >= 2 items so item 2 forms a crisp 2-pane split
  if (uniqueItems.length >= 2) {
    const firstTab = next.tabs.find(
      (t) => t.kind === first.kind && t.entityId === first.entityId && (!first.url || t.url === first.url)
    );
    if (firstTab) {
      next = setPresentationModePure(next, 'focus');
      next = syncFluidState({
        ...next,
        splitTree: createSplitLeaf(firstTab.id, 'leaf-0'),
        activeSplitLeafId: 'leaf-0',
      });
    }

    const second = uniqueItems[1];
    next = openItemInFluidWorkspace(next, {
      kind: second.kind,
      entityId: second.entityId,
      title: second.title,
      url: second.url,
      subjectId: second.subjectId,
      topicId: second.topicId,
      targetPane: 'split',
      bounds,
    });
  }

  for (let i = 2; i < uniqueItems.length; i += 1) {
    const item = uniqueItems[i];
    next = openItemInFluidWorkspace(next, {
      kind: item.kind,
      entityId: item.entityId,
      title: item.title,
      url: item.url,
      subjectId: item.subjectId,
      topicId: item.topicId,
      targetPane: 'extended',
      bounds,
    });
  }

  // Return camera to center stage so the student immediately starts on Item 1 + Item 2
  // with clear track indicators for Item 3+ glidable off-screen on the right.
  return glideVirtualViewportPure(next, { offsetX: 0, offsetY: 0 }, bounds);
}

export function moveTrackWindowRegionPure(
  state: CanvasWorkspaceState,
  tabId: string,
  targetRegion: 'stage-focus' | 'stage-split' | 'left' | 'right' | 'floating' | 'supporting',
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  if (targetRegion === 'left' || targetRegion === 'right') {
    return moveTabToExtendedPure(state, tabId, { wing: targetRegion, bounds, reveal: false });
  }
  if (targetRegion === 'floating') {
    return floatTabInFluidWorkspace(state, tabId, bounds);
  }
  if (targetRegion === 'supporting') {
    return moveTabToSupportingPure(state, tabId);
  }
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  const inExtended = (migrated.extendedWindows || []).some((e) => e.tabId === tabId);
  const inFloat = (migrated.floatingWindows || []).some((f) => f.tabId === tabId);
  const action = targetRegion === 'stage-focus' ? 'focus' : 'split';
  if (inExtended) {
    return promoteExtendedTabPure(migrated, tabId, action, bounds);
  }
  if (inFloat) {
    return dockFloatingInFluidWorkspace(migrated, tabId, action);
  }
  return promoteSupportingTabPure(migrated, tabId, action);
}

export function pairTrackWindowsSplitPure(
  state: CanvasWorkspaceState,
  tabIdA: string,
  tabIdB: string,
  bounds: WorkspaceBounds = { width: 1100, height: 680 }
): CanvasWorkspaceState {
  const migrated = state.splitTree ? state : migrateCanvasWorkspaceV2ToV3(state);
  if (!migrated.tabs.some((t) => t.id === tabIdA) || !migrated.tabs.some((t) => t.id === tabIdB)) {
    return migrated;
  }
  if (tabIdA === tabIdB) {
    return moveTrackWindowRegionPure(migrated, tabIdA, 'stage-focus', bounds);
  }

  const prevLeaves = collectSplitLeaves(migrated.splitTree).map((l) => l.tabId).filter((id): id is string => Boolean(id));
  const displaced = prevLeaves.filter((id) => id !== tabIdA && id !== tabIdB);
  let nextExtended = (migrated.extendedWindows || []).filter(
    (e) => e.tabId !== tabIdA && e.tabId !== tabIdB
  );
  const nextFloating = (migrated.floatingWindows || []).filter(
    (f) => f.tabId !== tabIdA && f.tabId !== tabIdB
  );
  const nextSupporting = (migrated.supportingTabIds || []).filter(
    (id) => id !== tabIdA && id !== tabIdB
  );

  for (const dId of displaced) {
    if (!nextExtended.some((e) => e.tabId === dId)) {
      const tab = migrated.tabs.find((t) => t.id === dId);
      const dims = getDefaultExtendedWindowSize(tab, bounds, migrated.windowMetrics);
      nextExtended = [
        ...nextExtended,
        {
          tabId: dId,
          wing: 'right',
          order: nextExtended.filter((e) => e.wing === 'right').length,
          w: dims.w,
          h: dims.h,
          lastUpdatedAt: Date.now(),
        },
      ];
    }
  }

  const nextTree: CanvasSplitNode = {
    id: nextSplitNodeId('branch'),
    type: 'branch',
    direction: 'row',
    ratio: 50,
    children: [createSplitLeaf(tabIdA, 'leaf-0'), createSplitLeaf(tabIdB, 'leaf-1')],
  };

  return pushFluidHistory(
    migrated,
    glideVirtualViewportPure(
      syncFluidState({
        ...migrated,
        presentationMode: 'split',
        splitTree: nextTree,
        activeSplitLeafId: 'leaf-0',
        expandedNodeId: null,
        floatingWindows: nextFloating,
        extendedWindows: nextExtended,
        supportingTabIds: nextSupporting,
      }),
      { offsetX: 0, offsetY: 0 },
      bounds
    )
  );
}



