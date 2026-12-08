import React, { useMemo } from 'react';
import { Check, Compass, Play, SlidersHorizontal } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { computeQuestStats, QUEST_STEP_KIND_META } from '../../lib/canvasQuestEngine';

interface CanvasStudyQuestBarProps {
  onOpenQuestRail?: () => void;
  onOpenQuestStudio?: () => void;
  onDismiss?: () => void;
}

export function CanvasStudyQuestBar({
  onOpenQuestRail,
  onOpenQuestStudio,
  onDismiss,
}: CanvasStudyQuestBarProps) {
  const {
    canvasWorkspace,
    launchQuestStepInCanvas,
    advanceActiveQuestStep,
  } = useStudy();

  const quests = useMemo(() => canvasWorkspace.customQuests || [], [canvasWorkspace.customQuests]);
  const activeQuest = useMemo(
    () => quests.find((q) => q.id === canvasWorkspace.activeQuestId) || quests[0] || null,
    [canvasWorkspace.activeQuestId, quests]
  );

  if (!activeQuest) {
    return null;
  }

  const stats = computeQuestStats(activeQuest);
  const step = stats.activeStep;
  const kindLabel = step ? QUEST_STEP_KIND_META[step.kind]?.label || 'Step' : '';

  return (
    <div
      data-testid="canvas-study-quest-bar"
      className="px-3 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex items-center justify-between gap-3 text-xs shrink-0 overflow-x-auto scrollbar-none"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <Compass className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
        <button
          type="button"
          onClick={onOpenQuestRail}
          className="font-semibold text-[var(--theme-text-primary)] truncate hover:text-[var(--theme-accent)] cursor-pointer"
        >
          {activeQuest.title}
        </button>
        <span className="text-[var(--theme-text-muted)] tabular-nums whitespace-nowrap shrink-0">
          {stats.completedSteps}/{stats.totalSteps} · {stats.percentComplete}%
        </span>
        {step && (
          <span className="text-[var(--theme-text-secondary)] truncate hidden sm:inline">
            · Next: {kindLabel} — {step.title}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {step && (
          <>
            <button
              type="button"
              onClick={() => launchQuestStepInCanvas(activeQuest.id, step.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3" /> Launch Step
            </button>
            <button
              type="button"
              onClick={() => advanceActiveQuestStep(activeQuest.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-emerald-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3 h-3 text-emerald-600" /> Complete &amp; Next
            </button>
          </>
        )}
        {onOpenQuestStudio && (
          <button
            type="button"
            onClick={onOpenQuestStudio}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] text-[11px] font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3 h-3" /> Sequence
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Hide quest bar"
            className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
    </div>
  );
}
