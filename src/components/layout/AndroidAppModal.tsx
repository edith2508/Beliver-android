import React, { useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  Smartphone,
  Sparkles,
  Vibrate,
  X,
} from 'lucide-react';
import {
  getCurrentAndroidRuntimeMode,
  isAndroidPreviewFrame,
  triggerNativeHaptic,
  type AndroidDevicePreferences,
} from '../../lib/androidBridge';
import { usePWAInstall } from '../../hooks/usePWAInstall';

type AdaptiveShape = 'squircle' | 'circle' | 'rounded' | 'teardrop';

interface AndroidAppModalProps {
  open: boolean;
  onClose: () => void;
  prefs: AndroidDevicePreferences;
  onUpdatePrefs: (patch: Partial<AndroidDevicePreferences>) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const SHAPE_STYLES: Record<AdaptiveShape, { label: string; borderRadius: string }> = {
  squircle: { label: 'Squircle', borderRadius: '28%' },
  circle: { label: 'Circle', borderRadius: '9999px' },
  rounded: { label: 'Rounded', borderRadius: '18px' },
  teardrop: { label: 'Teardrop', borderRadius: '50% 50% 12% 50%' },
};

const BUILD_COMMANDS = [
  {
    id: 'sync',
    label: 'Build & sync full BELIVER app into Android assets',
    cmd: 'npm run build && npm run android:sync',
  },
  {
    id: 'apk',
    label: 'Build full BELIVER Android Debug APK',
    cmd: 'npm run android:apk',
  },
  {
    id: 'bundle',
    label: 'Build Play Store Release AAB',
    cmd: 'npm run android:bundle',
  },
  {
    id: 'install',
    label: 'Install Debug APK to connected device',
    cmd: 'npm run android:install',
  },
];

export function AndroidAppModal({
  open,
  onClose,
  prefs,
  onUpdatePrefs,
  onToast,
}: AndroidAppModalProps) {
  const [shape, setShape] = useState<AdaptiveShape>('squircle');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const runtimeMode = getCurrentAndroidRuntimeMode();

  if (!open) return null;

  const inAndroidPreview = isAndroidPreviewFrame();
  const runtimeLabel =
    runtimeMode === 'native-android'
      ? 'Native Kotlin Android App'
      : inAndroidPreview
        ? 'Android Device Preview · Kotlin APK Ready'
        : runtimeMode === 'android-pwa'
          ? 'Installed Android App'
          : runtimeMode === 'android-browser'
            ? 'Android Browser'
            : 'Kotlin Android App in android/';

  const copyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      onToast(`Copied: ${cmd}`, 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onToast('Clipboard unavailable in this browser', 'error');
    }
  };

  const downloadAsset = (path: string, filename: string) => {
    const a = document.createElement('a');
    a.href = path;
    a.download = filename;
    a.click();
    onToast(`Downloading ${filename}`, 'success');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="BELIVER Native Android App Hub"
      data-testid="android-app-hub-modal"
      className="fixed inset-0 z-[85] bg-slate-950/75 flex items-center justify-center p-3 sm:p-4 no-print"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/beliver-logo.png"
              alt="BELIVER Android App Icon"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover shrink-0 ring-1 ring-indigo-500/30"
            />
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
                BELIVER Native Android App
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                <span>com.beliver.studio</span>
                <span aria-hidden="true">·</span>
                <span>{runtimeLabel}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Android App Hub"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Brand Logo & Adaptive Launcher Preview */}
          <section className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            <div className="sm:col-span-7 space-y-3">
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                  Brand Logo & Adaptive Icon
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Designer B monogram with ascending growth arrow and BELIVER lettering, packaged across all Android mipmap densities (mdpi–xxxhdpi).
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-24 h-24 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center p-2.5 shrink-0">
                  <div
                    data-testid="adaptive-icon-preview"
                    style={{ borderRadius: SHAPE_STYLES[shape].borderRadius }}
                    className="w-full h-full overflow-hidden shadow-md bg-[#17144D] transition-all duration-200"
                  >
                    <img
                      src="/pwa-maskable-512x512.png"
                      alt="BELIVER adaptive Android launcher icon preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Android adaptive icon mask shape">
                    {(Object.keys(SHAPE_STYLES) as AdaptiveShape[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setShape(key);
                          void triggerNativeHaptic('selection', prefs.hapticsEnabled);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          shape === key
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {SHAPE_STYLES[key].label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => downloadAsset('/beliver-logo.png', 'beliver-logo.png')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Logo PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadAsset('/beliver-splash.png', 'beliver-splash.png')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Splash PNG
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Android Splash Preview */}
            <div className="sm:col-span-5 flex flex-col items-center">
              <div className="w-32 aspect-[9/16] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-md bg-[#090D16]">
                <img
                  src="/beliver-splash.png"
                  alt="BELIVER Android native splash screen"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Android Launch Splash
              </span>
            </div>
          </section>

          {/* Direct Install CTA when browser supports install prompt */}
          {isInstallable && !isInstalled && (
            <section className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Install Directly on This Device
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Add BELIVER to your Android home screen with offline storage and fullscreen launch.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Install App
              </button>
            </section>
          )}

          {/* Native Android Device Controls */}
          <section className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                Native Android Behavior
              </h3>
              <button
                type="button"
                onClick={() => {
                  void triggerNativeHaptic('success', prefs.hapticsEnabled);
                  onToast(
                    prefs.hapticsEnabled
                      ? 'Triggered haptic feedback pulse'
                      : 'Enable Haptic Feedback first to test vibration',
                    'info'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500 cursor-pointer whitespace-nowrap"
              >
                <Vibrate className="w-3.5 h-3.5 text-emerald-500" />
                Test Haptic
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-indigo-400 transition-colors">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Tactile Haptic Feedback
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Subtle vibration on tab switches and Pomodoro controls
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.hapticsEnabled}
                  onChange={(e) => onUpdatePrefs({ hapticsEnabled: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-indigo-400 transition-colors">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Status Bar Theme Sync
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Match Android system status bar to all 8 BELIVER themes
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.statusBarSyncEnabled}
                  onChange={(e) => onUpdatePrefs({ statusBarSyncEnabled: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-indigo-400 transition-colors">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Double-Back to Exit
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Hardware back closes drawers first, then confirms exit
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.doubleBackToExit}
                  onChange={(e) => onUpdatePrefs({ doubleBackToExit: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-indigo-400 transition-colors">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>Sprint Notifications</span>
                    <Bell className="w-3 h-3 text-indigo-500" />
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Native Android alerts when focus sprints finish
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.studyNotificationsEnabled}
                  onChange={(e) => onUpdatePrefs({ studyNotificationsEnabled: e.target.checked })}
                  className="mt-0.5 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                />
              </label>
            </div>
          </section>

          {/* Native Android Studio & APK Build Commands */}
          <section className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                Full BELIVER Studio in Native Kotlin Android Body
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Every single workspace, Canvas Fluid Stage, Rich Note Editor, A4 Studio, Exam Studio Pro, and standalone on-device Gemini AI runs identically inside the native Kotlin Android shell in <code className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">android/</code>, with automatic GitHub Actions APK builds in <code className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">.github/workflows/android-apk.yml</code>.
              </p>
            </div>

            <div className="space-y-1.5">
              {BUILD_COMMANDS.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {item.label}
                    </div>
                    <code className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 block truncate">
                      {item.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    aria-label={`Copy ${item.cmd}`}
                    onClick={() => void copyCommand(item.id, item.cmd)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-500 inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-slate-900/70">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>100% Identical UI · Native Kotlin Bridge · On-Device Gemini AI · Auto APK</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
