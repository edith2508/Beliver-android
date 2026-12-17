import React, { useEffect, useMemo, useState } from 'react';
import {
  Columns2,
  Compass,
  Cpu,
  Dock,
  Globe,
  LayoutGrid,
  Lock,
  MonitorCog,
  PanelBottom,
  RotateCcw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { isNativeAndroid } from '../../lib/androidBridge';
import {
  getDeviceMemorySnapshot,
  subscribeDeviceMemoryTelemetry,
  type DeviceMemorySnapshot,
} from '../../lib/deviceMemoryTelemetry';
import {
  evaluateWindowLifecyclePlan,
  getWindowActivitySnapshot,
  subscribeWindowActivity,
} from '../../lib/windowLifecycleEngine';
import type {
  CanvasAudioPolicy,
  CanvasBrowserBackgroundPolicy,
  CanvasBrowserClipConnectionPolicy,
  CanvasBrowserLinkOpenPolicy,
  CanvasBrowserYoutubePolicy,
  CanvasDefaultLaunchTarget,
  CanvasDockSwapPolicy,
  CanvasNarrowSplitOrientation,
  CanvasStudySettings,
  CanvasWindowPowerProfile,
} from '../../types/study';

interface CanvasSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: CanvasStudySettings;
  dockedCount: number;
  splitCount: number;
  floatingCount: number;
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  testId,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testId?: string;
}) {
  return (
    <label className="flex items-start justify-between gap-3 py-2 cursor-pointer">
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-[var(--theme-text-primary)]">{label}</span>
        <span className="block text-[11px] text-[var(--theme-text-muted)] leading-snug mt-0.5">
          {description}
        </span>
      </span>
      <input
        type="checkbox"
        data-testid={testId}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[var(--theme-accent)] cursor-pointer shrink-0"
      />
    </label>
  );
}

export function CanvasSettingsDrawer({
  open,
  onClose,
  settings,
  dockedCount,
  splitCount,
  floatingCount,
}: CanvasSettingsDrawerProps) {
  const {
    canvasWorkspace,
    updateCanvasSettings,
    resetCanvasSettings,
    clearAllDockedCanvasTabsToIdle,
    recycleBinItems,
    restoreFromRecycleBin,
    deletePermanentlyFromRecycleBin,
    emptyRecycleBin,
  } = useStudy();

  const [deviceMemory, setDeviceMemory] = useState<DeviceMemorySnapshot>(() =>
    getDeviceMemorySnapshot()
  );
  const [activityVersion, setActivityVersion] = useState(0);

  useEffect(() => {
    if (!open) return;
    setDeviceMemory(getDeviceMemorySnapshot());
    setActivityVersion((v) => v + 1);
    const unsubMem = subscribeDeviceMemoryTelemetry(() => {
      setDeviceMemory(getDeviceMemorySnapshot());
    });
    const unsubAct = subscribeWindowActivity(() => {
      setActivityVersion((v) => v + 1);
    });
    return () => {
      unsubMem();
      unsubAct();
    };
  }, [open]);

  const lifecyclePlan = useMemo(
    () =>
      evaluateWindowLifecyclePlan({
        workspace: canvasWorkspace,
        inCanvasSection: true,
        isNativeAndroid: isNativeAndroid(),
        hardwareTier: deviceMemory.hardwareTier,
        pressureLevel: deviceMemory.pressureLevel,
        appBackgroundedSinceMs: deviceMemory.appBackgroundedSinceMs,
        lastActiveAtMap: getWindowActivitySnapshot(),
      }),
    [canvasWorkspace, deviceMemory, activityVersion]
  );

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

  const graceMinutes = Math.max(1, Math.round(lifecyclePlan.budget.warmSleepAfterMs / 60_000));
  const lockedCount = lifecyclePlan.lockedTabIds.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Canvas Study Settings"
      data-testid="canvas-settings-drawer"
      onClick={onClose}
      className="absolute inset-0 z-[205] bg-slate-950/45 backdrop-blur-[2px] flex justify-end"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] h-full border-l border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between gap-2 shrink-0 bg-[var(--theme-bg-elevated)]/60">
          <div className="min-w-0">
            <h2 className="text-sm font-bold flex items-center gap-1.5 text-[var(--theme-text-primary)]">
              <Settings2 className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
              <span className="truncate">Canvas Study Settings</span>
            </h2>
            <p className="text-[11px] text-[var(--theme-text-muted)] tabular-nums mt-0.5">
              {splitCount} Split · {dockedCount} Docked · {floatingCount} Floating · {recycleBinItems.length} in Bin
            </p>
          </div>
          <button
            type="button"
            data-testid="canvas-settings-close-btn"
            aria-label="Close Canvas Study Settings"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
          {/* 1. Layout & Split Mode */}
          <section className="space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              <Columns2 className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
              <span>Layout &amp; Split Mode</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="canvas-setting-split-2"
                onClick={() => updateCanvasSettings({ splitMode: 'two-split-dock' })}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  settings.splitMode === 'two-split-dock'
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/10 text-[var(--theme-text-primary)] shadow-xs'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/50 text-[var(--theme-text-secondary)] hover:border-[var(--theme-border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <Columns2 className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
                  <span>2-Split + Dock</span>
                </div>
                <p className="text-[10.5px] text-[var(--theme-text-muted)] mt-1 leading-snug">
                  Full-height S1 &amp; S2 with hovering Bottom Dock for extra screens.
                </p>
              </button>

              <button
                type="button"
                data-testid="canvas-setting-split-3"
                onClick={() => updateCanvasSettings({ splitMode: 'three-split-classic' })}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  settings.splitMode === 'three-split-classic'
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/10 text-[var(--theme-text-primary)] shadow-xs'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/50 text-[var(--theme-text-secondary)] hover:border-[var(--theme-border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <LayoutGrid className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>3-Split Classic</span>
                </div>
                <p className="text-[10.5px] text-[var(--theme-text-muted)] mt-1 leading-snug">
                  Optional classic S1 + S2 + bottom S3 stage layout.
                </p>
              </button>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                  Dock Tap Swap Rule
                </span>
                <select
                  aria-label="Dock Tap Swap Rule"
                  data-testid="canvas-setting-swap-policy"
                  value={settings.dockSwapPolicy}
                  onChange={(e) =>
                    updateCanvasSettings({ dockSwapPolicy: e.target.value as CanvasDockSwapPolicy })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
                >
                  <option value="lru">Keep Active Pane — swap other slot</option>
                  <option value="secondary-slot">Always swap into Screen 2 (Right / Bottom)</option>
                  <option value="active-slot">Replace currently focused pane</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                  Default Launch Target
                </span>
                <select
                  aria-label="Default Launch Target"
                  data-testid="canvas-setting-launch-target"
                  value={settings.defaultLaunchTarget}
                  onChange={(e) =>
                    updateCanvasSettings({
                      defaultLaunchTarget: e.target.value as CanvasDefaultLaunchTarget,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
                >
                  <option value="auto">Smart Auto (Stage first, then Dock)</option>
                  <option value="split">Open on Split Stage</option>
                  <option value="dock">Park directly in Bottom Dock</option>
                  <option value="floating">Open as Floating Window</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                  Narrow / Top-Bottom Split Orientation
                </span>
                <select
                  aria-label="Narrow Split Orientation"
                  data-testid="canvas-setting-narrow-orientation"
                  value={settings.narrowSplitOrientation}
                  onChange={(e) =>
                    updateCanvasSettings({
                      narrowSplitOrientation: e.target.value as CanvasNarrowSplitOrientation,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
                >
                  <option value="auto">Auto (Stacked on phones, Side-by-Side on tablets/desktop)</option>
                  <option value="side-by-side">Always Side-by-Side (Left / Right)</option>
                  <option value="stacked">Always Stacked Top / Bottom (with Expand Mode)</option>
                </select>
              </label>
            </div>
          </section>

          <hr className="border-[var(--theme-border)]" />

          {/* 2. Browser Policy & Canvas Study Connection */}
          <section className="space-y-2.5" data-testid="canvas-settings-browser-policy-section">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              <Globe className="w-3.5 h-3.5 text-cyan-500" />
              <span>Browser Policy &amp; Canvas Study Connection</span>
            </div>
            <p className="text-[11px] text-[var(--theme-text-muted)] leading-snug">
              Configure how different browser activities connect with Canvas Study players, split panes, and companion notes.
            </p>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                YouTube Link &amp; Player Handoff Policy
              </span>
              <select
                aria-label="YouTube Link and Player Handoff Policy"
                data-testid="canvas-setting-browser-youtube-policy"
                value={settings.browserYoutubePolicy}
                onChange={(e) =>
                  updateCanvasSettings({
                    browserYoutubePolicy: e.target.value as CanvasBrowserYoutubePolicy,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
              >
                <option value="show-player-button">
                  Show YouTube Share / Send to Player button in Browser
                </option>
                <option value="auto-send-to-player">
                  Auto-route YouTube video links directly to YouTube Player
                </option>
                <option value="keep-in-browser">
                  Keep YouTube inside Web Browser (manual share button still available)
                </option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                External / Study Link Connection Target
              </span>
              <select
                aria-label="External Link Connection Target"
                data-testid="canvas-setting-browser-link-policy"
                value={settings.browserLinkOpenPolicy}
                onChange={(e) =>
                  updateCanvasSettings({
                    browserLinkOpenPolicy: e.target.value as CanvasBrowserLinkOpenPolicy,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
              >
                <option value="same-tab">Open in current Browser tab</option>
                <option value="split-stage">Send to adjacent Split Stage pane (S1/S2)</option>
                <option value="bottom-dock">Park in Bottom Hovering Dock</option>
                <option value="floating">Open as Floating Study Window</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                Web Clip &amp; Research Note Connection
              </span>
              <select
                aria-label="Web Clip and Research Note Connection"
                data-testid="canvas-setting-browser-clip-policy"
                value={settings.browserClipConnectionPolicy}
                onChange={(e) =>
                  updateCanvasSettings({
                    browserClipConnectionPolicy: e.target.value as CanvasBrowserClipConnectionPolicy,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
              >
                <option value="auto-append-companion-note">
                  Auto-append clips into open Companion Note on Stage
                </option>
                <option value="prompt-target">
                  Always create a dedicated new Research Note per clip
                </option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                Background Browser Session Policy
              </span>
              <select
                aria-label="Background Browser Policy"
                data-testid="canvas-setting-browser-bg-policy"
                value={settings.browserBackgroundPolicy}
                onChange={(e) =>
                  updateCanvasSettings({
                    browserBackgroundPolicy: e.target.value as CanvasBrowserBackgroundPolicy,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
              >
                <option value="keep-warm">Keep Parked Browser Sessions Warm (Instant Swap)</option>
                <option value="pause-background">Pause Heavy Background Tabs (Battery Saver)</option>
              </select>
            </label>
          </section>

          <hr className="border-[var(--theme-border)]" />

          {/* 3. Bottom Hovering Dock */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              <PanelBottom className="w-3.5 h-3.5 text-cyan-500" />
              <span>Bottom Hovering Dock</span>
            </div>

            <div className="divide-y divide-[var(--theme-border)]/60">
              <ToggleRow
                label="Auto-Hide Bottom Dock"
                description="Tucks into an upper-arrow hovering button at bottom center until hovered or tapped."
                checked={settings.dockAutoHide}
                testId="canvas-setting-dock-autohide"
                onChange={(checked) =>
                  updateCanvasSettings({
                    dockAutoHide: checked,
                    dockPinned: checked ? false : settings.dockPinned,
                  })
                }
              />
              <ToggleRow
                label="Pin Bottom Dock Open"
                description="Keep the parked-screens tray visible whenever 1+ screen is parked."
                checked={settings.dockPinned}
                testId="canvas-setting-dock-pinned"
                onChange={(checked) =>
                  updateCanvasSettings({
                    dockPinned: checked,
                    dockAutoHide: !checked,
                  })
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                  Max Parked ({settings.dockMaxParked})
                </span>
                <input
                  type="range"
                  min={3}
                  max={8}
                  step={1}
                  aria-label="Max Parked Dock Screens"
                  value={settings.dockMaxParked}
                  onChange={(e) =>
                    updateCanvasSettings({ dockMaxParked: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--theme-accent)] cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                  Hover Reveal Delay
                </span>
                <select
                  aria-label="Dock Hover Reveal Delay"
                  value={settings.dockHoverRevealMs}
                  onChange={(e) =>
                    updateCanvasSettings({ dockHoverRevealMs: Number(e.target.value) })
                  }
                  className="w-full px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
                >
                  <option value={80}>Fast (80ms)</option>
                  <option value={140}>Balanced (140ms)</option>
                  <option value={240}>Calm (240ms)</option>
                </select>
              </label>
            </div>
          </section>

          <hr className="border-[var(--theme-border)]" />

          {/* 4. Top Bar & Floating Side Rail */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              <Dock className="w-3.5 h-3.5 text-indigo-500" />
              <span>Top Chrome &amp; Floating Side Rail</span>
            </div>

            <div className="divide-y divide-[var(--theme-border)]/60">
              <ToggleRow
                label="Top Bar Tier Dividers"
                description="Group open tabs cleanly into Stage │ Dock │ Float │ Idle sections."
                checked={settings.topBarGroupDividers}
                testId="canvas-setting-topbar-dividers"
                onChange={(checked) => updateCanvasSettings({ topBarGroupDividers: checked })}
              />
              <ToggleRow
                label="Auto-Hide Top Chrome"
                description="Collapse Top Tab Bar & Action Strip into a compact peek strip while studying."
                checked={settings.topChromeAutoHide}
                testId="canvas-setting-topchrome-autohide"
                onChange={(checked) => updateCanvasSettings({ topChromeAutoHide: checked })}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                Floating Side Rail Edge
              </span>
              <div className="inline-flex rounded-lg border border-[var(--theme-border)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => updateCanvasSettings({ edgeRailSide: 'left' })}
                  className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    settings.edgeRailSide === 'left'
                      ? 'bg-[var(--theme-accent)] text-white'
                      : 'bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  Left
                </button>
                <button
                  type="button"
                  onClick={() => updateCanvasSettings({ edgeRailSide: 'right' })}
                  className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    settings.edgeRailSide === 'right'
                      ? 'bg-[var(--theme-accent)] text-white'
                      : 'bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  Right
                </button>
              </div>
            </div>
          </section>

          <hr className="border-[var(--theme-border)]" />

          {/* 5. Active Window, Audio & Memory Policy */}
          <section className="space-y-2.5" data-testid="canvas-settings-window-policy-section">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              <Volume2 className="w-3.5 h-3.5 text-rose-500" />
              <span>Active Window &amp; Battery Policy</span>
            </div>

            {/* Clear plain-language device RAM & live protection communication */}
            <div
              data-testid="canvas-settings-device-memory-summary"
              className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/70 p-3 space-y-2"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
                  <span className="text-[11.5px] font-bold text-[var(--theme-text-primary)] leading-snug">
                    {deviceMemory.summaryLabel}
                  </span>
                </div>
                <span
                  data-testid="canvas-settings-pressure-status"
                  className={`inline-flex items-center gap-1 text-[10.5px] font-semibold ${
                    deviceMemory.pressureLevel >= 2
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  {deviceMemory.pressureLabel}
                </span>
              </div>

              <p className="text-[11px] text-[var(--theme-text-secondary)] leading-snug tabular-nums">
                Active limits for your device: switched windows stay frozen for{' '}
                <strong className="text-[var(--theme-text-primary)]">{graceMinutes} min</strong>{' '}
                before deep sleep · up to{' '}
                <strong className="text-[var(--theme-text-primary)]">
                  {lifecyclePlan.budget.maxWarmWeb}
                </strong>{' '}
                web/Drive &amp;{' '}
                <strong className="text-[var(--theme-text-primary)]">
                  {lifecyclePlan.budget.maxWarmVideo}
                </strong>{' '}
                paused video kept ready.
              </p>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--theme-border)]/70 text-[10.5px] text-[var(--theme-text-muted)] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                  <span>
                    Keep-Awake Locked:{' '}
                    <strong className="text-[var(--theme-text-primary)]">{lockedCount}</strong>{' '}
                    (recommended up to {lifecyclePlan.budget.recommendedMaxLocks})
                  </span>
                </span>
                <span>
                  {lifecyclePlan.counts.warmCached} frozen · {lifecyclePlan.counts.coldSleep} sleeping
                </span>
              </div>

              {lifecyclePlan.lockAdvisory && (
                <p
                  data-testid="canvas-settings-lock-advisory"
                  className="text-[10.5px] leading-snug text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5"
                >
                  {lifecyclePlan.lockAdvisory}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                Background Window Sleep Mode
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    {
                      id: 'adaptive' as CanvasWindowPowerProfile,
                      label: 'Auto-Adaptive',
                      hint: 'RAM-aware grace',
                    },
                    {
                      id: 'cool-saver' as CanvasWindowPowerProfile,
                      label: 'Cool Saver',
                      hint: 'Faster sleep',
                    },
                    {
                      id: 'high-multitask' as CanvasWindowPowerProfile,
                      label: 'High Multitask',
                      hint: 'Longer grace',
                    },
                  ] as const
                ).map((opt) => {
                  const active = settings.windowPowerProfile === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`canvas-setting-power-${opt.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        updateCanvasSettings({
                          windowPowerProfile: opt.id,
                          idleMemorySaver: true,
                          browserBackgroundPolicy:
                            opt.id === 'cool-saver' ? 'pause-background' : 'keep-warm',
                        })
                      }
                      className={`px-2 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-text-primary)] shadow-xs'
                          : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/50 text-[var(--theme-text-secondary)] hover:border-[var(--theme-border-strong)]'
                      }`}
                    >
                      <div className="font-bold text-[11px] leading-tight">{opt.label}</div>
                      <div className="text-[10px] text-[var(--theme-text-muted)] mt-0.5 leading-tight">
                        {opt.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10.5px] text-[var(--theme-text-muted)] leading-snug">
                {settings.windowPowerProfile === 'cool-saver'
                  ? 'Best for cooler battery life & older devices: switched windows freeze briefly so quick switches feel instant, then deep-sleep sooner to save heat and RAM.'
                  : settings.windowPowerProfile === 'high-multitask'
                    ? 'Extends the frozen grace period and keeps extra background windows ready for rapid switching while still protecting against RAM crashes.'
                    : 'Recommended: automatically matches your device RAM. Switched windows stay frozen for 3–5 minutes for instant return, locked windows stay awake, and older tabs deep-sleep without losing your place.'}
              </p>
            </div>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                YouTube Audio Policy
              </span>
              <select
                aria-label="YouTube Audio Policy"
                value={settings.videoAudioPolicy}
                onChange={(e) =>
                  updateCanvasSettings({
                    videoAudioPolicy: e.target.value as CanvasAudioPolicy,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium"
              >
                <option value="pause-others">Pause other videos when one plays</option>
                <option value="allow-all">Allow simultaneous playback</option>
                <option value="floating-only">Prefer floating video audio</option>
              </select>
            </label>

            <div className="divide-y divide-[var(--theme-border)]/60">
              <ToggleRow
                label="Auto-Float Playing Video"
                description="Float an active YouTube lecture automatically if displaced off the stage."
                checked={settings.autoFloatPlayingVideo}
                onChange={(checked) => updateCanvasSettings({ autoFloatPlayingVideo: checked })}
              />
              <ToggleRow
                label="Graceful Idle Sleep"
                description="Let untouched Idle tabs deep-sleep cleanly after the frozen grace period (unless Locked Awake)."
                checked={settings.idleMemorySaver}
                onChange={(checked) => updateCanvasSettings({ idleMemorySaver: checked })}
              />
            </div>
          </section>

          <hr className="border-[var(--theme-border)]" />

          {/* 6. Recycle Bin (Deleted Resources, Notes & Study Studio Outputs) */}
          <section className="space-y-2.5" data-testid="canvas-settings-recycle-bin">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                <span>Recycle Bin ({recycleBinItems.length})</span>
              </div>
              {recycleBinItems.length > 0 && (
                <button
                  type="button"
                  data-testid="canvas-settings-empty-bin-btn"
                  onClick={emptyRecycleBin}
                  className="px-2 py-0.5 rounded-md border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-[10.5px] font-bold text-rose-500 cursor-pointer"
                >
                  Empty Bin
                </button>
              )}
            </div>

            <p className="text-[11px] text-[var(--theme-text-muted)] leading-snug">
              Deleted resources, notes, decks, spatial desks &amp; quests are kept safely for 30 days before permanent removal.
            </p>

            {recycleBinItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 px-3 py-4 text-center text-[11px] text-[var(--theme-text-muted)]">
                Recycle Bin is empty.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                {recycleBinItems.map((item) => (
                  <div
                    key={`${item.entityKind}-${item.id}`}
                    data-testid={`canvas-bin-item-${item.id}`}
                    className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/75 px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] text-[9px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                          {item.subKind}
                        </span>
                        <span className="truncate font-semibold text-xs text-[var(--theme-text-primary)]">
                          {item.title}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[var(--theme-text-muted)] truncate mt-0.5">
                        {item.subjectCode ? `${item.subjectCode} · ` : ''}
                        {item.subtitle}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`canvas-bin-restore-${item.id}`}
                        onClick={() => restoreFromRecycleBin(item.entityKind, item.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10.5px] font-bold cursor-pointer"
                        title="Restore item"
                      >
                        <Undo2 className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`canvas-bin-delete-perm-${item.id}`}
                        onClick={() => deletePermanentlyFromRecycleBin(item.entityKind, item.id)}
                        className="p-1 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                        title="Delete permanently"
                        aria-label={`Delete ${item.title} permanently`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <hr className="border-[var(--theme-border)]" />

          {/* 7. Workspace Quick Actions */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
              <span>Workspace Actions</span>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={dockedCount === 0}
                onClick={clearAllDockedCanvasTabsToIdle}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-amber-500 text-xs font-semibold text-[var(--theme-text-primary)] disabled:opacity-45 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-amber-500" />
                <span>Move All Docked Screens to Idle ({dockedCount})</span>
              </button>

              <button
                type="button"
                data-testid="canvas-settings-reset-btn"
                onClick={resetCanvasSettings}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--theme-border)] hover:border-rose-400 text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-rose-500 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Canvas Settings to Defaults</span>
              </button>
            </div>
          </section>
        </div>

        {/* Footer Rule Note */}
        <div className="px-4 py-2.5 border-t border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 text-[10.5px] text-[var(--theme-text-muted)] flex items-center gap-1.5 shrink-0">
          <MonitorCog className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
          <span>Closing from Bottom Dock moves screens to Idle; Top Tab Bar × closes permanently.</span>
        </div>
      </aside>
    </div>
  );
}
