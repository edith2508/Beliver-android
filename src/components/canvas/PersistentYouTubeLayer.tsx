import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Youtube } from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { isNativeAndroid } from '../../lib/androidBridge';
import { loadPreferredYouTubeQuality, resolveVideoProgressKey } from '../../lib/canvasHelpers';
import { parseStudyUrl } from '../../lib/urlHelpers';
import {
  evaluateWindowLifecyclePlan,
  getWindowActivitySnapshot,
  pruneWindowActivityRegistry,
  recordWindowTabsActive,
  subscribeWindowActivity,
  type WindowLifecycleTier,
} from '../../lib/windowLifecycleEngine';
import {
  getDeviceMemorySnapshot,
  subscribeDeviceMemoryTelemetry,
  type DeviceMemorySnapshot,
} from '../../lib/deviceMemoryTelemetry';
import type { CanvasTab } from '../../types/study';
import {
  getRegisteredVideoSlot,
  getVideoRuntimeSnapshot,
  publishVideoRuntimeSnapshot,
  registerVideoCommandController,
  subscribeVideoRuntime,
  subscribeVideoSlots,
  type VideoRuntimeSnapshot,
} from './youtubeSessionRegistry';

interface YTPlayerInstance {
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  setPlaybackRate: (rate: number) => void;
  getPlaybackRate?: () => number;
  getAvailablePlaybackRates?: () => number[];
  setPlaybackQuality?: (quality: string) => void;
  setPlaybackQualityRange?: (min: string, max: string) => void;
  getPlaybackQuality?: () => string;
  getAvailableQualityLevels?: () => string[];
  loadVideoById?: (opts: { videoId: string; startSeconds?: number; suggestedQuality?: string }) => void;
  cueVideoById?: (opts: { videoId: string; startSeconds?: number; suggestedQuality?: string }) => void;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onPlaybackRateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onPlaybackQualityChange?: (e: { data: string; target: YTPlayerInstance }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal | null> | null = null;

function loadYoutubeIframeApi(): Promise<YTGlobal | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal | null>((resolve) => {
    const timeout = window.setTimeout(() => resolve(null), 4000);
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (prevCallback) prevCallback();
      resolve(window.YT || null);
    };

    const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        resolve(null);
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function SinglePersistentYoutubeHost({
  tab,
  lifecycleTier,
  occludedByModal,
  layoutTransformActive,
}: {
  tab: CanvasTab;
  lifecycleTier: WindowLifecycleTier;
  occludedByModal: boolean;
  layoutTransformActive: boolean;
}) {
  const {
    canvasWorkspace,
    registerYoutubeController,
    updateVideoSession,
    saveVideoProgress,
    openInCanvas,
  } = useStudy();

  const progressKey = useMemo(() => resolveVideoProgressKey(tab), [tab]);
  const persistedSession = canvasWorkspace.videoSessions?.[progressKey];
  const initialSec = persistedSession?.seconds ?? canvasWorkspace.videoProgressMap?.[progressKey] ?? 0;

  const [fallbackStartSec, setFallbackStartSec] = useState(initialSec);
  const [ytApiReady, setYtApiReady] = useState(false);
  const [isPlayingLocal, setIsPlayingLocal] = useState<boolean>(
    () => (persistedSession?.playbackState || 'paused') === 'playing'
  );
  const [slotRect, setSlotRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    zIndex: number;
    opacity: number;
    clipPath?: string;
  } | null>(null);

  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const lastYtRateRef = useRef<number>(persistedSession?.playbackRate || 1);
  const snapshotRef = useRef<VideoRuntimeSnapshot>({
    tabId: tab.id,
    currentSec: initialSec,
    durationSec: persistedSession?.durationSec || 0,
    playbackState: persistedSession?.playbackState || 'paused',
    playbackRate: persistedSession?.playbackRate || 1,
    muted: Boolean(persistedSession?.muted),
    volume: persistedSession?.volume ?? 100,
    ytApiReady: false,
    activeQuality: loadPreferredYouTubeQuality(),
    availableQualities: [],
  });

  const parsed = useMemo(() => parseStudyUrl(tab.url || '', fallbackStartSec), [tab.url, fallbackStartSec]);
  const videoId = parsed?.youtubeVideoId || '';

  const emitSnapshot = (patch: Partial<VideoRuntimeSnapshot>) => {
    const next = { ...snapshotRef.current, ...patch };
    snapshotRef.current = next;
    if (patch.playbackState !== undefined) {
      setIsPlayingLocal(patch.playbackState === 'playing');
    }
    publishVideoRuntimeSnapshot(tab.id, next);
  };

  const applyQualityToPlayer = (player: YTPlayerInstance | null, rawQuality: string, reloadAtCurrentSec: boolean) => {
    const q = rawQuality || 'auto';
    if (!player) return;
    try {
      const targetQuality = q === 'auto' ? 'default' : q;
      const available = player.getAvailableQualityLevels?.() || [];
      const chosen =
        targetQuality === 'default' || available.length === 0 || available.includes(targetQuality)
          ? targetQuality
          : available[0];

      player.setPlaybackQuality?.(chosen);
      player.setPlaybackQualityRange?.(chosen, chosen);

      if (reloadAtCurrentSec && videoId) {
        const curSec = Math.max(0, Math.floor(player.getCurrentTime?.() || snapshotRef.current.currentSec || 0));
        const wasPlaying = player.getPlayerState?.() === 1 || snapshotRef.current.playbackState === 'playing';
        const curRate = snapshotRef.current.playbackRate || 1;
        if (wasPlaying && player.loadVideoById) {
          player.loadVideoById({ videoId, startSeconds: curSec, suggestedQuality: chosen });
        } else if (player.cueVideoById) {
          player.cueVideoById({ videoId, startSeconds: curSec, suggestedQuality: chosen });
        }
        window.setTimeout(() => {
          try {
            player.setPlaybackQuality?.(chosen);
            player.setPlaybackQualityRange?.(chosen, chosen);
            if (curRate !== 1) player.setPlaybackRate(curRate);
          } catch {
            // ignore
          }
        }, 250);
      }
      emitSnapshot({ activeQuality: q });
    } catch {
      // ignore YT quality error
    }
  };

  // Follow registered visible DOM slot geometry ONLY when foreground or cross-section audio-exempt
  useEffect(() => {
    const canShow = !occludedByModal && (lifecycleTier === 'foreground' || lifecycleTier === 'audio-exempt');
    if (!canShow) {
      setSlotRect(null);
      return;
    }

    let rafId: number | null = null;
    let resizeObs: ResizeObserver | null = null;

    const measure = () => {
      if (occludedByModal) {
        setSlotRect(null);
        return;
      }
      const reg = getRegisteredVideoSlot(tab.id);
      if (!reg || !reg.el.isConnected) {
        setSlotRect(null);
        return;
      }
      const r = reg.el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) {
        setSlotRect(null);
        return;
      }
      const stageEl = reg.el.closest('[data-canvas-stage]');
      let clipPath: string | undefined;
      if (stageEl) {
        const sr = stageEl.getBoundingClientRect();
        if (r.right <= sr.left || r.left >= sr.right || r.bottom <= sr.top || r.top >= sr.bottom) {
          setSlotRect(null);
          return;
        }
        const topClip = Math.max(0, Math.round(sr.top - r.top));
        const rightClip = Math.max(0, Math.round(r.right - sr.right));
        const bottomClip = Math.max(0, Math.round(r.bottom - sr.bottom));
        const leftClip = Math.max(0, Math.round(sr.left - r.left));
        if (topClip > 0 || rightClip > 0 || bottomClip > 0 || leftClip > 0) {
          clipPath = `inset(${topClip}px ${rightClip}px ${bottomClip}px ${leftClip}px)`;
        }
      }
      setSlotRect((prev) => {
        const l = Math.round(r.left);
        const t = Math.round(r.top);
        const w = Math.round(r.width);
        const h = Math.round(r.height);
        const op = typeof reg.opacity === 'number' && Number.isFinite(reg.opacity) ? reg.opacity : 1;
        if (
          prev &&
          prev.left === l &&
          prev.top === t &&
          prev.width === w &&
          prev.height === h &&
          prev.zIndex === reg.zIndex &&
          prev.opacity === op &&
          prev.clipPath === clipPath
        ) {
          return prev;
        }
        return { left: l, top: t, width: w, height: h, zIndex: reg.zIndex, opacity: op, clipPath };
      });
    };

    const syncObserver = () => {
      if (resizeObs) {
        resizeObs.disconnect();
        resizeObs = null;
      }
      const reg = getRegisteredVideoSlot(tab.id);
      if (reg?.el && typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(measure);
        resizeObs.observe(reg.el);
      }
      measure();
    };

    syncObserver();
    const unsubSlots = subscribeVideoSlots(syncObserver);

    const onScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });
    const tickGeom = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (!getRegisteredVideoSlot(tab.id)) {
        setSlotRect(null);
        return;
      }
      measure();
    }, 4000);

    return () => {
      unsubSlots();
      resizeObs?.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.clearInterval(tickGeom);
    };
  }, [tab.id, lifecycleTier, occludedByModal]);

  // Listen to global quality preference changes so live players switch quality immediately
  useEffect(() => {
    const onQualityChanged = (ev: Event) => {
      const nextQ = (ev as CustomEvent<string>).detail;
      if (!nextQ) return;
      if (playerRef.current && snapshotRef.current.ytApiReady) {
        applyQualityToPlayer(playerRef.current, nextQ, true);
      }
    };
    window.addEventListener('beliver:yt-quality-changed', onQualityChanged);
    return () => window.removeEventListener('beliver:yt-quality-changed', onQualityChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  // Register unified command & StudyContext controller (play/pause/seek/rate/quality/mute/volume)
  useEffect(() => {
    const seekTo = (seconds: number) => {
      const clamped = Math.max(0, Math.floor(seconds));
      emitSnapshot({ currentSec: clamped });
      saveVideoProgress(progressKey, clamped, { allowZero: clamped === 0 });
      updateVideoSession(progressKey, {
        tabId: tab.id,
        seconds: clamped,
        allowZero: clamped === 0,
      });
      if (playerRef.current && snapshotRef.current.ytApiReady) {
        try {
          playerRef.current.seekTo(clamped, true);
          return;
        } catch {
          // fallback below
        }
      }
      setFallbackStartSec(clamped);
    };

    const pause = () => {
      emitSnapshot({ playbackState: 'paused' });
      updateVideoSession(progressKey, {
        tabId: tab.id,
        playbackState: 'paused',
        seconds: snapshotRef.current.currentSec,
      });
      if (playerRef.current && snapshotRef.current.ytApiReady) {
        try {
          playerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }
    };

    const play = () => {
      emitSnapshot({ playbackState: 'playing' });
      updateVideoSession(progressKey, {
        tabId: tab.id,
        playbackState: 'playing',
        seconds: snapshotRef.current.currentSec,
      });
      if (playerRef.current && snapshotRef.current.ytApiReady) {
        try {
          playerRef.current.playVideo();
        } catch {
          // ignore
        }
      }
    };

    registerVideoCommandController(tab.id, {
      play,
      pause,
      togglePlay: () => {
        if (snapshotRef.current.playbackState === 'playing') pause();
        else play();
      },
      seekTo,
      setPlaybackRate: (rate: number) => {
        const clamped = Math.max(0.25, Math.min(4, Number(rate.toFixed(2))));
        emitSnapshot({ playbackRate: clamped });
        updateVideoSession(progressKey, { tabId: tab.id, playbackRate: clamped });
        if (playerRef.current && snapshotRef.current.ytApiReady) {
          try {
            const available = playerRef.current.getAvailablePlaybackRates?.();
            const ytTarget =
              available && available.length > 0
                ? Math.min(Math.max(...available), Math.max(Math.min(...available), clamped))
                : clamped;
            lastYtRateRef.current = ytTarget;
            playerRef.current.setPlaybackRate(ytTarget);
          } catch {
            // ignore
          }
        }
      },
      setPlaybackQuality: (quality: string) => {
        if (playerRef.current && snapshotRef.current.ytApiReady) {
          applyQualityToPlayer(playerRef.current, quality, true);
        } else {
          emitSnapshot({ activeQuality: quality });
        }
      },
      setMuted: (muted: boolean) => {
        emitSnapshot({ muted });
        updateVideoSession(progressKey, { tabId: tab.id, muted });
        if (playerRef.current && snapshotRef.current.ytApiReady) {
          try {
            if (muted) playerRef.current.mute();
            else playerRef.current.unMute();
          } catch {
            // ignore
          }
        }
      },
      setVolume: (volume: number) => {
        const clamped = Math.max(0, Math.min(100, Math.round(volume)));
        emitSnapshot({ volume: clamped, muted: clamped === 0 });
        updateVideoSession(progressKey, { tabId: tab.id, volume: clamped, muted: clamped === 0 });
        if (playerRef.current && snapshotRef.current.ytApiReady) {
          try {
            playerRef.current.setVolume(clamped);
            if (clamped === 0) playerRef.current.mute();
            else if (playerRef.current.isMuted()) playerRef.current.unMute();
          } catch {
            // ignore
          }
        }
      },
      getSnapshot: () => snapshotRef.current,
    });

    const unregCtx = registerYoutubeController(tab.id, {
      seekTo,
      getCurrentTime: () => {
        if (playerRef.current && snapshotRef.current.ytApiReady) {
          try {
            return playerRef.current.getCurrentTime() || snapshotRef.current.currentSec;
          } catch {
            return snapshotRef.current.currentSec;
          }
        }
        return snapshotRef.current.currentSec;
      },
      pause,
      play,
    });

    return () => {
      registerVideoCommandController(tab.id, null);
      unregCtx();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, progressKey, videoId]);

  // Initialize persistent YT.Player ONCE per tab session — never recreated when switching layouts/tabs/floating
  useEffect(() => {
    if (!videoId || !playerHostRef.current) return;
    let cancelled = false;
    let instance: YTPlayerInstance | null = null;

    loadYoutubeIframeApi().then((YT) => {
      if (cancelled || !YT || !YT.Player || !playerHostRef.current) return;
      try {
        const hostEl = document.createElement('div');
        hostEl.className = 'w-full h-full';
        playerHostRef.current.innerHTML = '';
        playerHostRef.current.appendChild(hostEl);

        const startSec = Math.max(0, Math.floor(snapshotRef.current.currentSec));
        instance = new YT.Player(hostEl, {
          videoId,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
            ...(startSec > 0 ? { start: startSec } : {}),
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              playerRef.current = ev.target;
              setYtApiReady(true);
              try {
                if (snapshotRef.current.playbackRate !== 1) {
                  ev.target.setPlaybackRate(Math.min(2, snapshotRef.current.playbackRate));
                }
                if (snapshotRef.current.muted) ev.target.mute();
                else ev.target.setVolume(snapshotRef.current.volume);
                const savedQ = loadPreferredYouTubeQuality();
                if (savedQ && savedQ !== 'auto') {
                  applyQualityToPlayer(ev.target, savedQ, false);
                }
                const dur = Math.floor(ev.target.getDuration() || 0);
                const actualRate = ev.target.getPlaybackRate?.() || snapshotRef.current.playbackRate;
                const actualQuality = ev.target.getPlaybackQuality?.() || savedQ;
                const availableQualities = ev.target.getAvailableQualityLevels?.() || [];
                lastYtRateRef.current = actualRate;
                emitSnapshot({
                  ytApiReady: true,
                  durationSec: dur,
                  playbackRate: actualRate,
                  activeQuality: actualQuality,
                  availableQualities,
                });
                if (dur > 0) {
                  updateVideoSession(progressKey, { tabId: tab.id, durationSec: dur });
                }
              } catch {
                emitSnapshot({ ytApiReady: true });
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              // 1 = playing, 2 = paused, 0 = ended
              const nextState = ev.data === 1 ? 'playing' : ev.data === 0 ? 'ended' : 'paused';
              let cur = snapshotRef.current.currentSec;
              let actualRate = snapshotRef.current.playbackRate;
              try {
                const read = Math.floor(ev.target.getCurrentTime() || 0);
                if (read > 0 || cur <= 3) cur = read;
                const r = ev.target.getPlaybackRate?.();
                if (typeof r === 'number' && r > 0 && r !== lastYtRateRef.current) {
                  lastYtRateRef.current = r;
                  actualRate = r;
                }
              } catch {
                // ignore
              }
              emitSnapshot({ playbackState: nextState, currentSec: cur, playbackRate: actualRate });
              updateVideoSession(progressKey, {
                tabId: tab.id,
                playbackState: nextState,
                seconds: cur,
                playbackRate: actualRate,
              });
            },
            onPlaybackRateChange: (ev) => {
              if (cancelled) return;
              const nextRate = Number(ev.data);
              if (!Number.isFinite(nextRate) || nextRate <= 0) return;
              lastYtRateRef.current = nextRate;
              emitSnapshot({ playbackRate: nextRate });
              updateVideoSession(progressKey, { tabId: tab.id, playbackRate: nextRate });
            },
            onPlaybackQualityChange: (ev) => {
              if (cancelled) return;
              const nextQuality = typeof ev.data === 'string' ? ev.data : '';
              if (!nextQuality) return;
              emitSnapshot({
                activeQuality: nextQuality,
                availableQualities: ev.target.getAvailableQualityLevels?.() || snapshotRef.current.availableQualities,
              });
            },
            onError: () => {
              if (cancelled) return;
              setYtApiReady(false);
              emitSnapshot({ ytApiReady: false, embedBlockedOrError: true, playbackState: 'paused' });
            },
          },
        });
      } catch {
        setYtApiReady(false);
        emitSnapshot({ ytApiReady: false });
      }
    });

    return () => {
      cancelled = true;
      // Flush exact last known playback timestamp, speed, mute & volume before sleeping/closing
      let finalSec = snapshotRef.current.currentSec;
      if (playerRef.current) {
        try {
          const liveRead = Math.floor(playerRef.current.getCurrentTime?.() || 0);
          if (liveRead > 0) finalSec = liveRead;
        } catch {
          // ignore
        }
      }
      if (finalSec > 0) {
        saveVideoProgress(progressKey, finalSec);
      }
      updateVideoSession(progressKey, {
        tabId: tab.id,
        seconds: finalSec,
        playbackRate: snapshotRef.current.playbackRate,
        muted: snapshotRef.current.muted,
        volume: snapshotRef.current.volume,
        playbackState: 'paused',
      });
      setYtApiReady(false);
      playerRef.current = null;
      if (instance && typeof instance.destroy === 'function') {
        try {
          instance.destroy();
        } catch {
          // ignore
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, tab.id]);

  // Freeze video decoding whenever a non-audio-exempt tab enters warm-cached
  useEffect(() => {
    if (lifecycleTier !== 'warm-cached') return;
    if (playerRef.current && snapshotRef.current.ytApiReady) {
      try {
        if (playerRef.current.getPlayerState?.() === 1) {
          playerRef.current.pauseVideo();
        }
      } catch {
        // ignore
      }
    }
  }, [lifecycleTier]);

  // Poll live playback timestamp, native rate & quality ONLY while actively playing (0% CPU when paused or frozen!)
  useEffect(() => {
    if (!ytApiReady) return;
    if (lifecycleTier === 'warm-cached' || !isPlayingLocal) return;
    let tickCount = 0;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const player = playerRef.current;
      if (!player) return;
      try {
        const cur = Math.floor(player.getCurrentTime() || 0);
        const dur = Math.floor(player.getDuration() || 0);
        const st = player.getPlayerState?.();
        const playbackState = st === 1 ? 'playing' : st === 0 ? 'ended' : 'paused';
        const ytRate = player.getPlaybackRate?.();
        const ytQuality = player.getPlaybackQuality?.();
        const availQualities = player.getAvailableQualityLevels?.();

        let nextRate = snapshotRef.current.playbackRate;
        if (typeof ytRate === 'number' && ytRate > 0 && ytRate !== lastYtRateRef.current) {
          lastYtRateRef.current = ytRate;
          nextRate = ytRate;
          updateVideoSession(progressKey, { tabId: tab.id, playbackRate: ytRate });
        }

        emitSnapshot({
          currentSec: cur > 0 || snapshotRef.current.currentSec <= 3 ? cur : snapshotRef.current.currentSec,
          durationSec: dur > 0 ? dur : snapshotRef.current.durationSec,
          playbackState,
          playbackRate: nextRate,
          activeQuality: ytQuality || snapshotRef.current.activeQuality,
          availableQualities:
            availQualities && availQualities.length > 0
              ? availQualities
              : snapshotRef.current.availableQualities,
        });

        tickCount += 1;
        if (playbackState === 'playing' && tickCount % 4 === 0 && cur > 0) {
          saveVideoProgress(progressKey, cur);
        }
      } catch {
        // ignore transient read
      }
    }, 1000);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytApiReady, progressKey, lifecycleTier, isPlayingLocal]);

  const isVisible = Boolean(slotRect);

  return (
    <div
      data-testid={`persistent-yt-host-${tab.id}`}
      data-lifecycle-tier={lifecycleTier}
      style={
        isVisible && slotRect
          ? {
              position: 'fixed',
              left: `${slotRect.left}px`,
              top: `${slotRect.top}px`,
              width: `${slotRect.width}px`,
              height: `${slotRect.height}px`,
              zIndex: slotRect.zIndex,
              clipPath: slotRect.clipPath,
              opacity: slotRect.opacity,
              visibility: 'visible',
              pointerEvents: layoutTransformActive ? 'none' : 'auto',
              contain: 'layout style paint',
            }
          : {
              position: 'fixed',
              left: '-9999px',
              top: '-9999px',
              width: '1px',
              height: '1px',
              zIndex: -1,
              opacity: 0,
              visibility: 'hidden',
              pointerEvents: 'none',
              contain: 'strict',
            }
      }
      className={`overflow-hidden ${isVisible ? 'bg-slate-900' : ''}`}
    >
      {parsed && parsed.embedUrl ? (
        <>
          <div ref={playerHostRef} className={`w-full h-full ${ytApiReady ? 'block' : 'hidden'}`} />
          {!ytApiReady && (
            <iframe
              key={`${tab.id}-${fallbackStartSec}`}
              src={parsed.embedUrl}
              title={tab.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="w-full h-full border-0"
            />
          )}
        </>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-white gap-2">
          <Youtube className="w-6 h-6 text-rose-500" />
          <p className="text-xs text-slate-300">Unable to load this YouTube URL inside frame.</p>
          {tab.url && (
            <button
              type="button"
              onClick={() =>
                openInCanvas({
                  kind: 'web',
                  entityId: `browser-ext-yt-${Date.now()}`,
                  title: tab.title || 'YouTube',
                  url: tab.url,
                  subjectId: tab.subjectId,
                  topicId: tab.topicId,
                  targetPane: 'split',
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-xs font-semibold cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" /> Open in BELIVER Browser
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PersistentYouTubeLayer() {
  const {
    activeSection,
    canvasWorkspace,
    settingsModalOpen,
    backupModalOpen,
    geminiVaultOpen,
    pomodoroOverlayOpen,
    launchpadMode,
    windowNavigatorOpen,
    canvasOverlayOpen,
  } = useStudy();

  // Item #18: Keep live YouTube video visible behind the translucent blurred AI Assist backdrop and non-modal Launchpad
  const modalOccluded =
    settingsModalOpen ||
    backupModalOpen ||
    geminiVaultOpen ||
    pomodoroOverlayOpen ||
    windowNavigatorOpen ||
    canvasOverlayOpen ||
    launchpadMode === 'modal';

  const [dividerDragActive, setDividerDragActive] = useState(false);
  const [windowTransformActive, setWindowTransformActive] = useState(false);
  const [appBackgrounded, setAppBackgrounded] = useState<boolean>(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const [deviceMemory, setDeviceMemory] = useState<DeviceMemorySnapshot>(() =>
    getDeviceMemorySnapshot()
  );
  const [lifecycleClockMs, setLifecycleClockMs] = useState<number>(() => Date.now());
  const [activityVersion, setActivityVersion] = useState<number>(0);
  const [livePlayingTabIds, setLivePlayingTabIds] = useState<string[]>([]);

  const layoutTransformActive = dividerDragActive || windowTransformActive;

  useEffect(() => {
    const syncTelemetry = () => {
      setDeviceMemory(getDeviceMemorySnapshot());
      setLifecycleClockMs(Date.now());
    };
    const unsubTelemetry = subscribeDeviceMemoryTelemetry(syncTelemetry);
    const unsubActivity = subscribeWindowActivity(() => {
      setActivityVersion((v) => v + 1);
    });
    const onDragState = (ev: Event) => {
      const ce = ev as CustomEvent<boolean>;
      setDividerDragActive(Boolean(ce.detail));
    };
    const onWindowTransform = (ev: Event) => {
      const ce = ev as CustomEvent<boolean>;
      setWindowTransformActive(Boolean(ce.detail));
    };
    const onVisChange = () => {
      setAppBackgrounded(document.visibilityState === 'hidden');
      setLifecycleClockMs(Date.now());
    };
    window.addEventListener('canvas:divider-drag', onDragState);
    window.addEventListener('canvas:window-transform', onWindowTransform);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      unsubTelemetry();
      unsubActivity();
      window.removeEventListener('canvas:divider-drag', onDragState);
      window.removeEventListener('canvas:window-transform', onWindowTransform);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  const youtubeTabs = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind === 'youtube'),
    [canvasWorkspace.tabs]
  );

  // Track real-time playing video IDs so active lectures are always audio-exempt immediately
  useEffect(() => {
    const playingSet = new Set<string>();
    for (const tab of youtubeTabs) {
      const initialSnap = getVideoRuntimeSnapshot(tab.id);
      if (initialSnap.playbackState === 'playing') {
        playingSet.add(tab.id);
      }
    }
    setLivePlayingTabIds(Array.from(playingSet));

    const unsubs = youtubeTabs.map((tab) =>
      subscribeVideoRuntime(tab.id, () => {
        const snap = getVideoRuntimeSnapshot(tab.id);
        const wasPlaying = playingSet.has(tab.id);
        const nowPlaying = snap.playbackState === 'playing';
        if (wasPlaying !== nowPlaying) {
          if (nowPlaying) playingSet.add(tab.id);
          else playingSet.delete(tab.id);
          setLivePlayingTabIds(Array.from(playingSet));
        }
      })
    );
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [youtubeTabs]);

  const lifecyclePlan = useMemo(
    () =>
      evaluateWindowLifecyclePlan({
        workspace: canvasWorkspace,
        inCanvasSection: activeSection === 'canvas',
        appBackgrounded,
        appBackgroundedSinceMs: deviceMemory.appBackgroundedSinceMs,
        isNativeAndroid: isNativeAndroid(),
        hardwareTier: deviceMemory.hardwareTier,
        pressureLevel: deviceMemory.pressureLevel,
        lastActiveAtMap: getWindowActivitySnapshot(),
        nowMs: lifecycleClockMs,
        livePlayingVideoTabIds: livePlayingTabIds,
      }),
    [
      canvasWorkspace,
      activeSection,
      appBackgrounded,
      deviceMemory.appBackgroundedSinceMs,
      deviceMemory.hardwareTier,
      deviceMemory.pressureLevel,
      lifecycleClockMs,
      livePlayingTabIds,
      activityVersion,
    ]
  );

  useEffect(() => {
    const activeIds = youtubeTabs
      .filter((t) => {
        const tier = lifecyclePlan.tierByTabId[t.id];
        return tier === 'foreground' || tier === 'audio-exempt';
      })
      .map((t) => t.id);
    if (activeIds.length > 0) {
      recordWindowTabsActive(activeIds);
    }
    pruneWindowActivityRegistry(new Set(canvasWorkspace.tabs.map((t) => t.id)));
  }, [youtubeTabs, lifecyclePlan.tierByTabId, canvasWorkspace.tabs]);

  const hasWarmVideoTabs = useMemo(
    () => youtubeTabs.some((t) => lifecyclePlan.tierByTabId[t.id] === 'warm-cached'),
    [youtubeTabs, lifecyclePlan.tierByTabId]
  );

  useEffect(() => {
    if (!hasWarmVideoTabs || lifecyclePlan.budget.warmSleepAfterMs <= 0) return;
    const sweepMs = Math.min(20_000, Math.max(8_000, Math.floor(lifecyclePlan.budget.warmSleepAfterMs / 6)));
    const timer = window.setInterval(() => {
      setLifecycleClockMs(Date.now());
    }, sweepMs);
    return () => window.clearInterval(timer);
  }, [hasWarmVideoTabs, lifecyclePlan.budget.warmSleepAfterMs]);

  const mountedYoutubeTabs = useMemo(() => {
    const allowed = new Set(lifecyclePlan.mountedYoutubeTabIds);
    return youtubeTabs.filter((t) => allowed.has(t.id));
  }, [youtubeTabs, lifecyclePlan.mountedYoutubeTabIds]);

  if (mountedYoutubeTabs.length === 0) return null;

  return (
    <div aria-hidden={mountedYoutubeTabs.length === 0} className="pointer-events-none">
      {mountedYoutubeTabs.map((tab) => {
        const tier = lifecyclePlan.tierByTabId[tab.id] || 'foreground';
        const occludedForTab =
          modalOccluded || (activeSection !== 'canvas' && tier !== 'audio-exempt');
        return (
          <SinglePersistentYoutubeHost
            key={tab.id}
            tab={tab}
            lifecycleTier={tier}
            occludedByModal={occludedForTab}
            layoutTransformActive={layoutTransformActive}
          />
        );
      })}
    </div>
  );
}
