import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Columns2,
  FolderOpen,
  Layers,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  computeQuestStats,
  QUEST_STEP_KIND_META,
} from '../../lib/canvasQuestEngine';
import {
  buildResourceBridgeCatalog,
  getContextRelatedBridgeItems,
  type BridgeArtifact,
} from '../../lib/resourceBridgeEngine';
import type { CanvasTab } from '../../types/study';

interface CanvasQuestRailProps {
  open: boolean;
  tab: 'quest' | 'bridge';
  onTabChange: (tab: 'quest' | 'bridge') => void;
  onClose: () => void;
  onOpenQuestStudio: () => void;
  activeStageTab?: CanvasTab;
}

export function CanvasQuestRail({
  open,
  tab,
  onTabChange,
  onClose,
  onOpenQuestStudio,
  activeStageTab,
}: CanvasQuestRailProps) {
  const {
    subjects,
    topics,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    setActiveQuestId,
    generateQuestFromTopic,
    toggleCustomQuestStep,
    launchQuestStepInCanvas,
    advanceActiveQuestStep,
    reorderQuestSteps,
    addQuestStep,
    openBridgeArtifactInCanvas,
    openTopicAllResourcesInCanvas,
    addArtifactToActiveQuest,
    revealExtendedWindow,
  } = useStudy();

  const [quickStepDraft, setQuickStepDraft] = useState('');
  const [bridgeScope, setBridgeScope] = useState<'context' | 'all'>('context');
  const [bridgeQuery, setBridgeQuery] = useState('');

  const quests = useMemo(() => canvasWorkspace.customQuests || [], [canvasWorkspace.customQuests]);
  const activeQuest = useMemo(
    () => quests.find((q) => q.id === canvasWorkspace.activeQuestId) || quests[0] || null,
    [canvasWorkspace.activeQuestId, quests]
  );

  const stats = computeQuestStats(activeQuest);

  const bridgeCatalog = useMemo(
    () =>
      buildResourceBridgeCatalog({
        subjects,
        topics,
        resources,
        notes,
        a4Sheets,
        flashcards,
        mcqs,
        canvasWorkspace,
      }),
    [a4Sheets, canvasWorkspace, flashcards, mcqs, notes, resources, subjects, topics]
  );

  const activeTopic = useMemo(() => {
    const tid = activeStageTab?.topicId || activeQuest?.topicId || topics[0]?.id;
    return tid ? topics.find((t) => t.id === tid) || null : null;
  }, [activeQuest?.topicId, activeStageTab?.topicId, topics]);

  const visibleBridgeItems = useMemo<BridgeArtifact[]>(() => {
    const base =
      bridgeScope === 'context'
        ? getContextRelatedBridgeItems(activeStageTab, bridgeCatalog, 16)
        : bridgeCatalog;
    const q = bridgeQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.metaSummary.toLowerCase().includes(q) ||
        (item.topicLabel || '').toLowerCase().includes(q)
    );
  }, [activeStageTab, bridgeCatalog, bridgeQuery, bridgeScope]);

  if (!open) return null;

  const handleQuickAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuest || !quickStepDraft.trim()) return;
    addQuestStep(activeQuest.id, {
      title: quickStepDraft.trim(),
      kind: 'custom',
      targetKind: 'custom',
      estimatedMins: 15,
    });
    setQuickStepDraft('');
  };

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="md:hidden absolute inset-0 z-[65] bg-slate-950/45"
      />
      <aside
        aria-label="Study Quests and Resource Bridge"
        data-testid="canvas-quest-rail"
        className="absolute inset-y-0 left-0 z-[70] w-[min(320px,88vw)] shadow-2xl md:static md:inset-auto md:z-auto md:w-[304px] xl:w-[324px] md:shadow-none shrink-0 h-full border-r border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-col min-h-0 overflow-hidden"
      >
      {/* Segmented Switcher Header */}
      <div className="px-3 py-2.5 border-b border-[var(--theme-border)] flex items-center justify-between gap-2 shrink-0">
        <div
          role="tablist"
          aria-label="Workstation side rail views"
          className="inline-flex items-center p-0.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] flex-1 min-w-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'quest'}
            data-testid="rail-tab-quest"
            onClick={() => onTabChange('quest')}
            className={`flex-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap truncate transition-colors ${
              tab === 'quest'
                ? 'bg-[var(--theme-accent)] text-white'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            Study Quests
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bridge'}
            data-testid="rail-tab-bridge"
            onClick={() => onTabChange('bridge')}
            className={`flex-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap truncate transition-colors ${
              tab === 'bridge'
                ? 'bg-[var(--theme-accent)] text-white'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            Resource Bridge
          </button>
        </div>

        <button
          type="button"
          aria-label="Collapse side rail"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {tab === 'quest' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Quest Selector + Builder Controls */}
          <div className="p-3 border-b border-[var(--theme-border)] space-y-2.5 shrink-0">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Select active Study Quest"
                data-testid="quest-rail-selector"
                value={activeQuest?.id || ''}
                onChange={(e) => setActiveQuestId(e.target.value || null)}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs font-semibold text-[var(--theme-text-primary)]"
              >
                {quests.length === 0 ? (
                  <option value="">No Study Quests yet</option>
                ) : (
                  quests.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                data-testid="open-quest-studio-btn"
                onClick={onOpenQuestStudio}
                title="Open Quest Sequence Studio Builder"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Studio
              </button>
            </div>

            {activeQuest && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--theme-text-muted)] tabular-nums">
                  <span>
                    {stats.completedSteps}/{stats.totalSteps} steps completed
                  </span>
                  <span>
                    {stats.percentComplete}% · {stats.remainingMins}m left
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--theme-bg-elevated)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--theme-accent)] transition-all duration-200"
                    style={{ width: `${stats.percentComplete}%` }}
                  />
                </div>
              </div>
            )}

            {/* Active Step Runner CTA */}
            {activeQuest && stats.activeStep && (
              <div className="pt-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="quest-rail-launch-active"
                  onClick={() => launchQuestStepInCanvas(activeQuest.id, stats.activeStep!.id)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" /> Launch Step
                </button>
                <button
                  type="button"
                  data-testid="quest-rail-advance-btn"
                  onClick={() => advanceActiveQuestStep(activeQuest.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] hover:border-emerald-500 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Done
                </button>
              </div>
            )}
          </div>

          {/* Ordered Steps List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {!activeQuest ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-xs text-[var(--theme-text-muted)]">
                  Create custom learning sequences linking PDFs, lectures, notes, and drills into step-by-step study flows.
                </p>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={onOpenQuestStudio}
                    className="px-3 py-2 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Open Quest Studio
                  </button>
                  {activeTopic && (
                    <button
                      type="button"
                      onClick={() => generateQuestFromTopic(activeTopic.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--theme-border)] text-xs font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Auto-Build for {activeTopic.chapter}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              activeQuest.steps.map((step, idx) => {
                const isActive = activeQuest.activeStepId === step.id;
                const kindLabel = QUEST_STEP_KIND_META[step.kind]?.label || 'Step';
                return (
                  <div
                    key={step.id}
                    data-testid={`quest-rail-step-${step.id}`}
                    className={`p-2.5 rounded-xl border transition-colors ${
                      isActive
                        ? 'border-[var(--theme-accent)] bg-[var(--theme-bg-elevated)]'
                        : 'border-[var(--theme-border)] bg-[var(--theme-bg-app)]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        aria-label={`Mark "${step.title}" ${step.completed ? 'incomplete' : 'complete'}`}
                        onClick={() => toggleCustomQuestStep(activeQuest.id, step.id)}
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center cursor-pointer shrink-0 ${
                          step.completed
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)]'
                        }`}
                      >
                        {step.completed && <Check className="w-3 h-3" />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-xs font-semibold leading-snug ${
                              step.completed
                                ? 'line-through text-[var(--theme-text-muted)]'
                                : 'text-[var(--theme-text-primary)]'
                            }`}
                          >
                            {idx + 1}. {step.title}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--theme-text-muted)] tabular-nums truncate">
                          {kindLabel} · {step.estimatedMins}m
                          {step.targetHint ? ` · ${step.targetHint}` : ''}
                          {step.companionNoteId && step.companionMode !== 'none' ? ' · Paired Note' : ''}
                        </p>
                        {step.instructions && isActive && (
                          <p className="mt-1 text-[11px] text-[var(--theme-text-secondary)] leading-relaxed">
                            {step.instructions}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 pt-1.5 border-t border-[var(--theme-border)] flex items-center justify-between gap-1">
                      <button
                        type="button"
                        data-testid={`quest-launch-step-${step.id}`}
                        onClick={() => launchQuestStepInCanvas(activeQuest.id, step.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3 h-3" /> Open Step
                      </button>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Move step ${step.title} up`}
                          disabled={idx === 0}
                          onClick={() => reorderQuestSteps(activeQuest.id, idx, idx - 1)}
                          className="p-1 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move step ${step.title} down`}
                          disabled={idx === activeQuest.steps.length - 1}
                          onClick={() => reorderQuestSteps(activeQuest.id, idx, idx + 1)}
                          className="p-1 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Inline Quick Step Append + Topic Auto-Build */}
          {activeQuest && (
            <div className="p-3 border-t border-[var(--theme-border)] space-y-2 shrink-0 bg-[var(--theme-bg-app)]">
              <form onSubmit={handleQuickAddStep} className="flex items-center gap-1.5">
                <input
                  type="text"
                  data-testid="quest-rail-quick-add"
                  value={quickStepDraft}
                  onChange={(e) => setQuickStepDraft(e.target.value)}
                  placeholder="Quick checkpoint step..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                />
                <button
                  type="submit"
                  disabled={!quickStepDraft.trim()}
                  aria-label="Add checkpoint step"
                  className="p-1.5 rounded-lg bg-[var(--theme-accent)] text-white disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
              {activeTopic && (
                <button
                  type="button"
                  onClick={() => generateQuestFromTopic(activeTopic.id)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold text-[var(--theme-text-secondary)] cursor-pointer truncate"
                >
                  <Sparkles className="w-3 h-3 text-[var(--theme-accent)] shrink-0" />
                  <span className="truncate">Auto-Build Quest: {activeTopic.chapter}</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        /* RESOURCE BRIDGE TAB */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[var(--theme-border)] space-y-2.5 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={bridgeQuery}
                onChange={(e) => setBridgeQuery(e.target.value)}
                placeholder="Search library resources, notes, decks..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center p-0.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-[11px]">
                <button
                  type="button"
                  onClick={() => setBridgeScope('context')}
                  className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                    bridgeScope === 'context'
                      ? 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] shadow-xs'
                      : 'text-[var(--theme-text-muted)]'
                  }`}
                >
                  Related
                </button>
                <button
                  type="button"
                  onClick={() => setBridgeScope('all')}
                  className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                    bridgeScope === 'all'
                      ? 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] shadow-xs'
                      : 'text-[var(--theme-text-muted)]'
                  }`}
                >
                  All Library
                </button>
              </div>

              {activeTopic && (
                <button
                  type="button"
                  data-testid="bridge-open-topic-bundle-btn"
                  onClick={() => openTopicAllResourcesInCanvas(activeTopic.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-3 h-3" /> Open Bundle
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {visibleBridgeItems.length === 0 ? (
              <div className="py-8 text-center space-y-2 text-xs text-[var(--theme-text-muted)]">
                <FolderOpen className="w-5 h-5 mx-auto opacity-60" />
                <p>No matching materials found in Resource Library.</p>
              </div>
            ) : (
              visibleBridgeItems.map((item) => {
                const placementLabel =
                  item.openPlacement === 'stage'
                    ? 'On Stage'
                    : item.openPlacement === 'extended'
                      ? 'Extended Wing'
                      : item.openPlacement === 'floating'
                        ? 'Floating'
                        : item.openPlacement === 'supporting'
                          ? 'Shelf'
                          : '';
                return (
                  <div
                    key={item.key}
                    data-testid={`bridge-item-${item.entityId}`}
                    className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-app)] space-y-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--theme-text-muted)] truncate tabular-nums">
                        {item.metaSummary}
                        {placementLabel ? ` · ${placementLabel}` : ''}
                        {item.questRefs.length > 0
                          ? ` · ${item.questRefs.length} Quest${item.questRefs.length > 1 ? 's' : ''}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-[var(--theme-border)]">
                      {item.openPlacement === 'extended' && item.openTabId ? (
                        <button
                          type="button"
                          onClick={() => revealExtendedWindow(item.openTabId!)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--theme-accent)] text-[11px] font-semibold text-[var(--theme-accent)] cursor-pointer"
                        >
                          <ArrowRight className="w-3 h-3" /> Glide To
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openBridgeArtifactInCanvas(item, 'split')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-medium cursor-pointer"
                          >
                            <Columns2 className="w-3 h-3" /> Split
                          </button>
                          <button
                            type="button"
                            onClick={() => openBridgeArtifactInCanvas(item, 'extended')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-medium cursor-pointer"
                          >
                            <ArrowRight className="w-3 h-3" /> Wing
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        data-testid={`bridge-add-quest-${item.entityId}`}
                        onClick={() => addArtifactToActiveQuest(item)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-emerald-500 text-[11px] font-medium cursor-pointer"
                      >
                        <Plus className="w-3 h-3 text-emerald-600" /> Quest
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
      </aside>
    </>
  );
}
