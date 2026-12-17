import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isNativeAndroid, saveOrShareFileNative } from '../../lib/androidBridge';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bell,
  Bold,
  BookMarked,
  Box,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code,
  Columns2,
  Command,
  Copy,
  CornerDownLeft,
  Download,
  ExternalLink,
  FileCode2,
  FileDown,
  FileText,
  GitBranch,
  Highlighter,
  History,
  ImagePlus,
  Indent,
  Italic,
  Layers,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Lock,
  Maximize2,
  Mic,
  Minimize2,
  Minus,
  MoreHorizontal,
  Outdent,
  Palette,
  PanelLeft,
  PenTool,
  Plus,
  PlusSquare,
  Quote,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  RotateCw,
  Search,
  Shield,
  Sigma,
  Sliders,
  Sparkles,
  Square,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  Tag,
  Trash2,
  Type,
  Underline,
  Undo2,
  Unlock,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { exportNoteToPdf } from '../../lib/pdfExport';
import { normalizeMermaidSource } from '../../lib/mermaidHelpers';
import {
  extractPlainTextFromHtml,
  extractReadablePreviewText,
  renderMathAndDiagramsInElement,
  sanitizeNoteHtml,
} from '../../lib/renderRichText';
import {
  buildNoteBacklinkReport,
  computeChecklistStats,
  convertPlainLinesToChecklistHtml,
} from '../../lib/noteWorkspaceEngine';
import {
  ANNOTATION_BOX_PRESETS,
  buildTableHtml,
  buildToggleColorStyle,
  buildUniversalAnnotationBoxHtml,
  buildUniversalAnnotationBoxStyle,
  computeClampedPopoverPosition,
  computeNoteWordStats,
  computeOutlineTopScrollOffset,
  extractNoteOutlineHeadings,
  findAndReplaceInHtml,
  htmlToMarkdown,
  NOTE_FONT_SIZE_MAX,
  NOTE_FONT_SIZE_MIN,
  normalizeNoteFontSizePx,
  resolveOutlineIndexForNode,
  resolveOutlineIndexForScroll,
  transformTextCase,
  type ClampedPopoverPosition,
  type TextCaseTransformMode,
} from '../../lib/richTextTools';
import { isThemeDark } from '../../lib/themeCatalog';
import { getContrastColor } from '../../lib/colorEngine';
import { getNoteEditorMemory, patchNoteEditorMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import { sanitizeNumericDraftPure } from '../../lib/numericInput';
import type {
  NoteAccentColor,
  NoteReviewStage,
  NoteSourceRef,
  PaperStyleId,
  StudyNote,
} from '../../types/study';
import { A4DraftingStudio } from '../a4/A4DraftingStudio';
import { ProColorPicker, RainbowColorButton, saveRecentColorGlobal } from '../common/ProColorPicker';
import { InlineSketchPad } from './InlineSketchPad';
import { MermaidDesignerModal } from './MermaidDesignerModal';
import { NotesAiAssistModal } from './NotesAiAssistModal';
import { NoteTtsControlBar } from './NoteTtsControlBar';
import {
  BLOCK_FORMAT_OPTIONS,
  NOTE_ACCENT_DOTS,
  PAPER_STYLES,
  STAGE_OPTIONS,
} from './notesEditorCatalog';

interface RichNoteEditorProps {
  note: StudyNote;
  compact?: boolean;
}

interface SlashCommandItem {
  id: string;
  category: 'Text' | 'Lists & Insert' | 'Study' | 'AI & Canvas';
  label: string;
  trigger: string;
  action: () => void;
}

type DetectedBlockType =
  | 'callout'
  | 'table'
  | 'mermaid'
  | 'toggle'
  | 'quote'
  | 'code'
  | 'media';

const LEGACY_CALLOUT_HEX: Record<string, string> = {
  emerald: '#10b981',
  rose: '#f43f5e',
  amber: '#f59e0b',
  purple: '#8b5cf6',
  indigo: '#4f46e5',
};

function isHtmlEffectivelyEmpty(html: string): boolean {
  if (!html || !html.trim()) return true;
  if (/<(img|table|hr|pre|blockquote|details|audio|svg)/i.test(html)) return false;
  if (/callout-block|data-mermaid-src/i.test(html)) return false;
  const text = html
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<\/?(p|div|span)[^>]*>/gi, '')
    .replace(/&nbsp;/gi, '')
    .trim();
  return text.length === 0;
}

function ResponsiveScrollToolRow({
  wrapped,
  containerWidth,
  testId,
  className = '',
  rowClassName = '',
  children,
}: {
  wrapped: boolean;
  containerWidth: number;
  testId?: string;
  className?: string;
  rowClassName?: string;
  children: React.ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const syncOverflow = React.useCallback(() => {
    const el = trackRef.current;
    if (!el || wrapped) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 3);
    setCanScrollRight(maxScroll > 3 && el.scrollLeft < maxScroll - 3);
  }, [wrapped]);

  useEffect(() => {
    syncOverflow();
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncOverflow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncOverflow, containerWidth]);

  const scrollByStep = (delta: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (wrapped) {
    return (
      <div
        ref={trackRef}
        data-testid={testId}
        data-toolbar-layout="wrapped"
        className={`w-full min-w-0 flex flex-wrap items-center ${className} ${rowClassName}`}
      >
        {children}
      </div>
    );
  }

  return (
    <div className={`w-full min-w-0 max-w-full flex items-center gap-1 ${className}`}>
      {canScrollLeft && (
        <button
          type="button"
          aria-label="Scroll tools left"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => scrollByStep(-180)}
          className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-400 flex items-center justify-center shrink-0 cursor-pointer shadow-xs"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      )}
      <div
        ref={trackRef}
        data-testid={testId}
        data-toolbar-layout="scroll"
        onScroll={syncOverflow}
        onWheel={(e) => {
          const el = trackRef.current;
          if (!el || el.scrollWidth <= el.clientWidth) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            el.scrollLeft += e.deltaY;
          }
        }}
        style={{
          touchAction: 'pan-x',
          WebkitOverflowScrolling: 'touch',
          overscrollBehaviorX: 'contain',
        }}
        className={`flex-1 min-w-0 flex flex-nowrap items-center overflow-x-auto scrollbar-none touch-pan-x ${rowClassName}`}
      >
        {children}
      </div>
      {canScrollRight && (
        <button
          type="button"
          aria-label="Scroll tools right"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => scrollByStep(180)}
          className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-400 flex items-center justify-center shrink-0 cursor-pointer shadow-xs"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export const RichNoteEditor = React.memo(function RichNoteEditorInner({
  note,
  compact = false,
}: RichNoteEditorProps) {
  const {
    subjects,
    topics,
    notes,
    resources,
    setSelectedNoteId,
    updateNote,
    saveNoteSnapshot,
    restoreNoteSnapshot,
    addNoteSourceRef,
    removeNoteSourceRef,
    linkNoteToNote,
    unlinkNoteFromNote,
    createLinkedNoteFromNote,
    openInCanvas,
    openCustomUrlInCanvas,
    preferences,
    updatePreferences,
    sectionFocusMode,
    setSectionFocusMode,
    setAiDrawerOpen,
    seekYoutubeTimestamp,
    showToast,
  } = useStudy();

  const isDarkTheme = isThemeDark(preferences.themeId || 'light');
  const memoryKey = `${compact ? 'canvas' : 'notes'}:${note.id}`;
  const initialEditorMem = useRef(getNoteEditorMemory(memoryKey)).current;
  const loadedMemoryKeyRef = useRef<string>(memoryKey);

  const [formatBarOpen, setFormatBarOpen] = useState(
    initialEditorMem.formatBarOpen ?? !compact
  );
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashCoords, setSlashCoords] = useState<{ top: number; left: number } | null>(null);
  const [activeTextColor, setActiveTextColor] = useState<string>('#4f46e5');
  const [activeHighlightColor, setActiveHighlightColor] = useState<string>('#fef08a');
  const [ttsBarOpen, setTtsBarOpen] = useState(Boolean(initialEditorMem.ttsBarOpen));
  const [mathLatexDraft, setMathLatexDraft] = useState('\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)');
  const [toolbarPopover, setToolbarPopover] = useState<
    | 'block'
    | 'textColor'
    | 'highlight'
    | 'tableGrid'
    | 'annotationBox'
    | 'activeCalloutColor'
    | 'activeToggleColor'
    | 'caseTransform'
    | 'mathInsert'
    | 'outline'
    | 'canvasMenu'
    | 'compactMore'
    | null
  >(null);
  const [popoverPos, setPopoverPos] = useState<ClampedPopoverPosition | null>(null);
  const popoverTriggerElRef = useRef<HTMLElement | null>(null);
  const popoverSpecRef = useRef<{ w: number; h: number }>({ w: 280, h: 360 });
  const toolbarPopoverRef = useRef<typeof toolbarPopover>(null);
  toolbarPopoverRef.current = toolbarPopover;

  const openClampedToolbarPopover = (
    kind:
      | 'block'
      | 'textColor'
      | 'highlight'
      | 'tableGrid'
      | 'annotationBox'
      | 'activeCalloutColor'
      | 'activeToggleColor'
      | 'caseTransform'
      | 'mathInsert'
      | 'outline'
      | 'canvasMenu'
      | 'compactMore',
    anchorEl: HTMLElement | null,
    dims: { w: number; h: number }
  ) => {
    if (toolbarPopover === kind) {
      setToolbarPopover(null);
      setPopoverPos(null);
      return;
    }
    popoverTriggerElRef.current = anchorEl;
    popoverSpecRef.current = dims;
    if (anchorEl && typeof window !== 'undefined') {
      setPopoverPos(
        computeClampedPopoverPosition({
          anchorRect: anchorEl.getBoundingClientRect(),
          popoverWidth: dims.w,
          popoverHeight: dims.h,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        })
      );
    }
    setToolbarPopover(kind);
  };
  const [annotationDraftTitle, setAnnotationDraftTitle] = useState<string>(ANNOTATION_BOX_PRESETS[0].label);
  const [annotationDraftColor, setAnnotationDraftColor] = useState<string>(ANNOTATION_BOX_PRESETS[0].color);
  const [activeCalloutMeta, setActiveCalloutMeta] = useState<{ title: string; color: string }>({
    title: 'Note',
    color: '#4f46e5',
  });
  const [activeToggleMeta, setActiveToggleMeta] = useState<{ title: string; color: string }>({
    title: 'Section Title',
    color: '',
  });
  const [tableHoverDims, setTableHoverDims] = useState<{ rows: number; cols: number }>({
    rows: 3,
    cols: 3,
  });
  const [activeFormatState, setActiveFormatState] = useState<{
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    inlineCode: boolean;
    sub: boolean;
    sup: boolean;
    bulletList: boolean;
    orderedList: boolean;
    checklist: boolean;
    highlighted: boolean;
    hasTextColor: boolean;
    align: 'left' | 'center' | 'right' | 'justify';
    blockTag: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'pre';
  }>({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    inlineCode: false,
    sub: false,
    sup: false,
    bulletList: false,
    orderedList: false,
    checklist: false,
    highlighted: false,
    hasTextColor: false,
    align: 'left',
    blockTag: 'p',
  });

  // Find & Replace Bar State
  const [findOpen, setFindOpen] = useState(Boolean(initialEditorMem.findOpen));
  const [findQuery, setFindQuery] = useState(initialEditorMem.findQuery || '');
  const [replaceQuery, setReplaceQuery] = useState(initialEditorMem.replaceQuery || '');
  const [findMatchCase, setFindMatchCase] = useState(Boolean(initialEditorMem.findMatchCase));
  const findInputRef = useRef<HTMLInputElement | null>(null);

  const [diagramModalOpen, setDiagramModalOpen] = useState(Boolean(initialEditorMem.diagramModalOpen));
  const [editingMermaidSource, setEditingMermaidSource] = useState<string | undefined>(
    initialEditorMem.editingMermaidSource
  );
  const [editingMermaidTarget, setEditingMermaidTarget] = useState<HTMLElement | null>(null);
  const [a4ModalOpen, setA4ModalOpen] = useState(Boolean(initialEditorMem.a4ModalOpen));
  const [shieldOpen, setShieldOpen] = useState(Boolean(initialEditorMem.shieldOpen));
  const [snapshotNameDraft, setSnapshotNameDraft] = useState('');
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [linksOpen, setLinksOpen] = useState(false);
  const [outlineDrawerOpen, setOutlineDrawerOpen] = useState(Boolean(initialEditorMem.outlineDrawerOpen));
  const isOutlineVisible = outlineDrawerOpen;
  const setOutlineVisible = (next: boolean | ((prev: boolean) => boolean)) => {
    setOutlineDrawerOpen(next);
  };
  const [activeOutlineIndex, setActiveOutlineIndex] = useState<number>(initialEditorMem.activeOutlineIndex || 0);
  const [sourcesOpen, setSourcesOpen] = useState(Boolean(initialEditorMem.sourcesOpen));
  const [sourceResourcePickId, setSourceResourcePickId] = useState('');
  const [sourceTitleDraft, setSourceTitleDraft] = useState('');
  const [sourceUrlDraft, setSourceUrlDraft] = useState('');
  const [sourcePageDraft, setSourcePageDraft] = useState('');
  const [sourceExcerptDraft, setSourceExcerptDraft] = useState('');
  const [focusWritingMode, setFocusWritingMode] = useState(Boolean(initialEditorMem.focusWritingMode));
  const [activeBlockType, setActiveBlockType] = useState<DetectedBlockType | null>(null);
  const headerBarRef = useRef<HTMLDivElement | null>(null);
  const outlineRafRef = useRef<number | null>(null);
  const outlineJumpLockUntilRef = useRef<number>(0);
  const outlineDrawerListRef = useRef<HTMLDivElement | null>(null);
  const selRafRef = useRef<number | null>(null);
  const paperScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(paperScrollRef, `editor:paper:${memoryKey}`, { restoreKey: note.id });

  // Inline Quick Sketch Pad
  const [sketchPadOpen, setSketchPadOpen] = useState(Boolean(initialEditorMem.sketchPadOpen));

  // Voice Memo Recorder
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceFallbackOpen, setVoiceFallbackOpen] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceFileInputRef = useRef<HTMLInputElement | null>(null);

  // Safe Link & Image Insert Modals
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('https://');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const shieldImportInputRef = useRef<HTMLInputElement | null>(null);

  // Notes AI Assist Review-Before-Insert Modal
  const [aiAssistOpen, setAiAssistOpen] = useState(Boolean(initialEditorMem.aiAssistOpen));
  const [aiAssistInitialAction, setAiAssistInitialAction] = useState(
    initialEditorMem.aiAssistInitialAction || 'Explain This'
  );
  const [aiAssistSourceText, setAiAssistSourceText] = useState('');
  const [aiAssistHasRange, setAiAssistHasRange] = useState(false);
  const savedAiRangeRef = useRef<Range | null>(null);

  // Synced Notes TTS state (preserved when clicking toolbar/TTS controls)
  const [ttsSelectionText, setTtsSelectionText] = useState('');
  const [ttsCursorBlockIdx, setTtsCursorBlockIdx] = useState(0);
  const [outlineDomVersion, setOutlineDomVersion] = useState(0);

  // Quick Action Bar metadata & inline annotator state for images/screenshots/audio
  const [activeMediaMeta, setActiveMediaMeta] = useState<{
    kind: 'image' | 'audio';
    widthPct: string;
    align: 'left' | 'center' | 'right';
    caption: string;
    isYtFigure: boolean;
  }>({
    kind: 'image',
    widthPct: '72%',
    align: 'left',
    caption: '',
    isYtFigure: false,
  });
  const mediaReplaceInputRef = useRef<HTMLInputElement | null>(null);
  const [imageAnnotateSrc, setImageAnnotateSrc] = useState<string | null>(null);
  const imageAnnotateCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageAnnotateDrawRef = useRef(false);
  const [imageAnnotateColor, setImageAnnotateColor] = useState('#ef4444');

  // Sync per-note opened windows when switching between notes
  useEffect(() => {
    if (loadedMemoryKeyRef.current === memoryKey) return;
    loadedMemoryKeyRef.current = memoryKey;
    const saved = getNoteEditorMemory(memoryKey);
    setFormatBarOpen(saved.formatBarOpen ?? !compact);
    setTtsBarOpen(Boolean(saved.ttsBarOpen));
    setFindOpen(Boolean(saved.findOpen));
    setFindQuery(saved.findQuery || '');
    setReplaceQuery(saved.replaceQuery || '');
    setFindMatchCase(Boolean(saved.findMatchCase));
    setDiagramModalOpen(Boolean(saved.diagramModalOpen));
    setEditingMermaidSource(saved.editingMermaidSource);
    setA4ModalOpen(Boolean(saved.a4ModalOpen));
    setShieldOpen(Boolean(saved.shieldOpen));
    setOutlineDrawerOpen(Boolean(saved.outlineDrawerOpen));
    setActiveOutlineIndex(saved.activeOutlineIndex || 0);
    setSourcesOpen(Boolean(saved.sourcesOpen));
    setFocusWritingMode(Boolean(saved.focusWritingMode));
    setSketchPadOpen(Boolean(saved.sketchPadOpen));
    setAiAssistOpen(Boolean(saved.aiAssistOpen));
    setAiAssistInitialAction(saved.aiAssistInitialAction || 'Explain This');
  }, [memoryKey, compact]);

  // Persist current note's opened windows & sub-bars
  useEffect(() => {
    if (loadedMemoryKeyRef.current !== memoryKey) return;
    patchNoteEditorMemory(memoryKey, {
      formatBarOpen,
      ttsBarOpen,
      findOpen,
      findQuery,
      replaceQuery,
      findMatchCase,
      diagramModalOpen,
      editingMermaidSource,
      a4ModalOpen,
      shieldOpen,
      outlineDrawerOpen,
      activeOutlineIndex,
      sourcesOpen,
      focusWritingMode,
      sketchPadOpen,
      aiAssistOpen,
      aiAssistInitialAction,
    });
  }, [
    memoryKey,
    formatBarOpen,
    ttsBarOpen,
    findOpen,
    findQuery,
    replaceQuery,
    findMatchCase,
    diagramModalOpen,
    editingMermaidSource,
    a4ModalOpen,
    shieldOpen,
    outlineDrawerOpen,
    activeOutlineIndex,
    sourcesOpen,
    focusWritingMode,
    sketchPadOpen,
    aiAssistOpen,
    aiAssistInitialAction,
  ]);

  // Slash trigger tracking, undo/redo stacks & split drag
  const slashTriggerRef = useRef<{ container: Node; offset: number } | null>(null);
  const noteRootRef = useRef<HTMLDivElement | null>(null);
  const [editorContainerWidth, setEditorContainerWidth] = useState<number>(() =>
    compact ? 520 : typeof window !== 'undefined' ? window.innerWidth : 900
  );
  const wrapNoteToolbars = false;

  useEffect(() => {
    const el = noteRootRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setEditorContainerWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const blockToolbarRef = useRef<HTMLDivElement | null>(null);
  const activeBlockRef = useRef<HTMLElement | null>(null);
  const lastLoadedIdRef = useRef<string | null>(null);
  const lastSyncedHtmlRef = useRef<string>('');
  const savedInsertRangeRef = useRef<Range | null>(null);
  const savedFormatRangeRef = useRef<Range | null>(null);
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const typingUndoTimerRef = useRef<number | null>(null);

  const isLocked = Boolean(note.locked);
  const activeAccent: NoteAccentColor = note.color || 'default';
  const fontSizePx = normalizeNoteFontSizePx(note.fontSize);

  const currentSubject = useMemo(
    () => subjects.find((s) => s.id === note.subjectId),
    [subjects, note.subjectId]
  );
  const currentTopic = useMemo(
    () => topics.find((t) => t.id === note.topicId),
    [topics, note.topicId]
  );

  const syncActiveFormatState = () => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
    const anchorEl = (
      sel.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? sel.anchorNode
        : sel.anchorNode?.parentElement
    ) as HTMLElement | null;
    const blockEl = anchorEl?.closest('h1, h2, h3, blockquote, pre, p, div') as HTMLElement | null;
    const rawTag = blockEl?.tagName.toLowerCase();
    const blockTag: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'pre' =
      rawTag === 'h1' ||
      rawTag === 'h2' ||
      rawTag === 'h3' ||
      rawTag === 'blockquote' ||
      rawTag === 'pre'
        ? rawTag
        : 'p';
    const codeEl = anchorEl?.closest('code');
    const inlineCode = Boolean(codeEl && !codeEl.closest('pre'));
    let bold = Boolean(anchorEl?.closest('b, strong'));
    let italic = Boolean(anchorEl?.closest('i, em'));
    let underline = Boolean(anchorEl?.closest('u'));
    let strike = Boolean(anchorEl?.closest('s, strike, del'));
    let sub = Boolean(anchorEl?.closest('sub'));
    let sup = Boolean(anchorEl?.closest('sup'));
    let bulletList = Boolean(anchorEl?.closest('ul'));
    let orderedList = Boolean(anchorEl?.closest('ol'));
    const checklistLabel = anchorEl?.closest('label');
    const checklist = Boolean(checklistLabel?.querySelector('input[type="checkbox"]'));
    const highlighted = Boolean(anchorEl?.closest('mark'));
    const coloredSpan = anchorEl?.closest('span[style]') as HTMLElement | null;
    const hasTextColor = Boolean(coloredSpan?.style?.color);
    let align: 'left' | 'center' | 'right' | 'justify' =
      blockEl?.style.textAlign === 'center'
        ? 'center'
        : blockEl?.style.textAlign === 'right'
          ? 'right'
          : blockEl?.style.textAlign === 'justify'
            ? 'justify'
            : 'left';
    try {
      bold = bold || document.queryCommandState('bold');
      italic = italic || document.queryCommandState('italic');
      underline = underline || document.queryCommandState('underline');
      strike = strike || document.queryCommandState('strikeThrough');
      sub = sub || document.queryCommandState('subscript');
      sup = sup || document.queryCommandState('superscript');
      bulletList = bulletList || document.queryCommandState('insertUnorderedList');
      orderedList = orderedList || document.queryCommandState('insertOrderedList');
      if (document.queryCommandState('justifyCenter')) align = 'center';
      else if (document.queryCommandState('justifyRight')) align = 'right';
      else if (document.queryCommandState('justifyFull')) align = 'justify';
      else if (document.queryCommandState('justifyLeft')) align = 'left';
    } catch {
      // queryCommandState may throw in edge ranges
    }
    setActiveFormatState((prev) => {
      if (
        prev.bold === bold &&
        prev.italic === italic &&
        prev.underline === underline &&
        prev.strike === strike &&
        prev.inlineCode === inlineCode &&
        prev.sub === sub &&
        prev.sup === sup &&
        prev.bulletList === bulletList &&
        prev.orderedList === orderedList &&
        prev.checklist === checklist &&
        prev.highlighted === highlighted &&
        prev.hasTextColor === hasTextColor &&
        prev.align === align &&
        prev.blockTag === blockTag
      ) {
        return prev;
      }
      return {
        bold,
        italic,
        underline,
        strike,
        inlineCode,
        sub,
        sup,
        bulletList,
        orderedList,
        checklist,
        highlighted,
        hasTextColor,
        align,
        blockTag,
      };
    });
  };

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const prevId = lastLoadedIdRef.current;
    const noteChanged = prevId !== note.id;
    const editingBlockToolbar = Boolean(
      blockToolbarRef.current?.contains(document.activeElement) ||
        toolbarPopoverRef.current === 'activeCalloutColor' ||
        toolbarPopoverRef.current === 'activeToggleColor'
    );
    const externalHtmlChanged =
      document.activeElement !== el &&
      !el.contains(document.activeElement) &&
      !editingBlockToolbar &&
      note.contentHtml !== lastSyncedHtmlRef.current;
    if (noteChanged && inputCommitTimerRef.current !== null && prevId && !isLocked) {
      window.clearTimeout(inputCommitTimerRef.current);
      inputCommitTimerRef.current = null;
      const pendingHtml = sanitizeNoteHtml(serializeCleanEditorHtml(el));
      if (pendingHtml !== lastSyncedHtmlRef.current) {
        updateNote(prevId, { contentHtml: pendingHtml });
      }
    }
    if (noteChanged || externalHtmlChanged) {
      const sanitized = sanitizeNoteHtml(note.contentHtml);
      const initial = isHtmlEffectivelyEmpty(sanitized) ? '' : sanitized;
      el.innerHTML = initial;
      lastLoadedIdRef.current = note.id;
      lastSyncedHtmlRef.current = note.contentHtml;
      setOutlineDomVersion((v) => v + 1);
      activeBlockRef.current = null;
      setActiveBlockType(null);
      if (noteChanged) {
        undoStackRef.current = [initial];
        redoStackRef.current = [];
      }
      renderMathAndDiagramsInElement(el, isDarkTheme);
      // Ensure a writable line always exists beneath trailing screenshots, images, or non-text blocks
      const lastChild = el.lastElementChild as HTMLElement | null;
      if (
        lastChild &&
        !isLocked &&
        (lastChild.matches('.callout-block, table, details, blockquote, pre, [data-mermaid-src], hr, figure, img') ||
          Boolean(lastChild.querySelector('img, audio') && !(lastChild.textContent || '').trim()))
      ) {
        const trailingP = document.createElement('p');
        trailingP.setAttribute('data-after-block', 'true');
        trailingP.innerHTML = '<br>';
        lastChild.after(trailingP);
      }
    }
  }, [note.id, note.contentHtml, isDarkTheme, isLocked, updateNote]);

  useEffect(() => {
    const handleSelectionChange = () => {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
      savedFormatRangeRef.current = sel.getRangeAt(0).cloneRange();
      const rawTxt = sel.toString().trim();
      if (rawTxt) {
        setTtsSelectionText(rawTxt);
      } else if (sel.isCollapsed) {
        setTtsSelectionText('');
      }
      const anchorEl = (
        sel.anchorNode?.nodeType === Node.ELEMENT_NODE
          ? sel.anchorNode
          : sel.anchorNode?.parentElement
      ) as HTMLElement | null;
      const blk = anchorEl?.closest('h1,h2,h3,h4,p,li,blockquote,pre,table,summary,.callout-block');
      if (blk) {
        const allBlocks = Array.from(
          el.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,table,summary,.callout-block')
        ).filter((node) => Boolean((node.textContent || '').trim()));
        const foundIdx = allBlocks.indexOf(blk);
        if (foundIdx >= 0) setTtsCursorBlockIdx(foundIdx);
      }
      if (selRafRef.current !== null) return;
      selRafRef.current = window.requestAnimationFrame(() => {
        selRafRef.current = null;
        syncActiveFormatState();
      });
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      if (selRafRef.current !== null) {
        window.cancelAnimationFrame(selRafRef.current);
        selRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!toolbarPopover) return;
    let posRaf: number | null = null;
    const syncPos = (e?: Event) => {
      if (e && e.type === 'scroll') {
        const scrollTarget = e.target as Element | null;
        if (scrollTarget?.closest?.('[data-floating-popover="true"]')) {
          return;
        }
      }
      if (posRaf !== null) return;
      posRaf = window.requestAnimationFrame(() => {
        posRaf = null;
        const el = popoverTriggerElRef.current;
        if (!el || !el.isConnected || typeof window === 'undefined') return;
        const nextPos = computeClampedPopoverPosition({
          anchorRect: el.getBoundingClientRect(),
          popoverWidth: popoverSpecRef.current.w,
          popoverHeight: popoverSpecRef.current.h,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        });
        setPopoverPos((prev) =>
          prev &&
          prev.left === nextPos.left &&
          prev.top === nextPos.top &&
          prev.width === nextPos.width &&
          prev.maxHeight === nextPos.maxHeight &&
          prev.placement === nextPos.placement
            ? prev
            : nextPos
        );
      });
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inToolbar = toolbarRef.current?.contains(target);
      const inBlockToolbar = blockToolbarRef.current?.contains(target);
      const inHeaderBar = headerBarRef.current?.contains(target);
      const inFloatingPopover = Boolean(
        (target as Element | null)?.closest?.('[data-floating-popover="true"]')
      );
      if (!inToolbar && !inBlockToolbar && !inHeaderBar && !inFloatingPopover) {
        setToolbarPopover(null);
        setPopoverPos(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolbarPopover(null);
        setPopoverPos(null);
      }
    };
    syncPos();
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', syncPos);
    window.addEventListener('scroll', syncPos, true);
    return () => {
      if (posRaf !== null) window.cancelAnimationFrame(posRaf);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', syncPos);
      window.removeEventListener('scroll', syncPos, true);
    };
  }, [toolbarPopover]);

  useEffect(() => {
    if (compact) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandsOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        const activeEl = document.activeElement;
        if (editorRef.current?.contains(activeEl) || activeEl === document.body) {
          e.preventDefault();
          setFormatBarOpen(true);
          setFindOpen(true);
          window.setTimeout(() => findInputRef.current?.focus(), 20);
        }
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [compact]);

  const inputCommitTimerRef = useRef<number | null>(null);
  const latestNoteContextRef = useRef({ noteId: note.id, isLocked, updateNote });
  latestNoteContextRef.current = { noteId: note.id, isLocked, updateNote };

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
      if (typingUndoTimerRef.current) window.clearTimeout(typingUndoTimerRef.current);
      if (inputCommitTimerRef.current !== null) {
        window.clearTimeout(inputCommitTimerRef.current);
        inputCommitTimerRef.current = null;
        const el = editorRef.current;
        const { noteId, isLocked: lockedNow, updateNote: saveNote } = latestNoteContextRef.current;
        if (el && !lockedNow) {
          const sanitized = sanitizeNoteHtml(serializeCleanEditorHtml(el));
          if (sanitized !== lastSyncedHtmlRef.current) {
            saveNote(noteId, { contentHtml: sanitized });
          }
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const serializeCleanEditorHtml = (el: HTMLElement): string => {
    const rawHtml = el.innerHTML;
    if (isHtmlEffectivelyEmpty(rawHtml)) return '';
    if (!el.querySelector('.tts-speaking-block, .active-media-target, .mermaid, [data-mermaid-src], [data-katex-latex]')) {
      return rawHtml;
    }
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.tts-speaking-block').forEach((n) => n.classList.remove('tts-speaking-block'));
    clone.querySelectorAll('.active-media-target').forEach((n) => n.classList.remove('active-media-target'));
    clone.querySelectorAll<HTMLElement>('[data-katex-latex]').forEach((k) => {
      const latex = k.getAttribute('data-katex-latex') || '';
      const display = k.getAttribute('data-katex-display') === 'true';
      const token = document.createTextNode(display ? `$$${latex}$$` : `$${latex}$`);
      const parentSpan = k.parentElement;
      if (
        parentSpan &&
        parentSpan.tagName === 'SPAN' &&
        parentSpan.childNodes.length === 1 &&
        !parentSpan.getAttribute('style')
      ) {
        parentSpan.replaceWith(token);
      } else {
        k.replaceWith(token);
      }
    });
    clone.querySelectorAll<HTMLElement>('.mermaid, [data-mermaid-src]').forEach((m) => {
      const src = m.getAttribute('data-mermaid-src') || m.textContent || '';
      m.removeAttribute('data-rendered');
      m.removeAttribute('data-mermaid-error');
      m.textContent = src;
    });
    return clone.innerHTML;
  };

  const pushUndoSnapshot = (rawHtml?: string) => {
    const el = editorRef.current;
    const snap = rawHtml ?? (el ? serializeCleanEditorHtml(el) : '');
    const stack = undoStackRef.current;
    if (stack.length === 0 || stack[stack.length - 1] !== snap) {
      stack.push(snap);
      if (stack.length > 60) stack.shift();
      redoStackRef.current = [];
    }
  };

  const applyRestoredHtml = (html: string) => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeNoteHtml(html);
    const next = isHtmlEffectivelyEmpty(sanitized) ? '' : sanitized;
    el.innerHTML = next;
    lastSyncedHtmlRef.current = next;
    updateNote(note.id, { contentHtml: next });
    renderMathAndDiagramsInElement(el, isDarkTheme);
    el.focus();
    const sel = window.getSelection();
    if (sel) {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
      savedFormatRangeRef.current = r.cloneRange();
    }
    syncActiveFormatState();
  };

  const execUndo = () => {
    if (isLocked) {
      showToast('Note is protected — unlock to edit', 'info');
      return;
    }
    const stack = undoStackRef.current;
    const el = editorRef.current;
    if (!el) return;
    const current = serializeCleanEditorHtml(el);
    if (stack.length > 0 && stack[stack.length - 1] === current) {
      stack.pop();
    }
    if (stack.length > 0) {
      const prev = stack.pop() as string;
      redoStackRef.current.push(current);
      if (stack.length === 0 || stack[stack.length - 1] !== prev) {
        stack.push(prev);
      }
      applyRestoredHtml(prev);
    } else {
      restoreSavedFormatRange();
      document.execCommand('undo');
      commitEditorHtml();
    }
  };

  const execRedo = () => {
    if (isLocked) {
      showToast('Note is protected — unlock to edit', 'info');
      return;
    }
    const redoStack = redoStackRef.current;
    if (redoStack.length > 0) {
      const next = redoStack.pop() as string;
      undoStackRef.current.push(next);
      applyRestoredHtml(next);
    } else {
      restoreSavedFormatRange();
      document.execCommand('redo');
      commitEditorHtml();
    }
  };

  const commitEditorHtml = () => {
    if (inputCommitTimerRef.current !== null) {
      window.clearTimeout(inputCommitTimerRef.current);
      inputCommitTimerRef.current = null;
    }
    const el = editorRef.current;
    if (!el || isLocked) return;
    const sanitized = sanitizeNoteHtml(serializeCleanEditorHtml(el));
    lastSyncedHtmlRef.current = sanitized;
    setOutlineDomVersion((v) => v + 1);
    updateNote(note.id, { contentHtml: sanitized });
  };

  const scheduleCommitEditorHtml = () => {
    if (isLocked) return;
    if (inputCommitTimerRef.current !== null) {
      window.clearTimeout(inputCommitTimerRef.current);
    }
    inputCommitTimerRef.current = window.setTimeout(() => {
      inputCommitTimerRef.current = null;
      const el = editorRef.current;
      const { noteId, isLocked: lockedNow, updateNote: saveNote } = latestNoteContextRef.current;
      if (!el || lockedNow) return;
      const sanitized = sanitizeNoteHtml(serializeCleanEditorHtml(el));
      if (sanitized !== lastSyncedHtmlRef.current) {
        lastSyncedHtmlRef.current = sanitized;
        saveNote(noteId, { contentHtml: sanitized });
      }
    }, 420);
  };

  const handleEditorBlur = () => {
    if (inputCommitTimerRef.current !== null) {
      window.clearTimeout(inputCommitTimerRef.current);
      inputCommitTimerRef.current = null;
    }
    const el = editorRef.current;
    if (!el || isLocked) return;
    if (isHtmlEffectivelyEmpty(el.innerHTML)) {
      el.innerHTML = '';
      lastSyncedHtmlRef.current = '';
      updateNote(note.id, { contentHtml: '' });
    } else {
      commitEditorHtml();
    }
  };

  const captureCurrentRange = (): Range | null => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      return sel.getRangeAt(0).cloneRange();
    }
    return null;
  };

  const stripActiveSlashTrigger = () => {
    const trigger = slashTriggerRef.current;
    slashTriggerRef.current = null;
    if (!trigger) return;
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || !el.contains(trigger.container)) return;
    try {
      const range = document.createRange();
      const maxLen = trigger.container.textContent?.length ?? 0;
      const start = Math.min(trigger.offset, maxLen);
      const end =
        sel.rangeCount > 0 && sel.anchorNode === trigger.container
          ? Math.max(start, Math.min(sel.anchorOffset, maxLen))
          : Math.min(start + 1 + slashQuery.length, maxLen);
      range.setStart(trigger.container, start);
      range.setEnd(trigger.container, end);
      range.deleteContents();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {
      // ignore range mismatch
    }
  };

  const placeCaretInsideParagraph = (
    p: HTMLElement,
    atEnd = false,
    options?: { preventScroll?: boolean }
  ) => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel) return;
    if (options?.preventScroll) {
      el.focus({ preventScroll: true });
    } else {
      el.focus();
    }
    if (!p.firstChild) {
      p.innerHTML = '<br>';
    }
    const range = document.createRange();
    if (atEnd && p.lastChild) {
      if (p.lastChild.nodeType === Node.TEXT_NODE) {
        range.setStart(p.lastChild, p.lastChild.textContent?.length || 0);
      } else {
        range.setStartAfter(p.lastChild);
      }
    } else {
      range.setStart(p, 0);
    }
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    if (!options?.preventScroll) {
      try {
        p.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch {
        // ignore
      }
    }
  };

  const ensureLineAfterBlock = (blk: HTMLElement) => {
    const el = editorRef.current;
    if (!el || isLocked) return;
    const targetBlk = resolveMediaActionTarget(blk);
    const next = targetBlk.nextElementSibling as HTMLElement | null;
    if (next && (next.tagName === 'P' || next.tagName === 'DIV') && !next.matches('.callout-block, [data-mermaid-src]')) {
      placeCaretInsideParagraph(next);
      return;
    }
    const p = document.createElement('p');
    p.setAttribute('data-after-block', 'true');
    p.innerHTML = '<br>';
    targetBlk.after(p);
    commitEditorHtml();
    placeCaretInsideParagraph(p);
  };

  const restoreSavedFormatRange = () => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel) return;
    el.focus();
    const saved = savedFormatRangeRef.current;
    if (
      saved &&
      el.contains(saved.startContainer) &&
      el.contains(saved.endContainer) &&
      (!sel.rangeCount || !el.contains(sel.anchorNode))
    ) {
      try {
        sel.removeAllRanges();
        sel.addRange(saved);
      } catch {
        // ignore detached node range
      }
    }
  };

  const ensureValidEditorRange = (): Range | null => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel) return null;
    restoreSavedFormatRange();
    if (sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      return sel.getRangeAt(0);
    }
    // Guarantee at least one block container when editor is empty
    let targetBlock = el.lastElementChild as HTMLElement | null;
    if (!targetBlock) {
      targetBlock = document.createElement('p');
      targetBlock.innerHTML = '<br>';
      el.appendChild(targetBlock);
    }
    const r = document.createRange();
    r.selectNodeContents(targetBlock);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
    savedFormatRangeRef.current = r.cloneRange();
    return r;
  };

  const execFormat = (cmd: string, value?: string) => {
    if (isLocked) {
      showToast('Note is protected — unlock to edit', 'info');
      return;
    }
    if (cmd === 'undo') {
      execUndo();
      return;
    }
    if (cmd === 'redo') {
      execRedo();
      return;
    }
    const el = editorRef.current;
    const sel = window.getSelection();
    const range = ensureValidEditorRange();
    if (!el || !sel || !range) return;

    pushUndoSnapshot();

    if (cmd === 'formatBlock' && value) {
      const cleanTag = value.replace(/[<>]/g, '').toLowerCase();
      document.execCommand('formatBlock', false, `<${cleanTag}>`);
      // Fallback: if selection sits in a bare text node directly under editorRef, wrap in requested tag
      if (sel.rangeCount > 0 && sel.anchorNode && el.contains(sel.anchorNode)) {
        const anchorEl = (
          sel.anchorNode.nodeType === Node.ELEMENT_NODE
            ? sel.anchorNode
            : sel.anchorNode.parentElement
        ) as HTMLElement | null;
        if (!anchorEl?.closest(cleanTag) && (anchorEl === el || !anchorEl?.closest('p,h1,h2,h3,blockquote,pre,li'))) {
          const blk = document.createElement(cleanTag);
          if (sel.anchorNode.nodeType === Node.TEXT_NODE && sel.anchorNode.parentElement === el) {
            const textNode = sel.anchorNode;
            textNode.parentNode?.insertBefore(blk, textNode);
            blk.appendChild(textNode);
          } else {
            blk.innerHTML = '<br>';
            el.appendChild(blk);
          }
          const nr = document.createRange();
          nr.selectNodeContents(blk);
          nr.collapse(false);
          sel.removeAllRanges();
          sel.addRange(nr);
        }
      }
    } else {
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand(cmd, false, value);
    }

    savedFormatRangeRef.current = captureCurrentRange();
    syncActiveFormatState();

    // Ensure instant visual feedback on toolbar icons for toggle commands on empty ranges
    const toggleKeyMap: Record<
      string,
      'bold' | 'italic' | 'underline' | 'strike' | 'sub' | 'sup' | 'bulletList' | 'orderedList'
    > = {
      bold: 'bold',
      italic: 'italic',
      underline: 'underline',
      strikeThrough: 'strike',
      subscript: 'sub',
      superscript: 'sup',
      insertUnorderedList: 'bulletList',
      insertOrderedList: 'orderedList',
    };
    const key = toggleKeyMap[cmd];
    if (key) {
      setActiveFormatState((prev) => {
        try {
          const cmdState = document.queryCommandState(cmd);
          return cmdState !== prev[key] ? { ...prev, [key]: cmdState } : prev;
        } catch {
          return { ...prev, [key]: !prev[key] };
        }
      });
    } else if (cmd === 'justifyLeft') {
      setActiveFormatState((prev) => ({ ...prev, align: 'left' }));
    } else if (cmd === 'justifyCenter') {
      setActiveFormatState((prev) => ({ ...prev, align: 'center' }));
    } else if (cmd === 'justifyRight') {
      setActiveFormatState((prev) => ({ ...prev, align: 'right' }));
    } else if (cmd === 'justifyFull') {
      setActiveFormatState((prev) => ({ ...prev, align: 'justify' }));
    }

    commitEditorHtml();
    pushUndoSnapshot();
  };

  const toggleBlockFormatTag = (tag: 'h1' | 'h2' | 'h3' | 'blockquote' | 'pre') => {
    const nextTag = activeFormatState.blockTag === tag ? 'p' : tag;
    execFormat('formatBlock', `<${nextTag}>`);
    setActiveFormatState((prev) => ({ ...prev, blockTag: nextTag }));
  };

  const handleTransformSelectionCase = (mode: TextCaseTransformMode) => {
    if (isLocked) {
      showToast('Unlock note to transform text case', 'info');
      return;
    }
    const el = editorRef.current;
    const sel = window.getSelection();
    restoreSavedFormatRange();
    if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      showToast('Select text inside the note first', 'info');
      return;
    }
    const raw = sel.toString();
    if (!raw.trim()) {
      showToast('Highlight text to change letter case', 'info');
      return;
    }
    pushUndoSnapshot();
    const transformed = transformTextCase(raw, mode);
    document.execCommand('insertText', false, transformed);
    savedFormatRangeRef.current = captureCurrentRange();
    commitEditorHtml();
    pushUndoSnapshot();
    setToolbarPopover(null);
  };

  const handleInsertMathEquation = (displayMode: boolean) => {
    const clean = mathLatexDraft.trim();
    if (!clean) return;
    const wrapped = displayMode
      ? `<p data-math-block="true">$$${clean}$$</p><p data-after-block="true"><br></p>`
      : `$${clean}$ `;
    setToolbarPopover(null);
    insertHtmlBlock(wrapped, savedFormatRangeRef.current, { isBlock: displayMode });
  };

  const getLiveOutlineTargets = (editorEl: HTMLElement): HTMLElement[] =>
    Array.from(
      editorEl.querySelectorAll<HTMLElement>('h1, h2, h3, h4, .callout-block')
    ).filter((node) => {
      if (node.classList.contains('callout-block')) {
        // Ignore nested callouts inside another callout-block to stay 1:1 with extractNoteOutlineHeadings
        if (node.parentElement?.closest('.callout-block')) return false;
        return node.hasAttribute('data-callout-title');
      }
      // Ignore headings nested inside a callout-block to stay 1:1 with extractNoteOutlineHeadings
      if (node.closest('.callout-block')) return false;
      return Boolean((node.textContent || '').trim());
    });

  const handleJumpToOutlineItem = (itemIdx: number) => {
    const el = editorRef.current;
    const scroller = paperScrollRef.current;
    if (!el) return;
    const targets = getLiveOutlineTargets(el);
    const target = targets[itemIdx];
    if (target) {
      setActiveOutlineIndex(itemIdx);
      outlineJumpLockUntilRef.current = Date.now() + 750;
      if (scroller) {
        const targetRect = target.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        const nextTop = computeOutlineTopScrollOffset(
          targetRect.top,
          scrollerRect.top,
          scroller.scrollTop,
          16
        );
        scroller.scrollTo({ top: nextTop, behavior: 'smooth' });
      } else {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      placeCaretInsideParagraph(target, false, { preventScroll: true });
      detectActiveBlock(target);
    }
    setToolbarPopover(null);
  };

  const wrapSelectionWithInlineTag = (tagName: 'span' | 'mark' | 'code', styles: Record<string, string>) => {
    const el = editorRef.current;
    const sel = window.getSelection();
    const range = ensureValidEditorRange();
    if (!el || !sel || !range) return;

    pushUndoSnapshot();

    const createStyledEl = () => {
      const node = document.createElement(tagName);
      Object.entries(styles).forEach(([k, v]) => {
        node.style.setProperty(k, v);
      });
      return node;
    };

    if (!range.collapsed) {
      // Check if selection is already completely inside a matching wrapper with identical text
      const common = range.commonAncestorContainer;
      const parentMatch = (
        common.nodeType === Node.ELEMENT_NODE ? (common as HTMLElement) : common.parentElement
      )?.closest(tagName) as HTMLElement | null;
      if (
        parentMatch &&
        el.contains(parentMatch) &&
        (parentMatch.textContent || '') === range.toString()
      ) {
        Object.entries(styles).forEach(([k, v]) => {
          parentMatch.style.setProperty(k, v);
        });
        const r = document.createRange();
        r.selectNodeContents(parentMatch);
        sel.removeAllRanges();
        sel.addRange(r);
        savedFormatRangeRef.current = r.cloneRange();
        commitEditorHtml();
        pushUndoSnapshot();
        return;
      }

      const wrapper = createStyledEl();
      const contents = range.extractContents();
      // Remove nested conflicting same-tag spans/marks inside extracted fragment
      if (tagName === 'mark') {
        contents.querySelectorAll('mark').forEach((m) => m.replaceWith(...Array.from(m.childNodes)));
      }
      wrapper.appendChild(contents);
      range.insertNode(wrapper);
      const newRange = document.createRange();
      newRange.selectNodeContents(wrapper);
      sel.removeAllRanges();
      sel.addRange(newRange);
      savedFormatRangeRef.current = newRange.cloneRange();
    } else {
      const anchorEl = (
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? range.startContainer
          : range.startContainer.parentElement
      ) as HTMLElement | null;
      const existing = anchorEl?.closest(tagName) as HTMLElement | null;
      if (existing && el.contains(existing) && tagName !== 'code') {
        Object.entries(styles).forEach(([k, v]) => {
          existing.style.setProperty(k, v);
        });
      } else {
        const wrapper = createStyledEl();
        const zwsp = document.createTextNode('\u200B');
        wrapper.appendChild(zwsp);
        range.insertNode(wrapper);
        const nr = document.createRange();
        nr.setStart(zwsp, 1);
        nr.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nr);
        savedFormatRangeRef.current = nr.cloneRange();
      }
    }

    syncActiveFormatState();
    commitEditorHtml();
    pushUndoSnapshot();
  };

  const toggleInlineCode = () => {
    if (isLocked) {
      showToast('Note is protected — unlock to edit', 'info');
      return;
    }
    const el = editorRef.current;
    const sel = window.getSelection();
    const range = ensureValidEditorRange();
    if (!el || !sel || !range) return;

    pushUndoSnapshot();
    const anchorEl = (
      sel.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? sel.anchorNode
        : sel.anchorNode?.parentElement
    ) as HTMLElement | null;
    const existingCode = anchorEl?.closest('code');
    if (existingCode && !existingCode.closest('pre') && el.contains(existingCode)) {
      const parent = existingCode.parentNode;
      if (parent) {
        const textNode = document.createTextNode((existingCode.textContent || '').replace(/\u200B/g, ''));
        parent.replaceChild(textNode, existingCode);
        const r = document.createRange();
        r.selectNodeContents(textNode);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      }
    } else {
      wrapSelectionWithInlineTag('code', {});
      return;
    }
    savedFormatRangeRef.current = captureCurrentRange();
    syncActiveFormatState();
    commitEditorHtml();
    pushUndoSnapshot();
  };

  const clearFormattingCleanly = () => {
    if (isLocked) {
      showToast('Note is protected — unlock to edit', 'info');
      return;
    }
    const el = editorRef.current;
    const sel = window.getSelection();
    const range = ensureValidEditorRange();
    if (!el || !sel || !range) return;
    pushUndoSnapshot();
    document.execCommand('removeFormat', false);
    const anchorEl = (
      sel.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? sel.anchorNode
        : sel.anchorNode?.parentElement
    ) as HTMLElement | null;
    const inlineWrapper = anchorEl?.closest(
      'code:not(pre code), mark, font, span[style], b, strong, i, em, u, s, strike, del, sub, sup'
    );
    if (inlineWrapper && el.contains(inlineWrapper)) {
      const text = (inlineWrapper.textContent || '').replace(/\u200B/g, '');
      const frag = document.createTextNode(text);
      inlineWrapper.replaceWith(frag);
      const r = document.createRange();
      r.selectNodeContents(frag);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    savedFormatRangeRef.current = captureCurrentRange();
    syncActiveFormatState();
    commitEditorHtml();
    pushUndoSnapshot();
    showToast('Cleared inline formatting', 'info');
  };

  const handleApplyTextColor = (cssColor: string) => {
    if (isLocked) {
      showToast('Note is protected — unlock to edit', 'info');
      return;
    }
    if (!cssColor) {
      setActiveTextColor('');
      setToolbarPopover(null);
      clearFormattingCleanly();
      return;
    }
    setActiveTextColor(cssColor);
    wrapSelectionWithInlineTag('span', { color: cssColor });
  };

  const handleApplyHighlight = (cssColor: string | null) => {
    if (isLocked) {
      showToast('Note is protected — unlock to edit', 'info');
      return;
    }
    if (!cssColor) {
      setToolbarPopover(null);
      const el = editorRef.current;
      const sel = window.getSelection();
      const range = ensureValidEditorRange();
      if (el && sel && range) {
        pushUndoSnapshot();
        const anchorEl = (
          sel.anchorNode?.nodeType === Node.ELEMENT_NODE
            ? sel.anchorNode
            : sel.anchorNode?.parentElement
        ) as HTMLElement | null;
        const markEl = anchorEl?.closest('mark');
        if (markEl && el.contains(markEl)) {
          const textNode = document.createTextNode((markEl.textContent || '').replace(/\u200B/g, ''));
          markEl.replaceWith(textNode);
        } else {
          document.execCommand('hiliteColor', false, 'transparent');
        }
        commitEditorHtml();
        pushUndoSnapshot();
      }
      return;
    }
    setActiveHighlightColor(cssColor);
    wrapSelectionWithInlineTag('mark', { 'background-color': cssColor, color: 'inherit' });
  };

  const handleInsertTimestamp = () => {
    if (isLocked) {
      showToast('Unlock note to insert timestamp', 'info');
      return;
    }
    restoreSavedFormatRange();
    const now = new Date();
    const stamp = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateLabel = now.toLocaleDateString([], { month: 'short', day: 'numeric' });
    insertHtmlBlock(
      `<strong data-study-stamp="true">[${dateLabel} · ${stamp}]</strong> `,
      savedFormatRangeRef.current,
      { isBlock: false }
    );
  };

  const handleCopyMarkdown = async () => {
    const liveHtml = editorRef.current?.innerHTML || note.contentHtml || '';
    const mdBody = htmlToMarkdown(liveHtml);
    const mdFull = note.title.trim() ? `# ${note.title.trim()}\n\n${mdBody}` : mdBody;
    try {
      await navigator.clipboard.writeText(mdFull);
      showToast('Copied note as Markdown', 'success');
    } catch {
      showToast('Clipboard permission blocked in this frame', 'info');
    }
  };

  const findMatchCount = useMemo(() => {
    if (!findOpen || !findQuery) return 0;
    const liveHtml = editorRef.current?.innerHTML || note.contentHtml || '';
    return findAndReplaceInHtml(liveHtml, findQuery, replaceQuery, {
      matchCase: findMatchCase,
      replaceAll: false,
    }).matchCount;
  }, [findOpen, findQuery, replaceQuery, findMatchCase, note.contentHtml]);

  const handleFindReplaceStep = (replaceAll: boolean) => {
    if (isLocked) {
      showToast('Unlock note to replace text', 'info');
      return;
    }
    if (!findQuery) {
      showToast('Enter text to find first', 'info');
      return;
    }
    const el = editorRef.current;
    const sourceHtml = el ? serializeCleanEditorHtml(el) : note.contentHtml;
    const res = findAndReplaceInHtml(sourceHtml, findQuery, replaceQuery, {
      matchCase: findMatchCase,
      replaceAll,
    });
    if (res.replacedCount === 0) {
      showToast('No matching text found', 'info');
      return;
    }
    const sanitized = sanitizeNoteHtml(res.nextHtml);
    if (el) {
      el.innerHTML = sanitized;
      renderMathAndDiagramsInElement(el, isDarkTheme);
    }
    lastSyncedHtmlRef.current = sanitized;
    updateNote(note.id, { contentHtml: sanitized });
    showToast(
      `Replaced ${res.replacedCount} occurrence${res.replacedCount === 1 ? '' : 's'}`,
      'success'
    );
  };

  /**
   * Inserts structured block or inline HTML cleanly, always guarantees an accessible
   * trailing `<p data-after-block="true"><br></p>` for block insertions, and moves
   * the user's cursor cleanly onto that next line so typing never gets trapped inside
   * or stuck behind a box (Diagram, Formula, Trap, High-Yield, Cite Doc, Table, Toggle).
   */
  const insertHtmlBlock = (
    html: string,
    customRange?: Range | null,
    options?: { isBlock?: boolean; focusInsideCallout?: boolean }
  ) => {
    if (isLocked) {
      showToast('Note is protected — unlock to insert blocks', 'info');
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    pushUndoSnapshot();

    const looksLikeBlock =
      options?.isBlock ??
      /<(div|table|details|pre|blockquote|hr)\b/i.test(html.trim());

    const sel = window.getSelection();
    let targetRange: Range | null = null;
    if (customRange && el.contains(customRange.startContainer)) {
      targetRange = customRange;
    } else if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      targetRange = sel.getRangeAt(0);
    } else {
      targetRange = document.createRange();
      targetRange.selectNodeContents(el);
      targetRange.collapse(false);
    }

    // If inserting a top-level study block while cursor sits inside another box/table/callout,
    // break out to just after that enclosing block instead of nesting inside it!
    if (looksLikeBlock && targetRange) {
      const startEl =
        targetRange.startContainer.nodeType === Node.ELEMENT_NODE
          ? (targetRange.startContainer as HTMLElement)
          : targetRange.startContainer.parentElement;
      const enclosingBlock = startEl?.closest(
        '.callout-block, table, details, blockquote, pre, [data-mermaid-src]'
      ) as HTMLElement | null;
      if (enclosingBlock && el.contains(enclosingBlock)) {
        const jumpRange = document.createRange();
        jumpRange.setStartAfter(enclosingBlock);
        jumpRange.collapse(true);
        targetRange = jumpRange;
      }
    }

    const cleanedInput = html.replace(/<p>\s*<\/p>\s*$/i, '').trim();

    if (looksLikeBlock) {
      const temp = document.createElement('div');
      temp.innerHTML = `${cleanedInput}<p data-after-block="true"><br></p>`;
      const insertedCallout = temp.querySelector('.callout-block') as HTMLElement | null;
      const insertedAfterP = temp.querySelector('p[data-after-block="true"]') as HTMLElement | null;

      const frag = document.createDocumentFragment();
      while (temp.firstChild) {
        frag.appendChild(temp.firstChild);
      }

      if (targetRange && el.contains(targetRange.startContainer)) {
        if (!targetRange.collapsed) targetRange.deleteContents();
        const startNode = targetRange.startContainer;
        const startEl = (
          startNode.nodeType === Node.ELEMENT_NODE ? startNode : startNode.parentElement
        ) as HTMLElement | null;

        // Find direct child of editor surface containing cursor
        let topChild: HTMLElement | null = startEl;
        while (topChild && topChild.parentElement !== el) {
          topChild = topChild.parentElement;
        }

        if (topChild && topChild.parentElement === el) {
          const isTopEmpty =
            !topChild.textContent?.trim() &&
            topChild.querySelectorAll('img, table, svg, audio, .callout-block').length === 0;
          if (isTopEmpty) {
            topChild.replaceWith(frag);
          } else if (targetRange.startOffset === 0 && startNode === topChild.firstChild) {
            topChild.before(frag);
          } else {
            topChild.after(frag);
          }
        } else {
          targetRange.insertNode(frag);
        }
      } else {
        el.appendChild(frag);
      }

      setSlashOpen(false);
      setSlashQuery('');
      setSlashCoords(null);
      slashTriggerRef.current = null;
      commitEditorHtml();
      pushUndoSnapshot();
      renderMathAndDiagramsInElement(el, isDarkTheme);

      if (options?.focusInsideCallout && insertedCallout && el.contains(insertedCallout)) {
        const bodyP = insertedCallout.querySelector('.callout-body p, .callout-body') as HTMLElement | null;
        activeBlockRef.current = insertedCallout;
        setActiveBlockType('callout');
        setActiveCalloutMeta({
          title: insertedCallout.getAttribute('data-callout-title') || 'Note',
          color: insertedCallout.getAttribute('data-callout-color') || '#4f46e5',
        });
        if (bodyP) {
          placeCaretInsideParagraph(bodyP);
          savedFormatRangeRef.current = captureCurrentRange();
          syncActiveFormatState();
        }
      } else if (insertedAfterP && el.contains(insertedAfterP)) {
        placeCaretInsideParagraph(insertedAfterP);
        savedFormatRangeRef.current = captureCurrentRange();
      }
      return;
    }

    if (sel && targetRange) {
      sel.removeAllRanges();
      sel.addRange(targetRange);
    }
    document.execCommand('insertHTML', false, html);

    setSlashOpen(false);
    setSlashQuery('');
    setSlashCoords(null);
    slashTriggerRef.current = null;
    commitEditorHtml();
    pushUndoSnapshot();
    renderMathAndDiagramsInElement(el, isDarkTheme);
  };

  const embedA4DataUrls = (urls: string[]) => {
    if (isLocked) {
      showToast('Note is protected — unlock before embedding A4 sheets', 'info');
      return;
    }
    const html = urls
      .map(
        (url, idx) =>
          `<p><img data-a4-embed="true" src="${url}" alt="A4 Sheet Snapshot ${idx + 1}" /></p>`
      )
      .join('');
    insertHtmlBlock(`${html}<p data-after-block="true"><br></p>`, undefined, { isBlock: false });
  };

  const detectActiveBlock = (target: EventTarget | null) => {
    const node = target as HTMLElement | null;
    const editorEl = editorRef.current;
    if (!node || !editorEl?.contains(node)) return;

    editorEl.querySelectorAll('.active-media-target').forEach((el) => {
      el.classList.remove('active-media-target');
    });

    const audioEl = node.closest('audio[data-voice-memo]') as HTMLElement | null;
    const figureEl = node.closest('figure') as HTMLElement | null;
    const imgEl = (
      node.tagName === 'IMG' ? node : node.closest('img') || figureEl?.querySelector('img')
    ) as HTMLImageElement | null;

    const callout = node.closest('.callout-block') as HTMLElement | null;
    const table = node.closest('table') as HTMLElement | null;
    const mermaidEl = node.closest('[data-mermaid-src], .mermaid, .mermaid-wrap') as HTMLElement | null;
    const toggleEl = node.closest('details') as HTMLElement | null;
    const quoteEl = node.closest('blockquote') as HTMLElement | null;
    const codeEl = node.closest('pre') as HTMLElement | null;

    if (imgEl && !mermaidEl) {
      const targetMedia = figureEl || imgEl;
      activeBlockRef.current = targetMedia;
      targetMedia.classList.add('active-media-target');
      setActiveBlockType('media');
      const figcaptionEl = figureEl?.querySelector('figcaption') as HTMLElement | null;
      const isYtFigure = Boolean(figcaptionEl?.hasAttribute('data-yt-seek') || figcaptionEl?.hasAttribute('data-yt-sec'));
      const widthPct = imgEl.style.width || figureEl?.style.width || '72%';
      const alignRaw =
        targetMedia.style.marginLeft === 'auto' && targetMedia.style.marginRight === 'auto'
          ? 'center'
          : targetMedia.style.marginLeft === 'auto'
            ? 'right'
            : 'left';
      setActiveMediaMeta({
        kind: 'image',
        widthPct,
        align: alignRaw,
        caption: isYtFigure ? imgEl.getAttribute('alt') || '' : figcaptionEl?.textContent || imgEl.getAttribute('alt') || '',
        isYtFigure,
      });
    } else if (audioEl) {
      activeBlockRef.current = audioEl;
      setActiveBlockType('media');
      setActiveMediaMeta({
        kind: 'audio',
        widthPct: audioEl.style.width || '100%',
        align: 'left',
        caption: '',
        isYtFigure: false,
      });
    } else if (mermaidEl) {
      activeBlockRef.current = mermaidEl;
      setActiveBlockType('mermaid');
    } else if (table) {
      activeBlockRef.current = table;
      setActiveBlockType('table');
    } else if (callout) {
      activeBlockRef.current = callout;
      setActiveBlockType('callout');
      const headerEl = callout.querySelector('.callout-header') as HTMLElement | null;
      const legacyStrong = callout.querySelector('strong') as HTMLElement | null;
      const accent = callout.getAttribute('data-block-accent') || 'indigo';
      const title =
        callout.getAttribute('data-callout-title') ||
        headerEl?.textContent?.trim() ||
        legacyStrong?.textContent?.replace(/:$/, '').trim() ||
        'Note';
      const color =
        callout.getAttribute('data-callout-color') ||
        LEGACY_CALLOUT_HEX[accent] ||
        '#4f46e5';
      setActiveCalloutMeta({ title, color });
    } else if (toggleEl) {
      activeBlockRef.current = toggleEl;
      setActiveBlockType('toggle');
      const sumEl = toggleEl.querySelector('summary');
      const toggleTitle = sumEl?.textContent?.trim() || 'Section Title';
      const toggleColor = toggleEl.getAttribute('data-toggle-color') || '';
      setActiveToggleMeta({ title: toggleTitle, color: toggleColor });
    } else if (quoteEl) {
      activeBlockRef.current = quoteEl;
      setActiveBlockType('quote');
    } else if (codeEl) {
      activeBlockRef.current = codeEl;
      setActiveBlockType('code');
    } else {
      activeBlockRef.current = null;
      setActiveBlockType(null);
    }
  };

  const handleUpdateUniversalCallout = (
    patch: { title?: string; color?: string },
    options?: { commitMode?: 'immediate' | 'schedule' }
  ) => {
    const blk = activeBlockRef.current;
    if (!blk || !blk.isConnected || isLocked) return;
    const nextTitle = patch.title !== undefined ? patch.title : activeCalloutMeta.title;
    const nextColor = patch.color !== undefined ? patch.color : activeCalloutMeta.color;
    setActiveCalloutMeta({ title: nextTitle, color: nextColor });

    blk.classList.remove('callout-formula', 'callout-trap', 'callout-highyield', 'callout-cite');
    blk.removeAttribute('data-block-accent');
    const cleanTitle = nextTitle.trim() || 'Note';
    blk.setAttribute('data-callout-title', cleanTitle);
    const { safeColor, boxStyle, headerStyle } = buildUniversalAnnotationBoxStyle(nextColor);
    blk.setAttribute('data-callout-color', safeColor);
    blk.setAttribute('style', boxStyle);

    const headerEl = blk.querySelector('.callout-header') as HTMLElement | null;
    if (headerEl) {
      headerEl.textContent = cleanTitle;
      headerEl.setAttribute('style', headerStyle);
    } else {
      const strong = blk.querySelector('strong') as HTMLElement | null;
      if (strong) {
        strong.textContent = `${cleanTitle}:`;
        strong.setAttribute('style', headerStyle);
      }
    }
    if (options?.commitMode === 'schedule') {
      scheduleCommitEditorHtml();
    } else {
      commitEditorHtml();
    }
  };

  const handleUpdateToggleBlock = (
    patch: { title?: string; color?: string },
    options?: { commitMode?: 'immediate' | 'schedule' }
  ) => {
    const det = activeBlockRef.current as HTMLDetailsElement | null;
    if (!det || !det.isConnected || det.tagName !== 'DETAILS' || isLocked) return;
    const nextTitle = patch.title !== undefined ? patch.title : activeToggleMeta.title;
    const nextColor = patch.color !== undefined ? patch.color : activeToggleMeta.color;
    setActiveToggleMeta({ title: nextTitle, color: nextColor });

    let sumEl = det.querySelector('summary') as HTMLElement | null;
    if (patch.title !== undefined) {
      const cleanTitle = nextTitle.trim() || 'Section Title';
      if (!sumEl) {
        sumEl = document.createElement('summary');
        det.insertBefore(sumEl, det.firstChild);
      }
      sumEl.textContent = cleanTitle;
    }

    if (patch.color !== undefined) {
      const { safeColor, detailsStyle, summaryStyle } = buildToggleColorStyle(nextColor);
      if (!safeColor) {
        det.removeAttribute('data-toggle-color');
        det.removeAttribute('style');
        sumEl?.removeAttribute('style');
      } else {
        det.setAttribute('data-toggle-color', safeColor);
        det.setAttribute('style', detailsStyle);
        sumEl?.setAttribute('style', summaryStyle);
      }
    }

    if (options?.commitMode === 'schedule') {
      scheduleCommitEditorHtml();
    } else {
      commitEditorHtml();
    }
  };

  const handleTableEdit = (
    op:
      | 'rowAbove'
      | 'rowBelow'
      | 'colLeft'
      | 'colRight'
      | 'delRow'
      | 'delCol'
      | 'toggleStriped'
      | 'toggleHeader'
  ) => {
    const table = activeBlockRef.current as HTMLTableElement | null;
    if (!table || table.tagName !== 'TABLE' || isLocked) return;

    if (op === 'toggleStriped') {
      const next = table.getAttribute('data-striped') === 'true' ? 'false' : 'true';
      table.setAttribute('data-striped', next);
      commitEditorHtml();
      return;
    }
    if (op === 'toggleHeader') {
      const next = table.getAttribute('data-no-header') === 'true' ? 'false' : 'true';
      table.setAttribute('data-no-header', next);
      commitEditorHtml();
      return;
    }

    const sel = window.getSelection();
    const cell = (sel?.anchorNode as HTMLElement | null)?.parentElement?.closest('td,th') as HTMLTableCellElement | null;
    const row = cell?.parentElement as HTMLTableRowElement | null;
    const rowIdx = row ? Array.from(table.rows).indexOf(row) : table.rows.length - 1;
    const colIdx = cell && row ? Array.from(row.cells).indexOf(cell) : 0;
    const colCount = table.rows[0]?.cells.length || 2;

    if (op === 'rowAbove' || op === 'rowBelow') {
      const insertAt = op === 'rowAbove' ? Math.max(1, rowIdx) : rowIdx + 1;
      const newRow = table.insertRow(Math.min(table.rows.length, insertAt));
      for (let i = 0; i < colCount; i += 1) {
        const td = newRow.insertCell(i);
        td.textContent = 'Cell';
      }
    } else if (op === 'colLeft' || op === 'colRight') {
      const targetCol = op === 'colLeft' ? colIdx : colIdx + 1;
      Array.from(table.rows).forEach((r, idx) => {
        const el = idx === 0 && r.parentElement?.tagName === 'THEAD' ? document.createElement('th') : document.createElement('td');
        el.textContent = idx === 0 ? 'Column' : 'Value';
        r.insertBefore(el, r.cells[targetCol] || null);
      });
    } else if (op === 'delRow' && table.rows.length > 1) {
      table.deleteRow(rowIdx);
    } else if (op === 'delCol' && colCount > 1) {
      Array.from(table.rows).forEach((r) => {
        if (r.cells[colIdx]) r.deleteCell(colIdx);
      });
    }
    commitEditorHtml();
  };

  const handleOpenMermaidEditorForBlock = (blk?: HTMLElement | null) => {
    const target = blk || activeBlockRef.current;
    if (!target || isLocked) return;
    const src = target.getAttribute('data-mermaid-src') || target.textContent || '';
    setEditingMermaidTarget(target);
    setEditingMermaidSource(src);
    setDiagramModalOpen(true);
  };

  const handleFlipMermaidDirection = () => {
    const blk = activeBlockRef.current;
    if (!blk || isLocked) return;
    const src = blk.getAttribute('data-mermaid-src') || blk.textContent || '';
    const nextSrc = src.includes('flowchart LR')
      ? src.replace('flowchart LR', 'flowchart TD')
      : src.includes('flowchart TD')
        ? src.replace('flowchart TD', 'flowchart LR')
        : src;
    const normalized = normalizeMermaidSource(nextSrc);
    blk.setAttribute('data-mermaid-src', normalized);
    blk.removeAttribute('data-rendered');
    blk.textContent = normalized;
    commitEditorHtml();
    renderMathAndDiagramsInElement(editorRef.current, isDarkTheme);
  };

  const resolveMediaActionTarget = (blk: HTMLElement): HTMLElement => {
    if (blk.tagName === 'IMG') {
      const fig = blk.closest('figure') as HTMLElement | null;
      if (fig) return fig;
      if (blk.parentElement?.tagName === 'P' && !(blk.parentElement.textContent || '').trim()) {
        return blk.parentElement;
      }
    }
    return blk;
  };

  const getActiveImageEl = (): HTMLImageElement | null => {
    const blk = activeBlockRef.current;
    if (!blk || !blk.isConnected) return null;
    if (blk.tagName === 'IMG') return blk as HTMLImageElement;
    return blk.querySelector('img') as HTMLImageElement | null;
  };

  const handleResizeActiveMedia = (widthPct: string) => {
    const blk = activeBlockRef.current;
    if (!blk || !blk.isConnected || isLocked) return;
    pushUndoSnapshot();
    if (blk.tagName === 'FIGURE') {
      blk.classList.remove('max-w-md');
      blk.style.width = widthPct;
      blk.style.maxWidth = '100%';
      const innerImg = blk.querySelector('img') as HTMLImageElement | null;
      if (innerImg) {
        innerImg.classList.remove('max-w-md');
        innerImg.style.width = '100%';
        innerImg.style.maxWidth = '100%';
      }
    } else {
      blk.style.width = widthPct;
      blk.style.maxWidth = '100%';
    }
    setActiveMediaMeta((prev) => ({ ...prev, widthPct }));
    commitEditorHtml();
    pushUndoSnapshot();
  };

  const handleAlignActiveMedia = (align: 'left' | 'center' | 'right') => {
    const blk = activeBlockRef.current;
    if (!blk || !blk.isConnected || isLocked) return;
    pushUndoSnapshot();
    const target = blk.tagName === 'IMG' && blk.parentElement?.tagName === 'P' ? blk.parentElement : blk;
    if (blk.tagName === 'IMG') {
      blk.style.display = 'block';
    }
    const styledEl = blk.tagName === 'FIGURE' ? blk : blk;
    if (align === 'center') {
      styledEl.style.marginLeft = 'auto';
      styledEl.style.marginRight = 'auto';
      if (target !== styledEl) target.style.textAlign = 'center';
    } else if (align === 'right') {
      styledEl.style.marginLeft = 'auto';
      styledEl.style.marginRight = '0';
      if (target !== styledEl) target.style.textAlign = 'right';
    } else {
      styledEl.style.marginLeft = '0';
      styledEl.style.marginRight = 'auto';
      if (target !== styledEl) target.style.textAlign = 'left';
    }
    setActiveMediaMeta((prev) => ({ ...prev, align }));
    commitEditorHtml();
    pushUndoSnapshot();
  };

  const handleUpdateActiveMediaCaption = (captionText: string) => {
    const imgEl = getActiveImageEl();
    const blk = activeBlockRef.current;
    if (!imgEl || !blk || isLocked) return;
    setActiveMediaMeta((prev) => ({ ...prev, caption: captionText }));
    imgEl.setAttribute('alt', captionText);
    if (blk.tagName === 'FIGURE') {
      const cap = blk.querySelector('figcaption');
      const isYt = Boolean(cap?.hasAttribute('data-yt-seek') || cap?.hasAttribute('data-yt-sec'));
      if (cap && !isYt) {
        cap.textContent = captionText;
      }
    }
    scheduleCommitEditorHtml();
  };

  const handleRotateActiveImage90 = () => {
    const imgEl = getActiveImageEl();
    if (!imgEl || isLocked) return;
    const applyRotationFromLoadedImage = (loaded: HTMLImageElement) => {
      const w = loaded.naturalWidth || loaded.width || 400;
      const h = loaded.naturalHeight || loaded.height || 300;
      const canvas = document.createElement('canvas');
      canvas.width = h;
      canvas.height = w;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.translate(h / 2, w / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(loaded, -w / 2, -h / 2);
      pushUndoSnapshot();
      imgEl.src = canvas.toDataURL('image/png');
      commitEditorHtml();
      pushUndoSnapshot();
      showToast('Rotated image 90° clockwise', 'success');
    };
    const tempImg = new Image();
    tempImg.crossOrigin = 'anonymous';
    tempImg.onload = () => applyRotationFromLoadedImage(tempImg);
    tempImg.onerror = () => {
      if (imgEl.complete && imgEl.naturalWidth > 0) {
        try {
          applyRotationFromLoadedImage(imgEl);
        } catch {
          showToast('External image host blocks pixel rotation; download & re-upload to edit', 'info');
        }
      }
    };
    tempImg.src = imgEl.src;
  };

  const handleReplaceActiveImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const imgEl = getActiveImageEl();
    if (!file || !imgEl || isLocked) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      pushUndoSnapshot();
      imgEl.src = dataUrl;
      imgEl.setAttribute('alt', file.name);
      setActiveMediaMeta((prev) => ({ ...prev, caption: file.name }));
      commitEditorHtml();
      pushUndoSnapshot();
      showToast(`Replaced image with "${file.name}"`, 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadActiveImage = () => {
    const imgEl = getActiveImageEl();
    if (!imgEl || !imgEl.src) return;
    const filename = `${(activeMediaMeta.caption || 'note-image').replace(/[^a-z0-9-_]+/gi, '_')}.png`;
    if (isNativeAndroid() && imgEl.src.startsWith('data:')) {
      const commaIdx = imgEl.src.indexOf(',');
      const b64 = commaIdx >= 0 ? imgEl.src.slice(commaIdx + 1) : '';
      if (b64) {
        void saveOrShareFileNative({
          filename,
          content: b64,
          mimeType: 'image/png',
          isBase64: true,
          dialogTitle: 'Save Note Image',
        });
        return;
      }
    }
    const a = document.createElement('a');
    a.href = imgEl.src;
    a.download = filename;
    a.click();
  };

  const handleBlockAction = (op: 'up' | 'down' | 'duplicate' | 'delete' | 'lineAbove' | 'lineBelow') => {
    const blk = activeBlockRef.current;
    if (!blk || !blk.parentElement || isLocked) return;
    const targetEl = resolveMediaActionTarget(blk);
    pushUndoSnapshot();
    if (op === 'up' && targetEl.previousElementSibling) {
      targetEl.parentElement?.insertBefore(targetEl, targetEl.previousElementSibling);
      commitEditorHtml();
    } else if (op === 'down' && targetEl.nextElementSibling) {
      targetEl.parentElement?.insertBefore(targetEl.nextElementSibling, targetEl);
      commitEditorHtml();
    } else if (op === 'lineAbove') {
      const p = document.createElement('p');
      p.setAttribute('data-after-block', 'true');
      p.innerHTML = '<br>';
      targetEl.before(p);
      commitEditorHtml();
      placeCaretInsideParagraph(p);
    } else if (op === 'lineBelow') {
      ensureLineAfterBlock(targetEl);
    } else if (op === 'duplicate') {
      const clone = targetEl.cloneNode(true) as HTMLElement;
      clone.classList.remove('active-media-target');
      clone.querySelectorAll('.active-media-target').forEach((n) => n.classList.remove('active-media-target'));
      targetEl.after(clone);
      commitEditorHtml();
      renderMathAndDiagramsInElement(editorRef.current, isDarkTheme);
    } else if (op === 'delete') {
      const sibling = (targetEl.nextElementSibling || targetEl.previousElementSibling) as HTMLElement | null;
      targetEl.remove();
      activeBlockRef.current = null;
      setActiveBlockType(null);
      if (editorRef.current && isHtmlEffectivelyEmpty(editorRef.current.innerHTML)) {
        editorRef.current.innerHTML = '';
      }
      commitEditorHtml();
      if (sibling) {
        detectActiveBlock(sibling);
      }
    }
    pushUndoSnapshot();
  };

  useEffect(() => {
    if (activeBlockType !== 'media' || isLocked) return;
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        const mediaTarget = activeBlockRef.current ? resolveMediaActionTarget(activeBlockRef.current) : null;
        if (mediaTarget && editorRef.current?.contains(mediaTarget)) {
          e.preventDefault();
          ensureLineAfterBlock(mediaTarget);
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (activeBlockRef.current && editorRef.current?.contains(activeBlockRef.current)) {
          e.preventDefault();
          handleBlockAction('delete');
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [activeBlockType, isLocked]);

  const getCursorTopBlock = (): HTMLElement | null => {
    const el = editorRef.current;
    if (!el) return null;
    const sel = window.getSelection();
    let node: Node | null = sel && sel.rangeCount > 0 && el.contains(sel.anchorNode) ? sel.anchorNode : null;
    if (!node && savedFormatRangeRef.current && el.contains(savedFormatRangeRef.current.startContainer)) {
      node = savedFormatRangeRef.current.startContainer;
    }
    let cur = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement) as HTMLElement | null;
    while (cur && cur.parentElement !== el) {
      cur = cur.parentElement;
    }
    return cur && cur.parentElement === el ? cur : null;
  };

  const handleCursorBlockAction = (
    op: 'up' | 'down' | 'duplicate' | 'delete' | 'lineAbove' | 'lineBelow' | 'toP' | 'toH1' | 'toH2' | 'toH3' | 'toQuote'
  ) => {
    if (isLocked) {
      showToast('Unlock note to edit blocks', 'info');
      return;
    }
    const el = editorRef.current;
    const targetEl = activeBlockRef.current || getCursorTopBlock();
    if (!el || !targetEl || !targetEl.parentElement) {
      showToast('Place cursor inside a note block first', 'info');
      return;
    }
    pushUndoSnapshot();
    if (op === 'up' && targetEl.previousElementSibling) {
      targetEl.parentElement.insertBefore(targetEl, targetEl.previousElementSibling);
      commitEditorHtml();
    } else if (op === 'down' && targetEl.nextElementSibling) {
      targetEl.parentElement.insertBefore(targetEl.nextElementSibling, targetEl);
      commitEditorHtml();
    } else if (op === 'lineAbove') {
      const p = document.createElement('p');
      p.setAttribute('data-after-block', 'true');
      p.innerHTML = '<br>';
      targetEl.before(p);
      commitEditorHtml();
      placeCaretInsideParagraph(p);
    } else if (op === 'lineBelow') {
      ensureLineAfterBlock(targetEl);
    } else if (op === 'duplicate') {
      const clone = targetEl.cloneNode(true) as HTMLElement;
      targetEl.after(clone);
      commitEditorHtml();
      renderMathAndDiagramsInElement(el, isDarkTheme);
    } else if (op === 'delete') {
      targetEl.remove();
      activeBlockRef.current = null;
      setActiveBlockType(null);
      if (isHtmlEffectivelyEmpty(el.innerHTML)) el.innerHTML = '';
      commitEditorHtml();
    } else {
      const nextTagMap: Record<'toP' | 'toH1' | 'toH2' | 'toH3' | 'toQuote', string> = {
        toP: 'p',
        toH1: 'h1',
        toH2: 'h2',
        toH3: 'h3',
        toQuote: 'blockquote',
      };
      const tag = nextTagMap[op as 'toP' | 'toH1' | 'toH2' | 'toH3' | 'toQuote'];
      const replacement = document.createElement(tag);
      replacement.innerHTML = targetEl.innerHTML || '<br>';
      targetEl.replaceWith(replacement);
      placeCaretInsideParagraph(replacement);
      syncActiveFormatState();
      commitEditorHtml();
    }
    pushUndoSnapshot();
  };

  const handleConvertLinesToChecklist = () => {
    if (isLocked) {
      showToast('Unlock note to edit checklists', 'info');
      return;
    }
    restoreSavedFormatRange();
    const sel = window.getSelection();
    const selectedText = sel?.toString() || '';
    if (selectedText.trim()) {
      const html = convertPlainLinesToChecklistHtml(selectedText);
      insertHtmlBlock(html, savedFormatRangeRef.current, { isBlock: false });
      showToast('Converted selected lines into interactive checklist', 'success');
    } else {
      insertHtmlBlock(
        '<ul class="checklist"><li><input type="checkbox" /> Action item</li></ul>',
        savedFormatRangeRef.current,
        { isBlock: false }
      );
    }
  };

  const openAiAssistModal = (presetAction = 'Explain This') => {
    if (isLocked) {
      showToast('Unlock note before running AI Assist', 'info');
      return;
    }
    const sel = window.getSelection();
    const selText = sel?.toString().trim() || '';
    const hasValidRange = Boolean(
      selText && sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)
    );
    savedAiRangeRef.current = hasValidRange && sel ? sel.getRangeAt(0).cloneRange() : null;
    setAiAssistHasRange(hasValidRange);
    setAiAssistSourceText(selText || note.plainText.slice(0, 1800));
    setAiAssistInitialAction(presetAction);
    setAiAssistOpen(true);
  };

  const handleApplyAiResult = (cleanHtml: string, mode: 'replace' | 'insertBelow') => {
    const el = editorRef.current;
    const savedRange = savedAiRangeRef.current;
    if (mode === 'replace' && savedRange && el && el.contains(savedRange.startContainer)) {
      savedRange.deleteContents();
      insertHtmlBlock(cleanHtml, savedRange, { isBlock: false });
      showToast('Replaced selection with AI output', 'success');
    } else if (savedRange && el && el.contains(savedRange.startContainer)) {
      savedRange.collapse(false);
      insertHtmlBlock(`<div class="callout-block">${cleanHtml}</div>`, savedRange, { isBlock: true });
      showToast('Inserted AI output below selection', 'success');
    } else {
      insertHtmlBlock(`<div class="callout-block">${cleanHtml}</div>`, undefined, { isBlock: true });
      showToast('Inserted AI output into note', 'success');
    }
    setAiAssistOpen(false);
  };

  // Voice Memo Recorder
  const stopVoiceRecording = () => {
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
  };

  const toggleVoiceRecording = async () => {
    if (isLocked) {
      showToast('Unlock note to record a voice memo', 'info');
      return;
    }
    if (isRecordingVoice) {
      stopVoiceRecording();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceFallbackOpen(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      voiceChunksRef.current = [];
      let recordedSecs = 0;
      setVoiceSeconds(0);
      setIsRecordingVoice(true);

      voiceTimerRef.current = window.setInterval(() => {
        recordedSecs += 1;
        setVoiceSeconds(recordedSecs);
      }, 1000);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(voiceChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (dataUrl) {
            const mins = String(Math.floor(recordedSecs / 60)).padStart(2, '0');
            const secs = String(recordedSecs % 60).padStart(2, '0');
            insertHtmlBlock(
              `<div class="callout-block" data-block-accent="indigo"><strong>Voice Memo (${mins}:${secs}):</strong><br/><audio controls data-voice-memo="true" src="${dataUrl}"></audio></div>`
            );
            showToast('Voice memo embedded in note', 'success');
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
    } catch {
      setIsRecordingVoice(false);
      setVoiceFallbackOpen(true);
    }
  };

  const handleAttachAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (dataUrl) {
        insertHtmlBlock(
          `<div class="callout-block" data-block-accent="indigo"><strong>Audio Memo (${file.name}):</strong><br/><audio controls data-voice-memo="true" src="${dataUrl}"></audio></div>`
        );
        setVoiceFallbackOpen(false);
        showToast(`Attached audio "${file.name}"`, 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  // Safe Link & Image Insert Helpers
  const openSafeLinkModal = () => {
    if (isLocked) {
      showToast('Unlock note to insert links', 'info');
      return;
    }
    savedInsertRangeRef.current = captureCurrentRange();
    const selectedText = window.getSelection()?.toString().trim() || '';
    setLinkTextInput(selectedText);
    setLinkUrlInput('https://');
    setLinkModalOpen(true);
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    const url = linkUrlInput.trim();
    if (!url || url === 'https://') {
      showToast('Enter a valid URL', 'error');
      return;
    }
    const label = (linkTextInput.trim() || url).replace(/[<>]/g, '');
    const safeHref = url.replace(/"/g, '&quot;');
    insertHtmlBlock(
      `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a> `,
      savedInsertRangeRef.current,
      { isBlock: false }
    );
    setLinkModalOpen(false);
  };

  const openSafeImageModal = () => {
    if (isLocked) {
      showToast('Unlock note to insert images', 'info');
      return;
    }
    savedInsertRangeRef.current = captureCurrentRange();
    setImageUrlInput('');
    setImageModalOpen(true);
  };

  const handleInsertImageUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const url = imageUrlInput.trim();
    if (!url) return;
    insertHtmlBlock(
      `<p><img data-a4-embed="true" src="${url.replace(/"/g, '&quot;')}" alt="Study Diagram" /></p><p data-after-block="true"><br></p>`,
      savedInsertRangeRef.current,
      { isBlock: false }
    );
    setImageModalOpen(false);
  };

  const handleUploadImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (dataUrl) {
        insertHtmlBlock(
          `<p><img data-a4-embed="true" src="${dataUrl}" alt="${file.name.replace(/"/g, '&quot;')}" /></p><p data-after-block="true"><br></p>`,
          savedInsertRangeRef.current,
          { isBlock: false }
        );
        setImageModalOpen(false);
        showToast(`Inserted image "${file.name}"`, 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const cyclePaperStyle = () => {
    const idx = PAPER_STYLES.findIndex((p) => p.id === note.paperStyle);
    const next = PAPER_STYLES[(idx + 1) % PAPER_STYLES.length];
    updateNote(note.id, { paperStyle: next.id });
  };

  const toggleNoteLock = () => {
    const next = !isLocked;
    updateNote(note.id, { locked: next });
    showToast(next ? 'Note locked (read-only protection enabled)' : 'Note unlocked for editing', 'info');
  };

  const handleExportPdf = () => {
    const subLabel = currentSubject ? `${currentSubject.code} — ${currentSubject.name}` : 'General Study Note';
    const topLabel = currentTopic?.chapter;
    const ok = exportNoteToPdf({
      note,
      subjectLabel: subLabel,
      topicLabel: topLabel,
      liveDomHtml: editorRef.current?.innerHTML,
    });
    if (!ok) {
      window.print();
    }
  };

  const exportSingleNoteJson = () => {
    const payload = JSON.stringify(note);
    const filename = `${(note.title || 'study-note').replace(/[^a-z0-9-_]+/gi, '_')}.json`;
    if (isNativeAndroid()) {
      void saveOrShareFileNative({
        filename,
        content: payload,
        mimeType: 'application/json',
        dialogTitle: 'Save Note Backup JSON',
      }).then(() => {
        showToast('Exported note JSON backup', 'success');
      });
      return;
    }
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported note JSON backup', 'success');
  };

  const handleImportJsonIntoCurrentNote = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isLocked) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const contentHtml =
        typeof parsed.contentHtml === 'string'
          ? parsed.contentHtml
          : typeof parsed.content === 'string'
            ? parsed.content
            : '';
      if (!contentHtml) {
        showToast('JSON has no note content to import', 'error');
        return;
      }
      saveNoteSnapshot(note.id, 'Pre-JSON Import Backup');
      const clean = sanitizeNoteHtml(contentHtml);
      updateNote(note.id, {
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : note.title,
        contentHtml: clean,
      });
      if (editorRef.current) {
        editorRef.current.innerHTML = clean;
        renderMathAndDiagramsInElement(editorRef.current, isDarkTheme);
      }
      setShieldOpen(false);
      showToast('Imported note content (previous state backed up in Shield)', 'success');
    } catch {
      showToast('Invalid JSON file', 'error');
    }
  };

  const otherNotes = useMemo(
    () => notes.filter((n) => !n.trashed && n.id !== note.id),
    [notes, note.id]
  );

  const backlinkReport = useMemo(() => buildNoteBacklinkReport(note, notes), [note, notes]);

  const linkedNotesList = useMemo(() => {
    return backlinkReport.outgoingIds
      .map((id) => notes.find((n) => n.id === id && !n.trashed))
      .filter((n): n is StudyNote => Boolean(n));
  }, [backlinkReport.outgoingIds, notes]);

  const checklistStats = useMemo(
    () => computeChecklistStats(note.contentHtml),
    [note.contentHtml]
  );

  const outlineHeadings = useMemo(() => {
    const liveHtml =
      editorRef.current && lastLoadedIdRef.current === note.id
        ? editorRef.current.innerHTML
        : note.contentHtml || '';
    return extractNoteOutlineHeadings(liveHtml || note.contentHtml || '');
    // outlineDomVersion keeps outline strictly 1:1 with live contentEditable DOM while typing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.contentHtml, note.id, outlineDomVersion]);

  const noteSources = note.sources || [];

  const syncOutlineToCursor = (explicitNode?: Node | null) => {
    if (outlineHeadings.length === 0) return;
    const editorEl = editorRef.current;
    if (!editorEl) return;
    const targets = getLiveOutlineTargets(editorEl);
    if (targets.length === 0) return;
    let node: Node | null = explicitNode || null;
    if (!node) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
        node = sel.anchorNode;
      }
    }
    if (!node || !editorEl.contains(node)) return;
    const resolved = resolveOutlineIndexForNode(targets, node);
    if (resolved >= 0) {
      setActiveOutlineIndex((prev) => (prev === resolved ? prev : resolved));
    }
  };

  const syncOutlineScrollHighlight = () => {
    if (!isOutlineVisible || outlineHeadings.length === 0) return;
    if (Date.now() < outlineJumpLockUntilRef.current) return;
    if (outlineRafRef.current !== null) return;
    outlineRafRef.current = window.requestAnimationFrame(() => {
      outlineRafRef.current = null;
      if (Date.now() < outlineJumpLockUntilRef.current) return;
      const scroller = paperScrollRef.current;
      const editorEl = editorRef.current;
      if (!scroller || !editorEl) return;
      const targets = getLiveOutlineTargets(editorEl);
      if (targets.length === 0) return;
      const scrollerTop = scroller.getBoundingClientRect().top;
      const relativeTops = targets.map((node) => node.getBoundingClientRect().top - scrollerTop);
      const bestIdx = resolveOutlineIndexForScroll(relativeTops, 48);
      setActiveOutlineIndex((prev) => (prev === bestIdx ? prev : bestIdx));
    });
  };

  // Keep active outline item visible inside the Outline drawer list when navigating long documents
  useEffect(() => {
    if (!isOutlineVisible || !outlineDrawerListRef.current) return;
    const activeBtn = outlineDrawerListRef.current.querySelector<HTMLElement>(
      `[data-outline-idx="${activeOutlineIndex}"]`
    );
    if (activeBtn) {
      try {
        activeBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch {
        // ignore scroll errors
      }
    }
  }, [activeOutlineIndex, isOutlineVisible]);

  const toggleLinkNote = (targetId: string) => {
    const cur = note.linkedNoteIds || [];
    if (cur.includes(targetId)) {
      unlinkNoteFromNote(note.id, targetId);
    } else {
      linkNoteToNote(note.id, targetId);
    }
  };

  const handleAttachSource = (insertBlock: boolean) => {
    const pickedRes = sourceResourcePickId
      ? resources.find((r) => r.id === sourceResourcePickId)
      : undefined;
    const title = sourceTitleDraft.trim() || pickedRes?.title || '';
    if (!title && !sourceUrlDraft.trim()) {
      showToast('Select a library resource or enter a source title/URL', 'error');
      return;
    }
    const pageNum = sourcePageDraft.trim() ? Number(sourcePageDraft.trim()) : undefined;
    const kind: NoteSourceRef['kind'] = pickedRes
      ? pickedRes.kind === 'youtube'
        ? 'youtube'
        : 'resource'
      : sourceUrlDraft.trim()
        ? 'url'
        : 'manual';
    addNoteSourceRef(note.id, {
      kind,
      title: title || sourceUrlDraft.trim(),
      entityId: pickedRes?.id,
      url: sourceUrlDraft.trim() || pickedRes?.url || undefined,
      pageOrSec: Number.isFinite(pageNum) ? pageNum : undefined,
      excerpt: sourceExcerptDraft.trim() || undefined,
      insertCitationBlock: insertBlock,
    });
    setSourceResourcePickId('');
    setSourceTitleDraft('');
    setSourceUrlDraft('');
    setSourcePageDraft('');
    setSourceExcerptDraft('');
  };

  const handleOpenSourceInCanvas = (src: NoteSourceRef) => {
    if (src.entityId) {
      const res = resources.find((r) => r.id === src.entityId);
      if (res) {
        openInCanvas({
          kind:
            res.kind === 'youtube'
              ? 'youtube'
              : res.kind === 'web' || res.kind === 'drive'
                ? 'web'
                : 'doc',
          entityId: res.id,
          title: res.title,
          url: res.url,
          subjectId: res.subjectId,
          topicId: res.topicId,
          targetPane: 'split',
        });
        return;
      }
    }
    if (src.url) {
      openCustomUrlInCanvas(src.url, src.title, 'split', {
        subjectId: note.subjectId,
        topicId: note.topicId,
        temporary: true,
      });
    }
  };

  const runSlashAction = (fn: () => void) => {
    stripActiveSlashTrigger();
    setSlashOpen(false);
    setSlashQuery('');
    setSlashCoords(null);
    fn();
  };

  const slashItems = useMemo(() => {
    const all: SlashCommandItem[] = [
      // Text
      { id: 'h1', category: 'Text', label: 'Heading H1', trigger: '/h1', action: () => runSlashAction(() => execFormat('formatBlock', '<h1>')) },
      { id: 'h2', category: 'Text', label: 'Heading H2', trigger: '/h2', action: () => runSlashAction(() => execFormat('formatBlock', '<h2>')) },
      { id: 'h3', category: 'Text', label: 'Heading H3', trigger: '/h3', action: () => runSlashAction(() => execFormat('formatBlock', '<h3>')) },
      { id: 'bold', category: 'Text', label: 'Bold', trigger: '/bold', action: () => runSlashAction(() => execFormat('bold')) },
      { id: 'italic', category: 'Text', label: 'Italic', trigger: '/italic', action: () => runSlashAction(() => execFormat('italic')) },
      { id: 'underline', category: 'Text', label: 'Underline', trigger: '/underline', action: () => runSlashAction(() => execFormat('underline')) },
      { id: 'strike', category: 'Text', label: 'Strikethrough', trigger: '/strike', action: () => runSlashAction(() => execFormat('strikeThrough')) },
      { id: 'highlight', category: 'Text', label: 'Highlight', trigger: '/highlight', action: () => runSlashAction(() => handleApplyHighlight(activeHighlightColor || '#fef08a')) },

      // Lists & Insert
      { id: 'bullet', category: 'Lists & Insert', label: 'Bullet List', trigger: '/bullet', action: () => runSlashAction(() => execFormat('insertUnorderedList')) },
      { id: 'number', category: 'Lists & Insert', label: 'Numbered List', trigger: '/number', action: () => runSlashAction(() => execFormat('insertOrderedList')) },
      { id: 'todo', category: 'Lists & Insert', label: 'Action Checklist', trigger: '/todo', action: () => runSlashAction(() => insertHtmlBlock('<p><label><input type="checkbox" /> Review key exceptions before mock</label></p>', undefined, { isBlock: false })) },
      { id: 'divider', category: 'Lists & Insert', label: 'Divider Line', trigger: '/divider', action: () => runSlashAction(() => insertHtmlBlock('<hr/>')) },
      { id: 'callout', category: 'Lists & Insert', label: 'Universal Annotation Box', trigger: '/callout', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Note', color: '#4f46e5', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'toggle', category: 'Lists & Insert', label: 'Collapsible Section', trigger: '/toggle', action: () => runSlashAction(() => insertHtmlBlock('<details open><summary>Collapsible Section Title</summary><p>Detailed breakdown or derivation...</p></details>')) },
      { id: 'table', category: 'Lists & Insert', label: 'Comparison Table (2x2)', trigger: '/table', action: () => runSlashAction(() => insertHtmlBlock('<table><thead><tr><th>Dimension</th><th>Provision / Rule</th></tr></thead><tbody><tr><td>Scope</td><td>Details</td></tr></tbody></table>')) },
      { id: 'image', category: 'Lists & Insert', label: 'Insert Image (Upload / URL)', trigger: '/image', action: () => runSlashAction(() => openSafeImageModal()) },
      { id: 'link', category: 'Lists & Insert', label: 'Insert Web Link', trigger: '/link', action: () => runSlashAction(() => openSafeLinkModal()) },
      { id: 'quote', category: 'Lists & Insert', label: 'Key Quote Box', trigger: '/quote', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Key Quote', color: '#6366f1', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'code', category: 'Lists & Insert', label: 'Code & Structure Rule Box', trigger: '/code', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Code & Rule', color: '#0ea5e9', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'definition', category: 'Lists & Insert', label: 'Definition Box', trigger: '/definition', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Definition', color: '#14b8a6', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },

      // Study
      { id: 'formula', category: 'Study', label: 'Formula Annotation Box', trigger: '/formula', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Formula', color: '#10b981', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'trap', category: 'Study', label: 'Exam Trap Annotation Box', trigger: '/trap', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Exam Trap', color: '#f43f5e', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'highyield', category: 'Study', label: 'High-Yield Annotation Box', trigger: '/highyield', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'High-Yield', color: '#f59e0b', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'cite', category: 'Study', label: 'Cite Doc Annotation Box', trigger: '/cite', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Cite Doc', color: '#8b5cf6', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'math', category: 'Study', label: 'KaTeX Math Equation', trigger: '/math', action: () => runSlashAction(() => insertHtmlBlock('<p>Formula: $$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$</p><p data-after-block="true"><br></p>', undefined, { isBlock: false })) },
      { id: 'diagram', category: 'Study', label: 'Visual Mermaid Diagram Studio', trigger: '/diagram', action: () => runSlashAction(() => { setEditingMermaidTarget(null); setEditingMermaidSource(undefined); setDiagramModalOpen(true); }) },
      { id: 'example', category: 'Study', label: 'Worked Example Box', trigger: '/example', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Worked Example', color: '#f97316', bodyHtml: '<p><br></p>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'keypoints', category: 'Study', label: 'Key Points Summary', trigger: '/keypoints', action: () => runSlashAction(() => insertHtmlBlock(buildUniversalAnnotationBoxHtml({ title: 'Key Points', color: '#f59e0b', bodyHtml: '<ul><li>Point 1</li><li>Point 2</li></ul>' }), undefined, { isBlock: true, focusInsideCallout: true })) },
      { id: 'question', category: 'Study', label: 'Exam Practice Question', trigger: '/question', action: () => runSlashAction(() => insertHtmlBlock('<p><strong>Exam Question:</strong> </p>', undefined, { isBlock: false })) },
      { id: 'pyq', category: 'Study', label: 'Previous-Year Question (PYQ)', trigger: '/pyq', action: () => runSlashAction(() => insertHtmlBlock('<p><strong>Previous-Year Question:</strong> </p>', undefined, { isBlock: false })) },
      { id: 'flashcards', category: 'Study', label: 'Flashcard Prompt', trigger: '/flashcards', action: () => runSlashAction(() => insertHtmlBlock('<p><strong>Flashcard Prompt:</strong> </p>', undefined, { isBlock: false })) },

      // AI & Canvas
      { id: 'ai', category: 'AI & Canvas', label: 'AI Assist (Review Before Insert)', trigger: '/ai', action: () => runSlashAction(() => openAiAssistModal('Explain This')) },
      { id: 'explain', category: 'AI & Canvas', label: 'AI Explain Selection', trigger: '/explain', action: () => runSlashAction(() => openAiAssistModal('Explain This')) },
      { id: 'summarize', category: 'AI & Canvas', label: 'AI Summarize Selection', trigger: '/summarize', action: () => runSlashAction(() => openAiAssistModal('Summarize')) },
      { id: 'rewrite', category: 'AI & Canvas', label: 'AI Rephrase Selection', trigger: '/rewrite', action: () => runSlashAction(() => openAiAssistModal('Rephrase')) },
      { id: 'continue', category: 'AI & Canvas', label: 'AI Continue Writing', trigger: '/continue', action: () => runSlashAction(() => openAiAssistModal('Continue Writing')) },
      { id: 'improve', category: 'AI & Canvas', label: 'AI Improve Selection', trigger: '/improve', action: () => runSlashAction(() => openAiAssistModal('Improve')) },
      { id: 'sketch', category: 'AI & Canvas', label: 'Quick Freehand Sketch Pad', trigger: '/sketch', action: () => runSlashAction(() => setSketchPadOpen(true)) },
      { id: 'voice', category: 'AI & Canvas', label: 'Record Voice Memo', trigger: '/voice', action: () => runSlashAction(() => void toggleVoiceRecording()) },
      { id: 'canvas', category: 'AI & Canvas', label: 'Open Fullscreen A4 Studio', trigger: '/canvas', action: () => runSlashAction(() => openA4FullscreenDefault()) },
    ];

    const q = slashQuery.trim().toLowerCase();
    return q
      ? all.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.trigger.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
        )
      : all;
  }, [slashQuery, activeHighlightColor, isLocked]);

  const commandActions = useMemo(() => {
    const all = [
      {
        id: 'open-a4-full',
        label: 'Open A4 Sheet (Standalone Studio)',
        tag: 'A4',
        run: () => {
          setA4ModalOpen(true);
        },
      },
      {
        id: 'toggle-sketch',
        label: sketchPadOpen ? 'Close Inline Quick Sketch Pad' : 'Open Inline Quick Sketch Pad',
        tag: 'Draw',
        run: () => setSketchPadOpen((v) => !v),
      },
      {
        id: 'ai-assist',
        label: 'Open Notes AI Assist (15 Modes + Persona)',
        tag: 'AI',
        run: () => openAiAssistModal('Explain This'),
      },
      {
        id: 'toggle-focus',
        label: sectionFocusMode ? 'Exit Notes Focus Mode' : 'Enter Notes Focus Mode',
        tag: 'View',
        run: () => setSectionFocusMode(!sectionFocusMode),
      },
      {
        id: 'open-ai-drawer',
        label: 'Open Contextual AI Assist Drawer',
        tag: 'AI',
        run: () => setAiDrawerOpen(true),
      },
      {
        id: 'save-snapshot',
        label: 'Save Recovery Snapshot Now',
        tag: 'Shield',
        run: () => saveNoteSnapshot(note.id, 'Command Palette Snapshot'),
      },
      {
        id: 'open-shield',
        label: 'Open Version History & Shield Vault',
        tag: 'Shield',
        run: () => setShieldOpen(true),
      },
      {
        id: 'toggle-lock',
        label: isLocked ? 'Unlock Note for Editing' : 'Lock Note (Read-Only Protection)',
        tag: 'Shield',
        run: () => toggleNoteLock(),
      },
      {
        id: 'open-links',
        label: 'Manage Linked Notes',
        tag: 'Links',
        run: () => setLinksOpen((v) => !v),
      },
      {
        id: 'export-pdf',
        label: 'Export / Print Note as PDF',
        tag: 'Export',
        run: () => handleExportPdf(),
      },
      {
        id: 'export-json',
        label: 'Export Single Note JSON Backup',
        tag: 'Export',
        run: () => exportSingleNoteJson(),
      },
      ...slashItems.map((s) => ({
        id: `blk-${s.id}`,
        label: `Insert ${s.label}`,
        tag: 'Block',
        run: s.action,
      })),
    ];
    const q = commandQuery.trim().toLowerCase();
    return q ? all.filter((c) => `${c.label} ${c.tag}`.toLowerCase().includes(q)) : all;
  }, [
    commandQuery,
    isLocked,
    note.id,
    saveNoteSnapshot,
    sectionFocusMode,
    setAiDrawerOpen,
    setSectionFocusMode,
    sketchPadOpen,
    slashItems,
  ]);

  const noteStats = useMemo(
    () => computeNoteWordStats(note.contentHtml, note.plainText),
    [note.contentHtml, note.plainText]
  );

  const openA4FullscreenDefault = () => {
    setA4ModalOpen(true);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isLocked) return;
    if (e.key === 'Escape' && slashOpen) {
      e.preventDefault();
      setSlashOpen(false);
      setSlashQuery('');
      setSlashCoords(null);
      slashTriggerRef.current = null;
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      execUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      e.preventDefault();
      execRedo();
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const node = sel.anchorNode;
    const elNode = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement) as HTMLElement | null;

    // Checklist Enter continuation / clean exit
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const checkLabel = elNode?.closest('label') as HTMLLabelElement | null;
      if (checkLabel && checkLabel.querySelector('input[type="checkbox"]') && editorRef.current?.contains(checkLabel)) {
        e.preventDefault();
        const containerRow = (checkLabel.closest('li, p, div') || checkLabel) as HTMLElement;
        const labelText = (checkLabel.textContent || '').replace(/\u00a0/g, ' ').trim();
        if (!labelText) {
          const plainP = document.createElement('p');
          plainP.innerHTML = '<br>';
          containerRow.replaceWith(plainP);
          commitEditorHtml();
          placeCaretInsideParagraph(plainP);
          return;
        }
        const isLi = containerRow.tagName === 'LI';
        const nextRow = document.createElement(isLi ? 'li' : 'p');
        const nextLabel = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        const spaceText = document.createTextNode(' ');
        nextLabel.appendChild(cb);
        nextLabel.appendChild(spaceText);
        nextRow.appendChild(nextLabel);
        containerRow.after(nextRow);
        commitEditorHtml();

        const r = document.createRange();
        r.setStart(spaceText, spaceText.length);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        return;
      }
    }

    // Continuous uninterrupted writing inside Universal Annotation Box (.callout-block / .callout-body)
    const calloutBody = elNode?.closest('.callout-body') as HTMLElement | null;
    const enclosing = elNode?.closest('.callout-block, table, details, blockquote, pre, [data-mermaid-src]') as HTMLElement | null;

    if (calloutBody && enclosing && editorRef.current?.contains(enclosing)) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        ensureLineAfterBlock(enclosing);
        return;
      }
      const inNestedListOrPre = Boolean(elNode?.closest('ul, ol, pre'));
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !inNestedListOrPre) {
        e.preventDefault();
        pushUndoSnapshot();
        const range = sel.getRangeAt(0);
        const rawBlock = elNode?.closest('p, div, h1, h2, h3, blockquote') as HTMLElement | null;
        const currentBlock =
          rawBlock && rawBlock !== calloutBody && calloutBody.contains(rawBlock)
            ? rawBlock
            : null;
        const newP = document.createElement('p');
        if (currentBlock) {
          if (!range.collapsed) range.deleteContents();
          const tailRange = document.createRange();
          tailRange.setStart(range.endContainer, range.endOffset);
          tailRange.setEnd(currentBlock, currentBlock.childNodes.length);
          const frag = tailRange.extractContents();
          newP.appendChild(frag);
          if (!newP.textContent?.trim() && newP.querySelectorAll('img, code, br').length === 0) {
            newP.innerHTML = '<br>';
          }
          if (!currentBlock.textContent?.trim() && currentBlock.querySelectorAll('img, code, br').length === 0) {
            currentBlock.innerHTML = '<br>';
          }
          currentBlock.after(newP);
        } else {
          newP.innerHTML = '<br>';
          calloutBody.appendChild(newP);
        }
        placeCaretInsideParagraph(newP);
        savedFormatRangeRef.current = captureCurrentRange();
        commitEditorHtml();
        pushUndoSnapshot();
        return;
      }
      if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const firstChild = calloutBody.firstElementChild || calloutBody;
        const atStart = document.createRange();
        atStart.selectNodeContents(firstChild);
        atStart.setEnd(range.startContainer, range.startOffset);
        if (atStart.toString().length === 0 && range.startOffset === 0) {
          e.preventDefault();
          return;
        }
      }
    }

    // Allow Enter / ArrowDown on a selected image or figure to place cursor safely below it
    if ((e.key === 'Enter' || e.key === 'ArrowDown') && !e.shiftKey && (activeBlockType === 'media' || elNode?.closest('figure'))) {
      const mediaTarget =
        (activeBlockRef.current ? resolveMediaActionTarget(activeBlockRef.current) : null) ||
        (elNode?.closest('figure') as HTMLElement | null);
      if (mediaTarget && editorRef.current?.contains(mediaTarget)) {
        e.preventDefault();
        ensureLineAfterBlock(mediaTarget);
        return;
      }
    }

    // Ctrl+Enter / Cmd+Enter or ArrowDown from bottom of any study box cleanly breaks into a new line below
    if (enclosing && editorRef.current?.contains(enclosing)) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        ensureLineAfterBlock(enclosing);
        return;
      }
      if (e.key === 'ArrowDown' && !e.shiftKey) {
        const range = sel.getRangeAt(0);
        const tailRange = document.createRange();
        tailRange.selectNodeContents(calloutBody || enclosing);
        tailRange.collapse(false);
        const rectCur = range.getBoundingClientRect();
        const rectEnd = tailRange.getBoundingClientRect();
        if (Math.abs(rectCur.bottom - rectEnd.bottom) <= 8) {
          e.preventDefault();
          ensureLineAfterBlock(enclosing);
        }
      }
    }
  };

  const handleEditorSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const seekBtn = target?.closest('[data-yt-seek], [data-yt-sec]') as HTMLElement | null;
    if (seekBtn) {
      e.preventDefault();
      e.stopPropagation();
      const rawSec = seekBtn.getAttribute('data-yt-seek') ?? seekBtn.getAttribute('data-yt-sec') ?? '0';
      const secs = Number(rawSec);
      const tabId = seekBtn.getAttribute('data-yt-tab-id') ?? seekBtn.getAttribute('data-yt-tab') ?? undefined;
      const url = seekBtn.getAttribute('data-yt-url') || undefined;
      seekYoutubeTimestamp({ tabId, url, seconds: Number.isFinite(secs) ? secs : 0 });
      return;
    }

    if (!isLocked && target?.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
      const cb = target as HTMLInputElement;
      if (cb.checked) cb.setAttribute('checked', '');
      else cb.removeAttribute('checked');
      commitEditorHtml();
      return;
    }

    const surface = editorRef.current;

    // Clicking bottom padding of a <figure> below its <img>/timestamp places cursor directly below it
    const clickedFigure = target?.closest('figure') as HTMLElement | null;
    if (!isLocked && clickedFigure && surface?.contains(clickedFigure)) {
      const innerImg = clickedFigure.querySelector('img');
      if (innerImg && e.clientY > innerImg.getBoundingClientRect().bottom) {
        ensureLineAfterBlock(clickedFigure);
        return;
      }
    }

    detectActiveBlock(e.target);

    // Ensure clicking blank editor surface below any trailing block, screenshot <figure>, or image creates/focuses a writable line below
    if (!isLocked && surface && (target === surface || target === clickedFigure)) {
      const children = Array.from(surface.children) as HTMLElement[];
      if (children.length === 0) {
        const p = document.createElement('p');
        p.setAttribute('data-after-block', 'true');
        p.innerHTML = '<br>';
        surface.appendChild(p);
        commitEditorHtml();
        placeCaretInsideParagraph(p);
        return;
      }
      const clickY = e.clientY;
      let targetChild: HTMLElement | null = null;
      for (let i = children.length - 1; i >= 0; i--) {
        const rect = children[i].getBoundingClientRect();
        if (rect.bottom <= clickY + 8) {
          targetChild = children[i];
          break;
        }
      }
      if (!targetChild) {
        targetChild = children[children.length - 1];
      }
      if (
        targetChild.matches('.callout-block, table, details, blockquote, pre, [data-mermaid-src], hr, figure, img') ||
        Boolean(targetChild.querySelector('img, audio'))
      ) {
        ensureLineAfterBlock(targetChild);
      } else if (targetChild.tagName === 'P' || targetChild.tagName === 'DIV') {
        placeCaretInsideParagraph(targetChild);
      } else {
        ensureLineAfterBlock(targetChild);
      }
    }
  };

  const handleEditorDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isLocked) return;
    const target = e.target as HTMLElement | null;
    const mermaidEl = target?.closest('[data-mermaid-src], .mermaid, .mermaid-wrap') as HTMLElement | null;
    if (mermaidEl && editorRef.current?.contains(mermaidEl)) {
      e.preventDefault();
      handleOpenMermaidEditorForBlock(mermaidEl);
      return;
    }
    const mediaEl = target?.closest('figure, img, audio') as HTMLElement | null;
    if (mediaEl && editorRef.current?.contains(mediaEl)) {
      e.preventDefault();
      ensureLineAfterBlock(mediaEl);
      return;
    }
  };

  const handleEditorInput = () => {
    setOutlineDomVersion((v) => v + 1);
    scheduleCommitEditorHtml();
    if (typingUndoTimerRef.current) window.clearTimeout(typingUndoTimerRef.current);
    typingUndoTimerRef.current = window.setTimeout(() => {
      pushUndoSnapshot();
    }, 350);
    if (isLocked) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode) return;

    let textNode: Node = sel.anchorNode;
    let caretOffset = sel.anchorOffset;
    if (textNode.nodeType !== Node.TEXT_NODE && caretOffset > 0) {
      const prev = textNode.childNodes[caretOffset - 1];
      if (prev && prev.nodeType === Node.TEXT_NODE) {
        textNode = prev;
        caretOffset = prev.textContent?.length ?? 0;
      }
    }

    if (slashOpen && slashTriggerRef.current) {
      const trigger = slashTriggerRef.current;
      if (textNode === trigger.container) {
        const text = textNode.textContent || '';
        const slice = text.slice(trigger.offset, caretOffset);
        if (!slice.startsWith('/') || /\s/.test(slice)) {
          setSlashOpen(false);
          setSlashQuery('');
          setSlashCoords(null);
          slashTriggerRef.current = null;
        } else {
          setSlashQuery(slice.slice(1));
        }
      } else {
        setSlashOpen(false);
        setSlashQuery('');
        setSlashCoords(null);
        slashTriggerRef.current = null;
      }
      return;
    }

    if (textNode.nodeType === Node.TEXT_NODE && caretOffset > 0) {
      const text = textNode.textContent || '';
      const charBefore = text[caretOffset - 1];
      const prefixBeforeSlash = text.slice(0, caretOffset - 1);
      const isUrlContext = /https?:\/?$/i.test(prefixBeforeSlash) || prefixBeforeSlash.endsWith('/');
      if (charBefore === '/' && !isUrlContext) {
        slashTriggerRef.current = {
          container: textNode,
          offset: caretOffset - 1,
        };
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        const wrapRect = editorContainerRef.current?.getBoundingClientRect();
        if (wrapRect) {
          setSlashCoords({
            top: Math.min(Math.max(8, rect.bottom - wrapRect.top + 6), Math.max(8, wrapRect.height - 280)),
            left: Math.min(Math.max(8, rect.left - wrapRect.left), Math.max(8, wrapRect.width - 300)),
          });
        }
        setSlashQuery('');
        setSlashOpen(true);
      }
    }
  };

  const formattedVoiceTimer = `${String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:${String(voiceSeconds % 60).padStart(2, '0')}`;

  return (
    <div
      ref={noteRootRef}
      data-editor-width={editorContainerWidth}
      className="flex flex-col h-full w-full min-w-0 min-h-0 max-w-full bg-white dark:bg-slate-900 relative overflow-hidden"
    >
      {/* Row 1: Container-Responsive Top Header (Wraps cleanly when >=780px, single-line horizontal touch scroll when narrow/tablet) */}
      <div
        ref={headerBarRef}
        className="no-print px-2.5 sm:px-3 py-1 sm:py-1.5 border-b border-slate-200 dark:border-slate-800 shrink-0 min-w-0 w-full max-w-full bg-slate-50/50 dark:bg-slate-950/20 relative overflow-hidden"
      >
        <ResponsiveScrollToolRow
          wrapped={wrapNoteToolbars}
          containerWidth={editorContainerWidth}
          testId="notes-editor-header"
          rowClassName={`gap-1.5 pr-8 ${wrapNoteToolbars ? 'justify-between' : ''}`}
        >
        {!compact ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <select
              aria-label="Note review stage"
              value={note.reviewStage || 'unread'}
              onChange={(e) => updateNote(note.id, { reviewStage: e.target.value as NoteReviewStage })}
              className="text-xs px-2 py-1 rounded border font-semibold shrink-0"
            >
              {STAGE_OPTIONS.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Note subject"
              value={note.subjectId}
              onChange={(e) => updateNote(note.id, { subjectId: e.target.value, topicId: '' })}
              className="text-xs px-2 py-1 rounded border shrink-0"
            >
              <option value="">General</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code}
                </option>
              ))}
            </select>
            <select
              aria-label="Note syllabus topic"
              value={note.topicId}
              onChange={(e) => updateNote(note.id, { topicId: e.target.value })}
              className="text-xs px-2 py-1 rounded border max-w-[140px] sm:max-w-[155px] shrink-0"
            >
              <option value="">All Topics</option>
              {topics
                .filter((t) => !note.subjectId || t.subjectId === note.subjectId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.chapter}
                  </option>
                ))}
            </select>
          </div>
        ) : (
          <span className="text-[11px] font-semibold text-slate-500 truncate shrink-0">
            {currentSubject?.code || 'General'}{currentTopic ? ` • ${currentTopic.chapter}` : ''}
          </span>
        )}

        {/* Fixed Action Slots */}
        <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
              isLocked
                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {isLocked ? <Lock className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
            {isLocked ? 'Protected' : 'Synced'}
          </span>
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
            <select
              aria-label="Note paper style"
              value={note.paperStyle || 'paper-mode-lines'}
              onChange={(e) => updateNote(note.id, { paperStyle: e.target.value as PaperStyleId })}
              className="text-xs px-2 py-1 border-0"
            >
              {PAPER_STYLES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={cyclePaperStyle}
              className="px-2 py-1 border-l border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Cycle next paper style"
            >
              ↻
            </button>
          </div>

          <button
            type="button"
            data-testid="note-tts-toggle-btn"
            aria-label={ttsBarOpen ? 'Hide Listen audio reader' : 'Listen to note aloud'}
            aria-pressed={ttsBarOpen}
            onClick={() => setTtsBarOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${
              ttsBarOpen
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
            title="Read Note Aloud (Text-to-Speech)"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Listen</span>
          </button>

          <button
            type="button"
            onClick={() => setFormatBarOpen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${
              formatBarOpen
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
            title="Show or hide rich formatting tools"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Tools</span>
          </button>

          <button
            type="button"
            data-testid="note-outline-drawer-btn"
            aria-pressed={outlineDrawerOpen}
            onClick={() => setOutlineDrawerOpen((v) => !v)}
            aria-label="Toggle synchronized document outline"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              outlineDrawerOpen
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
            title="Synchronized Document Outline (Left Panel)"
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>Outline</span>
          </button>

          {!compact && (
            <>

              <button
                type="button"
                data-testid="note-sources-drawer-btn"
                onClick={() => setSourcesOpen((v) => !v)}
                aria-label="Sources & Citations"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  sourcesOpen || noteSources.length > 0
                    ? 'border-sky-300 bg-sky-50/70 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
                title="Sources & Citations Drawer"
              >
                <BookMarked className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Sources</span>
                {noteSources.length > 0 && (
                  <span className="font-mono tabular-nums">{noteSources.length}</span>
                )}
              </button>

              <button
                type="button"
                data-testid="note-focus-writing-btn"
                onClick={() => setFocusWritingMode((v) => !v)}
                aria-label={focusWritingMode ? 'Exit Focus Writing Mode' : 'Enter Focus Writing Mode'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  focusWritingMode
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                title="Distraction-Free Focus Writing Mode"
              >
                {focusWritingMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span className="hidden xl:inline">Focus</span>
              </button>

              <button
                type="button"
                onClick={toggleNoteLock}
                aria-label={isLocked ? 'Unlock note' : 'Lock note'}
                className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${
                  isLocked
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                title={isLocked ? 'Unlock note' : 'Lock note (read-only)'}
              >
                {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                data-testid="note-shield-btn"
                onClick={() => setShieldOpen(true)}
                aria-label="Note Shield & Version History"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer whitespace-nowrap shrink-0"
                title="Recovery Snapshots & Backup Shield"
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Shield</span>
              </button>

              <button
                type="button"
                data-testid="note-links-btn"
                onClick={() => setLinksOpen((v) => !v)}
                aria-label="Linked Notes & Backlinks"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  linksOpen || linkedNotesList.length > 0 || backlinkReport.incomingNotes.length > 0
                    ? 'border-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
                title="Linked Notes, Backlinks & Wiki Links"
              >
                <Link2 className="w-3.5 h-3.5" />
                {(linkedNotesList.length > 0 || backlinkReport.incomingNotes.length > 0) && (
                  <span className="font-mono tabular-nums">
                    {linkedNotesList.length + backlinkReport.incomingNotes.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setCommandsOpen(true)}
                aria-label="Open Notes Commands Palette"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                title="Commands Palette (Ctrl+K)"
              >
                <Command className="w-3.5 h-3.5" />
              </button>

              <div className="shrink-0">
                <button
                  type="button"
                  data-testid="note-open-in-canvas-menu-btn"
                  onClick={(e) =>
                    openClampedToolbarPopover('canvasMenu', e.currentTarget, { w: 208, h: 170 })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  title="Open this note inside Canvas Study"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Canvas</span>
                  <ChevronDown className="w-3 h-3 opacity-75" />
                </button>
              </div>
            </>
          )}

          {compact && (
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="note-compact-more-btn"
                aria-label="More note options"
                onClick={(e) =>
                  openClampedToolbarPopover('compactMore', e.currentTarget, { w: 264, h: 310 })
                }
                className={`p-1.5 rounded-lg border cursor-pointer ${
                  toolbarPopover === 'compactMore'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                title="Note Metadata, Lock, Shield, Links & Export"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Primary Standalone A4 Sheet Button */}
          <button
            type="button"
            onClick={openA4FullscreenDefault}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold shadow-xs hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
            title="Open Standalone A4 Drafting Studio"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>A4 Sheet</span>
          </button>
        </div>
        </ResponsiveScrollToolRow>

        {toolbarPopover === 'compactMore' && compact && (
          <div
            data-floating-popover="true"
            style={
              popoverPos
                ? {
                    position: 'fixed',
                    left: `${popoverPos.left}px`,
                    top: `${popoverPos.top}px`,
                    width: `${popoverPos.width}px`,
                    maxHeight: `${popoverPos.maxHeight}px`,
                  }
                : { position: 'fixed', right: '12px', top: '90px', width: '264px' }
            }
            className="z-[75] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5 text-xs"
          >
            <div className="space-y-1.5">
              <label className="block text-[10px] font-bold uppercase text-slate-500">Review Stage &amp; Syllabus</label>
              <select
                aria-label="Canvas note review stage"
                value={note.reviewStage || 'unread'}
                onChange={(e) => updateNote(note.id, { reviewStage: e.target.value as NoteReviewStage })}
                className="w-full px-2 py-1 text-xs rounded border"
              >
                {STAGE_OPTIONS.map((st) => (
                  <option key={st.id} value={st.id}>{st.label}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Canvas note subject"
                  value={note.subjectId}
                  onChange={(e) => updateNote(note.id, { subjectId: e.target.value, topicId: '' })}
                  className="px-2 py-1 text-xs rounded border"
                >
                  <option value="">General</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.code}</option>
                  ))}
                </select>
                <select
                  aria-label="Canvas note topic"
                  value={note.topicId}
                  onChange={(e) => updateNote(note.id, { topicId: e.target.value })}
                  className="px-2 py-1 text-xs rounded border"
                >
                  <option value="">All Topics</option>
                  {topics
                    .filter((t) => !note.subjectId || t.subjectId === note.subjectId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>{t.chapter}</option>
                    ))}
                </select>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  toggleNoteLock();
                  setToolbarPopover(null);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                {isLocked ? <Lock className="w-3 h-3 text-amber-500" /> : <Unlock className="w-3 h-3" />}
                {isLocked ? 'Unlock' : 'Lock'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShieldOpen(true);
                  setToolbarPopover(null);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-emerald-600 cursor-pointer"
              >
                <Shield className="w-3 h-3" /> Shield
              </button>
              <button
                type="button"
                onClick={() => {
                  setLinksOpen((v) => !v);
                  setToolbarPopover(null);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-indigo-600 cursor-pointer"
              >
                <Link2 className="w-3 h-3" /> Links ({linkedNotesList.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourcesOpen((v) => !v);
                  setToolbarPopover(null);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-sky-600 cursor-pointer"
              >
                <BookMarked className="w-3 h-3" /> Sources ({noteSources.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolbarPopover(null);
                  handleExportPdf();
                }}
                className="col-span-2 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                <FileDown className="w-3 h-3" /> Export PDF
              </button>
            </div>
          </div>
        )}

        {toolbarPopover === 'canvasMenu' && !compact && (
          <div
            data-floating-popover="true"
            data-testid="note-canvas-launch-menu"
            style={
              popoverPos
                ? {
                    position: 'fixed',
                    left: `${popoverPos.left}px`,
                    top: `${popoverPos.top}px`,
                    width: `${popoverPos.width}px`,
                    maxHeight: `${popoverPos.maxHeight}px`,
                  }
                : { position: 'fixed', right: '12px', top: '90px', width: '208px' }
            }
            className="z-[70] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 space-y-0.5 text-xs"
          >
            {(
              [
                { label: 'Focus in Canvas', target: 'active-pane' as const },
                { label: 'Split in Canvas', target: 'split' as const },
                { label: 'Send to Extended Canvas', target: 'extended' as const },
                { label: 'Float in Canvas', target: 'floating' as const },
              ]
            ).map((item) => (
              <button
                key={item.target}
                type="button"
                onClick={() => {
                  setToolbarPopover(null);
                  setPopoverPos(null);
                  openInCanvas({
                    kind: 'note',
                    entityId: note.id,
                    title: note.title || 'Untitled Note',
                    subjectId: note.subjectId,
                    topicId: note.topicId,
                    targetPane: item.target,
                  });
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer flex items-center justify-between"
              >
                <span>{item.label}</span>
                <ExternalLink className="w-3 h-3 opacity-60" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bidirectional Linked Notes, Backlinks & Broken [[Wiki]] Links Strip */}
      {(linksOpen || (!compact && (linkedNotesList.length > 0 || backlinkReport.incomingNotes.length > 0 || backlinkReport.brokenWikiLinks.length > 0))) && (
        <div
          data-testid="note-backlinks-strip"
          className="no-print px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-1.5 text-xs shrink-0"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300 inline-flex items-center gap-1">
              <Link2 className="w-3 h-3" /> Outgoing:
            </span>
            {linkedNotesList.length === 0 && (
              <span className="text-[11px] text-slate-400">None yet</span>
            )}
            {linkedNotesList.map((ln) => (
              <span
                key={ln.id}
                className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold"
              >
                <button
                  type="button"
                  onClick={() => setSelectedNoteId(ln.id)}
                  className="text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer truncate max-w-[160px]"
                >
                  {ln.title || 'Untitled Note'}
                </button>
                <button
                  type="button"
                  aria-label={`Unlink ${ln.title || 'Untitled Note'}`}
                  onClick={() => toggleLinkNote(ln.id)}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {linksOpen && (
              <select
                aria-label="Link another study note"
                value=""
                onChange={(e) => {
                  if (e.target.value) toggleLinkNote(e.target.value);
                }}
                className="text-[11px] px-2 py-0.5 rounded border"
              >
                <option value="">+ Link a note...</option>
                {otherNotes
                  .filter((n) => !(note.linkedNoteIds || []).includes(n.id))
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title || 'Untitled Note'}
                    </option>
                  ))}
              </select>
            )}
            {linksOpen && (
              <button
                type="button"
                onClick={() =>
                  insertHtmlBlock(' [[Related Topic]] ', savedFormatRangeRef.current, { isBlock: false })
                }
                className="px-2 py-0.5 rounded border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold hover:bg-indigo-100/60 cursor-pointer"
              >
                + Insert [[Wiki]]
              </button>
            )}
          </div>

          {(backlinkReport.incomingNotes.length > 0 || backlinkReport.brokenWikiLinks.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {backlinkReport.incomingNotes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Backlinks ({backlinkReport.incomingNotes.length}):
                  </span>
                  {backlinkReport.incomingNotes.map((inc) => (
                    <button
                      key={`${inc.id}-${inc.via}`}
                      type="button"
                      onClick={() => setSelectedNoteId(inc.id)}
                      className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold hover:underline cursor-pointer"
                    >
                      ← {inc.title}
                    </button>
                  ))}
                </div>
              )}

              {backlinkReport.brokenWikiLinks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                    Unresolved [[Wiki]]:
                  </span>
                  {backlinkReport.brokenWikiLinks.map((missingTitle) => (
                    <button
                      key={missingTitle}
                      type="button"
                      data-testid={`create-broken-wiki-${missingTitle}`}
                      onClick={() => createLinkedNoteFromNote(note.id, missingTitle)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[10px] font-semibold hover:bg-amber-100 cursor-pointer"
                      title={`Create note "${missingTitle}" and link it`}
                    >
                      <Plus className="w-2.5 h-2.5" /> Create “{missingTitle}”
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Separated Sources & Citations Drawer */}
      {sourcesOpen && (
        <div
          data-testid="note-sources-drawer"
          className="no-print px-3 py-2.5 border-b border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-slate-900/95 space-y-2.5 text-xs shrink-0"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <BookMarked className="w-4 h-4 text-sky-600" />
              <span>Sources &amp; Citations</span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                ({noteSources.length})
              </span>
            </div>
            <button
              type="button"
              aria-label="Close Sources Drawer"
              onClick={() => setSourcesOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
            <select
              aria-label="Attach resource from Library"
              value={sourceResourcePickId}
              onChange={(e) => {
                const rid = e.target.value;
                setSourceResourcePickId(rid);
                const found = resources.find((r) => r.id === rid);
                if (found) {
                  setSourceTitleDraft(found.title);
                  setSourceUrlDraft(found.url || '');
                }
              }}
              className="md:col-span-3 px-2 py-1.5 rounded-lg border text-xs bg-white dark:bg-slate-950"
            >
              <option value="">Select Library Resource...</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              data-testid="source-title-input"
              value={sourceTitleDraft}
              onChange={(e) => setSourceTitleDraft(e.target.value)}
              placeholder="Source / Book / Lecture title..."
              className="md:col-span-3 px-2.5 py-1.5 rounded-lg border text-xs bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              value={sourceUrlDraft}
              onChange={(e) => setSourceUrlDraft(e.target.value)}
              placeholder="URL (optional)"
              className="md:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              inputMode="numeric"
              value={sourcePageDraft}
              onChange={(e) => setSourcePageDraft(sanitizeNumericDraftPure(e.target.value, false))}
              placeholder="Page / Sec"
              className="md:col-span-1 px-2 py-1.5 rounded-lg border text-xs bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              value={sourceExcerptDraft}
              onChange={(e) => setSourceExcerptDraft(e.target.value)}
              placeholder="Quoted excerpt (optional)"
              className="md:col-span-3 px-2.5 py-1.5 rounded-lg border text-xs bg-white dark:bg-slate-950"
            />
          </div>

          <div className="flex items-center justify-end gap-2 flex-wrap">
            <button
              type="button"
              data-testid="attach-source-only-btn"
              onClick={() => handleAttachSource(false)}
              className="px-2.5 py-1 rounded-lg border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 text-[11px] font-bold hover:bg-sky-100/60 cursor-pointer"
            >
              Attach Source
            </button>
            <button
              type="button"
              data-testid="attach-and-cite-source-btn"
              onClick={() => handleAttachSource(true)}
              className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-bold hover:bg-sky-700 cursor-pointer"
            >
              Attach &amp; Insert Citation Block
            </button>
          </div>

          {noteSources.length > 0 && (
            <div className="max-h-36 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2">
              {noteSources.map((src) => (
                <div
                  key={src.id}
                  data-testid={`note-source-item-${src.id}`}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {src.title}
                      {typeof src.pageOrSec === 'number' && (
                        <span className="text-slate-500 font-normal tabular-nums">
                          {' '}· {src.kind === 'youtube' ? `${src.pageOrSec}s` : `p.${src.pageOrSec}`}
                        </span>
                      )}
                    </div>
                    {src.excerpt && (
                      <div className="text-[11px] text-slate-500 truncate">{src.excerpt}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(src.entityId || src.url) && (
                      <button
                        type="button"
                        onClick={() => handleOpenSourceInCanvas(src)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold cursor-pointer"
                        title="Open source inside Canvas"
                      >
                        <ExternalLink className="w-3 h-3" /> Canvas
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove source ${src.title}`}
                      onClick={() => removeNoteSourceRef(note.id, src.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top Progressive Text-to-Speech Reader Control Panel */}
      {ttsBarOpen && (
        <NoteTtsControlBar
          noteId={note.id}
          noteTitle={note.title}
          contentHtml={note.contentHtml}
          editorEl={editorRef.current}
          selectionText={ttsSelectionText}
          cursorBlockIndex={ttsCursorBlockIdx}
          onClose={() => setTtsBarOpen(false)}
        />
      )}

      {/* Upgraded Two-Row Container-Responsive Studio Toolbar */}
      {formatBarOpen && (
        <div
          ref={toolbarRef}
          data-testid="notes-rich-toolbar"
          className="no-print px-2.5 sm:px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/95 flex flex-col gap-1.5 shrink-0 min-w-0 w-full max-w-full relative overflow-hidden"
        >
          {/* Row A — Primary Typography & Formatting */}
          <ResponsiveScrollToolRow
            wrapped={wrapNoteToolbars}
            containerWidth={editorContainerWidth}
            testId="notes-toolbar-row-a"
            rowClassName="gap-0.5"
          >
            <button
              type="button"
              aria-label="Undo"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('undo')}
              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Redo"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('redo')}
              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            {/* Live Block Style Dropdown */}
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="toolbar-block-format-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) =>
                  openClampedToolbarPopover('block', e.currentTarget, { w: 184, h: 240 })
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer whitespace-nowrap shrink-0"
                title="Change Paragraph / Heading Style"
              >
                <span>
                  {BLOCK_FORMAT_OPTIONS.find((b) => b.tag === activeFormatState.blockTag)
                    ?.shortLabel || 'Normal'}
                </span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
              {toolbarPopover === 'block' && (
                <div
                  data-floating-popover="true"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : { position: 'fixed', left: '12px', top: '90px', width: '184px', maxHeight: '70vh' }
                  }
                  className="z-[70] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1 space-y-0.5"
                >
                  {BLOCK_FORMAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.tag}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setToolbarPopover(null);
                        execFormat('formatBlock', `<${opt.tag}>`);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between cursor-pointer ${
                        activeFormatState.blockTag === opt.tag
                          ? 'bg-indigo-600 text-white font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {activeFormatState.blockTag === opt.tag && (
                        <Check className="w-3 h-3" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            {/* Quick H1 / H2 / H3 Toggle Pills */}
            {(['h1', 'h2', 'h3'] as const).map((hTag) => {
              const active = activeFormatState.blockTag === hTag;
              return (
                <button
                  key={hTag}
                  type="button"
                  aria-label={`Heading ${hTag.toUpperCase()}`}
                  aria-pressed={active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggleBlockFormatTag(hTag)}
                  className={`px-1.5 py-1 rounded text-[11px] font-extrabold uppercase cursor-pointer transition-colors shrink-0 ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                  }`}
                  title={`Toggle ${hTag.toUpperCase()} (repeat click resets to Normal)`}
                >
                  {hTag.toUpperCase()}
                </button>
              );
            })}

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            <button
              type="button"
              aria-label="Bold"
              aria-pressed={activeFormatState.bold}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('bold')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.bold
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Bold (Ctrl+B)"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Italic"
              aria-pressed={activeFormatState.italic}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('italic')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.italic
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Italic (Ctrl+I)"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Underline"
              aria-pressed={activeFormatState.underline}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('underline')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.underline
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Underline (Ctrl+U)"
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Strikethrough"
              aria-pressed={activeFormatState.strike}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('strikeThrough')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.strike
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Strikethrough"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Inline code"
              aria-pressed={activeFormatState.inlineCode}
              data-testid="toolbar-inline-code-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleInlineCode}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.inlineCode
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Inline Code (`code`)"
            >
              <Code className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Subscript"
              aria-pressed={activeFormatState.sub}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('subscript')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.sub
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Subscript"
            >
              <Subscript className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Superscript"
              aria-pressed={activeFormatState.sup}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('superscript')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.sup
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Superscript"
            >
              <Superscript className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            {/* Text Color ProColorPicker Popover */}
            <div className="relative shrink-0">
              <button
                type="button"
                aria-label="Text Color"
                aria-pressed={toolbarPopover === 'textColor' || activeFormatState.hasTextColor}
                data-testid="toolbar-text-color-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  if (toolbarPopover === 'textColor' && activeTextColor) {
                    saveRecentColorGlobal(activeTextColor);
                  }
                  openClampedToolbarPopover('textColor', e.currentTarget, { w: 268, h: 410 });
                }}
                className={`inline-flex items-center gap-1 px-1.5 py-1 rounded cursor-pointer transition-colors shrink-0 ${
                  toolbarPopover === 'textColor' || activeFormatState.hasTextColor
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
                title="Text Color (Grid, Ring & Opacity)"
              >
                <Palette className="w-3.5 h-3.5" />
                <span
                  className="w-2.5 h-2.5 rounded-full border border-slate-400"
                  style={{ backgroundColor: activeTextColor || '#4f46e5' }}
                />
              </button>
              {toolbarPopover === 'textColor' && (
                <div
                  data-floating-popover="true"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : { position: 'fixed', left: '12px', top: '90px', maxHeight: '78vh' }
                  }
                  className="z-[70] overflow-y-auto rounded-2xl shadow-2xl"
                >
                  <ProColorPicker
                    testId="notes-text-pro-color-picker"
                    value={activeTextColor || '#4f46e5'}
                    onChange={handleApplyTextColor}
                    preserveSelection
                    extraFooter={
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleApplyTextColor('')}
                          className="flex-1 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-slate-100 cursor-pointer"
                        >
                          Reset Default Color
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (activeTextColor) saveRecentColorGlobal(activeTextColor);
                            setToolbarPopover(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    }
                  />
                </div>
              )}
            </div>

            {/* Highlight Color ProColorPicker Popover */}
            <div className="relative shrink-0">
              <button
                type="button"
                aria-label="Highlight selection"
                aria-pressed={toolbarPopover === 'highlight' || activeFormatState.highlighted}
                data-testid="toolbar-highlight-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  if (toolbarPopover === 'highlight' && activeHighlightColor) {
                    saveRecentColorGlobal(activeHighlightColor);
                  }
                  openClampedToolbarPopover('highlight', e.currentTarget, { w: 268, h: 410 });
                }}
                className={`inline-flex items-center gap-1 px-1.5 py-1 rounded cursor-pointer text-[11px] transition-colors shrink-0 ${
                  toolbarPopover === 'highlight' || activeFormatState.highlighted
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
                title="Highlight Color (Grid, Ring & Opacity)"
              >
                <Highlighter className="w-3.5 h-3.5" />
                <span
                  className="w-2.5 h-2.5 rounded-full border border-slate-400"
                  style={{ backgroundColor: activeHighlightColor }}
                />
              </button>
              {toolbarPopover === 'highlight' && (
                <div
                  data-floating-popover="true"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : { position: 'fixed', left: '12px', top: '90px', maxHeight: '78vh' }
                  }
                  className="z-[70] overflow-y-auto rounded-2xl shadow-2xl"
                >
                  <ProColorPicker
                    testId="notes-highlight-pro-color-picker"
                    value={activeHighlightColor}
                    onChange={handleApplyHighlight}
                    preserveSelection
                    extraFooter={
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleApplyHighlight(null)}
                          className="flex-1 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-slate-100 cursor-pointer"
                        >
                          Clear Highlight
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (activeHighlightColor) saveRecentColorGlobal(activeHighlightColor);
                            setToolbarPopover(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    }
                  />
                </div>
              )}
            </div>

            {/* Letter Case Transform (Aa) */}
            <div className="relative shrink-0">
              <button
                type="button"
                aria-label="Text case transform"
                data-testid="toolbar-case-transform-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) =>
                  openClampedToolbarPopover('caseTransform', e.currentTarget, { w: 176, h: 176 })
                }
                className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                  toolbarPopover === 'caseTransform'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
                title="Change Selected Letter Case (Title, UPPER, lower, Sentence)"
              >
                <Type className="w-3.5 h-3.5" />
              </button>
              {toolbarPopover === 'caseTransform' && (
                <div
                  data-floating-popover="true"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : { position: 'fixed', left: '12px', top: '90px', width: '176px' }
                  }
                  className="z-[70] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1 space-y-0.5 text-xs"
                >
                  {(
                    [
                      { id: 'title', label: 'Title Case' },
                      { id: 'upper', label: 'UPPERCASE' },
                      { id: 'lower', label: 'lowercase' },
                      { id: 'sentence', label: 'Sentence case' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleTransformSelectionCase(opt.id)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label="Clear Formatting"
              onMouseDown={(e) => e.preventDefault()}
              onClick={clearFormattingCleanly}
              className="p-1.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer shrink-0"
              title="Clear Inline Formatting"
            >
              <RemoveFormatting className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            <button
              type="button"
              aria-label="Bulleted list"
              aria-pressed={activeFormatState.bulletList}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('insertUnorderedList')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.bulletList
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Bullet List"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Numbered list"
              aria-pressed={activeFormatState.orderedList}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('insertOrderedList')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.orderedList
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Numbered List"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Insert checkbox"
              aria-pressed={activeFormatState.checklist}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                insertHtmlBlock(
                  '<ul class="checklist"><li><input type="checkbox" /> Action item</li></ul>',
                  savedFormatRangeRef.current,
                  { isBlock: false }
                )
              }
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.checklist
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Insert Checklist (Press Enter for next checkbox)"
            >
              <CheckSquare className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="toolbar-convert-checklist-btn"
              aria-label="Convert selected lines to checklist"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleConvertLinesToChecklist}
              className="px-1.5 py-1 rounded text-[10px] font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer whitespace-nowrap shrink-0"
              title="Convert Selected Lines into Checklist"
            >
              <CheckCheck className="w-3.5 h-3.5 inline mr-0.5" />
              To Checklist
            </button>
            <button
              type="button"
              aria-label="Outdent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('outdent')}
              className="p-1.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer shrink-0"
              title="Outdent"
            >
              <Outdent className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Indent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('indent')}
              className="p-1.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer shrink-0"
              title="Indent"
            >
              <Indent className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            <button
              type="button"
              aria-label="Align Left"
              aria-pressed={activeFormatState.align === 'left'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('justifyLeft')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.align === 'left'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Align Left"
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Align Center"
              aria-pressed={activeFormatState.align === 'center'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('justifyCenter')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.align === 'center'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Align Center"
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Align Right"
              aria-pressed={activeFormatState.align === 'right'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('justifyRight')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.align === 'right'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Align Right"
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Justify"
              aria-pressed={activeFormatState.align === 'justify'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execFormat('justifyFull')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.align === 'justify'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Justify Paragraph"
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            <button
              type="button"
              aria-label="Blockquote"
              aria-pressed={activeFormatState.blockTag === 'blockquote'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleBlockFormatTag('blockquote')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.blockTag === 'blockquote'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Toggle Blockquote"
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Code Block"
              aria-pressed={activeFormatState.blockTag === 'pre'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleBlockFormatTag('pre')}
              className={`p-1.5 rounded cursor-pointer transition-colors shrink-0 ${
                activeFormatState.blockTag === 'pre'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
              title="Toggle Preformatted Code Block"
            >
              <FileCode2 className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5 shrink-0" />

            {/* Lightweight Cursor Block Reorder & Tag Bar */}
            <div className="inline-flex items-center gap-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-0.5 shrink-0">
              <button
                type="button"
                aria-label="Move current block up"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleCursorBlockAction('up')}
                className="p-1 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                title="Move Current Block Up"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Move current block down"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleCursorBlockAction('down')}
                className="p-1 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                title="Move Current Block Down"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Duplicate current block"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleCursorBlockAction('duplicate')}
                className="p-1 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                title="Duplicate Current Block"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Delete current block"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleCursorBlockAction('delete')}
                className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 cursor-pointer"
                title="Delete Current Block"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </ResponsiveScrollToolRow>

          {/* Row B — Study Blocks, Media, Math, Outline, Table Grid, Universal Annotation Box, Diagram, AI Assist */}
          <ResponsiveScrollToolRow
            wrapped={wrapNoteToolbars}
            containerWidth={editorContainerWidth}
            testId="notes-toolbar-row-b"
            className="pt-1 border-t border-slate-200/80 dark:border-slate-800"
            rowClassName="gap-1"
          >
            <button
              type="button"
              data-testid="toolbar-endline-hr-btn"
              aria-label="End line horizontal divider"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertHtmlBlock('<hr/>')}
              className="p-1.5 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer shrink-0"
              title="End Line / Horizontal Divider"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Collapsible toggle section"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                insertHtmlBlock(
                  '<details open><summary>Section Title</summary><p>Notes content...</p></details>'
                )
              }
              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-[11px] hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer whitespace-nowrap shrink-0"
              title="Collapsible Toggle Section"
            >
              <ChevronRight className="w-3.5 h-3.5" /> Toggle
            </button>

            {/* Interactive KaTeX Math Equation Popover */}
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="toolbar-math-insert-btn"
                aria-label="Insert KaTeX Math Equation"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) =>
                  openClampedToolbarPopover('mathInsert', e.currentTarget, { w: 288, h: 245 })
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  toolbarPopover === 'mathInsert'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
                title="Insert KaTeX Math Equation (Inline or Block)"
              >
                <Sigma className="w-3.5 h-3.5" /> Math
              </button>
              {toolbarPopover === 'mathInsert' && (
                <div
                  data-floating-popover="true"
                  data-testid="math-insert-popover"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : { position: 'fixed', left: '12px', top: '100px', width: '288px' }
                  }
                  className="z-[70] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between font-extrabold text-[11px] text-indigo-600 dark:text-indigo-400">
                    <span>KaTeX Formula Builder</span>
                    <button
                      type="button"
                      aria-label="Close Math Builder"
                      onClick={() => setToolbarPopover(null)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {['\\frac{a}{b}', '\\sqrt{x}', '\\sum_{i=1}^{n}', '\\int_{0}^{1}', '\\alpha', '\\beta', '\\Delta', '\\pm', '\\le', '\\ge', '\\neq', '\\rightarrow'].map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => setMathLatexDraft((prev) => `${prev}${prev ? ' ' : ''}${sym}`)}
                        className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-[10px] hover:border-indigo-400 cursor-pointer"
                      >
                        {sym.replace(/\\/g, '').slice(0, 6)}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={mathLatexDraft}
                    onChange={(e) => setMathLatexDraft(e.target.value)}
                    placeholder="LaTeX expression..."
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleInsertMathEquation(false)}
                      className="py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
                    >
                      Inline ($...$)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertMathEquation(true)}
                      className="py-1.5 rounded-lg bg-indigo-600 text-white font-bold text-[11px] cursor-pointer hover:bg-indigo-700"
                    >
                      Block ($$...$$)
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Document Outline / TOC Popover */}
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="toolbar-outline-btn"
                aria-label="Note Outline"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) =>
                  openClampedToolbarPopover('outline', e.currentTarget, { w: 260, h: 300 })
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  toolbarPopover === 'outline'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
                title="Jump to Headings & Annotation Boxes"
              >
                <ListTree className="w-3.5 h-3.5" /> Outline
              </button>
              {toolbarPopover === 'outline' && (
                <div
                  data-floating-popover="true"
                  data-testid="note-outline-popover"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : { position: 'fixed', left: '12px', top: '100px', width: '260px' }
                  }
                  className="z-[70] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Note Outline
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOutlineDrawerOpen((v) => !v);
                        setToolbarPopover(null);
                      }}
                      className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      {outlineDrawerOpen ? 'Hide Side Panel' : 'Pin Side Panel'}
                    </button>
                  </div>
                  {(() => {
                    const liveHtml = editorRef.current?.innerHTML || note.contentHtml || '';
                    const headings = extractNoteOutlineHeadings(liveHtml);
                    if (headings.length === 0) {
                      return (
                        <div className="p-2 text-[11px] text-slate-400">
                          Add H1/H2/H3 headings or Annotation Boxes to generate a live outline.
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-0.5 max-h-56 overflow-y-auto">
                        {headings.map((item) => {
                          const isActive = item.index === activeOutlineIndex;
                          return (
                            <button
                              key={`${item.kind}-${item.index}`}
                              type="button"
                              data-active={isActive ? 'true' : 'false'}
                              onClick={() => handleJumpToOutlineItem(item.index)}
                              className={`w-full text-left px-2 py-1 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                                isActive
                                  ? 'bg-indigo-600 text-white font-semibold'
                                  : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                              }`}
                              style={{ paddingLeft: `${8 + (item.level - 1) * 10}px` }}
                            >
                              <span
                                className={`text-[9px] font-mono uppercase px-1 rounded shrink-0 ${
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-300'
                                }`}
                              >
                                {item.kind === 'callout' ? 'Box' : item.kind}
                              </span>
                              <span className="truncate font-medium">{item.text}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label="Insert Link"
              onMouseDown={(e) => e.preventDefault()}
              onClick={openSafeLinkModal}
              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-indigo-600 dark:text-indigo-400 cursor-pointer shrink-0"
              title="Insert Web Link"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Insert Image"
              onMouseDown={(e) => e.preventDefault()}
              onClick={openSafeImageModal}
              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 cursor-pointer shrink-0"
              title="Insert Image (Upload or URL)"
            >
              <ImagePlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Toggle inline quick sketch pad"
              data-testid="toggle-inline-sketch-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (isLocked) {
                  showToast('Unlock note to draw inline sketches', 'info');
                  return;
                }
                setSketchPadOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                sketchPadOpen
                  ? 'bg-rose-600 text-white'
                  : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
              }`}
              title="Inline Quick Freehand Sketch Pad"
            >
              <PenTool className="w-3.5 h-3.5" /> Sketch
            </button>
            <button
              type="button"
              aria-label={isRecordingVoice ? 'Stop voice memo recording' : 'Record voice memo'}
              data-testid="voice-memo-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void toggleVoiceRecording()}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                isRecordingVoice
                  ? 'bg-amber-600 text-white animate-pulse'
                  : 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
              }`}
              title="Record or attach Voice Memo"
            >
              {isRecordingVoice ? (
                <>
                  <Square className="w-3 h-3" /> Stop ({formattedVoiceTimer})
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" /> Voice
                </>
              )}
            </button>

            {/* Interactive 6x6 Table Grid Picker */}
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="toolbar-table-grid-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) =>
                  openClampedToolbarPopover('tableGrid', e.currentTarget, { w: 180, h: 190 })
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  toolbarPopover === 'tableGrid'
                    ? 'bg-indigo-600 text-white'
                    : 'hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
                title="Insert Table (Choose Dimensions)"
              >
                <Table className="w-3.5 h-3.5" /> Table
              </button>
              {toolbarPopover === 'tableGrid' && (
                <div
                  data-floating-popover="true"
                  data-testid="table-size-grid-popover"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : { position: 'fixed', left: '12px', top: '100px', width: '180px' }
                  }
                  className="z-[70] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-[10px] font-extrabold text-slate-600 dark:text-slate-300">
                    <span>Insert Table</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {tableHoverDims.rows} × {tableHoverDims.cols}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {Array.from({ length: 6 }, (_, rIdx) =>
                      Array.from({ length: 6 }, (_, cIdx) => {
                        const r = rIdx + 1;
                        const c = cIdx + 1;
                        const active =
                          r <= tableHoverDims.rows && c <= tableHoverDims.cols;
                        return (
                          <button
                            key={`${r}-${c}`}
                            type="button"
                            aria-label={`Insert ${r} by ${c} table`}
                            data-testid={`table-grid-cell-${r}-${c}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setTableHoverDims({ rows: r, cols: c })}
                            onClick={() => {
                              setToolbarPopover(null);
                              insertHtmlBlock(buildTableHtml(r, c));
                            }}
                            className={`w-5 h-5 rounded border cursor-pointer transition-colors ${
                              active
                                ? 'bg-indigo-600 border-indigo-600'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                            }`}
                          />
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setEditingMermaidTarget(null);
                setEditingMermaidSource(undefined);
                setDiagramModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-violet-600 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <GitBranch className="w-3.5 h-3.5" /> Diagram
            </button>

            {/* Single Consolidated Universal Annotation Box Button + Custom Name / Preset / Color Popover */}
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="toolbar-annotation-box-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) =>
                  openClampedToolbarPopover('annotationBox', e.currentTarget, { w: 312, h: 650 })
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold cursor-pointer whitespace-nowrap border shrink-0 ${
                  toolbarPopover === 'annotationBox'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
                }`}
                title="Insert Universal Annotation Box (Formula, Trap, High-Yield, Cite Doc, Code & Rule, Key Quote, or Custom)"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                  style={{ backgroundColor: annotationDraftColor }}
                />
                <Box className="w-3.5 h-3.5" />
                <span>Annotation Box</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {toolbarPopover === 'annotationBox' && (
                <div
                  data-floating-popover="true"
                  data-testid="annotation-box-popover"
                  style={
                    popoverPos
                      ? {
                          position: 'fixed',
                          left: `${popoverPos.left}px`,
                          top: `${popoverPos.top}px`,
                          width: `${popoverPos.width}px`,
                          maxHeight: `${popoverPos.maxHeight}px`,
                        }
                      : {
                          position: 'fixed',
                          left: '8px',
                          top: '64px',
                          width: '308px',
                          maxHeight: 'calc(100vh - 16px)',
                        }
                  }
                  className="z-[70] flex flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#1f2127] text-slate-100 shadow-2xl p-3 gap-2.5"
                >
                  <div className="flex items-center justify-between shrink-0">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-indigo-400" />
                      Universal Annotation Box
                    </span>
                    <button
                      type="button"
                      aria-label="Close Annotation Box designer"
                      onClick={() => setToolbarPopover(null)}
                      className="p-1 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Scrollable Middle Controls so Header & Insert Footer Never Clip Off-Screen */}
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
                    {/* Quick Callout Presets */}
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Presets
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ANNOTATION_BOX_PRESETS.map((preset) => {
                          const active =
                            annotationDraftTitle.trim().toLowerCase() === preset.label.toLowerCase();
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              data-testid={`annotation-preset-${preset.id}`}
                              onClick={() => {
                                setAnnotationDraftTitle(preset.label);
                                setAnnotationDraftColor(preset.color);
                              }}
                              style={
                                active
                                  ? { backgroundColor: '#ffffff', color: '#0f172a', borderColor: '#ffffff' }
                                  : undefined
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                                active
                                  ? ''
                                  : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/15'
                              }`}
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: preset.color }}
                              />
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Custom Box Name Input */}
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Box Title / Custom Name
                      </label>
                      <input
                        type="text"
                        data-testid="annotation-box-title-input"
                        data-transparent-input="true"
                        value={annotationDraftTitle}
                        onChange={(e) => setAnnotationDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            saveRecentColorGlobal(annotationDraftColor);
                            setToolbarPopover(null);
                            insertHtmlBlock(
                              buildUniversalAnnotationBoxHtml({
                                title: annotationDraftTitle,
                                color: annotationDraftColor,
                                bodyHtml: '<p><br></p>',
                              }),
                              savedFormatRangeRef.current,
                              { isBlock: true, focusInsideCallout: true }
                            );
                          }
                        }}
                        placeholder="e.g. Formula, Exam Trap, Ratio Rule..."
                        style={{ backgroundColor: 'rgba(0, 0, 0, 0.35)', color: '#f8fafc' }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-white/20 text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                      />
                    </div>

                    {/* Pro Color Picker for Annotation Box */}
                    <div className="flex justify-center">
                      <ProColorPicker
                        testId="annotation-pro-color-picker"
                        value={annotationDraftColor}
                        onChange={setAnnotationDraftColor}
                        className="w-full border-white/10 shadow-none bg-black/20"
                      />
                    </div>
                  </div>

                  {/* Sticky Bottom Insert Action — Always Visible & Clickable */}
                  <div className="shrink-0 pt-1.5 border-t border-white/10">
                    <button
                      type="button"
                      data-testid="insert-annotation-box-btn"
                      onClick={() => {
                        saveRecentColorGlobal(annotationDraftColor);
                        setToolbarPopover(null);
                        insertHtmlBlock(
                          buildUniversalAnnotationBoxHtml({
                            title: annotationDraftTitle,
                            color: annotationDraftColor,
                            bodyHtml: '<p><br></p>',
                          }),
                          savedFormatRangeRef.current,
                          { isBlock: true, focusInsideCallout: true }
                        );
                      }}
                      className="w-full py-2 rounded-xl text-xs font-extrabold shadow-md cursor-pointer transition-opacity hover:opacity-95"
                      style={{
                        backgroundColor: annotationDraftColor || '#4f46e5',
                        color: getContrastColor(annotationDraftColor || '#4f46e5'),
                      }}
                    >
                      Insert “{annotationDraftTitle.trim() || 'Note'}” Box
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleInsertTimestamp}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              title="Insert current study timestamp"
            >
              <Clock className="w-3.5 h-3.5" /> Stamp
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSlashCoords(null);
                setSlashOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <PlusSquare className="w-3.5 h-3.5" /> Blocks (/)
            </button>

            <button
              type="button"
              data-testid="toolbar-find-replace-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFindOpen((v) => {
                  const next = !v;
                  if (next) {
                    window.setTimeout(() => findInputRef.current?.focus(), 20);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                findOpen
                  ? 'bg-indigo-600 text-white'
                  : 'hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
              title="Find & Replace (Ctrl+F)"
            >
              <Search className="w-3.5 h-3.5" /> Find
            </button>

            <button
              type="button"
              data-testid="toolbar-copy-markdown-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleCopyMarkdown()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              title="Copy Note as Clean Markdown"
            >
              <FileText className="w-3.5 h-3.5" /> MD
            </button>

            <button
              type="button"
              data-testid="notes-ai-assist-trigger"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => openAiAssistModal('Explain This')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" /> AI Assist
            </button>
          </ResponsiveScrollToolRow>
        </div>
      )}

      {/* Find & Replace Bar (Ctrl+F) */}
      {findOpen && (
        <div className="no-print px-2.5 sm:px-3 py-1.5 border-b border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/35 shrink-0 min-w-0 w-full max-w-full overflow-hidden">
          <ResponsiveScrollToolRow
            wrapped={wrapNoteToolbars}
            containerWidth={editorContainerWidth}
            testId="notes-find-replace-bar"
            rowClassName="gap-2 text-xs"
          >
          <div className="flex items-center gap-1.5 shrink-0 min-w-[175px] sm:flex-1">
            <Search className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Find text in note..."
              className="w-36 sm:w-auto sm:flex-1 px-2 py-1 rounded border text-xs bg-white dark:bg-slate-900"
            />
            <span className="font-mono text-[10px] text-slate-500 px-1.5 shrink-0 tabular-nums whitespace-nowrap">
              {findQuery ? `${findMatchCount} found` : '0 found'}
            </span>
          </div>
          <input
            type="text"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Replace with..."
            className="w-36 sm:w-48 px-2 py-1 rounded border text-xs bg-white dark:bg-slate-900 shrink-0"
          />
          <button
            type="button"
            onClick={() => setFindMatchCase((v) => !v)}
            className={`px-2 py-1 rounded border text-[11px] font-bold cursor-pointer shrink-0 whitespace-nowrap ${
              findMatchCase
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
            }`}
            title="Toggle Case Sensitive Match"
          >
            Aa
          </button>
          <button
            type="button"
            data-testid="find-replace-one-btn"
            onClick={() => handleFindReplaceStep(false)}
            className="px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-semibold hover:border-indigo-400 cursor-pointer shrink-0 whitespace-nowrap"
          >
            Replace Next
          </button>
          <button
            type="button"
            data-testid="find-replace-all-btn"
            onClick={() => handleFindReplaceStep(true)}
            className="px-2.5 py-1 rounded bg-indigo-600 text-white font-bold hover:bg-indigo-700 cursor-pointer shrink-0 whitespace-nowrap"
          >
            Replace All
          </button>
          <button
            type="button"
            aria-label="Close Find & Replace"
            onClick={() => setFindOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          </ResponsiveScrollToolRow>
        </div>
      )}

      {/* Voice Memo Fallback Bar */}
      {voiceFallbackOpen && (
        <div className="no-print mx-3 mt-2 p-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="text-amber-800 dark:text-amber-200">
            Microphone access unavailable or blocked. Attach an audio file (`.mp3` / `.wav` / `.webm`) or close.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => voiceFileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold cursor-pointer"
            >
              <Upload className="w-3 h-3" /> Upload Audio
            </button>
            <input
              ref={voiceFileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={handleAttachAudioFile}
            />
            <button
              type="button"
              onClick={() => setVoiceFallbackOpen(false)}
              className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Inline Quick Freehand Sketch Pad */}
      {sketchPadOpen && !isLocked && (
        <InlineSketchPad
          onSaveSketch={(dataUrl) => {
            insertHtmlBlock(
              `<p><img data-sketch-embed="true" src="${dataUrl}" alt="Quick Note Sketch" /></p><p data-after-block="true"><br></p>`,
              undefined,
              { isBlock: false }
            );
            setSketchPadOpen(false);
            showToast('Inserted freehand sketch into note', 'success');
          }}
          onCancel={() => setSketchPadOpen(false)}
        />
      )}

      {/* Unified Table-Like Editing Bar for ALL Inserted Study Blocks */}
      {activeBlockType && !isLocked && (
        <div
          ref={blockToolbarRef}
          data-testid="block-table-toolbar"
          className="no-print px-2.5 sm:px-3 py-1.5 border-b border-indigo-200 dark:border-indigo-900 bg-indigo-50/80 dark:bg-indigo-950/35 flex flex-nowrap items-center justify-between gap-2 overflow-x-auto scrollbar-none text-xs shrink-0 relative min-w-0 w-full max-w-full"
        >
          <div className="inline-flex flex-nowrap items-center divide-x divide-indigo-200 dark:divide-indigo-800 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 overflow-visible shadow-2xs shrink-0">
            <span className="px-2.5 py-1 font-extrabold text-indigo-700 dark:text-indigo-300 uppercase text-[10px] bg-indigo-50/70 dark:bg-indigo-950/50 rounded-l-lg shrink-0 whitespace-nowrap">
              {activeBlockType === 'callout' ? 'Box' : activeBlockType}
            </span>

            {activeBlockType === 'callout' && (
              <div className="flex flex-nowrap items-center gap-1.5 px-2 py-1 relative shrink-0">
                <input
                  type="text"
                  data-testid="active-callout-title-input"
                  value={activeCalloutMeta.title}
                  onChange={(e) => handleUpdateUniversalCallout({ title: e.target.value })}
                  placeholder="Box Title..."
                  className="w-28 sm:w-36 px-2 py-0.5 rounded border text-[11px] font-bold shrink-0"
                />
                <select
                  aria-label="Switch annotation box preset"
                  value=""
                  onChange={(e) => {
                    const preset = ANNOTATION_BOX_PRESETS.find((p) => p.id === e.target.value);
                    if (preset) {
                      handleUpdateUniversalCallout({ title: preset.label, color: preset.color });
                    }
                  }}
                  className="px-1.5 py-0.5 rounded border text-[10px] font-semibold max-w-[110px] shrink-0"
                >
                  <option value="">Preset...</option>
                  {ANNOTATION_BOX_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <div className="relative flex items-center shrink-0">
                  <RainbowColorButton
                    testId="active-callout-color-trigger"
                    color={activeCalloutMeta.color}
                    size="sm"
                    active={toolbarPopover === 'activeCalloutColor'}
                    title="Customize Annotation Box Color"
                    onClick={(e) =>
                      openClampedToolbarPopover('activeCalloutColor', e.currentTarget, {
                        w: 268,
                        h: 375,
                      })
                    }
                  />
                  {toolbarPopover === 'activeCalloutColor' && (
                    <div
                      data-floating-popover="true"
                      style={
                        popoverPos
                          ? {
                              position: 'fixed',
                              left: `${popoverPos.left}px`,
                              top: `${popoverPos.top}px`,
                              width: `${popoverPos.width}px`,
                              maxHeight: `${popoverPos.maxHeight}px`,
                            }
                          : { position: 'fixed', left: '12px', top: '100px', maxHeight: '78vh' }
                      }
                      className="z-[70] overflow-y-auto rounded-2xl shadow-2xl"
                    >
                      <ProColorPicker
                        testId="active-callout-pro-color-picker"
                        value={activeCalloutMeta.color}
                        onChange={(nextColor) =>
                          handleUpdateUniversalCallout({ color: nextColor }, { commitMode: 'schedule' })
                        }
                        onCommitEnd={() => commitEditorHtml()}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeBlockType === 'table' && (
              <div className="flex flex-nowrap items-center divide-x divide-slate-200 dark:divide-slate-800 shrink-0">
                <button type="button" onClick={() => handleTableEdit('rowAbove')} className="px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap">+Row↑</button>
                <button type="button" onClick={() => handleTableEdit('rowBelow')} className="px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap">+Row↓</button>
                <button type="button" onClick={() => handleTableEdit('colLeft')} className="px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap">+Col←</button>
                <button type="button" onClick={() => handleTableEdit('colRight')} className="px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap">+Col→</button>
                <button type="button" onClick={() => handleTableEdit('toggleStriped')} className="px-2 py-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 cursor-pointer shrink-0 whitespace-nowrap">Stripe</button>
                <button type="button" onClick={() => handleTableEdit('toggleHeader')} className="px-2 py-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 cursor-pointer shrink-0 whitespace-nowrap">Header</button>
                <button type="button" onClick={() => handleTableEdit('delRow')} className="px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0 whitespace-nowrap">Del Row</button>
                <button type="button" onClick={() => handleTableEdit('delCol')} className="px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0 whitespace-nowrap">Del Col</button>
              </div>
            )}

            {activeBlockType === 'mermaid' && (
              <>
                <button
                  type="button"
                  data-testid="edit-selected-diagram-btn"
                  onClick={() => handleOpenMermaidEditorForBlock()}
                  className="px-2.5 py-1 text-[11px] font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/30 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Edit Diagram
                </button>
                <button
                  type="button"
                  onClick={handleFlipMermaidDirection}
                  className="px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  Flip TD / LR
                </button>
              </>
            )}

            {activeBlockType === 'toggle' && (
              <div className="flex flex-nowrap items-center gap-1.5 px-1.5 py-0.5 shrink-0">
                <input
                  type="text"
                  data-testid="active-toggle-title-input"
                  value={activeToggleMeta.title}
                  onChange={(e) => handleUpdateToggleBlock({ title: e.target.value })}
                  placeholder="Section heading..."
                  className="w-36 sm:w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-400 shrink-0"
                />
                <div className="flex items-center gap-1 shrink-0">
                  {[
                    { id: 'default', label: 'Default slate', swatch: '#94a3b8' },
                    { id: '#4f46e5', label: 'Indigo', swatch: '#4f46e5' },
                    { id: '#10b981', label: 'Emerald', swatch: '#10b981' },
                    { id: '#f59e0b', label: 'Amber', swatch: '#f59e0b' },
                    { id: '#f43f5e', label: 'Rose', swatch: '#f43f5e' },
                    { id: '#0ea5e9', label: 'Sky', swatch: '#0ea5e9' },
                    { id: '#8b5cf6', label: 'Violet', swatch: '#8b5cf6' },
                  ].map((item) => {
                    const isActive =
                      item.id === 'default'
                        ? !activeToggleMeta.color
                        : activeToggleMeta.color.toLowerCase() === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`toggle-color-swatch-${item.id.replace('#', '')}`}
                        onClick={() => handleUpdateToggleBlock({ color: item.id })}
                        title={item.label}
                        className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                          isActive
                            ? 'ring-2 ring-indigo-500 ring-offset-1 scale-110 border-white dark:border-slate-900'
                            : 'border-slate-300 dark:border-slate-600 hover:scale-110'
                        }`}
                        style={{ backgroundColor: item.swatch }}
                      />
                    );
                  })}
                  <RainbowColorButton
                    testId="active-toggle-color-trigger"
                    color={activeToggleMeta.color || '#4f46e5'}
                    active={toolbarPopover === 'activeToggleColor'}
                    title="Custom toggle color picker"
                    size="sm"
                    onClick={(e) =>
                      openClampedToolbarPopover('activeToggleColor', e.currentTarget, {
                        w: 268,
                        h: 375,
                      })
                    }
                  />
                  {activeToggleMeta.color && (
                    <button
                      type="button"
                      data-testid="active-toggle-color-reset"
                      onClick={() => handleUpdateToggleBlock({ color: 'default' })}
                      className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      title="Reset toggle color"
                    >
                      Reset
                    </button>
                  )}
                  {toolbarPopover === 'activeToggleColor' && (
                    <div
                      data-floating-popover="true"
                      style={
                        popoverPos
                          ? {
                              position: 'fixed',
                              left: `${popoverPos.left}px`,
                              top: `${popoverPos.top}px`,
                              width: `${popoverPos.width}px`,
                              maxHeight: `${popoverPos.maxHeight}px`,
                            }
                          : { position: 'fixed', left: '12px', top: '100px', maxHeight: '78vh' }
                      }
                      className="z-[70] overflow-y-auto rounded-2xl shadow-2xl"
                    >
                      <ProColorPicker
                        testId="active-toggle-pro-color-picker"
                        value={activeToggleMeta.color || '#4f46e5'}
                        onChange={(nextColor) =>
                          handleUpdateToggleBlock({ color: nextColor }, { commitMode: 'schedule' })
                        }
                        onCommitEnd={() => commitEditorHtml()}
                      />
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const det = activeBlockRef.current as HTMLDetailsElement | null;
                    if (det) {
                      det.open = !det.open;
                      commitEditorHtml();
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ChevronDown className="w-3 h-3" /> Open/Close
                </button>
              </div>
            )}

            {activeBlockType === 'media' && (
              <div
                data-testid="image-quick-action-bar"
                className="flex flex-nowrap items-center divide-x divide-slate-200 dark:divide-slate-800 shrink-0"
              >
                <div className="flex items-center divide-x divide-slate-200 dark:divide-slate-800 shrink-0">
                  {[
                    { label: 'Sm', w: '35%' },
                    { label: 'Md', w: '60%' },
                    { label: 'Lg', w: '82%' },
                    { label: 'Full', w: '100%' },
                  ].map((sz) => (
                    <button
                      key={sz.label}
                      type="button"
                      onClick={() => handleResizeActiveMedia(sz.w)}
                      className={`px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                        activeMediaMeta.widthPct === sz.w
                          ? 'bg-indigo-600 text-white'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      title={`Resize to ${sz.w} width`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>

                {activeMediaMeta.kind === 'image' && (
                  <>
                    <div className="flex items-center px-1 gap-0.5 shrink-0">
                      {(
                        [
                          { id: 'left', icon: AlignLeft, label: 'Align left' },
                          { id: 'center', icon: AlignCenter, label: 'Center image' },
                          { id: 'right', icon: AlignRight, label: 'Align right' },
                        ] as const
                      ).map((al) => {
                        const Icon = al.icon;
                        return (
                          <button
                            key={al.id}
                            type="button"
                            aria-label={al.label}
                            title={al.label}
                            onClick={() => handleAlignActiveMedia(al.id)}
                            className={`p-1 rounded cursor-pointer ${
                              activeMediaMeta.align === al.id
                                ? 'bg-indigo-600 text-white'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      data-testid="image-quick-line-below-btn"
                      onClick={() => handleBlockAction('lineBelow')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer whitespace-nowrap shrink-0"
                      title="Place cursor / insert writable line below this image (or press Enter / ArrowDown)"
                    >
                      <CornerDownLeft className="w-3 h-3 text-indigo-600 dark:text-indigo-400" /> Line Below
                    </button>

                    <button
                      type="button"
                      data-testid="image-quick-rotate-btn"
                      onClick={handleRotateActiveImage90}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                      title="Rotate image 90° clockwise"
                    >
                      <RotateCw className="w-3 h-3 text-indigo-600" /> Rotate
                    </button>

                    <button
                      type="button"
                      data-testid="image-quick-annotate-btn"
                      onClick={() => {
                        const imgEl = getActiveImageEl();
                        if (imgEl?.src) setImageAnnotateSrc(imgEl.src);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer whitespace-nowrap shrink-0"
                      title="Draw highlights or marks directly on this image"
                    >
                      <PenTool className="w-3 h-3" /> Draw
                    </button>

                    <div className="px-1.5 py-0.5 flex items-center gap-1 shrink-0">
                      <input
                        type="text"
                        data-testid="image-quick-caption-input"
                        value={activeMediaMeta.caption}
                        onChange={(e) => handleUpdateActiveMediaCaption(e.target.value)}
                        placeholder={activeMediaMeta.isYtFigure ? 'Note label...' : 'Caption / alt...'}
                        className="w-24 sm:w-32 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10.5px] font-medium"
                      />
                    </div>

                    <button
                      type="button"
                      data-testid="image-quick-replace-btn"
                      onClick={() => mediaReplaceInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                      title="Replace with another image"
                    >
                      <Upload className="w-3 h-3 text-emerald-600" /> Replace
                    </button>
                    <input
                      ref={mediaReplaceInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleReplaceActiveImageFile}
                    />

                    <button
                      type="button"
                      data-testid="image-quick-download-btn"
                      onClick={handleDownloadActiveImage}
                      className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      title="Download image"
                      aria-label="Download image"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="inline-flex items-center divide-x divide-indigo-200 dark:divide-indigo-800 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => handleBlockAction('lineAbove')}
              className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap"
              title="Insert writable line above this block"
            >
              <Plus className="w-3 h-3" /> Line ↑
            </button>
            <button
              type="button"
              data-testid="block-insert-line-below-btn"
              onClick={() => handleBlockAction('lineBelow')}
              className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 cursor-pointer shrink-0 whitespace-nowrap"
              title="Insert writable line below this block (or press Ctrl+Enter)"
            >
              <Plus className="w-3 h-3" /> Line Below
            </button>
            <button type="button" onClick={() => handleBlockAction('up')} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0" title="Move Block Up">
              <ArrowUp className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => handleBlockAction('down')} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0" title="Move Block Down">
              <ArrowDown className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => handleBlockAction('duplicate')} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0" title="Duplicate Block">
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              data-testid="block-delete-btn"
              onClick={() => handleBlockAction('delete')}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0 whitespace-nowrap"
              title="Delete Block"
            >
              <Trash2 className="w-3 h-3" /> Delete
            </button>
          </div>
        </div>
      )}

      {/* Note Editor Surface + Synchronized Collapsible Outline Drawer + Focus Writing Mode */}
      <div
        ref={editorContainerRef}
        className={`no-print flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative ${
          focusWritingMode
            ? 'fixed inset-0 z-40 bg-slate-50 dark:bg-slate-950'
            : ''
        }`}
      >
        {focusWritingMode && (
          <div
            data-testid="notes-focus-mode-bar"
            className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0"
          >
            <div className="flex items-center gap-3 text-xs">
              <span className="font-display font-bold text-slate-900 dark:text-white truncate max-w-[260px]">
                {note.title || 'Untitled Note'}
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {noteStats.words} words · ~{noteStats.readingMins} min read
              </span>
            </div>
            <button
              type="button"
              data-testid="exit-focus-writing-btn"
              onClick={() => setFocusWritingMode(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-bold cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" /> Exit Focus
            </button>
          </div>
        )}

        <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden relative">
          {/* Synchronized Collapsible Document Outline Side Drawer (LEFT Side; overlay in compact split & floating modes) */}
          {isOutlineVisible && (
            <aside
              data-testid="note-outline-drawer"
              className={`${
                compact
                  ? 'w-44 sm:w-52 absolute inset-y-0 left-0 z-30 shadow-2xl'
                  : 'w-60 max-sm:absolute max-sm:inset-y-0 max-sm:left-0 max-sm:z-30 max-sm:shadow-2xl'
              } border-r border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex flex-col shrink-0 overflow-hidden`}
            >
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-bold">
                <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                  <ListTree className="w-3.5 h-3.5 text-indigo-600" />
                  Document Outline
                </span>
                <button
                  type="button"
                  aria-label="Close document outline drawer"
                  onClick={() => setOutlineVisible(false)}
                  className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div ref={outlineDrawerListRef} className="flex-1 overflow-y-auto p-2 space-y-1 text-xs">
                {outlineHeadings.length === 0 ? (
                  <p className="p-3 text-[11px] text-slate-500 leading-relaxed">
                    Add H1/H2/H3 headings or Annotation Boxes to navigate this document cleanly.
                  </p>
                ) : (
                  outlineHeadings.map((item) => {
                    const isActive = item.index === activeOutlineIndex;
                    return (
                      <button
                        key={`${item.kind}-${item.index}`}
                        type="button"
                        data-testid={`note-outline-item-${item.index}`}
                        data-outline-idx={item.index}
                        data-active={isActive ? 'true' : 'false'}
                        onClick={() => {
                          handleJumpToOutlineItem(item.index);
                        }}
                        style={{ paddingLeft: `${8 + (item.level - 1) * 10}px` }}
                        className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-indigo-600 text-white font-semibold'
                            : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span
                          className={`text-[9px] font-mono uppercase px-1 rounded shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-300'
                          }`}
                        >
                          {item.kind === 'callout' ? 'Box' : item.kind}
                        </span>
                        <span className="truncate">{item.text}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>
          )}

          <div
            ref={paperScrollRef}
            onScroll={syncOutlineScrollHighlight}
            onClick={(e) => {
              if (isLocked) return;
              const target = e.target as HTMLElement | null;
              const surface = editorRef.current;
              if (!surface || !target) return;
              if (surface.contains(target) || target.closest('.note-title-row')) return;
              const children = Array.from(surface.children) as HTMLElement[];
              if (children.length === 0) {
                const p = document.createElement('p');
                p.setAttribute('data-after-block', 'true');
                p.innerHTML = '<br>';
                surface.appendChild(p);
                commitEditorHtml();
                placeCaretInsideParagraph(p);
                return;
              }
              const last = children[children.length - 1];
              if (
                last.matches('.callout-block, table, details, blockquote, pre, [data-mermaid-src], hr, figure, img') ||
                Boolean(last.querySelector('img, audio'))
              ) {
                ensureLineAfterBlock(last);
              } else if (last.tagName === 'P' || last.tagName === 'DIV') {
                placeCaretInsideParagraph(last, true);
              } else {
                ensureLineAfterBlock(last);
              }
            }}
            className={`note-paper-scroller min-w-0 min-h-0 flex-1 overflow-y-auto w-full ${note.paperStyle || 'paper-mode-lines'}`}
          >
            <div className={focusWritingMode ? 'max-w-3xl mx-auto py-4 pb-[55vh]' : 'pb-[55vh]'}>
              {/* Relocated Transparent Note Title Below Toolbar */}
              <div className="note-title-row px-4 sm:px-8 pt-3 sm:pt-5 pb-1.5 sm:pb-2 border-b border-slate-200/40 dark:border-slate-700/35">
                <input
                  type="text"
                  aria-label="Note title"
                  data-testid="note-independent-title-input"
                  data-transparent-input="true"
                  readOnly={isLocked}
                  value={note.title}
                  onChange={(e) => updateNote(note.id, { title: e.target.value })}
                  className="w-full font-display font-extrabold text-lg sm:text-xl md:text-2xl bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400/55 dark:placeholder:text-slate-500/55 focus:outline-none border-0 p-0"
                  placeholder="Name this note — enter title..."
                />
              </div>

              <div
                ref={editorRef}
                contentEditable={!isLocked}
                suppressContentEditableWarning
                data-testid="rich-note-surface"
                data-placeholder="Write clean study notes here. Press anywhere to start typing, or type / for diagrams, annotation boxes, sketches & AI Assist..."
                onInput={handleEditorInput}
                onChange={(e) => {
                  const target = e.target as HTMLInputElement | null;
                  if (target && target.tagName === 'INPUT' && target.type === 'checkbox') {
                    if (target.checked) target.setAttribute('checked', '');
                    else target.removeAttribute('checked');
                    commitEditorHtml();
                  }
                }}
                onBlur={handleEditorBlur}
                onClick={(e) => {
                  handleEditorSurfaceClick(e);
                  syncOutlineToCursor(e.target as Node);
                }}
                onDoubleClick={handleEditorDoubleClick}
                onKeyUp={(e) => {
                  detectActiveBlock(e.target);
                  syncOutlineToCursor();
                }}
                onKeyDown={handleEditorKeyDown}
                style={{ fontSize: `${fontSizePx}px` }}
                className={`note-editor-surface leading-relaxed ${
                  isLocked ? 'opacity-90 cursor-default' : ''
                }`}
              />
            </div>
          </div>
        </div>

        {/* Categorized Slash Command Menu */}
        {slashOpen && (
          <div
            data-testid="notes-slash-menu"
            style={
              slashCoords
                ? { top: `${slashCoords.top}px`, left: `${slashCoords.left}px` }
                : { top: '8px', left: '12px' }
            }
            className="absolute z-40 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-1.5"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={slashQuery}
                onChange={(e) => setSlashQuery(e.target.value)}
                placeholder="Filter /commands..."
                className="flex-1 px-2.5 py-1 text-xs rounded-lg border"
              />
              <button
                type="button"
                aria-label="Close slash menu"
                onClick={() => {
                  setSlashOpen(false);
                  setSlashQuery('');
                  setSlashCoords(null);
                  slashTriggerRef.current = null;
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2 pr-0.5">
              {(['Text', 'Lists & Insert', 'Study', 'AI & Canvas'] as const).map((cat) => {
                const items = slashItems.filter((i) => i.category === cat);
                if (items.length === 0) return null;
                return (
                  <div key={cat} className="space-y-0.5">
                    <div className="px-2 text-[9px] font-extrabold uppercase tracking-wider text-indigo-500">
                      {cat}
                    </div>
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={item.action}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                      >
                        <span className="truncate">{item.label}</span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {item.trigger}
                        </span>
                      </button>
                    ))}
                  </div>
                );
              })}
              {slashItems.length === 0 && (
                <div className="p-3 text-center text-[11px] text-slate-400">
                  No matching slash command
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Upgraded Bottom Bar: Live Word / Char / Reading Time Stats + Accent Dots + Font Size + Reminder Scheduler + Snapshot + Export PDF */}
      {!compact && (
        <div
          data-testid="notes-bottom-status-bar"
          className="no-print px-2.5 sm:px-3 py-1 sm:py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex flex-nowrap overflow-x-auto scrollbar-none sm:flex-wrap sm:overflow-visible items-center sm:justify-between gap-2 text-[10px] sm:text-[11px] text-slate-500 shrink-0"
        >
          <div className="contents sm:flex sm:items-center sm:gap-2.5 font-mono sm:flex-wrap tabular-nums">
            <span data-testid="note-word-count" className="whitespace-nowrap shrink-0">{noteStats.words} words</span>
            <span data-testid="note-char-count" className="whitespace-nowrap shrink-0">{noteStats.chars} chars</span>
            <span data-testid="note-reading-time" className="whitespace-nowrap shrink-0">
              {noteStats.readingMins === 0 ? '0 min read' : `~${noteStats.readingMins} min read`}
            </span>
            {checklistStats.total > 0 && (
              <span
                data-testid="note-checklist-progress"
                className="font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0"
              >
                {checklistStats.done}/{checklistStats.total} tasks ({checklistStats.percent}%)
              </span>
            )}
            <span className="whitespace-nowrap shrink-0">{(note.snapshots || []).length} snapshots</span>
            <span className="hidden sm:inline whitespace-nowrap shrink-0">
              Saved {new Date(note.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>

          <div className="contents sm:flex sm:items-center sm:gap-2 sm:flex-wrap">
            {/* 5 Note Accent Color Dots */}
            <div className="flex items-center gap-1.5 shrink-0" aria-label="Note color accents">
              {NOTE_ACCENT_DOTS.map((dot) => (
                <button
                  key={dot.id}
                  type="button"
                  aria-label={`Set note accent ${dot.label}`}
                  onClick={() => updateNote(note.id, { color: dot.id })}
                  className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${dot.bgClass} ${
                    activeAccent === dot.id
                      ? `ring-2 ring-offset-1 ${dot.ringClass} scale-110`
                      : 'opacity-75 hover:opacity-100 hover:scale-110'
                  }`}
                  title={dot.label}
                />
              ))}
            </div>

            {/* Working Text Size Drag Bar (12px - 36px) */}
            <div
              className="inline-flex items-center gap-1.5 px-2 py-0.5 sm:py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
              aria-label="Editor text size"
            >
              <span className="text-[10px] font-extrabold text-slate-500">Aa</span>
              <input
                type="range"
                aria-label="Note text size slider"
                data-testid="note-font-size-slider"
                min={NOTE_FONT_SIZE_MIN}
                max={NOTE_FONT_SIZE_MAX}
                step={1}
                value={fontSizePx}
                onChange={(e) => updateNote(note.id, { fontSize: Number(e.target.value) })}
                className="w-16 sm:w-28 h-1.5 accent-indigo-600 cursor-pointer"
                title={`Adjust note text size (${NOTE_FONT_SIZE_MIN}px – ${NOTE_FONT_SIZE_MAX}px)`}
              />
              <span
                data-testid="note-font-size-readout"
                className="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums w-8 text-right"
              >
                {fontSizePx}px
              </span>
            </div>

            {/* Upgraded Note Reminder Scheduler */}
            <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-0.5 shrink-0">
              <Bell className={`w-3 h-3 ${note.reminder ? 'text-indigo-600' : 'text-slate-400'}`} />
              <input
                type="datetime-local"
                aria-label="Note study reminder"
                value={note.reminder || ''}
                onChange={(e) => updateNote(note.id, { reminder: e.target.value })}
                className="bg-transparent border-0 text-[10px] text-slate-700 dark:text-slate-300 outline-none cursor-pointer w-[124px] sm:w-auto"
              />
              {!note.reminder ? (
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(Date.now() + 86_400_000);
                    d.setHours(9, 0, 0, 0);
                    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
                    updateNote(note.id, { reminder: local });
                    showToast('Reminder scheduled for tomorrow 9:00 AM', 'success');
                  }}
                  className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-[9px] font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer shrink-0"
                  title="Schedule revision reminder for tomorrow 9:00 AM"
                >
                  +1d
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="Clear note reminder"
                  onClick={() => updateNote(note.id, { reminder: '' })}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  title="Clear reminder"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShieldOpen(true)}
                className="inline-flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 cursor-pointer whitespace-nowrap"
              >
                <History className="w-3.5 h-3.5 text-emerald-600" /> Snapshot
              </button>
              <button
                type="button"
                data-testid="note-export-pdf-btn"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 text-indigo-600" /> Export PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Link Insert Modal */}
      {linkModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleInsertLink}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm">Insert Web Link</h4>
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Display Label</label>
              <input
                type="text"
                value={linkTextInput}
                onChange={(e) => setLinkTextInput(e.target.value)}
                placeholder="e.g. ICAI Bare Act Reference"
                className="w-full px-3 py-1.5 rounded-lg border text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">URL</label>
              <input
                type="url"
                autoFocus
                required
                value={linkUrlInput}
                onChange={(e) => setLinkUrlInput(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-1.5 rounded-lg border text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Insert Link
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Image Insert Modal */}
      {imageModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleInsertImageUrl}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm">Insert Study Image</h4>
              <button
                type="button"
                onClick={() => setImageModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => imageFileInputRef.current?.click()}
              className="w-full py-3 px-4 rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/30 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" /> Upload Image File from Device
            </button>
            <input
              ref={imageFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadImageFile}
            />
            <div className="text-center text-[10px] font-bold uppercase text-slate-400">
              OR paste image URL
            </div>
            <input
              type="url"
              value={imageUrlInput}
              onChange={(e) => setImageUrlInput(e.target.value)}
              placeholder="https://example.com/diagram.png"
              className="w-full px-3 py-1.5 rounded-lg border text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImageModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!imageUrlInput.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
              >
                Insert URL
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Inline Image Annotator / Markup Modal */}
      {imageAnnotateSrc && (
        <div
          data-testid="image-annotate-modal"
          className="no-print fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 shadow-2xl space-y-3 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <PenTool className="w-4 h-4 text-rose-500" />
                <h4 className="font-display font-bold text-sm">Edit &amp; Annotate Image</h4>
              </div>
              <div className="flex items-center gap-1.5">
                {['#ef4444', '#4f46e5', '#10b981', '#f59e0b', '#0f172a', '#ffffff'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Pen color ${hex}`}
                    onClick={() => setImageAnnotateColor(hex)}
                    className={`w-5 h-5 rounded-full border cursor-pointer ${
                      imageAnnotateColor === hex
                        ? 'ring-2 ring-indigo-500 scale-110 border-white'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const c = imageAnnotateCanvasRef.current;
                    const ctx = c?.getContext('2d');
                    if (!c || !ctx || !imageAnnotateSrc) return;
                    const img = new Image();
                    img.crossOrigin = 'anonymous';
                    img.onload = () => ctx.drawImage(img, 0, 0, c.width, c.height);
                    img.src = imageAnnotateSrc;
                  }}
                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold cursor-pointer ml-1"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setImageAnnotateSrc(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-xl p-2">
              <canvas
                ref={(canvas) => {
                  imageAnnotateCanvasRef.current = canvas;
                  if (!canvas || !imageAnnotateSrc || canvas.dataset.loadedSrc === imageAnnotateSrc) return;
                  canvas.dataset.loadedSrc = imageAnnotateSrc;
                  const img = new Image();
                  img.crossOrigin = 'anonymous';
                  img.onload = () => {
                    const maxW = 920;
                    const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth || 640));
                    canvas.width = Math.max(200, Math.round((img.naturalWidth || 640) * scale));
                    canvas.height = Math.max(120, Math.round((img.naturalHeight || 360) * scale));
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                      ctx.lineCap = 'round';
                      ctx.lineJoin = 'round';
                    }
                  };
                  img.src = imageAnnotateSrc;
                }}
                onPointerDown={(e) => {
                  const c = imageAnnotateCanvasRef.current;
                  const ctx = c?.getContext('2d');
                  if (!c || !ctx) return;
                  c.setPointerCapture(e.pointerId);
                  imageAnnotateDrawRef.current = true;
                  const r = c.getBoundingClientRect();
                  const x = ((e.clientX - r.left) / Math.max(1, r.width)) * c.width;
                  const y = ((e.clientY - r.top) / Math.max(1, r.height)) * c.height;
                  ctx.beginPath();
                  ctx.moveTo(x, y);
                }}
                onPointerMove={(e) => {
                  if (!imageAnnotateDrawRef.current) return;
                  const c = imageAnnotateCanvasRef.current;
                  const ctx = c?.getContext('2d');
                  if (!c || !ctx) return;
                  const r = c.getBoundingClientRect();
                  const x = ((e.clientX - r.left) / Math.max(1, r.width)) * c.width;
                  const y = ((e.clientY - r.top) / Math.max(1, r.height)) * c.height;
                  ctx.strokeStyle = imageAnnotateColor;
                  ctx.lineWidth = Math.max(3, Math.round(c.width / 160));
                  ctx.lineTo(x, y);
                  ctx.stroke();
                }}
                onPointerUp={() => {
                  imageAnnotateDrawRef.current = false;
                }}
                className="max-w-full max-h-[62vh] rounded-lg shadow cursor-crosshair touch-none bg-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImageAnnotateSrc(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="image-annotate-apply-btn"
                onClick={() => {
                  const c = imageAnnotateCanvasRef.current;
                  const imgEl = getActiveImageEl();
                  if (!c || !imgEl) {
                    setImageAnnotateSrc(null);
                    return;
                  }
                  try {
                    const outUrl = c.toDataURL('image/jpeg', 0.92);
                    pushUndoSnapshot();
                    imgEl.src = outUrl;
                    commitEditorHtml();
                    pushUndoSnapshot();
                    showToast('Updated image in note', 'success');
                  } catch {
                    showToast('External image host blocks pixel editing; download & re-upload to annotate', 'info');
                  }
                  setImageAnnotateSrc(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
              >
                Apply Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notes AI Assist Review-Before-Insert Modal */}
      <NotesAiAssistModal
        open={aiAssistOpen}
        initialAction={aiAssistInitialAction}
        selectedText={aiAssistSourceText}
        hasSelectionRange={aiAssistHasRange}
        savedPersona={preferences.notesPersona || ''}
        isDarkTheme={isDarkTheme}
        onSavePersona={(personaStr) => updatePreferences({ notesPersona: personaStr })}
        onApplyResult={handleApplyAiResult}
        onClose={() => setAiAssistOpen(false)}
        onNotify={(msg, tone) => showToast(msg, tone)}
      />

      {/* Visual Mermaid Diagram Studio Modal (Create OR Edit Existing in Note) */}
      <MermaidDesignerModal
        open={diagramModalOpen}
        initialSource={editingMermaidSource}
        isEditingExisting={Boolean(editingMermaidTarget)}
        onClose={() => {
          setDiagramModalOpen(false);
          setEditingMermaidTarget(null);
          setEditingMermaidSource(undefined);
        }}
        onInsert={(src) => {
          if (editingMermaidTarget && editorRef.current?.contains(editingMermaidTarget)) {
            editingMermaidTarget.setAttribute('data-mermaid-src', src);
            editingMermaidTarget.removeAttribute('data-rendered');
            editingMermaidTarget.textContent = src;
            commitEditorHtml();
            renderMathAndDiagramsInElement(editorRef.current, isDarkTheme);
            setEditingMermaidTarget(null);
            setEditingMermaidSource(undefined);
            showToast('Updated diagram in note', 'success');
          } else {
            const escaped = src.replace(/"/g, '&quot;');
            insertHtmlBlock(`<div class="mermaid" data-mermaid-src="${escaped}">${src}</div>`);
            showToast('Inserted diagram into note', 'success');
          }
        }}
      />

      {/* Fullscreen A4 Drafting Studio Modal */}
      {a4ModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/85 p-1.5 sm:p-3 flex items-center justify-center">
          <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-700 shadow-2xl bg-[#0b1020]">
            <A4DraftingStudio
              noteId={note.id}
              mode="fullscreen"
              onClose={() => setA4ModalOpen(false)}
              onInsertImageToNote={(dataUrl) => {
                embedA4DataUrls([dataUrl]);
                setA4ModalOpen(false);
                showToast('Embedded A4 drawing into note', 'success');
              }}
              onInsertAllPagesToNote={(urls) => {
                embedA4DataUrls(urls);
                setA4ModalOpen(false);
                showToast(`Embedded ${urls.length} A4 page(s) into note`, 'success');
              }}
            />
          </div>
        </div>
      )}

      {/* Note Shield & Version History Preview-Before-Restore Modal */}
      {shieldOpen && (() => {
        const snaps = note.snapshots || [];
        const previewSnap =
          (selectedSnapshotId ? snaps.find((s) => s.id === selectedSnapshotId) : snaps[0]) || null;
        const previewText = previewSnap ? extractReadablePreviewText(previewSnap.contentHtml) : '';
        return (
          <div className="no-print fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4 max-h-[88vh] flex flex-col">
              <div className="flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  <h4 className="font-display font-bold text-sm">Note Shield &amp; Version History</h4>
                </div>
                <button
                  type="button"
                  aria-label="Close Shield Modal"
                  onClick={() => setShieldOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2.5 text-xs shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-emerald-800 dark:text-emerald-300">
                      IndexedDB Synced · {isLocked ? 'Locked (Read-Only)' : 'Editable'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Last saved {new Date(note.updatedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={exportSingleNoteJson}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3 h-3" /> Export JSON
                    </button>
                    {!isLocked && (
                      <>
                        <button
                          type="button"
                          onClick={() => shieldImportInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                        >
                          <Upload className="w-3 h-3" /> Import JSON
                        </button>
                        <input
                          ref={shieldImportInputRef}
                          type="file"
                          accept=".json,application/json"
                          className="hidden"
                          onChange={handleImportJsonIntoCurrentNote}
                        />
                      </>
                    )}
                  </div>
                </div>

                {/* Custom Snapshot Name Input + Save Button */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveNoteSnapshot(note.id, snapshotNameDraft.trim() || 'Manual Snapshot');
                    setSnapshotNameDraft('');
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    data-testid="shield-snapshot-name-input"
                    value={snapshotNameDraft}
                    onChange={(e) => setSnapshotNameDraft(e.target.value)}
                    placeholder="Name this snapshot (e.g. Pre-Amendment Revision)..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border text-xs bg-white dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    data-testid="shield-save-snapshot-btn"
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer shrink-0"
                  >
                    Save Snapshot
                  </button>
                </form>
              </div>

              <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-hidden">
                <div className="space-y-2 overflow-y-auto pr-1">
                  {snaps.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 border border-dashed rounded-xl">
                      No snapshots saved yet. Name a checkpoint above and click Save Snapshot.
                    </div>
                  ) : (
                    snaps.map((snap) => {
                      const activePreview = previewSnap?.id === snap.id;
                      return (
                        <div
                          key={snap.id}
                          onClick={() => setSelectedSnapshotId(snap.id)}
                          className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer ${
                            activePreview
                              ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                              : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{snap.reason || snap.title}</div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {snap.title} · {new Date(snap.ts).toLocaleString()}
                            </div>
                          </div>
                          <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                            Preview
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Snapshot Preview-Before-Restore Pane */}
                <div
                  data-testid="shield-snapshot-preview-pane"
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex flex-col justify-between gap-2 overflow-hidden text-xs"
                >
                  {previewSnap ? (
                    <>
                      <div className="space-y-1.5 overflow-y-auto pr-1">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {previewSnap.title || 'Untitled Note'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {new Date(previewSnap.ts).toLocaleString()} ·{' '}
                          {previewText ? previewText.split(/\s+/).filter(Boolean).length : 0} words
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {previewText || '(Empty snapshot content)'}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="shield-restore-preview-btn"
                        onClick={() => {
                          restoreNoteSnapshot(note.id, previewSnap.id);
                          setShieldOpen(false);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Restore This Version
                      </button>
                    </>
                  ) : (
                    <div className="m-auto text-center text-[11px] text-slate-400">
                      Select any saved snapshot on the left to inspect its contents before restoring.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Notes Commands Palette (Ctrl+K) */}
      {commandsOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/75 flex items-start justify-center pt-16 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <Command className="w-4 h-4 text-indigo-600 shrink-0" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Type a note or A4 command..."
                className="flex-1 text-xs border-0 focus:outline-none bg-transparent"
              />
              <button
                type="button"
                aria-label="Close Commands Palette"
                onClick={() => setCommandsOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {commandActions.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => {
                    setCommandsOpen(false);
                    setCommandQuery('');
                    cmd.run();
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs hover:bg-indigo-50 dark:hover:bg-indigo-950/30 cursor-pointer"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-100">{cmd.label}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500">
                    {cmd.tag}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
