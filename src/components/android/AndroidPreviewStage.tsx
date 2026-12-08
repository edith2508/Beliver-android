import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Circle,
  Maximize2,
  RotateCcw,
  Smartphone,
  Square,
  Tablet,
  Wifi,
  X,
} from 'lucide-react';
import {
  ANDROID_PREVIEW_BRIDGE_EVENT,
  type AndroidPreviewBridgeMessage,
} from '../../lib/androidBridge';
import type { WorkspaceSection } from '../../types/study';
import { BeliverBrandLogo } from '../common/BeliverBrandLogo';

type DeviceFormFactor = 'phone' | 'tablet' | 'fullscreen';

interface HeadsUpNotification {
  id: number;
  title: string;
  body: string;
}

const DEEP_LINK_ROUTES: Array<{ section: WorkspaceSection; label: string; uri: string }> = [
  { section: 'brief', label: "Today's Brief", uri: 'beliver://brief' },
  { section: 'syllabus', label: 'Syllabus Matrix', uri: 'beliver://syllabus' },
  { section: 'resources', label: 'Resource Library', uri: 'beliver://resources' },
  { section: 'canvas', label: 'Canvas Studies', uri: 'beliver://canvas' },
  { section: 'notes', label: 'Smart Notes', uri: 'beliver://notes' },
  { section: 'practice', label: 'Study Studio', uri: 'beliver://practice' },
];

export function AndroidPreviewStage() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [formFactor, setFormFactor] = useState<DeviceFormFactor>('phone');
  const [statusBarBg, setStatusBarBg] = useState('#ffffff');
  const [statusBarDark, setStatusBarDark] = useState(false);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('brief');
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);
  const [hapticPulse, setHapticPulse] = useState(false);
  const [notification, setNotification] = useState<HeadsUpNotification | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  );

  const dismissSplash = useCallback(() => {
    setSplashFading(true);
    window.setTimeout(() => {
      setShowSplash(false);
      setSplashFading(false);
    }, 280);
  }, []);

  const replaySplash = useCallback(() => {
    setSplashFading(false);
    setShowSplash(true);
    window.setTimeout(() => {
      dismissSplash();
    }, 650);
  }, [dismissSplash]);

  const showHeadsUp = useCallback((title: string, body: string) => {
    const id = Date.now();
    setNotification({ id, title, body });
    window.setTimeout(() => {
      setNotification((curr) => (curr?.id === id ? null : curr));
    }, 4200);
  }, []);

  const triggerVisualHaptic = useCallback(() => {
    setHapticPulse(true);
    window.setTimeout(() => setHapticPulse(false), 140);
  }, []);

  // Keep Android status bar clock fresh
  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
      );
    };
    const timer = window.setInterval(updateClock, 20_000);
    return () => window.clearInterval(timer);
  }, []);

  // Safety timeout to dismiss splash smoothly on boot
  useEffect(() => {
    const timer = window.setTimeout(dismissSplash, 750);
    return () => window.clearTimeout(timer);
  }, [dismissSplash]);

  // Listen to live bridge messages from the BELIVER Android app iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as AndroidPreviewBridgeMessage | null;
      if (!data || data.type !== ANDROID_PREVIEW_BRIDGE_EVENT) return;

      if (data.action === 'statusBar' && data.payload) {
        const bg = typeof data.payload.backgroundColor === 'string' ? data.payload.backgroundColor : '#ffffff';
        const isDark = Boolean(data.payload.isDark);
        setStatusBarBg(bg);
        setStatusBarDark(isDark);
      } else if (data.action === 'haptic') {
        triggerVisualHaptic();
      } else if (data.action === 'notification' && data.payload) {
        const title = typeof data.payload.title === 'string' ? data.payload.title : 'BELIVER';
        const body = typeof data.payload.body === 'string' ? data.payload.body : 'Study reminder ready.';
        showHeadsUp(title, body);
      } else if (data.action === 'section' && data.payload) {
        const sec = data.payload.section as WorkspaceSection | undefined;
        if (sec) setActiveSection(sec);
      } else if (data.action === 'exit') {
        showHeadsUp('BELIVER Android', 'App minimized to Android launcher (simulated exit).');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [showHeadsUp, triggerVisualHaptic]);

  const handleHardwareBack = () => {
    triggerVisualHaptic();
    try {
      iframeRef.current?.contentWindow?.__beliverHandleAndroidBack?.();
    } catch {
      // Ignore if frame not ready
    }
  };

  const handleDeepLink = (uri: string) => {
    triggerVisualHaptic();
    try {
      iframeRef.current?.contentWindow?.__beliverHandleDeepLink?.(uri);
    } catch {
      // Ignore if frame not ready
    }
  };

  const handleOpenApkHub = () => {
    triggerVisualHaptic();
    try {
      iframeRef.current?.contentWindow?.__beliverOpenAndroidHub?.();
    } catch {
      // Ignore if frame not ready
    }
  };

  return (
    <div
      data-testid="android-preview-stage"
      className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0F1A] text-slate-100 select-none"
    >
      {/* Top Preview Bar — 3 clean zones */}
      <header className="h-12 px-4 sm:px-6 border-b border-slate-800/90 bg-[#0E1424] flex items-center justify-between gap-6 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BeliverBrandLogo className="w-7 h-7" roundedClassName="rounded-lg" />
          <span className="font-display font-bold text-sm tracking-tight text-white">
            BELIVER Android
          </span>
        </div>

        {/* Zone 2: Form Factor Segmented Switch */}
        <div
          role="group"
          aria-label="Android device form factor"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 shrink-0"
        >
          <button
            type="button"
            data-testid="preview-mode-phone"
            onClick={() => setFormFactor('phone')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              formFactor === 'phone'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Android Phone</span>
          </button>
          <button
            type="button"
            data-testid="preview-mode-tablet"
            onClick={() => setFormFactor('tablet')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              formFactor === 'tablet'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
            <span>Android Tablet</span>
          </button>
          <button
            type="button"
            data-testid="preview-mode-fullscreen"
            onClick={() => setFormFactor('fullscreen')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              formFactor === 'fullscreen'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Fullscreen</span>
          </button>
        </div>

        {/* Zone 3: Single Primary Action */}
        <button
          type="button"
          data-testid="preview-open-apk-hub"
          onClick={handleOpenApkHub}
          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          style={{ color: '#ffffff' }}
        >
          APK &amp; Build Hub
        </button>
      </header>

      {/* Main Stage */}
      {formFactor === 'fullscreen' ? (
        <main className="flex-1 min-h-0 w-full relative bg-slate-950">
          <iframe
            ref={iframeRef}
            name="beliver-android-device-frame"
            src="/?androidPreview=1"
            title="BELIVER Android App Fullscreen"
            allow="fullscreen; clipboard-read; clipboard-write; autoplay"
            className="w-full h-full border-0 block"
          />
        </main>
      ) : (
        <main className="flex-1 min-h-0 w-full flex items-center justify-center gap-8 px-4 sm:px-6 py-4 overflow-hidden">
          {/* Authentic Android Hardware Device Frame */}
          <div
            data-testid="android-device-bezel"
            className={`relative flex flex-col overflow-hidden bg-slate-950 border-[8px] border-slate-800 shadow-[0_24px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/10 transition-transform duration-150 ${
              formFactor === 'phone'
                ? 'w-[404px] max-w-full h-full max-h-[824px] rounded-[40px]'
                : 'w-[760px] max-w-full h-full max-h-[824px] rounded-[28px]'
            } ${hapticPulse ? 'scale-[0.996]' : 'scale-100'}`}
          >
            {/* Android System Status Bar (Live Theme Sync) */}
            <div
              data-testid="android-system-statusbar"
              style={{
                backgroundColor: statusBarBg,
                color: statusBarDark ? '#f1f5f9' : '#0f172a',
              }}
              className="h-7 px-5 flex items-center justify-between text-[11px] font-mono font-semibold tabular-nums shrink-0 transition-colors duration-200 relative"
            >
              <span>{clockText}</span>
              {/* Subtle Punch-Hole Camera */}
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-black ring-1 ring-slate-700/60 absolute left-1/2 -translate-x-1/2"
              />
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-sans font-bold tracking-tight">5G</span>
                <Wifi className="w-3 h-3" />
                <span className="inline-flex items-center gap-0.5 text-[10px]">
                  <span
                    style={{
                      borderColor: statusBarDark ? 'rgba(241,245,249,0.85)' : 'rgba(15,23,42,0.85)',
                    }}
                    className="w-4 h-2.5 rounded-[3px] border p-[1px] inline-flex items-center"
                  >
                    <span
                      style={{
                        backgroundColor: statusBarDark ? '#f1f5f9' : '#0f172a',
                      }}
                      className="h-full w-3 rounded-[1px]"
                    />
                  </span>
                </span>
              </div>
            </div>

            {/* Inner Live Android App Screen */}
            <div className="flex-1 min-h-0 w-full relative overflow-hidden bg-slate-950">
              <iframe
                ref={iframeRef}
                name="beliver-android-device-frame"
                src="/?androidPreview=1"
                title="BELIVER Android App"
                allow="fullscreen; clipboard-read; clipboard-write; autoplay"
                onLoad={() => {
                  window.setTimeout(dismissSplash, 380);
                }}
                className="w-full h-full border-0 block"
              />

              {/* Material 3 Android Heads-Up Notification Banner */}
              {notification && (
                <div
                  role="status"
                  data-testid="android-headsup-notification"
                  className="absolute top-2.5 left-2.5 right-2.5 z-40 rounded-2xl bg-slate-900/95 text-white border border-slate-700/80 shadow-xl px-3.5 py-2.5 flex items-start gap-2.5 backdrop-blur-md"
                >
                  <BeliverBrandLogo className="w-7 h-7 shrink-0 mt-0.5" roundedClassName="rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">{notification.title}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">now</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug mt-0.5 line-clamp-2">
                      {notification.body}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => setNotification(null)}
                    className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Native Android Launch Splash Overlay */}
              {showSplash && (
                <div
                  data-testid="android-launch-splash"
                  className={`absolute inset-0 z-50 bg-[#090D16] flex items-center justify-center transition-opacity duration-300 ${
                    splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  <img
                    src="/beliver-splash.png"
                    alt="BELIVER Android Launch Splash"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            {/* Authentic Android System Navigation Bar */}
            <nav
              aria-label="Android system navigation"
              data-testid="android-system-navbar"
              style={{
                backgroundColor: statusBarBg,
                borderColor: statusBarDark ? '#1e293b' : '#e2e8f0',
                color: statusBarDark ? '#cbd5e1' : '#334155',
              }}
              className="h-10 px-12 border-t flex items-center justify-between shrink-0 transition-colors duration-200"
            >
              <button
                type="button"
                data-testid="android-hw-back-btn"
                aria-label="Android Hardware Back"
                onClick={handleHardwareBack}
                title="Android Hardware Back"
                className="min-h-[36px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 transition-transform cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="android-hw-home-btn"
                aria-label="Android Home (Today's Brief)"
                onClick={() => handleDeepLink('beliver://brief')}
                title="Home (Today's Brief)"
                className="min-h-[36px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 transition-transform cursor-pointer"
              >
                <Circle className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                data-testid="android-hw-recents-btn"
                aria-label="Android Recents (Canvas App Manager)"
                onClick={() => handleDeepLink('beliver://canvas')}
                title="Canvas App Manager"
                className="min-h-[36px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 transition-transform cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
            </nav>
          </div>

          {/* Side Android Device Controls (shown on wide desktop viewports) */}
          <aside className="hidden lg:flex flex-col w-[268px] shrink-0 gap-5 text-slate-200">
            <div>
              <h2 className="font-display font-bold text-sm text-white">
                Android Hardware Controls
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Live Android viewport running the exact BELIVER studio bundled into the Kotlin APK.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleHardwareBack}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/90 hover:border-indigo-500 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-indigo-400" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={replaySplash}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/90 hover:border-indigo-500 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                <span>Splash</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  showHeadsUp(
                    'BELIVER Study Sprint',
                    '25-minute deep focus cycle complete. Take a 5-minute active recall break.'
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/90 hover:border-indigo-500 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5 text-amber-400" />
                <span>Test Alert</span>
              </button>
              <button
                type="button"
                onClick={handleOpenApkHub}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/90 hover:border-indigo-500 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
                <span>APK Hub</span>
              </button>
            </div>

            <div className="pt-4 border-t border-slate-800/90 space-y-2">
              <h3 className="text-xs font-semibold text-slate-400">
                Android Deep Links (beliver://)
              </h3>
              <div className="space-y-1">
                {DEEP_LINK_ROUTES.map((item) => {
                  const isActive = activeSection === item.section;
                  return (
                    <button
                      key={item.section}
                      type="button"
                      onClick={() => handleDeepLink(item.uri)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-indigo-600/20 text-white font-semibold'
                          : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {item.uri.replace('beliver://', '')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <dl className="pt-4 border-t border-slate-800/90 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Package ID</dt>
                <dd className="font-mono text-slate-200">com.beliver.studio</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Android Shell</dt>
                <dd className="text-slate-200">Kotlin · API 35</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">APK Pipeline</dt>
                <dd className="text-emerald-400">GitHub Actions</dd>
              </div>
            </dl>
          </aside>
        </main>
      )}
    </div>
  );
}
