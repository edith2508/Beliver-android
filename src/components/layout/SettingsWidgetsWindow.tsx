import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  LayoutGrid,
  Pin,
  Smartphone,
  StickyNote,
  X,
} from 'lucide-react';
import {
  isNativeAndroid,
  pinAndroidHomeWidget,
  type AndroidHomeWidgetKey,
} from '../../lib/androidBridge';
import {
  createStickyNote,
  readStickyNotes,
  writeStickyNotes,
  type AndroidBackgroundBriefSnapshot,
  type AndroidChecklistWidgetItem,
} from '../../lib/widgetSuiteEngine';

export const ANDROID_HOME_WIDGETS: Array<{
  key: AndroidHomeWidgetKey;
  title: string;
  size: string;
  description: string;
}> = [
  {
    key: 'brief',
    title: 'BELIVER Study Brief',
    size: '4×2',
    description: 'Live due revisions, planned chapters, exam countdown, streak & focus.',
  },
  {
    key: 'countdown',
    title: 'Exam Countdown',
    size: '2×2',
    description: 'Live days-left counter, syllabus % done & daily pace.',
  },
  {
    key: 'checklist',
    title: "Today's Checklist",
    size: '4×2',
    description: 'Scrollable list of Fresh Topics → Revisions → Dues with real checkmarks.',
  },
  {
    key: 'revisions',
    title: 'Revision Queue',
    size: '4×2',
    description: 'Next spaced-revision cycles (R1/R2/R3) with tap to Syllabus.',
  },
  {
    key: 'sticky',
    title: 'Pinned Sticky Note',
    size: '3×2',
    description: 'Your pinned exam formula, section, or quick reminder.',
  },
  {
    key: 'streak',
    title: 'Streak & Focus',
    size: '2×2',
    description: 'Study streak days, today focus minutes & quick sprint launch.',
  },
];

interface SettingsWidgetsWindowProps {
  open: boolean;
  onClose: () => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
  snapshot: AndroidBackgroundBriefSnapshot;
  onToggleChecklistItem: (item: AndroidChecklistWidgetItem) => void;
}

export function SettingsWidgetsWindow({
  open,
  onClose,
  showToast,
  snapshot,
  onToggleChecklistItem,
}: SettingsWidgetsWindowProps) {
  const [stickyDraft, setStickyDraft] = useState(() => readStickyNotes()[0]?.text || '');

  useEffect(() => {
    if (!open) return;
    setStickyDraft(readStickyNotes()[0]?.text || '');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const freshItems = snapshot.checklistItems.filter((i) => i.section === 'fresh');
  const revisionItems = snapshot.checklistItems.filter((i) => i.section === 'revision');
  const dueItems = snapshot.checklistItems.filter((i) => i.section === 'dues');
  const checklistDoneCount = snapshot.checklistItems.filter((i) => i.done).length;
  const checklistTotalCount = snapshot.checklistItems.length;

  const renderLiveMetricPreview = (key: AndroidHomeWidgetKey) => {
    switch (key) {
      case 'brief':
        return (
          <div
            data-testid="widget-live-preview-brief"
            className="mt-2 rounded-lg bg-slate-900 text-slate-100 px-2.5 py-2 text-[11px] space-y-1 border border-slate-800"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-indigo-300 truncate">{snapshot.examTitle}</span>
              <span className="font-mono text-amber-300 shrink-0">
                {snapshot.countdownDays >= 0 ? `${snapshot.countdownDays}d left` : 'No exam date'}
              </span>
            </div>
            <div className="text-[10px] text-slate-300">
              {snapshot.freshTodayCount} fresh · {snapshot.revisionsTodayCount} rev · {snapshot.overdueCount} dues
            </div>
            <div className="flex items-center justify-between text-[10px] text-emerald-300">
              <span>{snapshot.streakDays}d streak</span>
              <span>{snapshot.focusMinutes}m focus</span>
              <span>{snapshot.completionPct}% done</span>
            </div>
          </div>
        );
      case 'countdown':
        return (
          <div
            data-testid="widget-live-preview-countdown"
            className="mt-2 rounded-lg bg-slate-900 text-slate-100 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2 border border-slate-800"
          >
            <div>
              <div className="text-lg font-extrabold leading-none text-white">
                {snapshot.countdownDays >= 0 ? `${snapshot.countdownDays}d` : '—'}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[130px]">
                {snapshot.examTitle}
              </div>
            </div>
            <div className="text-right text-[10px]">
              <div className="font-bold text-emerald-300">
                {snapshot.completionPct}% ({snapshot.completedTopicsCount}/{snapshot.totalTopicsCount})
              </div>
              <div className="text-slate-400">
                {snapshot.requiredDailyPace > 0 ? `${snapshot.requiredDailyPace}h/day pace` : 'On track'}
              </div>
            </div>
          </div>
        );
      case 'checklist':
        return (
          <div
            data-testid="widget-live-preview-checklist"
            className="mt-2 rounded-lg bg-slate-900 text-slate-100 px-2.5 py-2 text-[11px] space-y-1 border border-slate-800"
          >
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-bold text-emerald-300">
                {checklistDoneCount}/{checklistTotalCount} checked
              </span>
              <span className="text-slate-400">Scrollable · 3 sections</span>
            </div>
            <div className="text-[10px] text-slate-300">
              Fresh: {freshItems.length} · Revisions: {revisionItems.length} · Dues: {dueItems.length}
            </div>
          </div>
        );
      case 'revisions':
        return (
          <div
            data-testid="widget-live-preview-revisions"
            className="mt-2 rounded-lg bg-slate-900 text-slate-100 px-2.5 py-2 text-[10px] space-y-1 border border-slate-800"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-300">{snapshot.dueRevisions} due now</span>
              <span className="text-slate-400">{snapshot.revisionQueueLines.length} queued</span>
            </div>
            <div className="text-slate-300 truncate">
              {snapshot.revisionQueueLines[0] || 'All caught up — no revisions due'}
            </div>
          </div>
        );
      case 'sticky':
        return (
          <div
            data-testid="widget-live-preview-sticky"
            className="mt-2 rounded-lg bg-amber-950/80 text-amber-100 px-2.5 py-2 text-[10px] border border-amber-700/50 truncate"
          >
            {snapshot.pinnedStickyText || 'No sticky note pinned yet'}
          </div>
        );
      case 'streak':
        return (
          <div
            data-testid="widget-live-preview-streak"
            className="mt-2 rounded-lg bg-slate-900 text-slate-100 px-2.5 py-2 text-[11px] flex items-center justify-between border border-slate-800"
          >
            <span className="font-bold text-amber-300">{snapshot.streakDays}d streak</span>
            <span className="font-semibold text-indigo-300">{snapshot.focusMinutes}m focus today</span>
          </div>
        );
    }
  };

  const handlePinWidgetToHome = async (widgetKey: AndroidHomeWidgetKey, title: string) => {
    if (!isNativeAndroid()) {
      showToast(
        `On your Android phone/tablet: long-press the Home Screen → Widgets → BELIVER → place "${title}".`,
        'info'
      );
      return;
    }
    const res = await pinAndroidHomeWidget(widgetKey);
    if (res.requested) {
      showToast(`Opened Android Home-Screen placement prompt for "${title}"`, 'success');
    } else {
      showToast(
        `Long-press your Android Home Screen → Widgets → BELIVER → drag "${title}" onto your screen.`,
        'info'
      );
    }
  };

  const handleSaveHomeScreenSticky = () => {
    const trimmed = stickyDraft.trim();
    const existing = readStickyNotes();
    if (!trimmed) {
      writeStickyNotes([]);
      window.dispatchEvent(new CustomEvent('beliver-widget-data-changed'));
      showToast('Cleared Android home-screen sticky note', 'info');
      return;
    }
    if (existing.length > 0) {
      const updated = existing.map((n, idx) =>
        idx === 0 ? { ...n, text: trimmed, pinned: true, updatedAt: Date.now() } : n
      );
      writeStickyNotes(updated);
    } else {
      const created = { ...createStickyNote(trimmed, 'amber'), pinned: true };
      writeStickyNotes([created]);
    }
    window.dispatchEvent(new CustomEvent('beliver-widget-data-changed'));
    showToast('Updated pinned Sticky Note for your Android home-screen widget', 'success');
  };

  const renderChecklistSection = (
    sectionKey: 'fresh' | 'revision' | 'dues',
    heading: string,
    accentClass: string,
    items: AndroidChecklistWidgetItem[]
  ) => {
    if (items.length === 0) return null;
    return (
      <div
        key={sectionKey}
        data-testid={`widget-checklist-section-${sectionKey}`}
        className="space-y-1.5"
      >
        <div className="flex items-center justify-between px-1">
          <span className={`text-[10px] font-extrabold uppercase tracking-wider ${accentClass}`}>
            {heading} ({items.length})
          </span>
        </div>
        <div className="space-y-1">
          {items.map((item) => {
            const isRevisionDone = item.kind === 'today_revision' && item.done;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`widget-checklist-item-${item.id}`}
                data-section={sectionKey}
                data-done={item.done ? 'true' : 'false'}
                disabled={isRevisionDone}
                onClick={() => {
                  onToggleChecklistItem(item);
                  showToast(
                    item.done
                      ? `Unchecked "${item.title}"`
                      : `Checked "${item.title}" — progress synced`,
                    'success'
                  );
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                  item.done
                    ? 'bg-emerald-950/35 border-emerald-800/60 text-slate-400'
                    : 'bg-slate-900/90 border-slate-800 hover:border-emerald-500/70 text-slate-100 cursor-pointer'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                    item.done
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : 'border-slate-500 bg-slate-950'
                  }`}
                >
                  {item.done && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-semibold truncate ${
                      item.done ? 'line-through text-slate-400' : 'text-white'
                    }`}
                  >
                    {item.title}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{item.meta}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Home-Screen Widgets Window"
      data-testid="settings-widgets-window"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[216] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        {/* Window Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              data-testid="settings-widgets-back-btn"
              onClick={onClose}
              aria-label="Back to Settings"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <LayoutGrid className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  Android Home-Screen Widgets ({ANDROID_HOME_WIDGETS.length})
                </h3>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Synced live for {snapshot.updatedDateISO} — every widget reflects real app progress.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
              <Smartphone className="w-3 h-3" /> Native APK
            </span>
            <button
              type="button"
              data-testid="settings-widgets-close-btn"
              aria-label="Close Widgets Window"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Window Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
            Tap <span className="font-semibold text-emerald-700 dark:text-emerald-300">Place on Home Screen</span> on any widget below, or long-press your Android Home Screen → <span className="font-semibold">Widgets → BELIVER</span>. All 6 widgets auto-refresh with real data including midnight date rollover.
          </div>

          {/* Live Interactive Preview of Today's Study Checklist Widget (Exact 3-Section Order) */}
          <div
            data-testid="settings-live-checklist-widget"
            className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-3 text-slate-100"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <div className="text-xs font-extrabold text-white tracking-tight">
                  Today&apos;s Study Checklist — Live Widget View
                </div>
                <div className="text-[10px] text-slate-400">
                  Order: Today&apos;s Fresh Topics → Today&apos;s Revisions → Dues · Tapping a checkmark updates real app progress
                </div>
              </div>
              <span
                data-testid="settings-live-checklist-badge"
                className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold shrink-0"
              >
                {checklistDoneCount}/{checklistTotalCount} done
              </span>
            </div>

            {checklistTotalCount === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400">
                No fresh topics, revisions, or overdue dues for {snapshot.updatedDateISO}. Schedule chapters in Syllabus to see them here.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto pr-1 space-y-3">
                {renderChecklistSection(
                  'fresh',
                  "Today's Fresh Topics",
                  'text-emerald-400',
                  freshItems
                )}
                {renderChecklistSection(
                  'revision',
                  "Today's Revisions",
                  'text-sky-400',
                  revisionItems
                )}
                {renderChecklistSection('dues', 'Dues (Overdue Topics & Revisions)', 'text-rose-400', dueItems)}
              </div>
            )}
          </div>

          <div
            data-testid="settings-android-widgets-card"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {ANDROID_HOME_WIDGETS.map((w) => (
              <div
                key={w.key}
                data-testid={`settings-android-widget-${w.key}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5 flex flex-col justify-between gap-3 hover:border-emerald-400/70 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {w.title}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0">
                      {w.size}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {w.description}
                  </p>
                  {renderLiveMetricPreview(w.key)}
                </div>
                <button
                  type="button"
                  data-testid={`settings-pin-widget-${w.key}`}
                  onClick={() => void handlePinWidgetToHome(w.key, w.title)}
                  className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition-colors"
                >
                  <Pin className="w-3 h-3" /> Place on Home Screen
                </button>
              </div>
            ))}
          </div>

          {/* Sticky Note text synced directly to BELIVER Sticky Note Android Home-Screen Widget */}
          <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/15 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <StickyNote className="w-3.5 h-3.5" /> Pinned Home-Screen Sticky Note
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Keep a formula, section number, or quick reminder visible directly on your home screen.
                </p>
              </div>
              <button
                type="button"
                data-testid="settings-save-sticky-widget-btn"
                onClick={handleSaveHomeScreenSticky}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer shrink-0"
              >
                Sync to Widget
              </button>
            </div>
            <textarea
              rows={3}
              data-testid="settings-sticky-widget-input"
              value={stickyDraft}
              onChange={(e) => setStickyDraft(e.target.value)}
              placeholder="Write a formula, section number, or exam reminder to show on your Android Sticky Note widget..."
              className="w-full rounded-lg border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 px-3 py-2 text-xs resize-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
