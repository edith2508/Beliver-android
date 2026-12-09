import React, { useState } from 'react';
import { BellRing, Fingerprint, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import {
  isNativeAndroid,
  scheduleDailyRevisionReminders,
} from '../../lib/androidBridge';
import {
  generatePinSalt,
  hashPinWithSalt,
  isValidPrivacyPin,
  writePrivacyLockConfig,
  writeReminderConfig,
  type PrivacyLockConfig,
  type RevisionReminderConfig,
} from '../../lib/androidPowerEngine';

interface SettingsPowerSectionProps {
  reminderConfig: RevisionReminderConfig;
  onChangeReminderConfig: (next: RevisionReminderConfig) => void;
  reminderSummary: { dueRevisions: number; dueTopics: number; examName: string };
  privacyConfig: PrivacyLockConfig;
  onChangePrivacyConfig: (next: PrivacyLockConfig) => void;
  onLockNow: () => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function SettingsPowerSection({
  reminderConfig,
  onChangeReminderConfig,
  reminderSummary,
  privacyConfig,
  onChangePrivacyConfig,
  onLockNow,
  showToast,
}: SettingsPowerSectionProps) {
  const [pinDraft, setPinDraft] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  const applyReminderChange = async (next: RevisionReminderConfig) => {
    onChangeReminderConfig(next);
    writeReminderConfig(next);
    const res = await scheduleDailyRevisionReminders(next, reminderSummary);
    if (res.permissionDenied) {
      showToast('Allow Android notification permission to receive daily revision alerts.', 'error');
    } else if (!next.enabled) {
      showToast('Daily revision reminders paused', 'info');
    } else {
      showToast(
        isNativeAndroid()
          ? `Scheduled ${res.scheduledCount} daily Android revision reminder${res.scheduledCount === 1 ? '' : 's'}`
          : 'Daily revision reminder schedule saved (active on Android APK)',
        'success'
      );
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
