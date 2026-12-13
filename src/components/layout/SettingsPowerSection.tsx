import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  BellRing,
  CalendarClock,
  Clock,
  Edit3,
  Fingerprint,
  KeyRound,
  Lock,
  Plus,
  Repeat,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  isNativeAndroid,
  scheduleDailyRevisionReminders,
  showRichNativeStudyBriefNotification,
} from '../../lib/androidBridge';
import {
  clearCustomReminderSnoozePure,
  computeNextReminderOccurrence,
  formatNextReminderRunLabel,
  formatReminderRecurrenceLabel,
  generatePinSalt,
  hashPinWithSalt,
  isValidPrivacyPin,
  snoozeCustomReminderPure,
  summarizeReminderEngineHealthPure,
  writePrivacyLockConfig,
  writeReminderConfig,
  type ActionableStudyNotificationPlan,
  type CustomReminderCategory,
  type CustomStudyReminder,
  type PrivacyLockConfig,
  type ReminderRecurrence,
  type RevisionReminderConfig,
} from '../../lib/androidPowerEngine';
import { formatLocalDateISO } from '../../lib/scheduler';

const WEEKDAY_CHIPS: Array<{ day: number; label: string }> = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

const RECURRENCE_OPTIONS: Array<{ value: ReminderRecurrence; label: string; hint: string }> = [
  { value: 'daily', label: 'Daily', hint: 'Every day' },
  { value: 'weekdays', label: 'Weekdays', hint: 'Mon–Fri' },
  { value: 'weekly', label: 'Weekly', hint: 'Pick days' },
  { value: 'once', label: 'One-Time', hint: 'Single date' },
];

const CATEGORY_OPTIONS: Array<{ value: CustomReminderCategory; label: string }> = [
  { value: 'study', label: 'Study' },
  { value: 'revision', label: 'Revision' },
  { value: 'exam', label: 'Exam Drill' },
  { value: 'custom', label: 'Custom' },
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

  // Custom recurring reminder composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [remTitle, setRemTitle] = useState('');
  const [remMessage, setRemMessage] = useState('');
  const [remTime, setRemTime] = useState('09:00');
  const [remRecurrence, setRemRecurrence] = useState<ReminderRecurrence>('daily');
  const [remDate, setRemDate] = useState(() => formatLocalDateISO());
  const [remDaysOfWeek, setRemDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [remCategory, setRemCategory] = useState<CustomReminderCategory>('study');

  const customReminders = reminderConfig.customReminders || [];

  const previewNextRun = useMemo(() => {
    const draft: CustomStudyReminder = {
      id: 'preview',
      title: remTitle || 'Reminder',
      message: remMessage,
      time: remTime,
      recurrence: remRecurrence,
      date: remRecurrence === 'once' ? remDate : undefined,
      daysOfWeek: remRecurrence === 'weekly' ? remDaysOfWeek : undefined,
      category: remCategory,
      enabled: true,
      createdAt: Date.now(),
    };
    return formatNextReminderRunLabel(computeNextReminderOccurrence(draft));
  }, [remTitle, remMessage, remTime, remRecurrence, remDate, remDaysOfWeek, remCategory]);

  const resetComposer = () => {
    setComposerOpen(false);
    setEditingReminderId(null);
    setRemTitle('');
    setRemMessage('');
    setRemTime('09:00');
    setRemRecurrence('daily');
    setRemDate(formatLocalDateISO());
    setRemDaysOfWeek([1, 3, 5]);
    setRemCategory('study');
  };

  const openEditComposer = (rem: CustomStudyReminder) => {
    setEditingReminderId(rem.id);
    setRemTitle(rem.title);
    setRemMessage(rem.message);
    setRemTime(rem.time);
    setRemRecurrence(rem.recurrence);
    setRemDate(rem.date || formatLocalDateISO());
    setRemDaysOfWeek(rem.daysOfWeek && rem.daysOfWeek.length > 0 ? rem.daysOfWeek : [1, 3, 5]);
    setRemCategory(rem.category);
    setComposerOpen(true);
  };

  const applyReminderChange = async (next: RevisionReminderConfig, customToast?: string) => {
    onChangeReminderConfig(next);
    writeReminderConfig(next);
    const res = await scheduleDailyRevisionReminders(next, notificationPlan);
    if (res.permissionDenied) {
      showToast('Allow Android notification permission to receive scheduled reminders.', 'error');
    } else if (customToast) {
      showToast(customToast, 'success');
    } else if (!next.enabled) {
      showToast('Study reminders paused', 'info');
    } else {
      showToast(
        isNativeAndroid()
          ? `Scheduled ${res.scheduledCount} active study reminder${res.scheduledCount === 1 ? '' : 's'}`
          : `Saved ${res.scheduledCount} active reminder schedule${res.scheduledCount === 1 ? '' : 's'}`,
        'success'
      );
    }
  };

  const handleToggleWeekday = (day: number) => {
    setRemDaysOfWeek((prev) => {
      if (prev.includes(day)) {
        // Keep at least 1 weekday selected
        if (prev.length <= 1) return prev;
        return prev.filter((d) => d !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const handleSaveCustomReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = remTitle.trim();
    if (!trimmedTitle) {
      showToast('Enter a title for your reminder.', 'error');
      return;
    }
    if (remRecurrence === 'weekly' && remDaysOfWeek.length === 0) {
      showToast('Pick at least one weekday for a weekly reminder.', 'error');
      return;
    }
    if (remRecurrence === 'once' && !remDate) {
      showToast('Choose a date for your one-time reminder.', 'error');
      return;
    }

    const built: CustomStudyReminder = {
      id: editingReminderId || `rem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: trimmedTitle.slice(0, 80),
      message: remMessage.trim().slice(0, 180),
      time: remTime || '09:00',
      recurrence: remRecurrence,
      date: remRecurrence === 'once' ? remDate : undefined,
      daysOfWeek: remRecurrence === 'weekly' ? [...remDaysOfWeek].sort((a, b) => a - b) : undefined,
      category: remCategory,
      enabled: true,
      createdAt: editingReminderId
        ? customReminders.find((r) => r.id === editingReminderId)?.createdAt || Date.now()
        : Date.now(),
    };

    const nextList = editingReminderId
      ? customReminders.map((r) => (r.id === editingReminderId ? built : r))
      : [built, ...customReminders];

    await applyReminderChange(
      {
        ...reminderConfig,
        enabled: true,
        customReminders: nextList,
      },
      editingReminderId
        ? `Updated reminder "${built.title}"`
        : `Scheduled "${built.title}" (${formatReminderRecurrenceLabel(built)})`
    );
    resetComposer();
  };

  const handleToggleCustomReminder = async (id: string, enabled: boolean) => {
    const nextList = customReminders.map((r) => (r.id === id ? { ...r, enabled } : r));
    await applyReminderChange(
      { ...reminderConfig, customReminders: nextList },
      enabled ? 'Reminder enabled' : 'Reminder paused'
    );
  };

  const handleDeleteCustomReminder = async (id: string) => {
    const target = customReminders.find((r) => r.id === id);
    const nextList = customReminders.filter((r) => r.id !== id);
    if (editingReminderId === id) resetComposer();
    await applyReminderChange(
      { ...reminderConfig, customReminders: nextList },
      target ? `Deleted reminder "${target.title}"` : 'Reminder deleted'
    );
  };

  const handleSnoozeCustomReminder = async (rem: CustomStudyReminder) => {
    const isCurrentlySnoozed =
      typeof rem.snoozedUntilMs === 'number' && rem.snoozedUntilMs > Date.now();
    const nextCfg = isCurrentlySnoozed
      ? clearCustomReminderSnoozePure(reminderConfig, rem.id)
      : snoozeCustomReminderPure(reminderConfig, rem.id, 15, Date.now());
    await applyReminderChange(
      nextCfg,
      isCurrentlySnoozed
        ? `Cleared snooze for "${rem.title}"`
        : `Snoozed "${rem.title}" for 15 minutes`
    );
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

  const activeCustomCount = customReminders.filter((r) => r.enabled).length;
  const engineSummary = useMemo(
    () => summarizeReminderEngineHealthPure(reminderConfig),
    [reminderConfig]
  );

  return (
    <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
      {/* 1. Scheduled Daily Briefs & Custom Recurring Study Reminders */}
      <div
        data-testid="settings-revision-reminders-card"
        className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-bold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <BellRing className="w-3.5 h-3.5 text-indigo-500" />
              <span>Study Reminders &amp; Recurring Schedules</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Daily morning/evening revision briefs plus custom Daily, Weekdays, Weekly, or one-time study alerts.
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
          <div className="space-y-3">
            {/* Next Scheduled Alert Summary */}
            <div
              data-testid="settings-reminder-engine-summary"
              className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-indigo-200/70 dark:border-indigo-800/70 bg-white/80 dark:bg-slate-900/80 text-[11px]"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <CalendarClock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {engineSummary.nextEventTitle
                    ? `Next: ${engineSummary.nextEventTitle} (${engineSummary.nextEventLabel})`
                    : engineSummary.nextEventLabel}
                </span>
              </div>
              <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                {engineSummary.totalActiveSchedules} active
                {engineSummary.snoozedCount > 0 ? ` · ${engineSummary.snoozedCount} snoozed` : ''}
              </span>
            </div>
            {/* Core Morning & Evening Brief Slots */}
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
                  <span>Morning Brief</span>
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
                  <span>Evening Check-In</span>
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

            {/* Custom Recurring & Scheduled Reminders */}
            <div className="rounded-lg border border-indigo-200/80 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <Repeat className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Custom Recurring Schedules</span>
                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                    {activeCustomCount} active
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="settings-add-reminder-btn"
                  onClick={() => {
                    if (composerOpen && !editingReminderId) {
                      resetComposer();
                    } else {
                      resetComposer();
                      setComposerOpen(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{composerOpen && !editingReminderId ? 'Close' : 'Add Reminder'}</span>
                </button>
              </div>

              {composerOpen && (
                <form
                  data-testid="settings-reminder-composer"
                  onSubmit={(e) => void handleSaveCustomReminder(e)}
                  className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/30 p-3 space-y-2.5 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="sm:col-span-2 space-y-1 font-semibold">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Reminder Title</span>
                      <input
                        type="text"
                        required
                        data-testid="reminder-title-input"
                        value={remTitle}
                        onChange={(e) => setRemTitle(e.target.value)}
                        placeholder="e.g. Revise Audit Standards / Mock Test"
                        className="w-full px-2.5 py-1.5 rounded-lg border bg-white dark:bg-slate-900 text-xs"
                      />
                    </label>
                    <label className="space-y-1 font-semibold">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Time</span>
                      <input
                        type="time"
                        required
                        data-testid="reminder-time-input"
                        value={remTime}
                        onChange={(e) => setRemTime(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="sm:col-span-2 space-y-1 font-semibold">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Note (Optional)</span>
                      <input
                        type="text"
                        data-testid="reminder-message-input"
                        value={remMessage}
                        onChange={(e) => setRemMessage(e.target.value)}
                        placeholder="Chapters, mock paper, or quick focus cue..."
                        className="w-full px-2.5 py-1.5 rounded-lg border bg-white dark:bg-slate-900 text-xs"
                      />
                    </label>
                    <label className="space-y-1 font-semibold">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Category</span>
                      <select
                        aria-label="Reminder category"
                        data-testid="reminder-category-select"
                        value={remCategory}
                        onChange={(e) => setRemCategory(e.target.value as CustomReminderCategory)}
                        className="w-full px-2.5 py-1.5 rounded-lg border bg-white dark:bg-slate-900 text-xs"
                      >
                        {CATEGORY_OPTIONS.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Recurrence Mode Picker */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
                      Repeat Schedule
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {RECURRENCE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          data-testid={`reminder-recurrence-${opt.value}`}
                          onClick={() => setRemRecurrence(opt.value)}
                          className={`px-2 py-1.5 rounded-lg border text-left cursor-pointer transition-colors ${
                            remRecurrence === opt.value
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                          }`}
                        >
                          <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                          <div
                            className={`text-[10px] ${
                              remRecurrence === opt.value ? 'text-indigo-100' : 'text-slate-400'
                            }`}
                          >
                            {opt.hint}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Weekly Day Chips */}
                  {remRecurrence === 'weekly' && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
                        Repeat on Days
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKDAY_CHIPS.map((w) => {
                          const selected = remDaysOfWeek.includes(w.day);
                          return (
                            <button
                              key={w.day}
                              type="button"
                              data-testid={`reminder-weekday-${w.day}`}
                              onClick={() => handleToggleWeekday(w.day)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                selected
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {w.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* One-Time Date Picker */}
                  {remRecurrence === 'once' && (
                    <label className="block space-y-1 font-semibold">
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">Date</span>
                      <input
                        type="date"
                        required
                        data-testid="reminder-date-input"
                        value={remDate}
                        onChange={(e) => setRemDate(e.target.value)}
                        className="w-full sm:w-48 px-2.5 py-1.5 rounded-lg border bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </label>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span
                      data-testid="reminder-composer-next-preview"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      Next: {previewNextRun}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={resetComposer}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        data-testid="reminder-save-btn"
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {editingReminderId ? 'Update Schedule' : 'Save Reminder'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Saved Custom Reminders List */}
              {customReminders.length === 0 ? (
                <div
                  data-testid="settings-custom-reminders-empty"
                  className="text-[11px] text-slate-500 dark:text-slate-400 text-center py-2.5 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  No custom reminders yet. Add Daily, Weekdays, Weekly, or one-time study schedules above.
                </div>
              ) : (
                <div data-testid="settings-custom-reminders-list" className="space-y-1.5">
                  {customReminders.map((rem) => {
                    const isSnoozed =
                      typeof rem.snoozedUntilMs === 'number' && rem.snoozedUntilMs > Date.now();
                    const nextLabel = formatNextReminderRunLabel(
                      computeNextReminderOccurrence(rem)
                    );
                    return (
                      <div
                        key={rem.id}
                        data-testid={`custom-reminder-row-${rem.id}`}
                        className={`rounded-lg border px-2.5 py-2 flex items-start justify-between gap-2 ${
                          rem.enabled
                            ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40'
                            : 'border-slate-200/60 dark:border-slate-800/60 bg-slate-50/30 dark:bg-slate-950/20 opacity-65'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="checkbox"
                              aria-label={`Enable reminder ${rem.title}`}
                              checked={rem.enabled}
                              onChange={(e) => void handleToggleCustomReminder(rem.id, e.target.checked)}
                              className="cursor-pointer"
                            />
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {rem.title}
                            </span>
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-mono font-bold">
                              <Clock className="w-2.5 h-2.5" />
                              {rem.time}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold">
                              {formatReminderRecurrenceLabel(rem)}
                            </span>
                            {isSnoozed && (
                              <span
                                data-testid={`custom-reminder-snoozed-badge-${rem.id}`}
                                className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[10px] font-bold"
                              >
                                Snoozed
                              </span>
                            )}
                          </div>
                          {rem.message && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate pl-5">
                              {rem.message}
                            </div>
                          )}
                          <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 pl-5">
                            {rem.enabled
                              ? isSnoozed
                                ? `Snoozed until: ${nextLabel}`
                                : `Next: ${nextLabel}`
                              : 'Paused'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {rem.enabled && (
                            <button
                              type="button"
                              data-testid={`reminder-snooze-btn-${rem.id}`}
                              aria-label={
                                isSnoozed
                                  ? `Clear snooze for ${rem.title}`
                                  : `Snooze ${rem.title} 15 minutes`
                              }
                              onClick={() => void handleSnoozeCustomReminder(rem)}
                              className={`p-1.5 rounded-md cursor-pointer ${
                                isSnoozed
                                  ? 'text-amber-600 dark:text-amber-400 bg-amber-500/15 hover:bg-amber-500/25'
                                  : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                              }`}
                              title={isSnoozed ? 'Clear snooze' : 'Snooze 15 minutes'}
                            >
                              <AlarmClock className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Edit reminder ${rem.title}`}
                            onClick={() => openEditComposer(rem)}
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                            title="Edit reminder"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete reminder ${rem.title}`}
                            onClick={() => void handleDeleteCustomReminder(rem.id)}
                            className="p-1.5 rounded-md text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Delete reminder"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Actionable Notification Preview */}
            <div
              data-testid="settings-notification-live-preview"
              className="rounded-lg border border-indigo-200/80 dark:border-indigo-800/70 bg-white dark:bg-slate-900 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Live Daily Study Brief Preview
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
