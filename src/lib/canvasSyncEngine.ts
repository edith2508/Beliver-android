import type {
  CanvasMaterialLink,
  CanvasSyncRule,
  CanvasTab,
  CanvasTabKind,
  CanvasTopicQuestProgress,
  CanvasTopicQuestStep,
} from '../types/study';

export const TOPIC_QUEST_STEPS: CanvasTopicQuestStep[] = [
  'read',
  'watch',
  'notes',
  'recall',
  'practice',
  'completed',
];

export const TOPIC_QUEST_STEP_LABELS: Record<CanvasTopicQuestStep, string> = {
  read: 'Read',
  watch: 'Watch',
  notes: 'Notes',
  recall: 'Recall',
  practice: 'Practice',
  completed: 'Complete',
};

export function createMaterialLink(
  links: CanvasMaterialLink[] | undefined,
  input: {
    sourceKind: CanvasTabKind | 'topic';
    sourceEntityId: string;
    sourcePageOrSec?: number;
    targetKind: CanvasTabKind | 'topic';
    targetEntityId: string;
    targetPageOrSec?: number;
    label?: string;
  }
): CanvasMaterialLink[] {
  const existing = Array.isArray(links) ? links : [];
  if (
    input.sourceKind === input.targetKind &&
    input.sourceEntityId === input.targetEntityId &&
    input.sourcePageOrSec === input.targetPageOrSec &&
    input.targetPageOrSec === input.sourcePageOrSec
  ) {
    return existing;
  }
  const duplicate = existing.some(
    (l) =>
      l.sourceKind === input.sourceKind &&
      l.sourceEntityId === input.sourceEntityId &&
      l.targetKind === input.targetKind &&
      l.targetEntityId === input.targetEntityId &&
      l.sourcePageOrSec === input.sourcePageOrSec &&
      l.targetPageOrSec === input.targetPageOrSec
  );
  if (duplicate) return existing;

  const link: CanvasMaterialLink = {
    id: `mlink-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceKind: input.sourceKind,
    sourceEntityId: input.sourceEntityId,
    sourcePageOrSec: input.sourcePageOrSec,
    targetKind: input.targetKind,
    targetEntityId: input.targetEntityId,
    targetPageOrSec: input.targetPageOrSec,
    label: input.label?.trim() || undefined,
    createdAt: Date.now(),
  };
  return [link, ...existing].slice(0, 120);
}

export function removeMaterialLink(
  links: CanvasMaterialLink[] | undefined,
  linkId: string
): CanvasMaterialLink[] {
  return (Array.isArray(links) ? links : []).filter((l) => l.id !== linkId);
}

export function getLinksForEntity(
  links: CanvasMaterialLink[] | undefined,
  kind: CanvasTabKind | 'topic',
  entityId: string
): CanvasMaterialLink[] {
  return (Array.isArray(links) ? links : []).filter(
    (l) =>
      (l.sourceKind === kind && l.sourceEntityId === entityId) ||
      (l.targetKind === kind && l.targetEntityId === entityId)
  );
}

export function getLinksForTab(
  links: CanvasMaterialLink[] | undefined,
  tab: Pick<CanvasTab, 'kind' | 'entityId' | 'topicId'> | null | undefined
): CanvasMaterialLink[] {
  if (!tab) return [];
  const entityLinks = getLinksForEntity(links, tab.kind, tab.entityId);
  if (!tab.topicId) return entityLinks;
  const topicLinks = getLinksForEntity(links, 'topic', tab.topicId);
  const seen = new Set(entityLinks.map((l) => l.id));
  const combined = [...entityLinks];
  for (const l of topicLinks) {
    if (!seen.has(l.id)) {
      seen.add(l.id);
      combined.push(l);
    }
  }
  return combined;
}

export function addOrUpdateSyncRule(
  rules: CanvasSyncRule[] | undefined,
  input: {
    sourceTabId: string;
    targetTabId: string;
    mode: CanvasSyncRule['mode'];
    enabled?: boolean;
  }
): CanvasSyncRule[] {
  const existing = Array.isArray(rules) ? rules : [];
  if (!input.sourceTabId || !input.targetTabId || input.sourceTabId === input.targetTabId) {
    return existing;
  }
  const matchIdx = existing.findIndex(
    (r) =>
      (r.sourceTabId === input.sourceTabId && r.targetTabId === input.targetTabId) ||
      (r.sourceTabId === input.targetTabId && r.targetTabId === input.sourceTabId)
  );
  if (matchIdx >= 0) {
    return existing.map((r, idx) =>
      idx === matchIdx
        ? {
            ...r,
            sourceTabId: input.sourceTabId,
            targetTabId: input.targetTabId,
            mode: input.mode,
            enabled: input.enabled ?? true,
          }
        : r
    );
  }
  const rule: CanvasSyncRule = {
    id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceTabId: input.sourceTabId,
    targetTabId: input.targetTabId,
    mode: input.mode,
    enabled: input.enabled ?? true,
  };
  return [...existing, rule];
}

export function toggleSyncRule(
  rules: CanvasSyncRule[] | undefined,
  ruleId: string
): CanvasSyncRule[] {
  return (Array.isArray(rules) ? rules : []).map((r) =>
    r.id === ruleId ? { ...r, enabled: !r.enabled } : r
  );
}

export function removeSyncRule(
  rules: CanvasSyncRule[] | undefined,
  ruleId: string
): CanvasSyncRule[] {
  return (Array.isArray(rules) ? rules : []).filter((r) => r.id !== ruleId);
}

export interface PaneSyncAction {
  targetTabId: string;
  targetKind: CanvasTabKind;
  action: 'jump-doc-page' | 'seek-video' | 'highlight-note-context';
  pageOrSec: number;
  originId: string;
}

/**
 * Evaluates loop-prevented study synchronization dispatches across linked panes.
 * Guarantees no infinite ping-pong via visitedTabIds & originId tracking.
 */
export function evaluatePaneSyncEvents(params: {
  rules: CanvasSyncRule[] | undefined;
  tabs: CanvasTab[];
  sourceTabId: string;
  eventKind: 'doc-page' | 'video-time' | 'note-context';
  pageOrSec: number;
  originId?: string;
  visitedTabIds?: Set<string>;
}): PaneSyncAction[] {
  const rules = Array.isArray(params.rules) ? params.rules : [];
  if (rules.length === 0) return [];
  const originId =
    params.originId || `sync-orig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const visited = new Set(params.visitedTabIds || []);
  visited.add(params.sourceTabId);

  const tabMap = new Map(params.tabs.map((t) => [t.id, t]));
  const actions: PaneSyncAction[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    let targetId: string | null = null;
    if (rule.sourceTabId === params.sourceTabId) {
      targetId = rule.targetTabId;
    } else if (rule.mode === 'bidirectional' && rule.targetTabId === params.sourceTabId) {
      targetId = rule.sourceTabId;
    }
    if (!targetId || visited.has(targetId)) continue;

    const targetTab = tabMap.get(targetId);
    if (!targetTab) continue;

    if (params.eventKind === 'doc-page' && (rule.mode === 'page-to-note' || rule.mode === 'bidirectional')) {
      if (targetTab.kind === 'note') {
        visited.add(targetId);
        actions.push({
          targetTabId: targetId,
          targetKind: targetTab.kind,
          action: 'highlight-note-context',
          pageOrSec: params.pageOrSec,
          originId,
        });
      } else if (targetTab.kind === 'doc') {
        visited.add(targetId);
        actions.push({
          targetTabId: targetId,
          targetKind: targetTab.kind,
          action: 'jump-doc-page',
          pageOrSec: Math.max(1, Math.round(params.pageOrSec)),
          originId,
        });
      }
    } else if (
      params.eventKind === 'video-time' &&
      (rule.mode === 'video-to-note' || rule.mode === 'bidirectional')
    ) {
      if (targetTab.kind === 'note') {
        visited.add(targetId);
        actions.push({
          targetTabId: targetId,
          targetKind: targetTab.kind,
          action: 'highlight-note-context',
          pageOrSec: Math.max(0, Math.floor(params.pageOrSec)),
          originId,
        });
      } else if (targetTab.kind === 'youtube') {
        visited.add(targetId);
        actions.push({
          targetTabId: targetId,
          targetKind: targetTab.kind,
          action: 'seek-video',
          pageOrSec: Math.max(0, Math.floor(params.pageOrSec)),
          originId,
        });
      }
    } else if (
      params.eventKind === 'note-context' &&
      (rule.mode === 'note-to-doc' || rule.mode === 'bidirectional')
    ) {
      if (targetTab.kind === 'doc') {
        visited.add(targetId);
        actions.push({
          targetTabId: targetId,
          targetKind: targetTab.kind,
          action: 'jump-doc-page',
          pageOrSec: Math.max(1, Math.round(params.pageOrSec)),
          originId,
        });
      } else if (targetTab.kind === 'youtube') {
        visited.add(targetId);
        actions.push({
          targetTabId: targetId,
          targetKind: targetTab.kind,
          action: 'seek-video',
          pageOrSec: Math.max(0, Math.floor(params.pageOrSec)),
          originId,
        });
      }
    }
  }

  return actions;
}

export function getOrCreateTopicQuestProgress(
  quests: Record<string, CanvasTopicQuestProgress> | undefined,
  topicId: string
): CanvasTopicQuestProgress {
  const existing = quests?.[topicId];
  if (existing) return existing;
  return {
    topicId,
    currentStep: 'read',
    completedSteps: [],
    updatedAt: Date.now(),
  };
}

export function toggleTopicQuestStep(
  quests: Record<string, CanvasTopicQuestProgress> | undefined,
  topicId: string,
  step: CanvasTopicQuestStep
): Record<string, CanvasTopicQuestProgress> {
  const cur = getOrCreateTopicQuestProgress(quests, topicId);
  const has = cur.completedSteps.includes(step);
  let nextCompleted: CanvasTopicQuestStep[];
  if (has) {
    nextCompleted = cur.completedSteps.filter((s) => s !== step);
  } else {
    nextCompleted = [...cur.completedSteps, step];
    // Auto-complete 'completed' if all 5 active phases are done
    const coreSteps: CanvasTopicQuestStep[] = ['read', 'watch', 'notes', 'recall', 'practice'];
    if (step !== 'completed' && coreSteps.every((s) => nextCompleted.includes(s))) {
      if (!nextCompleted.includes('completed')) nextCompleted.push('completed');
    }
  }
  const nextCurrent =
    TOPIC_QUEST_STEPS.find((s) => !nextCompleted.includes(s)) || 'completed';

  return {
    ...(quests || {}),
    [topicId]: {
      topicId,
      currentStep: nextCurrent,
      completedSteps: nextCompleted,
      updatedAt: Date.now(),
    },
  };
}

export function advanceTopicQuestStep(
  quests: Record<string, CanvasTopicQuestProgress> | undefined,
  topicId: string
): Record<string, CanvasTopicQuestProgress> {
  const cur = getOrCreateTopicQuestProgress(quests, topicId);
  const idx = TOPIC_QUEST_STEPS.indexOf(cur.currentStep);
  const targetStep = TOPIC_QUEST_STEPS[Math.max(0, idx)] || 'completed';
  const nextCompleted = cur.completedSteps.includes(targetStep)
    ? cur.completedSteps
    : [...cur.completedSteps, targetStep];
  const nextStep =
    TOPIC_QUEST_STEPS.find((s) => !nextCompleted.includes(s)) || 'completed';

  return {
    ...(quests || {}),
    [topicId]: {
      topicId,
      currentStep: nextStep,
      completedSteps: nextCompleted,
      updatedAt: Date.now(),
    },
  };
}

export function getTopicQuestCompletionPct(progress: CanvasTopicQuestProgress): number {
  const coreSteps: CanvasTopicQuestStep[] = ['read', 'watch', 'notes', 'recall', 'practice'];
  const doneCount = coreSteps.filter((s) => progress.completedSteps.includes(s)).length;
  return Math.round((doneCount / coreSteps.length) * 100);
}
