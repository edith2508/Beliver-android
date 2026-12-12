import React, { useState } from 'react';
import { BellRing, Fingerprint, KeyRound, LayoutGrid, Lock, Pin, Send, ShieldCheck, Smartphone, StickyNote } from 'lucide-react';
import {
  isNativeAndroid,
  pinAndroidHomeWidget,
  scheduleDailyRevisionReminders,
  showRichNativeStudyBriefNotification,
  type AndroidHomeWidgetKey,
} from '../../lib/androidBridge';
import {
  generatePinSalt,
  hashPinWithSalt,
  isValidPrivacyPin,
  writePrivacyLockConfig,
  writeReminderConfig,
  type ActionableStudyNotificationPlan,
  type PrivacyLockConfig,
  type RevisionReminderConfig,
} from '../../lib/androidPowerEngine';
import {
  createStickyNote,
  readStickyNotes,
  writeStickyNotes,
} from '../../lib/widgetSuiteEngine';

const ANDROID_HOME_WIDGETS: Array<{
  key: AndroidHomeWidgetKey;
  title: string;
  size: string;
  description: string;
}> = [
  {
    key: 'brief',
    title: 'BELIVER Study Brief',
    size: '4×2',
    description: 'Due revisions, planned chapters, exam countdown, streak & focus.',
  },
  {
    key: 'countdown',
    title: 'Exam Countdown',
    size: '2×2',
    description: 'Large days-left counter, syllabus % done & daily pace.',
  },
  {
    key: 'checklist',
    title: "Today's Checklist",
    size: '4×2',
    description: 'Live list of overdue/today revisions & study chapters.',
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

interface SettingsPowerSectionProps {
  reminderConfig: RevisionReminderConfig;
  onChangeReminderConfig: (next: RevisionReminderConfig) => void;
  notificationPlan: ActionableStudyNotificationPlan;
  privacyConfig: PrivacyLockConfig;
  onChangePrivacyConfig: (next: PrivacyLockConfig) => void;
  onLockNow: () => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function SettingsPowerSection({
  reminderConfig,
  onChangeReminderConfig,
  notificationPlan,
  privacyConfig,
  onChangePrivacyConfig,
  onLockNow,
  showToast,
}: SettingsPowerSectionProps) {
  const [pinDraft, setPinDraft] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [stickyDraft, setStickyDraft] = useState(() => readStickyNotes()[0]?.text || '');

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

  const applyReminderChange = async (next: RevisionReminderConfig) => {
    onChangeReminderConfig(next);
    writeReminderConfig(next);
    const res = await scheduleDailyRevisionReminders(next, notificationPlan);
    if (res.permissionDenied) {
      showToast('Allow Android notification permission to receive daily revision alerts.', 'error');
    } else if (!next.enabled) {
      showToast('Daily revision reminders paused', 'info');
    } else {
      showToast(
        isNativeAndroid()
          ? `Scheduled ${res.scheduledCount} actionable Android study brief alert${res.scheduledCount === 1 ? '' : 's'}`
          : 'Daily actionable notification schedule saved (active on Android APK)',
        'success'
      );
    }
  };

  const handleTestLiveNotification = async () => {
    if (!isNativeAndroid()) {
      showToast(`Preview ready: "${notificationPlan.morningTitle}" — ${notificationPlan.morningBody}`, 'info');
      return;
    }
    const res = await showRichNativeStudyBriefNotification(notificationPlan);
    if (res.permissionDenied) {
      showToast('Allow Android notification permission to send a test study brief.', 'error');
    } else if (res.posted) {
      showToast('Sent live actionable study brief to your Android notification shade', 'success');
    } else {
      showToast('Could not post Android notification on this device', 'error');
    }
  };

  const handleTogglePrivacyLock = (enabled: boolean) => {
    if (enabled && !isNativeAndroid() && !privacyConfig.pinHash) {
      showToast('Set a 4–6 digit Privacy PIN below first to activate App Lock.', 'info');
      return;
    }
    const next: PrivacyLockConfig = { ...privacyConfig, enabled };
    onChangePrivacyConfig(next);
    writePrivacyLockConfig(next);
    showToast(enabled ? 'App Privacy Lock enabled' : 'App Privacy Lock turned off', 'info');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidPrivacyPin(pinDraft)) {
      showToast('PIN must be 4 to 6 digits (numbers only).', 'error');
      return;
    }
    if (pinDraft !== pinConfirm) {
      showToast('PIN confirmation does not match.', 'error');
      return;
    }
    try {
      setSavingPin(true);
      const salt = generatePinSalt();
      const hash = await hashPinWithSalt(pinDraft, salt);
      const next: PrivacyLockConfig = {
        ...privacyConfig,
        enabled: true,
        pinHash: hash,
        pinSalt: salt,
      };
      onChangePrivacyConfig(next);
      writePrivacyLockConfig(next);
      setPinDraft('');
      setPinConfirm('');
      showToast('Privacy PIN saved & App Lock enabled', 'success');
    } finally {
      setSavingPin(false);
    }
  };

  const handleClearPin = () => {
    const next: PrivacyLockConfig = {
      ...privacyConfig,
      pinHash: '',
      pinSalt: '',
      enabled: isNativeAndroid() ? privacyConfig.enabled && privacyConfig.useDeviceBiometric : false,
    };
    onChangePrivacyConfig(next);
    writePrivacyLockConfig(next);
    showToast('Privacy PIN removed', 'info');
  };

  return (
    <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
      {/* 1. Scheduled Daily Revision Reminders */}
      <div
        data-testid="settings-revision-reminders-card"
        className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-bold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <BellRing className="w-3.5 h-3.5 text-indigo-500" />
              <span>Scheduled Daily Revision Reminders</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Native Android daily alerts for due revisions &amp; home-screen study widget sync.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0">
            <input
              type="checkbox"
              data-testid="settings-reminders-toggle"
              checked={reminderConfig.enabled}
              onChange={(e) =>
                void applyReminderChange({ ...reminderConfig, enabled: e.target.checked })
              }
            />
            <span>{reminderConfig.enabled ? 'ON' : 'OFF'}</span>
          </label>
        </div>

        {reminderConfig.enabled && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reminderConfig.morningEnabled}
                    onChange={(e) =>
                      void applyReminderChange({
                        ...reminderConfig,
                        morningEnabled: e.target.checked,
                      })
                    }
                  />
                  <span>Morning</span>
                </label>
                <input
                  type="time"
                  aria-label="Morning revision reminder time"
                  data-testid="settings-reminder-morning-time"
                  value={reminderConfig.morningTime}
                  disabled={!reminderConfig.morningEnabled}
                  onChange={(e) =>
                    void applyReminderChange({ ...reminderConfig, morningTime: e.target.value })
                  }
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-transparent text-xs font-mono disabled:opacity-40"
                />
              </div>

              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reminderConfig.eveningEnabled}
                    onChange={(e) =>
                      void applyReminderChange({
                        ...reminderConfig,
                        eveningEnabled: e.target.checked,
                      })
                    }
                  />
                  <span>Evening</span>
                </label>
                <input
                  type="time"
                  aria-label="Evening revision reminder time"
                  data-testid="settings-reminder-evening-time"
                  value={reminderConfig.eveningTime}
                  disabled={!reminderConfig.eveningEnabled}
                  onChange={(e) =>
                    void applyReminderChange({ ...reminderConfig, eveningTime: e.target.value })
                  }
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-transparent text-xs font-mono disabled:opacity-40"
                />
              </div>
            </div>

            {/* Live Actionable Notification Preview */}
            <div
              data-testid="settings-notification-live-preview"
              className="rounded-lg border border-indigo-200/80 dark:border-indigo-800/70 bg-white dark:bg-slate-900 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Live Android Notification Preview
                </span>
                <button
                  type="button"
                  data-testid="settings-test-notification-btn"
                  onClick={() => void handleTestLiveNotification()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold cursor-pointer"
                >
                  <Send className="w-2.5 h-2.5" />
                  <span>{isNativeAndroid() ? 'Send Test Now' : 'Preview Toast'}</span>
                </button>
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {notificationPlan.morningTitle}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                {notificationPlan.morningBody}
              </div>
              <ul className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {notificationPlan.morningInboxLines.slice(0, 4).map((line, i) => (
                  <li key={i} className="truncate">
                    • {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* 1B. Native Android Home-Screen Widgets (System Widget Picker + 1-Tap Placement) */}
      <div
        data-testid="settings-android-widgets-card"
        className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-bold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <LayoutGrid className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Android Home-Screen Widgets (6)</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Pick &amp; place any BELIVER widget from Android’s native Home-Screen Widget Picker (long-press Home Screen → Widgets → BELIVER) or tap Place below.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
            <Smartphone className="w-3 h-3" /> Native APK
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ANDROID_HOME_WIDGETS.map((w) => (
            <div
              key={w.key}
              data-testid={`settings-android-widget-${w.key}`}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{w.title}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono font-bold text-slate-500 shrink-0">
                    {w.size}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{w.description}</p>
              </div>
              <button
                type="button"
                data-testid={`settings-pin-widget-${w.key}`}
                onClick={() => void handlePinWidgetToHome(w.key, w.title)}
                className="inline-flex items-center justify-center gap-1 w-full px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
              >
                <Pin className="w-3 h-3" /> Place on Home Screen
              </button>
            </div>
          ))}
        </div>

        {/* Sticky Note text synced directly to BELIVER Sticky Note Android Home-Screen Widget */}
        <div className="rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <StickyNote className="w-3.5 h-3.5" /> Home-Screen Sticky Note Text
            </span>
            <button
              type="button"
              data-testid="settings-save-sticky-widget-btn"
              onClick={handleSaveHomeScreenSticky}
              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold cursor-pointer"
            >
              Sync to Widget
            </button>
          </div>
          <textarea
            rows={2}
            data-testid="settings-sticky-widget-input"
            value={stickyDraft}
            onChange={(e) => setStickyDraft(e.target.value)}
            placeholder="Write a formula, section number, or exam reminder to show on your Android Sticky Note widget..."
            className="w-full rounded-lg border px-2.5 py-1.5 text-xs resize-none"
          />
        </div>
      </div>

      {/* 2. Optional App Privacy Lock (Fingerprint / Device Lock / PIN) */}
      <div
        data-testid="settings-privacy-lock-card"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-bold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <Lock className="w-3.5 h-3.5 text-violet-500" />
              <span>Optional App Privacy Lock</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Protect notes, study browser tabs, and saved vaults with Fingerprint / Device Lock or a 4–6 digit PIN.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0">
            <input
              type="checkbox"
              data-testid="settings-privacy-lock-toggle"
              checked={privacyConfig.enabled}
              onChange={(e) => handleTogglePrivacyLock(e.target.checked)}
            />
            <span>{privacyConfig.enabled ? 'Locked' : 'OFF'}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={privacyConfig.useDeviceBiometric}
              onChange={(e) => {
                const next = { ...privacyConfig, useDeviceBiometric: e.target.checked };
                onChangePrivacyConfig(next);
                writePrivacyLockConfig(next);
              }}
            />
            <Fingerprint className="w-3.5 h-3.5 text-indigo-500" />
            <span>Android Fingerprint / Device Lock</span>
          </label>
          <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={privacyConfig.lockOnResume}
              onChange={(e) => {
                const next = { ...privacyConfig, lockOnResume: e.target.checked };
                onChangePrivacyConfig(next);
                writePrivacyLockConfig(next);
              }}
            />
            <span>Re-lock on resume</span>
          </label>
        </div>

        <form onSubmit={(e) => void handleSavePin(e)} className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            data-testid="settings-privacy-pin-input"
            value={pinDraft}
            onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder={privacyConfig.pinHash ? 'New 4–6 digit PIN' : 'Set 4–6 digit PIN'}
            className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg border text-xs font-mono"
          />
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            data-testid="settings-privacy-pin-confirm"
            value={pinConfirm}
            onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Confirm PIN"
            className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg border text-xs font-mono"
          />
          <button
            type="submit"
            disabled={savingPin || pinDraft.length < 4}
            data-testid="settings-privacy-pin-save-btn"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
          >
            <KeyRound className="w-3 h-3" />
            {privacyConfig.pinHash ? 'Update PIN' : 'Set PIN'}
          </button>
        </form>

        {(privacyConfig.enabled || privacyConfig.pinHash) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              {privacyConfig.pinHash ? 'PIN protected (salted SHA-256)' : 'Android Device Lock active'}
            </span>
            <div className="flex items-center gap-1.5">
              {privacyConfig.enabled && (
                <button
                  type="button"
                  data-testid="settings-privacy-lock-now-btn"
                  onClick={onLockNow}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  Lock Now
                </button>
              )}
              {privacyConfig.pinHash && (
                <button
                  type="button"
                  onClick={handleClearPin}
                  className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-[11px] font-semibold cursor-pointer"
                >
                  Remove PIN
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
