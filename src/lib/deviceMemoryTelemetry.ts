import { isNativeAndroid } from './androidBridge';
import {
  nativeBrowserGetDeviceMemoryInfo,
  subscribeNativeMemoryPressure,
} from './canvasBrowserBridge';

export type DeviceHardwareTier = 'compact' | 'standard' | 'performance' | 'flagship';
export type MemoryPressureLevel = 0 | 1 | 2 | 3;

export interface DeviceMemorySnapshot {
  /** Total RAM in GB if reported by Android or browser (null when browser hides hardware RAM) */
  totalRamGb: number | null;
  /** Currently available RAM in GB (Android APK only) */
  availRamGb: number | null;
  /** Classified hardware tier used to auto-scale window pools and grace durations */
  hardwareTier: DeviceHardwareTier;
  /** Live memory pressure level: 0 Normal, 1 Moderate, 2 Low, 3 Critical */
  pressureLevel: MemoryPressureLevel;
  /** True when Android OS flagged lowMemory */
  lowMemory: boolean;
  /** Detection source so UI can explain clearly to the user */
  source: 'android-system' | 'browser-ram' | 'fallback';
  /** Human-readable device tier label */
  tierLabel: string;
  /** Human-readable one-line summary for Settings & Running Manager */
  summaryLabel: string;
  /** Human-readable current protection status */
  pressureLabel: string;
  /** Last timestamp (ms) when app entered background (null when foregrounded) */
  appBackgroundedSinceMs: number | null;
  /** Last updated timestamp */
  updatedAt: number;
}

export function classifyDeviceHardwareTier(params: {
  totalRamGb?: number | null;
  hardwareConcurrency?: number | null;
  isNativeAndroid?: boolean;
}): DeviceHardwareTier {
  const { totalRamGb, hardwareConcurrency, isNativeAndroid: native = false } = params;

  if (typeof totalRamGb === 'number' && Number.isFinite(totalRamGb) && totalRamGb > 0) {
    if (totalRamGb >= 10.5) return 'flagship';
    if (totalRamGb >= 7.2) {
      // Chromium caps navigator.deviceMemory at 8 GB even on 12-16 GB devices
      if (!native && typeof hardwareConcurrency === 'number' && hardwareConcurrency >= 10) {
        return 'flagship';
      }
      return 'performance';
    }
    if (totalRamGb >= 5.2) return 'standard';
    return 'compact';
  }

  // Fallback when browser hides navigator.deviceMemory (e.g., Firefox / Safari / privacy mode)
  if (typeof hardwareConcurrency === 'number' && Number.isFinite(hardwareConcurrency)) {
    if (hardwareConcurrency >= 10) return 'performance';
    if (hardwareConcurrency >= 6) return 'standard';
    if (hardwareConcurrency <= 4) return 'compact';
  }
  return 'standard';
}

export function getHardwareTierLabel(tier: DeviceHardwareTier): string {
  switch (tier) {
    case 'flagship':
      return 'Flagship (12 GB+ RAM)';
    case 'performance':
      return 'Performance (8 GB RAM)';
    case 'standard':
      return 'Standard (6 GB RAM)';
    case 'compact':
    default:
      return 'Compact (4 GB or less)';
  }
}

export function getPressureLevelLabel(level: MemoryPressureLevel): string {
  switch (level) {
    case 3:
      return 'Critical Crash Shield Active';
    case 2:
      return 'Low RAM Protection Active';
    case 1:
      return 'Moderate RAM Trim Active';
    case 0:
    default:
      return 'Normal · Cool & Protected';
  }
}

function buildSnapshot(partial: {
  totalRamGb: number | null;
  availRamGb: number | null;
  hardwareTier: DeviceHardwareTier;
  pressureLevel: MemoryPressureLevel;
  lowMemory: boolean;
  source: 'android-system' | 'browser-ram' | 'fallback';
  appBackgroundedSinceMs: number | null;
}): DeviceMemorySnapshot {
  const tierLabel = getHardwareTierLabel(partial.hardwareTier);
  const pressureLabel = getPressureLevelLabel(partial.pressureLevel);

  let summaryLabel = `Auto-detected ${tierLabel}`;
  if (partial.source === 'android-system' && partial.totalRamGb !== null) {
    const roundedTotal = Math.round(partial.totalRamGb);
    const availPart =
      partial.availRamGb !== null ? ` · ${partial.availRamGb.toFixed(1)} GB free` : '';
    summaryLabel = `Detected ${roundedTotal} GB RAM (${tierLabel.split(' ')[0]} tier)${availPart}`;
  } else if (partial.source === 'browser-ram' && partial.totalRamGb !== null) {
    const capped = partial.totalRamGb >= 8 ? '8 GB+ RAM' : `${partial.totalRamGb} GB RAM`;
    summaryLabel = `Detected ${capped} (${tierLabel.split(' ')[0]} tier)`;
  }

  return {
    ...partial,
    tierLabel,
    summaryLabel,
    pressureLabel,
    updatedAt: Date.now(),
  };
}

function detectInitialWebSnapshot(): DeviceMemorySnapshot {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const rawRam = nav && typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
    ? nav.deviceMemory
    : null;
  const cores = nav && typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const tier = classifyDeviceHardwareTier({
    totalRamGb: rawRam,
    hardwareConcurrency: cores,
    isNativeAndroid: false,
  });
  const bgSince =
    typeof document !== 'undefined' && document.visibilityState === 'hidden' ? Date.now() : null;

  return buildSnapshot({
    totalRamGb: rawRam,
    availRamGb: null,
    hardwareTier: tier,
    pressureLevel: 0,
    lowMemory: false,
    source: rawRam !== null ? 'browser-ram' : 'fallback',
    appBackgroundedSinceMs: bgSince,
  });
}

type TelemetryListener = () => void;

let currentSnapshot: DeviceMemorySnapshot = detectInitialWebSnapshot();
const listeners = new Set<TelemetryListener>();
let initialized = false;
let pressureCooldownTimer: number | null = null;

function emitSnapshot(next: DeviceMemorySnapshot) {
  currentSnapshot = next;
  listeners.forEach((fn) => fn());
}

function schedulePressureCooldown() {
  if (typeof window === 'undefined') return;
  if (pressureCooldownTimer !== null) {
    window.clearTimeout(pressureCooldownTimer);
  }
  // Smoothly step down elevated pressure after 45s if Android stops reporting trim events
  pressureCooldownTimer = window.setTimeout(() => {
    pressureCooldownTimer = null;
    if (currentSnapshot.pressureLevel > 0) {
      const nextLevel = Math.max(0, currentSnapshot.pressureLevel - 1) as MemoryPressureLevel;
      emitSnapshot(
        buildSnapshot({
          totalRamGb: currentSnapshot.totalRamGb,
          availRamGb: currentSnapshot.availRamGb,
          hardwareTier: currentSnapshot.hardwareTier,
          pressureLevel: nextLevel,
          lowMemory: nextLevel >= 3 ? currentSnapshot.lowMemory : false,
          source: currentSnapshot.source,
          appBackgroundedSinceMs: currentSnapshot.appBackgroundedSinceMs,
        })
      );
      if (nextLevel > 0) {
        schedulePressureCooldown();
      }
    }
  }, 45_000);
}

export async function refreshDeviceMemoryTelemetry(): Promise<DeviceMemorySnapshot> {
  if (isNativeAndroid()) {
    const info = await nativeBrowserGetDeviceMemoryInfo();
    if (info && info.totalRamGb > 0) {
      const tier = classifyDeviceHardwareTier({
        totalRamGb: info.totalRamGb,
        isNativeAndroid: true,
      });
      const pressure = Math.min(3, Math.max(0, info.pressureLevel || 0)) as MemoryPressureLevel;
      const next = buildSnapshot({
        totalRamGb: info.totalRamGb,
        availRamGb: typeof info.availRamGb === 'number' ? info.availRamGb : null,
        hardwareTier: tier,
        pressureLevel: pressure,
        lowMemory: Boolean(info.lowMemory),
        source: 'android-system',
        appBackgroundedSinceMs: currentSnapshot.appBackgroundedSinceMs,
      });
      emitSnapshot(next);
      if (pressure > 0) schedulePressureCooldown();
      return next;
    }
  }
  return currentSnapshot;
}

export function ensureDeviceMemoryTelemetryStarted(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  void refreshDeviceMemoryTelemetry();

  // Track app foreground/background timestamps so brief app switches honor the grace window
  const onVisChange = () => {
    const isHidden = document.visibilityState === 'hidden';
    const nextBgSince = isHidden
      ? currentSnapshot.appBackgroundedSinceMs ?? Date.now()
      : null;
    if (nextBgSince !== currentSnapshot.appBackgroundedSinceMs) {
      emitSnapshot(
        buildSnapshot({
          totalRamGb: currentSnapshot.totalRamGb,
          availRamGb: currentSnapshot.availRamGb,
          hardwareTier: currentSnapshot.hardwareTier,
          pressureLevel: currentSnapshot.pressureLevel,
          lowMemory: currentSnapshot.lowMemory,
          source: currentSnapshot.source,
          appBackgroundedSinceMs: nextBgSince,
        })
      );
    }
    if (!isHidden) {
      void refreshDeviceMemoryTelemetry();
    }
  };
  document.addEventListener('visibilitychange', onVisChange);

  if (isNativeAndroid()) {
    subscribeNativeMemoryPressure((ev) => {
      const totalGb =
        typeof ev.totalRamGb === 'number' && ev.totalRamGb > 0
          ? ev.totalRamGb
          : currentSnapshot.totalRamGb;
      const availGb =
        typeof ev.availRamGb === 'number' && ev.availRamGb >= 0
          ? ev.availRamGb
          : currentSnapshot.availRamGb;
      const tier = classifyDeviceHardwareTier({
        totalRamGb: totalGb,
        isNativeAndroid: true,
      });
      const nextPressure = Math.min(
        3,
        Math.max(0, ev.pressureLevel || 0)
      ) as MemoryPressureLevel;

      emitSnapshot(
        buildSnapshot({
          totalRamGb: totalGb,
          availRamGb: availGb,
          hardwareTier: tier,
          pressureLevel: nextPressure,
          lowMemory: Boolean(ev.lowMemory),
          source: totalGb !== null ? 'android-system' : currentSnapshot.source,
          appBackgroundedSinceMs: currentSnapshot.appBackgroundedSinceMs,
        })
      );
      if (nextPressure > 0) {
        schedulePressureCooldown();
      }
    });
  }
}

export function getDeviceMemorySnapshot(): DeviceMemorySnapshot {
  ensureDeviceMemoryTelemetryStarted();
  return currentSnapshot;
}

export function subscribeDeviceMemoryTelemetry(listener: TelemetryListener): () => void {
  ensureDeviceMemoryTelemetryStarted();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
