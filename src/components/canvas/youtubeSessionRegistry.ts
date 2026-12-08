import type { CanvasVideoSessionState } from '../../types/study';

export interface VideoRuntimeSnapshot {
  tabId: string;
  currentSec: number;
  durationSec: number;
  playbackState: 'playing' | 'paused' | 'ended';
  playbackRate: number;
  muted: boolean;
  volume: number;
  ytApiReady: boolean;
  activeQuality?: string;
  availableQualities?: string[];
  embedBlockedOrError?: boolean;
}

export interface VideoSlotRegistration {
  el: HTMLElement;
  zIndex: number;
  opacity?: number;
  clippedByModal?: boolean;
}

export interface VideoCommandController {
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seekTo: (sec: number) => void;
  setPlaybackRate: (rate: number) => void;
  setPlaybackQuality: (quality: string) => void;
  setMuted: (muted: boolean) => void;
  setVolume: (vol: number) => void;
  getSnapshot: () => VideoRuntimeSnapshot;
}

type Listener = () => void;

const slots = new Map<string, VideoSlotRegistration>();
const snapshots = new Map<string, VideoRuntimeSnapshot>();
const controllers = new Map<string, VideoCommandController>();
const slotListeners = new Set<Listener>();
const snapshotListeners = new Map<string, Set<Listener>>();

export function registerVideoSlot(tabId: string, reg: VideoSlotRegistration | null) {
  if (reg) {
    slots.set(tabId, reg);
  } else {
    slots.delete(tabId);
  }
  slotListeners.forEach((fn) => fn());
}

export function getRegisteredVideoSlot(tabId: string): VideoSlotRegistration | null {
  return slots.get(tabId) || null;
}

export function subscribeVideoSlots(listener: Listener): () => void {
  slotListeners.add(listener);
  return () => {
    slotListeners.delete(listener);
  };
}

export function publishVideoRuntimeSnapshot(tabId: string, snap: VideoRuntimeSnapshot) {
  snapshots.set(tabId, snap);
  snapshotListeners.get(tabId)?.forEach((fn) => fn());
}

export function getVideoRuntimeSnapshot(
  tabId: string,
  persisted?: Partial<CanvasVideoSessionState>
): VideoRuntimeSnapshot {
  return (
    snapshots.get(tabId) || {
      tabId,
      currentSec: persisted?.seconds || 0,
      durationSec: persisted?.durationSec || 0,
      playbackState: persisted?.playbackState || 'paused',
      playbackRate: persisted?.playbackRate || 1,
      muted: Boolean(persisted?.muted),
      volume: persisted?.volume ?? 100,
      ytApiReady: false,
    }
  );
}

export function subscribeVideoRuntime(tabId: string, listener: Listener): () => void {
  let set = snapshotListeners.get(tabId);
  if (!set) {
    set = new Set();
    snapshotListeners.set(tabId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

export function registerVideoCommandController(tabId: string, ctrl: VideoCommandController | null) {
  if (ctrl) controllers.set(tabId, ctrl);
  else controllers.delete(tabId);
}

export function getVideoCommandController(tabId: string): VideoCommandController | null {
  return controllers.get(tabId) || null;
}

export function notifyVideoSlotsLayoutMoved() {
  slotListeners.forEach((fn) => fn());
}
