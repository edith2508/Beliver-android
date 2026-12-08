import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Globe2,
  ListChecks,
  Pause,
  Play,
  Plus,
  Repeat,
  Settings2,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  estimateRemainingTtsSeconds,
  extractNoteTtsSegments,
  extractPlainTextTtsSegments,
  findNextPlayableSegmentIndex,
  formatTtsDuration,
  loadTtsPreferences,
  loadTtsSessionProgress,
  pickBestOsVoiceForProfile,
  prepareSpeechTextForVoice,
  saveTtsPreferences,
  saveTtsSessionProgress,
  splitTextIntoSpeechChunks,
  TTS_VOICE_PROFILES,
  type NoteTtsSegment,
  type TtsCustomDictionaryEntry,
  type TtsPauseStyle,
  type TtsScope,
  type TtsVoiceProfileId,
} from '../../lib/notesTtsEngine';
import {
  isNativeAndroid,
  speakNativeTts,
  stopNativeTts,
  subscribeNativeTtsState,
} from '../../lib/androidBridge';
import { computeClampedPopoverPosition, type ClampedPopoverPosition } from '../../lib/richTextTools';

export interface NoteTtsControlBarProps {
  noteId: string;
  noteTitle: string;
  contentHtml: string;
  editorEl: HTMLElement | null;
  onClose: () => void;
  /** Optional multi-page document mode for Document Viewer & Drive Viewer */
  plainTextPages?: string[];
  activePage?: number;
  selectionText?: string;
  cursorBlockIndex?: number;
  onSegmentPageFocus?: (pageNumber: number) => void;
  sourceKindLabel?: string;
}

const SPEED_CYCLE = [0.8, 1, 1.25, 1.5, 1.75, 2] as const;

export function NoteTtsControlBar({
  noteId,
  noteTitle,
  contentHtml,
  editorEl,
  onClose,
  plainTextPages,
  activePage,
  selectionText,
  cursorBlockIndex,
  onSegmentPageFocus,
  sourceKindLabel,
}: NoteTtsControlBarProps) {
  const initialPrefs = useMemo(() => loadTtsPreferences(), []);
  const initialSession = useMemo(() => loadTtsSessionProgress(noteId), [noteId]);

  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [voiceProfileId, setVoiceProfileId] = useState<TtsVoiceProfileId>(initialPrefs.voiceProfileId);
  const [rate, setRate] = useState(initialPrefs.rate);
  const [pitch, setPitch] = useState(initialPrefs.pitch);
  const [volume, setVolume] = useState(initialPrefs.volume);
  const [pauseStyle, setPauseStyle] = useState<TtsPauseStyle>(initialPrefs.pauseStyle);
  const [scope, setScope] = useState<TtsScope>('all');
  const [autoHighlight, setAutoHighlight] = useState(initialPrefs.autoHighlight);
  const [skipCodeAndTables, setSkipCodeAndTables] = useState(initialPrefs.skipCodeAndTables);
  const [pauseAfterHeadings, setPauseAfterHeadings] = useState(initialPrefs.pauseAfterHeadings);
  const [skipCitations, setSkipCitations] = useState(initialPrefs.skipCitations);
  const [expandAbbreviations, setExpandAbbreviations] = useState(initialPrefs.expandAbbreviations);
  const [customDictionary, setCustomDictionary] = useState<TtsCustomDictionaryEntry[]>(
    initialPrefs.customDictionary
  );
  const [loopNote, setLoopNote] = useState(false);

  const [skippedIds, setSkippedIds] = useState<string[]>(initialSession.skippedIds);
  const [readIds, setReadIds] = useState<string[]>(initialSession.readIds);

  const [dictFromDraft, setDictFromDraft] = useState('');
  const [dictToDraft, setDictToDraft] = useState('');

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPos, setSettingsPos] = useState<ClampedPopoverPosition | null>(null);
  const settingsBtnRef = useRef<HTMLButtonElement | null>(null);
  const settingsPanelRef = useRef<HTMLDivElement | null>(null);

  const [linesOpen, setLinesOpen] = useState(false);
  const [linesPos, setLinesPos] = useState<ClampedPopoverPosition | null>(null);
  const [lineFilter, setLineFilter] = useState('');
  const linesBtnRef = useRef<HTMLButtonElement | null>(null);
  const linesPanelRef = useRef<HTMLDivElement | null>(null);

  // Frozen scope anchors so turning pages or moving focus while reading NEVER corrupts segment indices
  const [capturedSelection, setCapturedSelection] = useState(() => (selectionText || '').trim());
  const [lockedAnchorBlockIdx, setLockedAnchorBlockIdx] = useState<number>(cursorBlockIndex ?? 0);
  const [lockedAnchorPage, setLockedAnchorPage] = useState<number>(activePage ?? 1);

  const fallbackTimerRef = useRef<number | null>(null);
  const speakLaunchTimerRef = useRef<number | null>(null);
  const playSessionRef = useRef(0);
  const loopRef = useRef(loopNote);
  loopRef.current = loopNote;

  const isDocumentMode = Boolean(plainTextPages && plainTextPages.length > 0);
  const activeProfile = useMemo(
    () => TTS_VOICE_PROFILES.find((p) => p.id === voiceProfileId) || TTS_VOICE_PROFILES[4],
    [voiceProfileId]
  );

  // Reload per-note/doc read & skip session progress when switching items
  useEffect(() => {
    const sess = loadTtsSessionProgress(noteId);
    setSkippedIds(sess.skippedIds);
    setReadIds(sess.readIds);
  }, [noteId]);

  const skippedSet = useMemo(() => new Set(skippedIds), [skippedIds]);
  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const skippedSetRef = useRef(skippedSet);
  skippedSetRef.current = skippedSet;

  // Persist user TTS settings across sessions and viewers
  useEffect(() => {
    saveTtsPreferences({
      voiceProfileId,
      rate,
      pitch,
      volume,
      pauseStyle,
      autoHighlight,
      skipCodeAndTables,
      pauseAfterHeadings,
      skipCitations,
      expandAbbreviations,
      customDictionary,
    });
  }, [
    voiceProfileId,
    rate,
    pitch,
    volume,
    pauseStyle,
    autoHighlight,
    skipCodeAndTables,
    pauseAfterHeadings,
    skipCitations,
    expandAbbreviations,
    customDictionary,
  ]);

  // Persist session read & skipped marks per note/doc
  useEffect(() => {
    saveTtsSessionProgress(noteId, {
      skippedIds,
      readIds,
    });
  }, [noteId, skippedIds, readIds]);

  // Populate Web Speech voices cleanly across browsers
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list.length > 0) setVoices(list);
      } catch {
        // ignore environments restricting speechSynthesis
      }
    };
    loadVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', loadVoices);
      return () => synth.removeEventListener('voiceschanged', loadVoices);
    }
    return undefined;
  }, []);

  // Preserve non-empty selection from props or live DOM without losing it on button click
  useEffect(() => {
    if (selectionText && selectionText.trim()) {
      setCapturedSelection(selectionText.trim());
    }
  }, [selectionText]);

  useEffect(() => {
    if (typeof cursorBlockIndex === 'number' && status === 'idle') {
      setLockedAnchorBlockIdx(cursorBlockIndex);
    }
  }, [cursorBlockIndex, status]);

  useEffect(() => {
    if (typeof activePage === 'number' && status === 'idle') {
      setLockedAnchorPage(activePage);
    }
  }, [activePage, status]);

  // Capture live selection & cursor block while user interacts with editor/document
  const snapshotLiveContext = useCallback((): {
    selText: string;
    blockIdx: number;
    pageNum: number;
  } => {
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    const liveSel = sel ? sel.toString().trim() : '';
    let resolvedSel = (liveSel || selectionText || capturedSelection).trim();
    let resolvedBlockIdx = cursorBlockIndex ?? lockedAnchorBlockIdx;

    if (!isDocumentMode && sel && editorEl && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
      if (liveSel) resolvedSel = liveSel;
      const anchorEl = (
        sel.anchorNode?.nodeType === Node.ELEMENT_NODE
          ? sel.anchorNode
          : sel.anchorNode?.parentElement
      ) as HTMLElement | null;
      const blk = anchorEl?.closest('h1,h2,h3,h4,p,li,blockquote,pre,table,summary,.callout-block');
      if (blk) {
        const allBlocks = Array.from(
          editorEl.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,table,summary,.callout-block')
        ).filter((el) => Boolean((el.textContent || '').trim()));
        const foundIdx = allBlocks.indexOf(blk);
        if (foundIdx >= 0) resolvedBlockIdx = foundIdx;
      }
    }

    const resolvedPage = activePage ?? lockedAnchorPage;
    if (resolvedSel) setCapturedSelection(resolvedSel);
    setLockedAnchorBlockIdx(resolvedBlockIdx);
    setLockedAnchorPage(resolvedPage);
    return {
      selText: resolvedSel,
      blockIdx: resolvedBlockIdx,
      pageNum: resolvedPage,
    };
  }, [
    selectionText,
    capturedSelection,
    cursorBlockIndex,
    lockedAnchorBlockIdx,
    isDocumentMode,
    editorEl,
    activePage,
    lockedAnchorPage,
  ]);

  const segments: NoteTtsSegment[] = useMemo(() => {
    if (isDocumentMode && plainTextPages) {
      return extractPlainTextTtsSegments(plainTextPages, {
        scope,
        activePage: lockedAnchorPage,
        selectedText: capturedSelection || selectionText,
        pauseAfterHeadings,
      });
    }
    const rawHtml =
      contentHtml && contentHtml.trim().length > 0
        ? contentHtml
        : noteTitle.trim()
          ? `<h1>${noteTitle.replace(/[<>&]/g, '')}</h1>`
          : '';
    return extractNoteTtsSegments(rawHtml, {
      scope,
      selectedText: capturedSelection || selectionText,
      startIndex: lockedAnchorBlockIdx,
      skipCodeAndTables,
      pauseAfterHeadings,
    });
  }, [
    isDocumentMode,
    plainTextPages,
    scope,
    lockedAnchorPage,
    capturedSelection,
    selectionText,
    pauseAfterHeadings,
    contentHtml,
    noteTitle,
    lockedAnchorBlockIdx,
    skipCodeAndTables,
  ]);

  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;

  const safeIdx = Math.min(currentIdx, Math.max(0, segments.length - 1));
  const activeSegment = segments[safeIdx] || null;
  const remainingSec = useMemo(
    () => (segments.length > 0 ? estimateRemainingTtsSeconds(segments, safeIdx, rate) : 0),
    [segments, safeIdx, rate]
  );

  const playableSegmentsCount = useMemo(
    () => segments.filter((s) => !skippedSet.has(s.id)).length,
    [segments, skippedSet]
  );
  const skippedInScopeCount = segments.length - playableSegmentsCount;

  const clearBlockHighlights = useCallback(() => {
    if (!editorEl) return;
    editorEl.querySelectorAll('.tts-speaking-block').forEach((node) => {
      node.classList.remove('tts-speaking-block');
    });
  }, [editorEl]);

  const highlightDomSegment = useCallback(
    (seg: NoteTtsSegment | null) => {
      if (isDocumentMode) {
        if (seg?.pageNumber && onSegmentPageFocus && autoHighlight) {
          onSegmentPageFocus(seg.pageNumber);
        }
        return;
      }
      clearBlockHighlights();
      if (!seg || !editorEl || !autoHighlight) return;
      const candidates = Array.from(
        editorEl.querySelectorAll<HTMLElement>(
          'h1, h2, h3, h4, p, li, blockquote, pre, table, summary, .callout-block'
        )
      ).filter((el) => {
        if (skipCodeAndTables && (el.tagName === 'PRE' || el.tagName === 'TABLE')) return false;
        return Boolean((el.textContent || '').trim());
      });
      const normTarget = seg.text.slice(0, 48).toLowerCase().replace(/\s+/g, ' ').trim();
      const offsetIdx = scope === 'fromHeading' ? seg.index + lockedAnchorBlockIdx : seg.index;
      const textMatched = normTarget
        ? candidates.find((el) =>
            (el.textContent || '').toLowerCase().replace(/\s+/g, ' ').trim().includes(normTarget)
          )
        : undefined;
      const targetEl =
        textMatched ||
        (scope === 'selection' ? undefined : candidates[offsetIdx] || candidates[seg.index]);
      if (targetEl) {
        targetEl.classList.add('tts-speaking-block');
        if (typeof targetEl.scrollIntoView === 'function') {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    },
    [
      isDocumentMode,
      onSegmentPageFocus,
      autoHighlight,
      clearBlockHighlights,
      editorEl,
      skipCodeAndTables,
      scope,
      lockedAnchorBlockIdx,
    ]
  );

  const nativeTtsDoneCbRef = useRef<(() => void) | null>(null);
  const nativeTtsUtteranceIdRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribeNativeTtsState((ev) => {
      if (
        (ev.state === 'done' || ev.state === 'error') &&
        (!ev.utteranceId || !nativeTtsUtteranceIdRef.current || ev.utteranceId === nativeTtsUtteranceIdRef.current)
      ) {
        const cb = nativeTtsDoneCbRef.current;
        nativeTtsDoneCbRef.current = null;
        nativeTtsUtteranceIdRef.current = null;
        cb?.();
      }
    });
  }, []);

  const stopSpeechEngine = useCallback(() => {
    playSessionRef.current += 1;
    nativeTtsDoneCbRef.current = null;
    nativeTtsUtteranceIdRef.current = null;
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (speakLaunchTimerRef.current !== null) {
      window.clearTimeout(speakLaunchTimerRef.current);
      speakLaunchTimerRef.current = null;
    }
    if (isNativeAndroid()) {
      stopNativeTts();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors
      }
    }
  }, []);

  const speakPreparedChunks = useCallback(
    (
      chunks: string[],
      rawText: string,
      session: number,
      onDoneAll: () => void
    ) => {
      const { voice, langTag } = pickBestOsVoiceForProfile(voices, voiceProfileId, rawText);
      const effectiveRate = Math.max(0.5, Math.min(2.4, rate * activeProfile.defaultRateMul));
      const effectivePitch = Math.max(0.65, Math.min(1.45, pitch * activeProfile.defaultPitch));

      if (isNativeAndroid() && chunks.length > 0) {
        let chunkIdx = 0;
        const speakNextNativeChunk = () => {
          if (playSessionRef.current !== session) return;
          if (chunkIdx >= chunks.length) {
            onDoneAll();
            return;
          }
          const phrase = chunks[chunkIdx];
          chunkIdx += 1;
          let settled = false;
          const finishChunk = () => {
            if (settled || playSessionRef.current !== session) return;
            settled = true;
            if (fallbackTimerRef.current !== null) {
              window.clearTimeout(fallbackTimerRef.current);
              fallbackTimerRef.current = null;
            }
            const interChunkPause = pauseStyle === 'relaxed' ? 110 : pauseStyle === 'balanced' ? 45 : 10;
            fallbackTimerRef.current = window.setTimeout(speakNextNativeChunk, interChunkPause);
          };
          nativeTtsDoneCbRef.current = finishChunk;
          void speakNativeTts({
            text: phrase,
            rate: effectiveRate,
            pitch: effectivePitch,
            lang: langTag,
          }).then((res) => {
            if (playSessionRef.current !== session) return;
            if (!res) {
              finishChunk();
              return;
            }
            nativeTtsUtteranceIdRef.current = res.utteranceId;
            const chunkWords = Math.max(1, phrase.split(/\s+/).length);
            const maxWatchMs = Math.max(
              3500,
              Math.round(((chunkWords / 130) * 1000) / Math.max(0.5, effectiveRate)) + 2500
            );
            fallbackTimerRef.current = window.setTimeout(finishChunk, maxWatchMs);
          });
        };
        speakLaunchTimerRef.current = window.setTimeout(() => {
          speakLaunchTimerRef.current = null;
          if (playSessionRef.current === session) speakNextNativeChunk();
        }, 25);
        return;
      }

      const hasSpeechApi =
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof SpeechSynthesisUtterance !== 'undefined';

      if (!hasSpeechApi || chunks.length === 0) {
        const words = Math.max(1, rawText.split(/\s+/).length);
        const simMs = Math.max(1200, Math.round(((words / 155) * 1000) / Math.max(0.5, rate)));
        fallbackTimerRef.current = window.setTimeout(() => {
          if (playSessionRef.current === session) onDoneAll();
        }, simMs);
        return;
      }

      let chunkIdx = 0;
      const speakNextChunk = () => {
        if (playSessionRef.current !== session) return;
        if (chunkIdx >= chunks.length) {
          onDoneAll();
          return;
        }
        const phrase = chunks[chunkIdx];
        chunkIdx += 1;
        try {
          const utterance = new SpeechSynthesisUtterance(phrase);
          utterance.rate = effectiveRate;
          utterance.pitch = effectivePitch;
          utterance.volume = volume;
          utterance.lang = langTag;
          if (voice) utterance.voice = voice;

          let settled = false;
          const finishChunk = () => {
            if (settled || playSessionRef.current !== session) return;
            settled = true;
            if (fallbackTimerRef.current !== null) {
              window.clearTimeout(fallbackTimerRef.current);
              fallbackTimerRef.current = null;
            }
            const interChunkPause = pauseStyle === 'relaxed' ? 110 : pauseStyle === 'balanced' ? 45 : 10;
            fallbackTimerRef.current = window.setTimeout(speakNextChunk, interChunkPause);
          };

          utterance.onend = finishChunk;
          utterance.onerror = finishChunk;
          window.speechSynthesis.speak(utterance);

          const chunkWords = Math.max(1, phrase.split(/\s+/).length);
          const maxWatchMs = Math.max(
            3500,
            Math.round(((chunkWords / 130) * 1000) / Math.max(0.5, effectiveRate)) + 2500
          );
          fallbackTimerRef.current = window.setTimeout(finishChunk, maxWatchMs);
        } catch {
          fallbackTimerRef.current = window.setTimeout(speakNextChunk, 1200);
        }
      };

      // Slight delay after speechSynthesis.cancel() avoids Chromium/WebKit dropped utterance events during rapid seeks
      speakLaunchTimerRef.current = window.setTimeout(() => {
        speakLaunchTimerRef.current = null;
        if (playSessionRef.current === session) speakNextChunk();
      }, 25);
    },
    [voices, voiceProfileId, rate, activeProfile, pitch, volume, pauseStyle]
  );

  const speakAtIndex = useCallback(
    (idx: number, options?: { respectSkip?: boolean }) => {
      stopSpeechEngine();
      const currentSegs = segmentsRef.current;
      if (currentSegs.length === 0) {
        setStatus('idle');
        clearBlockHighlights();
        return;
      }

      const clampedRequested = Math.max(0, Math.min(currentSegs.length - 1, idx));
      const resolvedIdx =
        options?.respectSkip === false
          ? clampedRequested
          : findNextPlayableSegmentIndex(currentSegs, skippedSetRef.current, clampedRequested, 1);

      if (resolvedIdx < 0) {
        if (loopRef.current) {
          const firstPlayable = findNextPlayableSegmentIndex(currentSegs, skippedSetRef.current, 0, 1);
          if (firstPlayable >= 0) {
            speakAtIndex(firstPlayable, { respectSkip: false });
            return;
          }
        }
        setStatus('idle');
        clearBlockHighlights();
        return;
      }

      const seg = currentSegs[resolvedIdx];
      setCurrentIdx(resolvedIdx);
      setStatus('playing');
      highlightDomSegment(seg);

      const session = playSessionRef.current;
      const prepared = prepareSpeechTextForVoice(seg.text, {
        profileId: voiceProfileId,
        skipCitations,
        expandAbbreviations,
        pauseStyle,
        customDictionary,
      });
      const chunks = splitTextIntoSpeechChunks(prepared || seg.text, 220);

      const advanceNext = () => {
        if (playSessionRef.current !== session) return;
        setReadIds((prev) => (prev.includes(seg.id) ? prev : [...prev, seg.id]));
        const nextPlayable = findNextPlayableSegmentIndex(
          segmentsRef.current,
          skippedSetRef.current,
          resolvedIdx + 1,
          1
        );
        if (nextPlayable >= 0) {
          const headingPauseMs =
            seg.isHeading && pauseAfterHeadings
              ? pauseStyle === 'relaxed'
                ? 440
                : 280
              : pauseStyle === 'relaxed'
                ? 180
                : 70;
          fallbackTimerRef.current = window.setTimeout(
            () => speakAtIndex(nextPlayable, { respectSkip: false }),
            headingPauseMs
          );
        } else if (loopRef.current) {
          const firstLoop = findNextPlayableSegmentIndex(
            segmentsRef.current,
            skippedSetRef.current,
            0,
            1
          );
          if (firstLoop >= 0) speakAtIndex(firstLoop, { respectSkip: false });
          else {
            stopSpeechEngine();
            setStatus('idle');
            clearBlockHighlights();
          }
        } else {
          stopSpeechEngine();
          setStatus('idle');
          clearBlockHighlights();
        }
      };

      speakPreparedChunks(chunks, prepared || seg.text, session, advanceNext);
    },
    [
      stopSpeechEngine,
      clearBlockHighlights,
      highlightDomSegment,
      voiceProfileId,
      skipCitations,
      expandAbbreviations,
      pauseStyle,
      customDictionary,
      pauseAfterHeadings,
      speakPreparedChunks,
    ]
  );

  // Safe mid-playback / idle jump handler usable from scrub slider, line queue drawer, or prev/next
  const jumpToSegmentSafely = useCallback(
    (targetIdx: number, opts?: { forceUnskip?: boolean; startPlayingIfPausedOrIdle?: boolean }) => {
      const currentSegs = segmentsRef.current;
      if (currentSegs.length === 0) return;
      const clamped = Math.max(0, Math.min(currentSegs.length - 1, targetIdx));
      const targetSeg = currentSegs[clamped];
      if (!targetSeg) return;

      if (opts?.forceUnskip && skippedSetRef.current.has(targetSeg.id)) {
        const nextSet = new Set(skippedSetRef.current);
        nextSet.delete(targetSeg.id);
        skippedSetRef.current = nextSet;
        setSkippedIds(Array.from(nextSet));
      }

      if (status === 'playing' || opts?.startPlayingIfPausedOrIdle) {
        speakAtIndex(clamped, { respectSkip: !opts?.forceUnskip });
      } else {
        setCurrentIdx(clamped);
        highlightDomSegment(targetSeg);
      }
    },
    [status, speakAtIndex, highlightDomSegment]
  );

  const switchScopeSafely = useCallback(
    (nextScope: TtsScope) => {
      const wasPlaying = status === 'playing';
      const snap = snapshotLiveContext();
      stopSpeechEngine();
      setScope(nextScope);
      setCurrentIdx(0);

      const computeNextSegments = (): NoteTtsSegment[] => {
        if (isDocumentMode && plainTextPages) {
          return extractPlainTextTtsSegments(plainTextPages, {
            scope: nextScope,
            activePage: snap.pageNum,
            selectedText: snap.selText,
            pauseAfterHeadings,
          });
        }
        const rawHtml =
          contentHtml && contentHtml.trim().length > 0
            ? contentHtml
            : noteTitle.trim()
              ? `<h1>${noteTitle.replace(/[<>&]/g, '')}</h1>`
              : '';
        return extractNoteTtsSegments(rawHtml, {
          scope: nextScope,
          selectedText: snap.selText,
          startIndex: snap.blockIdx,
          skipCodeAndTables,
          pauseAfterHeadings,
        });
      };

      const nextList = computeNextSegments();
      if (nextList.length === 0) {
        setStatus('idle');
        clearBlockHighlights();
        return;
      }

      const firstPlayable = findNextPlayableSegmentIndex(nextList, skippedSetRef.current, 0, 1);
      const startIdx = firstPlayable >= 0 ? firstPlayable : 0;
      setCurrentIdx(startIdx);
      segmentsRef.current = nextList;

      if (wasPlaying && firstPlayable >= 0) {
        window.setTimeout(() => {
          speakAtIndex(startIdx, { respectSkip: false });
        }, 35);
      } else {
        setStatus(wasPlaying ? 'idle' : status);
        highlightDomSegment(nextList[startIdx] || null);
      }
    },
    [
      status,
      snapshotLiveContext,
      stopSpeechEngine,
      isDocumentMode,
      plainTextPages,
      pauseAfterHeadings,
      contentHtml,
      noteTitle,
      skipCodeAndTables,
      clearBlockHighlights,
      speakAtIndex,
      highlightDomSegment,
    ]
  );

  const handleTestVoiceSample = () => {
    stopSpeechEngine();
    setStatus('idle');
    const session = playSessionRef.current;
    const prepared = prepareSpeechTextForVoice(activeProfile.samplePhrase, {
      profileId: voiceProfileId,
      skipCitations,
      expandAbbreviations,
      pauseStyle,
      customDictionary,
    });
    const chunks = splitTextIntoSpeechChunks(prepared || activeProfile.samplePhrase, 220);
    speakPreparedChunks(chunks, prepared, session, () => {});
  };

  // Clean up on unmount or when source ID changes
  useEffect(() => {
    stopSpeechEngine();
    setStatus('idle');
    setCurrentIdx(0);
    clearBlockHighlights();
    return () => {
      stopSpeechEngine();
      clearBlockHighlights();
    };
  }, [noteId, stopSpeechEngine, clearBlockHighlights]);

  // Settings popover outside click & viewport clamp
  useEffect(() => {
    if (!settingsOpen) return;
    const syncPos = () => {
      if (!settingsBtnRef.current || typeof window === 'undefined') return;
      setSettingsPos(
        computeClampedPopoverPosition({
          anchorRect: settingsBtnRef.current.getBoundingClientRect(),
          popoverWidth: 336,
          popoverHeight: 500,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        })
      );
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!settingsBtnRef.current?.contains(t) && !settingsPanelRef.current?.contains(t)) {
        setSettingsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    syncPos();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', syncPos);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', syncPos);
    };
  }, [settingsOpen]);

  // Line Queue & Skip Drawer outside click & viewport clamp
  useEffect(() => {
    if (!linesOpen) return;
    const syncPos = () => {
      if (!linesBtnRef.current || typeof window === 'undefined') return;
      setLinesPos(
        computeClampedPopoverPosition({
          anchorRect: linesBtnRef.current.getBoundingClientRect(),
          popoverWidth: 372,
          popoverHeight: 460,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        })
      );
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!linesBtnRef.current?.contains(t) && !linesPanelRef.current?.contains(t)) {
        setLinesOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLinesOpen(false);
    };
    syncPos();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', syncPos);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', syncPos);
    };
  }, [linesOpen]);

  const handleTogglePlayPause = () => {
    if (segments.length === 0) return;
    if (status === 'playing') {
      stopSpeechEngine();
      setStatus('paused');
    } else {
      speakAtIndex(safeIdx, { respectSkip: true });
    }
  };

  const handleStop = () => {
    stopSpeechEngine();
    setStatus('idle');
    setCurrentIdx(0);
    clearBlockHighlights();
  };

  const handleStep = (delta: -1 | 1) => {
    if (segments.length === 0) return;
    const nextTarget = findNextPlayableSegmentIndex(
      segments,
      skippedSet,
      safeIdx + delta,
      delta
    );
    const resolved = nextTarget >= 0 ? nextTarget : Math.max(0, Math.min(segments.length - 1, safeIdx + delta));
    jumpToSegmentSafely(resolved);
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_CYCLE.findIndex((s) => Math.abs(s - rate) < 0.08);
    const next = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    setRate(next);
    if (status === 'playing') {
      window.setTimeout(() => speakAtIndex(safeIdx, { respectSkip: false }), 25);
    }
  };

  const handleCycleVoiceProfile = () => {
    const idx = TTS_VOICE_PROFILES.findIndex((p) => p.id === voiceProfileId);
    const next = TTS_VOICE_PROFILES[(idx + 1) % TTS_VOICE_PROFILES.length];
    setVoiceProfileId(next.id);
    if (status === 'playing') {
      window.setTimeout(() => speakAtIndex(safeIdx, { respectSkip: false }), 25);
    }
  };

  const handleToggleSkipSegment = (seg: NoteTtsSegment, segIdx: number) => {
    const currentlySkipped = skippedSet.has(seg.id);
    const nextSet = new Set(skippedSet);
    if (currentlySkipped) {
      nextSet.delete(seg.id);
    } else {
      nextSet.add(seg.id);
    }
    skippedSetRef.current = nextSet;
    setSkippedIds(Array.from(nextSet));

    // If user just skipped the line currently speaking, cleanly jump right to the next playable line
    if (!currentlySkipped && status === 'playing' && segIdx === safeIdx) {
      const nextPlayable = findNextPlayableSegmentIndex(segments, nextSet, segIdx + 1, 1);
      if (nextPlayable >= 0) {
        speakAtIndex(nextPlayable, { respectSkip: false });
      } else {
        stopSpeechEngine();
        setStatus('idle');
        clearBlockHighlights();
      }
    }
  };

  const handleSkipAllRead = () => {
    const nextSet = new Set(skippedSet);
    for (const seg of segments) {
      if (readSet.has(seg.id)) nextSet.add(seg.id);
    }
    skippedSetRef.current = nextSet;
    setSkippedIds(Array.from(nextSet));
  };

  const handleSkipAboveCurrent = () => {
    const nextSet = new Set(skippedSet);
    for (let i = 0; i < safeIdx; i += 1) {
      if (segments[i]) nextSet.add(segments[i].id);
    }
    skippedSetRef.current = nextSet;
    setSkippedIds(Array.from(nextSet));
  };

  const handleClearSkipsInScope = () => {
    const scopeIds = new Set(segments.map((s) => s.id));
    const next = skippedIds.filter((id) => !scopeIds.has(id));
    skippedSetRef.current = new Set(next);
    setSkippedIds(next);
  };

  const handleAddDictionaryRule = () => {
    const from = dictFromDraft.trim();
    const to = dictToDraft.trim();
    if (!from || !to) return;
    setCustomDictionary((prev) => [
      { from, to },
      ...prev.filter((d) => d.from.toLowerCase() !== from.toLowerCase()),
    ].slice(0, 40));
    setDictFromDraft('');
    setDictToDraft('');
  };

  const handleClose = () => {
    stopSpeechEngine();
    clearBlockHighlights();
    onClose();
  };

  const filteredLineEntries = useMemo(() => {
    const q = lineFilter.trim().toLowerCase();
    return segments
      .map((seg, idx) => ({ seg, idx }))
      .filter(({ seg }) => (!q ? true : seg.text.toLowerCase().includes(q)));
  }, [segments, lineFilter]);

  const scopeOptions: Array<{ id: TtsScope; label: string }> = useMemo(
    () =>
      isDocumentMode
        ? [
            { id: 'all', label: 'All Pages' },
            { id: 'fromHeading', label: `From P${lockedAnchorPage}` },
            ...(plainTextPages && plainTextPages.length > 1
              ? [{ id: 'currentPage' as const, label: `Only P${lockedAnchorPage}` }]
              : []),
            { id: 'selection', label: 'Selection' },
          ]
        : [
            { id: 'all', label: 'Full Note' },
            { id: 'fromHeading', label: `From L${lockedAnchorBlockIdx + 1}` },
            { id: 'selection', label: 'Selection' },
          ],
    [isDocumentMode, lockedAnchorPage, plainTextPages, lockedAnchorBlockIdx]
  );

  const readCountInScope = useMemo(
    () => segments.filter((s) => readSet.has(s.id)).length,
    [segments, readSet]
  );

  return (
    <div
      data-testid="notes-tts-control-bar"
      className="no-print px-3 py-1.5 min-h-[42px] border-b border-indigo-200/80 dark:border-indigo-900/70 bg-gradient-to-r from-indigo-50/90 via-slate-50 to-violet-50/80 dark:from-indigo-950/55 dark:via-slate-900 dark:to-violet-950/45 flex items-center justify-between gap-2 text-xs shrink-0 overflow-x-auto scrollbar-none touch-pan-x"
    >
      {/* Left Transport Cluster + Inline Scope Selector */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-600/12 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-extrabold text-[10px] uppercase tracking-wider whitespace-nowrap">
          <Volume2 className="w-3 h-3" /> {sourceKindLabel || 'Listen'}
        </span>

        <button
          type="button"
          data-testid="tts-play-pause-btn"
          aria-label={status === 'playing' ? 'Pause reading' : 'Play reading'}
          disabled={playableSegmentsCount === 0}
          onClick={handleTogglePlayPause}
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer shadow-xs shrink-0"
          title={status === 'playing' ? 'Pause audio reader' : 'Read aloud'}
        >
          {status === 'playing' ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5 translate-x-[0.5px]" />
          )}
        </button>

        <button
          type="button"
          data-testid="tts-stop-btn"
          aria-label="Stop reading"
          disabled={status === 'idle' && currentIdx === 0}
          onClick={handleStop}
          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer shrink-0"
          title="Stop & Reset"
        >
          <Square className="w-3 h-3" />
        </button>

        <button
          type="button"
          data-testid="tts-prev-btn"
          aria-label="Previous line"
          disabled={segments.length === 0 || safeIdx === 0}
          onClick={() => handleStep(-1)}
          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400 disabled:opacity-40 cursor-pointer shrink-0"
          title="Previous line"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          data-testid="tts-next-btn"
          aria-label="Next line"
          disabled={segments.length === 0 || safeIdx >= segments.length - 1}
          onClick={() => handleStep(1)}
          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400 disabled:opacity-40 cursor-pointer shrink-0"
          title="Next line"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        {/* Visible Scope Selector Right on the Bar */}
        <select
          aria-label="Reading scope"
          data-testid="tts-scope-select"
          value={scope}
          onMouseDown={() => snapshotLiveContext()}
          onChange={(e) => switchScopeSafely(e.target.value as TtsScope)}
          className="px-2 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer shrink-0"
          title="Choose what to read (Full, From Current Page/Cursor, Page Only, or Selection)"
        >
          {scopeOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        {(scope === 'fromHeading' || scope === 'currentPage') &&
          ((isDocumentMode && typeof activePage === 'number' && activePage !== lockedAnchorPage) ||
            (!isDocumentMode &&
              typeof cursorBlockIndex === 'number' &&
              cursorBlockIndex !== lockedAnchorBlockIdx)) && (
            <button
              type="button"
              data-testid="tts-sync-anchor-btn"
              onClick={() => switchScopeSafely(scope)}
              className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold whitespace-nowrap cursor-pointer shrink-0"
              title="Anchor reading start to your current visible page / cursor position"
            >
              {isDocumentMode ? `Use P${activePage}` : `Use L${(cursorBlockIndex ?? 0) + 1}`}
            </button>
          )}
      </div>

      {/* Center Safe Position Slider + Live Counter & Excerpt */}
      <div className="flex-1 min-w-[140px] flex items-center gap-2 overflow-hidden">
        {segments.length === 0 ? (
          <span
            data-testid="tts-empty-scope-hint"
            className="text-[11px] text-amber-700 dark:text-amber-300 font-medium truncate"
          >
            {scope === 'selection'
              ? isDocumentMode
                ? 'Highlight text inside the document first to read a selection.'
                : 'Select text inside the note first to read a selection.'
              : isDocumentMode
                ? 'No readable text extracted on selected page yet...'
                : 'Write or select note content to listen...'}
          </span>
        ) : (
          <>
            <input
              type="range"
              aria-label="Seek TTS line position"
              data-testid="tts-seek-slider"
              min={0}
              max={Math.max(0, segments.length - 1)}
              step={1}
              value={safeIdx}
              onChange={(e) =>
                jumpToSegmentSafely(Number(e.target.value), { forceUnskip: true })
              }
              className="flex-1 max-w-[190px] min-w-[70px] h-1.5 accent-indigo-600 cursor-pointer"
              title={`Line ${safeIdx + 1} of ${segments.length}${activeSegment?.pageNumber ? ` (Page ${activeSegment.pageNumber})` : ''} — drag to jump safely`}
            />

            <span
              data-testid="tts-block-counter"
              className="font-mono text-[10px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums shrink-0"
            >
              {safeIdx + 1}/{segments.length}
              {activeSegment?.pageNumber ? ` · P${activeSegment.pageNumber}` : ''}
            </span>
            <span
              data-testid="tts-remaining-time"
              className="hidden sm:inline font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0"
            >
              ~{formatTtsDuration(remainingSec)}
            </span>
            <span
              data-testid="tts-live-excerpt"
              className="hidden xl:inline text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[220px]"
              title={activeSegment?.text || ''}
            >
              {activeSegment?.text || ''}
            </span>
          </>
        )}
      </div>

      {/* Right Line Picker + Voice Quick-Cycle + Speed + Settings + Close */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          ref={linesBtnRef}
          type="button"
          data-testid="tts-lines-btn"
          aria-expanded={linesOpen}
          disabled={segments.length === 0}
          onClick={() => {
            setSettingsOpen(false);
            setLinesOpen((v) => !v);
          }}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 ${
            linesOpen || skippedInScopeCount > 0
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
          }`}
          title="Open Line Queue — jump to any line or skip already-read lines"
        >
          <ListChecks className="w-3 h-3 shrink-0" />
          <span>Lines</span>
          {skippedInScopeCount > 0 && (
            <span className="text-[9.5px] font-mono opacity-90">(-{skippedInScopeCount})</span>
          )}
        </button>

        <button
          type="button"
          data-testid="tts-voice-cycle-btn"
          onClick={handleCycleVoiceProfile}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:border-indigo-500 cursor-pointer whitespace-nowrap shrink-0"
          title={`${activeProfile.name} (${activeProfile.localeBadge}) — click to switch voice`}
        >
          <Globe2 className="w-3 h-3 shrink-0" />
          <span>{activeProfile.shortLabel}</span>
        </button>

        <button
          type="button"
          data-testid="tts-speed-cycle-btn"
          aria-label="Cycle reading speed"
          onClick={handleCycleSpeed}
          className="px-2 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:border-indigo-500 cursor-pointer tabular-nums shrink-0"
          title="Click to cycle playback speed"
        >
          {rate.toFixed(rate % 1 === 0 ? 1 : 2).replace(/\.00$/, '.0')}x
        </button>

        <button
          type="button"
          aria-label="Toggle loop playback"
          aria-pressed={loopNote}
          onClick={() => setLoopNote((v) => !v)}
          className={`p-1.5 rounded-md border cursor-pointer shrink-0 ${
            loopNote
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
          }`}
          title="Loop Playback"
        >
          <Repeat className="w-3 h-3" />
        </button>

        <button
          ref={settingsBtnRef}
          type="button"
          data-testid="tts-settings-btn"
          aria-label="Voice & playback settings"
          aria-expanded={settingsOpen}
          onClick={() => {
            setLinesOpen(false);
            setSettingsOpen((v) => !v);
          }}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
            settingsOpen
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
          }`}
          title="5-Voice Studio, Vocabulary, Pronunciation & Playback Controls"
        >
          <Settings2 className="w-3 h-3" />
          <span className="hidden sm:inline">Voice Studio</span>
        </button>

        <button
          type="button"
          data-testid="tts-close-btn"
          aria-label="Close Listen bar"
          onClick={handleClose}
          className="p-1 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          title="Close Voice Reader"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Line Queue & Skip/Read Picker Drawer */}
      {linesOpen && (
        <div
          ref={linesPanelRef}
          data-testid="tts-lines-drawer"
          style={
            linesPos
              ? {
                  position: 'fixed',
                  left: `${linesPos.left}px`,
                  top: `${linesPos.top}px`,
                  width: `${linesPos.width}px`,
                  maxHeight: `${linesPos.maxHeight}px`,
                }
              : { position: 'fixed', right: '16px', top: '96px', width: '372px', maxHeight: '76vh' }
          }
          className="z-[90] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs text-slate-800 dark:text-slate-100"
        >
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Line Queue &amp; Skip Control
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Tap any line to jump safely · uncheck lines to skip
              </div>
            </div>
            <button
              type="button"
              aria-label="Close line queue"
              onClick={() => setLinesOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Search + Bulk Skip Actions */}
          <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0 bg-slate-50/70 dark:bg-slate-950/40">
            <input
              type="text"
              data-testid="tts-lines-filter-input"
              value={lineFilter}
              onChange={(e) => setLineFilter(e.target.value)}
              placeholder="Search lines or jump to keyword..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
            />
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                data-testid="tts-skip-read-btn"
                disabled={readCountInScope === 0}
                onClick={handleSkipAllRead}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold hover:border-indigo-400 disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="w-3 h-3 text-indigo-500" />
                Skip Read ({readCountInScope})
              </button>
              <button
                type="button"
                data-testid="tts-skip-above-btn"
                disabled={safeIdx === 0}
                onClick={handleSkipAboveCurrent}
                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold hover:border-indigo-400 disabled:opacity-40 cursor-pointer"
              >
                Skip Above #{safeIdx + 1}
              </button>
              {skippedInScopeCount > 0 && (
                <button
                  type="button"
                  data-testid="tts-clear-skips-btn"
                  onClick={handleClearSkipsInScope}
                  className="px-2 py-1 rounded-md border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                >
                  Include All
                </button>
              )}
              {readCountInScope > 0 && (
                <button
                  type="button"
                  onClick={() => setReadIds([])}
                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  Reset Read
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Line List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredLineEntries.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-slate-400">
                No lines match "{lineFilter}"
              </div>
            ) : (
              filteredLineEntries.map(({ seg, idx }) => {
                const isSkipped = skippedSet.has(seg.id);
                const isRead = readSet.has(seg.id);
                const isActive = idx === safeIdx;
                return (
                  <div
                    key={seg.id}
                    data-testid={`tts-line-row-${idx}`}
                    className={`flex items-start gap-2 p-2 rounded-xl border transition-colors ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-50/90 dark:bg-indigo-950/50'
                        : isSkipped
                          ? 'border-slate-200/70 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-950/40 opacity-55'
                          : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <label
                      className="pt-0.5 flex items-center cursor-pointer shrink-0"
                      title={isSkipped ? 'Uncheck to skip; check to read aloud' : 'Checked: will be read aloud (click to skip)'}
                    >
                      <input
                        type="checkbox"
                        checked={!isSkipped}
                        onChange={() => handleToggleSkipSegment(seg, idx)}
                        className="accent-indigo-600 cursor-pointer"
                        aria-label={`Include line ${idx + 1} in TTS playback`}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        jumpToSegmentSafely(idx, {
                          forceUnskip: true,
                          startPlayingIfPausedOrIdle: true,
                        })
                      }
                      className="flex-1 min-w-0 text-left cursor-pointer space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                            #{idx + 1}
                          </span>
                          {seg.pageNumber && (
                            <span className="px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[9.5px] text-slate-600 dark:text-slate-300">
                              P{seg.pageNumber}
                            </span>
                          )}
                          {isActive && (
                            <span className="px-1.5 py-0.2 rounded bg-indigo-600 text-white text-[9px] font-bold uppercase">
                              {status === 'playing' ? 'Playing' : 'Selected'}
                            </span>
                          )}
                          {!isActive && isRead && !isSkipped && (
                            <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                              <Check className="w-2.5 h-2.5" /> Read
                            </span>
                          )}
                          {isSkipped && (
                            <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-800 text-slate-500 text-[9px] font-bold uppercase">
                              Skipped
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[9.5px] text-slate-400 tabular-nums shrink-0">
                          {seg.estimatedSeconds}s
                        </span>
                      </div>
                      <p
                        className={`text-[11px] leading-snug line-clamp-2 ${
                          isSkipped ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {seg.text}
                      </p>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Upgraded 5-Voice Studio Popover */}
      {settingsOpen && (
        <div
          ref={settingsPanelRef}
          data-testid="tts-settings-popover"
          style={
            settingsPos
              ? {
                  position: 'fixed',
                  left: `${settingsPos.left}px`,
                  top: `${settingsPos.top}px`,
                  width: `${settingsPos.width}px`,
                  maxHeight: `${settingsPos.maxHeight}px`,
                }
              : { position: 'fixed', right: '16px', top: '96px', width: '336px', maxHeight: '80vh' }
          }
          className="z-[90] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3.5 space-y-3 text-xs text-slate-800 dark:text-slate-100"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              5-Voice Pro Studio
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="tts-test-voice-btn"
                onClick={handleTestVoiceSample}
                className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold hover:bg-indigo-700 cursor-pointer"
              >
                Test Voice
              </button>
              <button
                type="button"
                aria-label="Close voice settings"
                onClick={() => setSettingsOpen(false)}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Curated 5-Voice Grid */}
          <div className="space-y-1.5">
            <label className="block text-[10px] font-bold uppercase text-slate-500">
              Select Voice Model
            </label>
            <div className="grid grid-cols-1 gap-1.5" data-testid="tts-voice-profile-list">
              {TTS_VOICE_PROFILES.map((prof) => {
                const selected = prof.id === voiceProfileId;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    data-testid={`tts-voice-opt-${prof.id}`}
                    onClick={() => {
                      setVoiceProfileId(prof.id);
                      if (status === 'playing') {
                        window.setTimeout(() => speakAtIndex(safeIdx, { respectSkip: false }), 25);
                      }
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-950 dark:text-indigo-100 shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400 bg-slate-50/70 dark:bg-slate-950/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[11px] flex items-center gap-1.5">
                        <span>{prof.name}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {prof.tagline}
                      </p>
                    </div>
                    <span
                      className={`text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0 ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {prof.localeBadge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Speed Presets + Fine Sliders */}
          <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold">Speed</span>
              <span className="font-mono text-[11px] font-bold text-indigo-600 tabular-nums">
                {rate.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              aria-label="Reading speed slider"
              min={0.6}
              max={2.2}
              step={0.05}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="w-full h-1.5 accent-indigo-600 cursor-pointer"
            />
            <div className="flex items-center gap-1 flex-wrap">
              {[0.8, 1, 1.25, 1.5, 2].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setRate(sp)}
                  className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold cursor-pointer ${
                    Math.abs(rate - sp) < 0.03
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold">Pitch</span>
                  <span className="font-mono text-[10px] font-bold text-indigo-600 tabular-nums">
                    {pitch.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Voice pitch slider"
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  value={pitch}
                  onChange={(e) => setPitch(Number(e.target.value))}
                  className="w-full h-1.5 accent-indigo-600 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold">Volume</span>
                  <span className="font-mono text-[10px] font-bold text-indigo-600 tabular-nums">
                    {Math.round(volume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Voice volume slider"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-full h-1.5 accent-indigo-600 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Reading Scope & Pause Cadence */}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <label className="block text-[10px] font-bold uppercase text-slate-500">
                Reading Scope
              </label>
              <div className="flex flex-col gap-1">
                {scopeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`tts-scope-opt-${opt.id}`}
                    onMouseDown={() => snapshotLiveContext()}
                    onClick={() => switchScopeSafely(opt.id)}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-bold text-left cursor-pointer ${
                      scope === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-bold uppercase text-slate-500">
                Pause Cadence
              </label>
              <div className="flex flex-col gap-1">
                {(
                  [
                    { id: 'crisp', label: 'Crisp (Fast Study)' },
                    { id: 'balanced', label: 'Balanced (Natural)' },
                    { id: 'relaxed', label: 'Relaxed (Deep Dictation)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPauseStyle(opt.id)}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-bold text-left cursor-pointer ${
                      pauseStyle === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Comprehension & Reading Filters */}
          <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] font-medium">Smart Law, Currency &amp; Formula Expansion</span>
              <input
                type="checkbox"
                checked={expandAbbreviations}
                onChange={(e) => setExpandAbbreviations(e.target.checked)}
                className="accent-indigo-600 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] font-medium">Skip Bracket Citations ([1], pp.)</span>
              <input
                type="checkbox"
                checked={skipCitations}
                onChange={(e) => setSkipCitations(e.target.checked)}
                className="accent-indigo-600 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] font-medium">Auto-Scroll &amp; Highlight Active Section</span>
              <input
                type="checkbox"
                checked={autoHighlight}
                onChange={(e) => setAutoHighlight(e.target.checked)}
                className="accent-indigo-600 cursor-pointer"
              />
            </label>
            {!isDocumentMode && (
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-[11px] font-medium">Skip Code Blocks &amp; Tables</span>
                <input
                  type="checkbox"
                  checked={skipCodeAndTables}
                  onChange={(e) => setSkipCodeAndTables(e.target.checked)}
                  className="accent-indigo-600 cursor-pointer"
                />
              </label>
            )}
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] font-medium">Brief Pause After Headings</span>
              <input
                type="checkbox"
                checked={pauseAfterHeadings}
                onChange={(e) => setPauseAfterHeadings(e.target.checked)}
                className="accent-indigo-600 cursor-pointer"
              />
            </label>
          </div>

          {/* Custom Pronunciation Dictionary */}
          <div className="space-y-1.5 pt-1.5 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-[10px] font-bold uppercase text-slate-500">
              Custom Pronunciation Dictionary
            </label>
            <div className="flex items-center gap-1">
              <input
                type="text"
                data-testid="tts-dict-from-input"
                value={dictFromDraft}
                onChange={(e) => setDictFromDraft(e.target.value)}
                placeholder="Word (e.g. ICAI)"
                className="flex-1 min-w-0 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
              />
              <span className="text-[10px] text-slate-400">→</span>
              <input
                type="text"
                data-testid="tts-dict-to-input"
                value={dictToDraft}
                onChange={(e) => setDictToDraft(e.target.value)}
                placeholder="Speak as"
                className="flex-1 min-w-0 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
              />
              <button
                type="button"
                data-testid="tts-dict-add-btn"
                onClick={handleAddDictionaryRule}
                className="p-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer shrink-0"
                title="Add custom pronunciation rule"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            {customDictionary.length > 0 && (
              <div className="max-h-24 overflow-y-auto space-y-1">
                {customDictionary.map((rule) => (
                  <div
                    key={rule.from}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800/80 text-[10.5px]"
                  >
                    <span className="truncate">
                      <strong className="font-mono">{rule.from}</strong> → {rule.to}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomDictionary((prev) => prev.filter((d) => d.from !== rule.from))
                      }
                      className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                      aria-label={`Remove rule for ${rule.from}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
