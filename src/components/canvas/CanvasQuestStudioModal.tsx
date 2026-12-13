import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { NumericDraftInput } from '../common/NumericDraftInput';
import {
  computeQuestStats,
  QUEST_STEP_KIND_META,
  QUEST_TEMPLATES,
} from '../../lib/canvasQuestEngine';
import { buildResourceBridgeCatalog, type BridgeArtifact } from '../../lib/resourceBridgeEngine';
import type {
  CanvasQuestStep,
  CanvasQuestStepKind,
  CanvasQuestStepTargetKind,
  CanvasQuestTemplateId,
} from '../../types/study';

interface CanvasQuestStudioModalProps {
  open: boolean;
  onClose: () => void;
}

const STEP_KIND_OPTIONS: CanvasQuestStepKind[] = [
  'read',
  'watch',
  'notes',
  'a4',
  'drive',
  'recall',
  'practice',
  'quiz',
  'mindmap',
  'slides',
  'cheatsheet',
  'custom',
];

function mapArtifactToStepDraft(artifact: BridgeArtifact): {
  title: string;
  kind: CanvasQuestStepKind;
  targetKind: CanvasQuestStepTargetKind;
  targetId: string;
  url?: string;
} {
  const kind: CanvasQuestStepKind =
    artifact.tabKind === 'youtube'
      ? 'watch'
      : artifact.tabKind === 'note'
        ? 'notes'
        : artifact.tabKind === 'a4'
          ? 'a4'
          : artifact.tabKind === 'flashcard'
            ? 'recall'
            : artifact.tabKind === 'mcq'
              ? 'practice'
              : artifact.tabKind === 'quiz'
                ? 'quiz'
                : artifact.tabKind === 'mindmap'
                  ? 'mindmap'
                  : artifact.tabKind === 'slides'
                    ? 'slides'
                    : artifact.tabKind === 'cheatsheet'
                      ? 'cheatsheet'
                      : artifact.typeLabel === 'Google Drive'
                        ? 'drive'
                        : 'read';

  const targetKind: CanvasQuestStepTargetKind =
    artifact.tabKind === 'note'
      ? 'note'
      : artifact.tabKind === 'a4'
        ? 'a4'
        : artifact.tabKind === 'flashcard'
          ? 'flashcard'
          : artifact.tabKind === 'mcq'
            ? 'mcq'
            : 'resource';

  return {
    title: artifact.title,
    kind,
    targetKind,
    targetId: artifact.resourceId || artifact.entityId,
    url: artifact.url,
  };
}

export function CanvasQuestStudioModal({ open, onClose }: CanvasQuestStudioModalProps) {
  const {
    subjects,
    topics,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    createCustomQuest,
    generateQuestFromTopic,
    updateCustomQuest,
    deleteCustomQuest,
    setActiveQuestId,
    addQuestStep,
    updateQuestStep,
    removeQuestStep,
    duplicateQuestStep,
    reorderQuestSteps,
    toggleCustomQuestStep,
    launchQuestStepInCanvas,
  } = useStudy();

  const quests = useMemo(() => canvasWorkspace.customQuests || [], [canvasWorkspace.customQuests]);
  const activeQuest = useMemo(
    () => quests.find((q) => q.id === canvasWorkspace.activeQuestId) || quests[0] || null,
    [canvasWorkspace.activeQuestId, quests]
  );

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

  const activeNotes = useMemo(() => notes.filter((n) => !n.trashed && !n.archived), [notes]);

  const [newQuestTitle, setNewQuestTitle] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<'blank' | CanvasQuestTemplateId>('deep-mastery');
  const [autoTopicId, setAutoTopicId] = useState<string>(topics[0]?.id || '');

  // Quick-add step form
  const [draftStepTitle, setDraftStepTitle] = useState('');
  const [draftStepKind, setDraftStepKind] = useState<CanvasQuestStepKind>('read');
  const [draftArtifactKey, setDraftArtifactKey] = useState('');
  const [draftHint, setDraftHint] = useState('');
  const [draftMins, setDraftMins] = useState('20');
  const [draftCompanionNoteId, setDraftCompanionNoteId] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const stats = computeQuestStats(activeQuest);

  const filteredCatalogForQuest = activeQuest?.topicId
    ? [
        ...bridgeCatalog.filter((a) => a.topicId === activeQuest.topicId),
        ...bridgeCatalog.filter((a) => a.topicId !== activeQuest.topicId),
      ]
    : bridgeCatalog;

  const handleCreateQuest = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newQuestTitle.trim() || 'Custom Study Sequence';
    createCustomQuest({
      title,
      templateId: selectedTemplate === 'blank' ? undefined : selectedTemplate,
      subjectId: activeQuest?.subjectId || subjects[0]?.id,
      topicId: activeQuest?.topicId || topics[0]?.id,
    });
    setNewQuestTitle('');
  };

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuest) return;
    const artifact = draftArtifactKey
      ? bridgeCatalog.find((a) => a.key === draftArtifactKey)
      : undefined;

    if (artifact) {
      const mapped = mapArtifactToStepDraft(artifact);
      addQuestStep(activeQuest.id, {
        title: draftStepTitle.trim() || mapped.title,
        kind: mapped.kind,
        targetKind: mapped.targetKind,
        targetId: mapped.targetId,
        url: mapped.url,
        targetHint: draftHint.trim() || undefined,
        companionNoteId: draftCompanionNoteId || undefined,
        companionMode: draftCompanionNoteId ? 'note' : 'none',
        estimatedMins: Number(draftMins) || 20,
      });
    } else {
      if (!draftStepTitle.trim()) return;
      addQuestStep(activeQuest.id, {
        title: draftStepTitle.trim(),
        kind: draftStepKind,
        targetKind: 'custom',
        targetHint: draftHint.trim() || undefined,
        companionNoteId: draftCompanionNoteId || undefined,
        companionMode: draftCompanionNoteId ? 'note' : 'none',
        estimatedMins: Number(draftMins) || 20,
      });
    }

    setDraftStepTitle('');
    setDraftArtifactKey('');
    setDraftHint('');
  };

  const resolveBoundArtifactKey = (step: CanvasQuestStep): string => {
    if (!step.targetId) return '';
    if (step.targetKind === 'note') return `note:${step.targetId}`;
    if (step.targetKind === 'a4') return `note:${step.targetId}`;
    if (step.targetKind === 'flashcard') return `flashcard:${step.targetId}`;
    if (step.targetKind === 'mcq') return `mcq:${step.targetId}`;
    const byRes = bridgeCatalog.find(
      (a) => a.resourceId === step.targetId || a.entityId === step.targetId
    );
    return byRes?.key || '';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quest Studio Sequence Builder"
      data-testid="quest-studio-modal"
      onClick={onClose}
      className="fixed inset-0 z-[89] bg-slate-950/75 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[86vh] rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-app)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[var(--theme-text-primary)] tracking-tight">
              Quest Sequence Studio
            </h2>
            <p className="text-xs text-[var(--theme-text-muted)]">
              Build custom ordered learning sequences linked directly to Resource Library materials & side-by-side Notes.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Quest Sequence Studio"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-Column Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Column: Quests Catalog + Templates + Auto-Build */}
          <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex flex-col min-h-0 overflow-hidden">
            <div className="p-4 border-b border-[var(--theme-border)] space-y-3 shrink-0">
              <form onSubmit={handleCreateQuest} className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--theme-text-primary)]">
                  Create Custom Quest
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="quest-studio-new-title"
                    value={newQuestTitle}
                    onChange={(e) => setNewQuestTitle(e.target.value)}
                    placeholder="e.g., Audit Revision Sequence"
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-accent)]"
                  />
                  <button
                    type="submit"
                    data-testid="quest-studio-create-btn"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create
                  </button>
                </div>
                <select
                  aria-label="Quest starter template"
                  value={selectedTemplate}
                  onChange={(e) =>
                    setSelectedTemplate(e.target.value as 'blank' | CanvasQuestTemplateId)
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs text-[var(--theme-text-secondary)]"
                >
                  <option value="deep-mastery">Template: Deep Concept Mastery (5 steps)</option>
                  <option value="lecture-capture">Template: Lecture + A4 Working (3 steps)</option>
                  <option value="exam-sprint">Template: High-Yield Exam Sprint (3 steps)</option>
                  <option value="blank">Start Empty Sequence</option>
                </select>
              </form>

              <div className="pt-2 border-t border-[var(--theme-border)] space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--theme-text-primary)]">
                  Auto-Build From Topic Resources
                </label>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Select topic to auto-build quest"
                    value={autoTopicId}
                    onChange={(e) => setAutoTopicId(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
                  >
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.chapter}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="quest-studio-autobuild-btn"
                    disabled={!autoTopicId}
                    onClick={() => autoTopicId && generateQuestFromTopic(autoTopicId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-accent)] text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-40 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Auto-Build
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {quests.length === 0 ? (
                <p className="text-xs text-[var(--theme-text-muted)] text-center py-6">
                  Create or auto-build your first learning sequence above.
                </p>
              ) : (
                quests.map((q) => {
                  const qs = computeQuestStats(q);
                  const isSel = activeQuest?.id === q.id;
                  const top = q.topicId ? topics.find((t) => t.id === q.topicId) : undefined;
                  return (
                    <div
                      key={q.id}
                      data-testid={`quest-list-item-${q.id}`}
                      className={`p-3 rounded-xl border transition-colors ${
                        isSel
                          ? 'border-[var(--theme-accent)] bg-[var(--theme-bg-elevated)]'
                          : 'border-[var(--theme-border)] hover:border-[var(--theme-border-strong)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveQuestId(q.id)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">
                            {q.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--theme-text-muted)] tabular-nums truncate">
                            {qs.completedSteps}/{qs.totalSteps} steps · {qs.percentComplete}%
                            {top ? ` · ${top.chapter}` : ''}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete quest ${q.title}`}
                          onClick={() => deleteCustomQuest(q.id)}
                          className="p-1 rounded text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Column: Sequence Editor */}
          <main className="lg:col-span-8 flex flex-col min-h-0 overflow-hidden bg-[var(--theme-bg-app)]">
            {!activeQuest ? (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[var(--theme-text-muted)]">
                Select or create a Quest sequence on the left to configure ordered steps.
              </div>
            ) : (
              <>
                {/* Quest Metadata Header */}
                <div className="p-4 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] space-y-3 shrink-0">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-6">
                      <label className="block text-[11px] font-medium text-[var(--theme-text-muted)] mb-1">
                        Quest Title
                      </label>
                      <input
                        type="text"
                        value={activeQuest.title}
                        onChange={(e) =>
                          updateCustomQuest(activeQuest.id, { title: e.target.value })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-sm font-semibold text-[var(--theme-text-primary)]"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-[var(--theme-text-muted)] mb-1">
                        Linked Subject
                      </label>
                      <select
                        aria-label="Quest linked subject"
                        value={activeQuest.subjectId || ''}
                        onChange={(e) =>
                          updateCustomQuest(activeQuest.id, {
                            subjectId: e.target.value || undefined,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
                      >
                        <option value="">General / All</option>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code || s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-medium text-[var(--theme-text-muted)] mb-1">
                        Linked Topic
                      </label>
                      <select
                        aria-label="Quest linked topic"
                        value={activeQuest.topicId || ''}
                        onChange={(e) =>
                          updateCustomQuest(activeQuest.id, {
                            topicId: e.target.value || undefined,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
                      >
                        <option value="">No specific topic</option>
                        {topics
                          .filter((t) => !activeQuest.subjectId || t.subjectId === activeQuest.subjectId)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.chapter}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <label className="inline-flex items-center gap-2 text-[var(--theme-text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeQuest.autoPairCompanion !== false}
                        onChange={(e) =>
                          updateCustomQuest(activeQuest.id, {
                            autoPairCompanion: e.target.checked,
                          })
                        }
                      />
                      <span>Auto-pair companion Note / A4 side-by-side when launching a step</span>
                    </label>
                    <span className="text-[var(--theme-text-muted)] tabular-nums">
                      {stats.completedSteps}/{stats.totalSteps} completed · {stats.totalEstimatedMins}m planned ·{' '}
                      {stats.percentComplete}%
                    </span>
                  </div>
                </div>

                {/* Ordered Step Sequence List */}
                <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {activeQuest.steps.length === 0 ? (
                    <p className="text-xs text-[var(--theme-text-muted)] text-center py-8">
                      No steps yet. Add a Resource Library item or custom study checkpoint below.
                    </p>
                  ) : (
                    activeQuest.steps.map((step, idx) => {
                      const boundKey = resolveBoundArtifactKey(step);
                      return (
                        <div
                          key={step.id}
                          data-testid={`quest-editor-step-${step.id}`}
                          className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <button
                                type="button"
                                aria-label={`Toggle completion for ${step.title}`}
                                onClick={() => toggleCustomQuestStep(activeQuest.id, step.id)}
                                className={`w-5 h-5 rounded-md border flex items-center justify-center cursor-pointer shrink-0 ${
                                  step.completed
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-[var(--theme-border-strong)] bg-[var(--theme-bg-app)]'
                                }`}
                              >
                                {step.completed && <Check className="w-3.5 h-3.5" />}
                              </button>
                              <span className="text-xs font-mono tabular-nums text-[var(--theme-text-muted)] shrink-0">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <input
                                type="text"
                                value={step.title}
                                onChange={(e) =>
                                  updateQuestStep(activeQuest.id, step.id, { title: e.target.value })
                                }
                                className={`flex-1 min-w-[160px] px-2 py-1 rounded border border-transparent hover:border-[var(--theme-border)] focus:border-[var(--theme-accent)] bg-transparent text-xs font-semibold focus:outline-none ${
                                  step.completed
                                    ? 'line-through text-[var(--theme-text-muted)]'
                                    : 'text-[var(--theme-text-primary)]'
                                }`}
                              />
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  launchQuestStepInCanvas(activeQuest.id, step.id);
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <Play className="w-3 h-3" /> Launch
                              </button>
                              <button
                                type="button"
                                aria-label={`Move step ${idx + 1} up`}
                                disabled={idx === 0}
                                onClick={() => reorderQuestSteps(activeQuest.id, idx, idx - 1)}
                                className="p-1 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Move step ${idx + 1} down`}
                                disabled={idx === activeQuest.steps.length - 1}
                                onClick={() => reorderQuestSteps(activeQuest.id, idx, idx + 1)}
                                className="p-1 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Duplicate step ${step.title}`}
                                onClick={() => duplicateQuestStep(activeQuest.id, step.id)}
                                className="p-1 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove step ${step.title}`}
                                onClick={() => removeQuestStep(activeQuest.id, step.id)}
                                className="p-1 rounded text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Step Resource Binding & Parameters */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                            <div className="sm:col-span-2">
                              <select
                                aria-label={`Step ${idx + 1} phase`}
                                value={step.kind}
                                onChange={(e) =>
                                  updateQuestStep(activeQuest.id, step.id, {
                                    kind: e.target.value as CanvasQuestStepKind,
                                  })
                                }
                                className="w-full px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-[11px]"
                              >
                                {STEP_KIND_OPTIONS.map((k) => (
                                  <option key={k} value={k}>
                                    {QUEST_STEP_KIND_META[k].label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-4">
                              <select
                                aria-label={`Step ${idx + 1} bound resource`}
                                value={boundKey}
                                onChange={(e) => {
                                  const picked = bridgeCatalog.find((a) => a.key === e.target.value);
                                  if (!picked) {
                                    updateQuestStep(activeQuest.id, step.id, {
                                      targetKind: 'custom',
                                      targetId: undefined,
                                      url: undefined,
                                    });
                                    return;
                                  }
                                  const mapped = mapArtifactToStepDraft(picked);
                                  updateQuestStep(activeQuest.id, step.id, {
                                    kind: mapped.kind,
                                    targetKind: mapped.targetKind,
                                    targetId: mapped.targetId,
                                    url: mapped.url,
                                  });
                                }}
                                className="w-full px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-[11px]"
                              >
                                <option value="">Custom checkpoint (no resource bound)</option>
                                {filteredCatalogForQuest.map((a) => (
                                  <option key={a.key} value={a.key}>
                                    [{a.typeLabel}] {a.title}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-3">
                              <select
                                aria-label={`Step ${idx + 1} companion note`}
                                value={step.companionNoteId || ''}
                                onChange={(e) =>
                                  updateQuestStep(activeQuest.id, step.id, {
                                    companionNoteId: e.target.value || undefined,
                                    companionMode: e.target.value ? 'note' : 'none',
                                  })
                                }
                                className="w-full px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-[11px]"
                              >
                                <option value="">Companion: None</option>
                                {activeNotes.map((n) => (
                                  <option key={n.id} value={n.id}>
                                    Pair Note: {n.title || 'Untitled Note'}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-2">
                              <input
                                type="text"
                                value={step.targetHint || ''}
                                onChange={(e) =>
                                  updateQuestStep(activeQuest.id, step.id, {
                                    targetHint: e.target.value,
                                  })
                                }
                                placeholder="p.12 or 08:30"
                                title="Optional PDF page or lecture timestamp"
                                className="w-full px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-[11px]"
                              />
                            </div>

                            <div className="sm:col-span-1">
                              <NumericDraftInput
                                min={1}
                                max={240}
                                fallback={10}
                                value={step.estimatedMins}
                                onValueChange={(next) =>
                                  updateQuestStep(activeQuest.id, step.id, {
                                    estimatedMins: next,
                                  })
                                }
                                aria-label={`Step ${idx + 1} minutes`}
                                className="w-full px-1.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-[11px] text-center"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Add Step Footer Form */}
                <form
                  onSubmit={handleAddStep}
                  className="p-4 border-t border-[var(--theme-border)] bg-[var(--theme-bg-surface)] space-y-2.5 shrink-0"
                >
                  <div className="text-xs font-semibold text-[var(--theme-text-primary)]">
                    Add Step to Sequence
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                    <div className="sm:col-span-4">
                      <select
                        aria-label="Pick Resource Library item for new step"
                        value={draftArtifactKey}
                        onChange={(e) => {
                          setDraftArtifactKey(e.target.value);
                          const picked = bridgeCatalog.find((a) => a.key === e.target.value);
                          if (picked) {
                            const mapped = mapArtifactToStepDraft(picked);
                            setDraftStepKind(mapped.kind);
                            if (!draftStepTitle.trim()) setDraftStepTitle(picked.title);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
                      >
                        <option value="">Custom step or attach Library item...</option>
                        {filteredCatalogForQuest.map((a) => (
                          <option key={a.key} value={a.key}>
                            [{a.typeLabel}] {a.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        data-testid="quest-studio-add-step-title"
                        value={draftStepTitle}
                        onChange={(e) => setDraftStepTitle(e.target.value)}
                        placeholder="Step title..."
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <select
                        aria-label="Companion note for new step"
                        value={draftCompanionNoteId}
                        onChange={(e) => setDraftCompanionNoteId(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
                      >
                        <option value="">Companion: None</option>
                        {activeNotes.map((n) => (
                          <option key={n.id} value={n.id}>
                            + {n.title || 'Note'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        value={draftHint}
                        onChange={(e) => setDraftHint(e.target.value)}
                        placeholder="Hint (p.14 / 05:20)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs"
                      />
                    </div>
                    <div className="sm:col-span-1 flex items-center gap-1">
                      <NumericDraftInput
                        min={1}
                        max={240}
                        fallback={20}
                        value={Number(draftMins) || 20}
                        onValueChange={(v) => setDraftMins(String(v))}
                        aria-label="Step duration minutes"
                        className="w-full px-1.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-app)] text-xs tabular-nums text-center"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="submit"
                      data-testid="quest-studio-add-step-btn"
                      disabled={!draftArtifactKey && !draftStepTitle.trim()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" /> Append Step
                    </button>

                    {stats.activeStep && (
                      <button
                        type="button"
                        data-testid="quest-studio-launch-active-btn"
                        onClick={() => {
                          launchQuestStepInCanvas(activeQuest.id, stats.activeStep!.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" /> Launch Active Step in Open Canvas
                      </button>
                    )}
                  </div>
                </form>
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
