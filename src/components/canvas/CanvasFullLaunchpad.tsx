import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowLeftRight,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  Clock,
  Columns2,
  Compass,
  Expand,
  Eye,
  FilePlus2,
  FileText,
  GitBranch,
  Globe,
  GraduationCap,
  GripHorizontal,
  HardDrive,
  HelpCircle,
  Layers,
  LayoutTemplate,
  ListChecks,
  Lock,
  Maximize2,
  Minimize2,
  Pencil,
  PenTool,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy, type CanvasLaunchpadMode } from '../../context/StudyContext';
import { isNativeAndroid } from '../../lib/androidBridge';
import {
  getDeviceMemorySnapshot,
  subscribeDeviceMemoryTelemetry,
  type DeviceMemorySnapshot,
} from '../../lib/deviceMemoryTelemetry';
import {
  evaluateWindowLifecyclePlan,
  getWindowActivitySnapshot,
  subscribeWindowActivity,
  type WindowLifecycleTier,
} from '../../lib/windowLifecycleEngine';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import {
  buildLaunchpadCatalog,
  type LaunchpadCatalogItem,
  type LaunchpadCategory,
} from '../../lib/canvasHelpers';
import { computeQuestStats, QUEST_TEMPLATES } from '../../lib/canvasQuestEngine';
import {
  BUILT_IN_WORKSPACE_TEMPLATES,
  clampFloatingRect,
  computeDefaultLaunchpadFloatRect,
  type WorkspaceBounds,
} from '../../lib/canvasWindowManager';
import {
  deriveOpenCanvasStageState,
  summarizeOpenCanvasSavedGroupPure,
} from '../../lib/openCanvasEngine';
import {
  BROWSER_HOME_SENTINEL,
  readPreferredSearchEngine,
  resolveBrowserInputToUrl,
} from '../../lib/canvasBrowserEngine';
import { parseLaunchpadUrl } from '../../lib/urlHelpers';
import { LaunchableCard, useActiveCardDragPayload } from '../common/useCardCanvasLaunch';
import type { CanvasTabKind } from '../../types/study';

export type LaunchDestination = 'split' | 'active-pane' | 'floating' | 'dock';

export interface LaunchpadDragPayload {
  kind: CanvasTabKind;
  entityId: string;
  title: string;
  url?: string;
  subjectId?: string;
  topicId?: string;
}

type ExtendedLaunchCategory =
  | LaunchpadCategory
  | 'running'
  | 'recent'
  | 'favorites'
  | 'quests'
  | 'spatial'
  | 'workspaces';

const CATEGORIES: Array<{ id: ExtendedLaunchCategory; label: string }> = [
  { id: 'all', label: 'All Materials' },
  { id: 'running', label: 'Open Apps' },
  { id: 'recent', label: 'Recent' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'quests', label: 'Study Quests' },
  { id: 'workspaces', label: 'Workspaces' },
  { id: 'notes', label: 'Notes' },
  { id: 'a4', label: 'A4 Studio' },
  { id: 'spatial', label: 'Spatial Desks' },
  { id: 'docs', label: 'PDFs & Uploads' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'links', label: 'Web & Drive' },
  { id: 'flashcards', label: 'Flashcards' },
  { id: 'mcqs', label: 'MCQs' },
  { id: 'tools', label: 'Study Tools' },
];

const BASE_DESTINATIONS: Array<{ id: LaunchDestination; label: string; hint: string }> = [
  { id: 'split', label: 'Split', hint: 'Open onto active Split Stage' },
  { id: 'active-pane', label: 'Focus', hint: 'Open focused solo on Stage' },
  { id: 'floating', label: 'Float', hint: 'Open as desktop floating window' },
  { id: 'dock', label: 'Dock', hint: 'Park directly in Bottom Hovering Dock' },
];

interface CanvasFullLaunchpadProps {
  open?: boolean;
  mode?: CanvasLaunchpadMode;
  onModeChange?: (mode: CanvasLaunchpadMode) => void;
  onClose?: () => void;
  stageBounds?: WorkspaceBounds;
  onDragPayloadChange?: (payload: LaunchpadDragPayload | null) => void;
}

export function CanvasFullLaunchpad({
  open,
  onClose,
  stageBounds,
  onDragPayloadChange,
}: CanvasFullLaunchpadProps) {
  const {
    subjects,
    topics,
    notes,
    resources,
    flashcards,
    mcqs,
    canvasWorkspace,
    launchpadMode,
    setLaunchpadMode,
    setCanvasLauncherOpen,
    openInCanvas,
    openMaterialInOpenCanvas,
    openCustomUrlInCanvas,
    openTopicAllResourcesInCanvas,
    openSpatialDeskInCanvas,
    deleteStudyBoard,
    removeRecentCanvasItem,
    clearRecentCanvasItems,
    createCustomQuest,
    generateQuestFromTopic,
    launchQuestStepInCanvas,
    deleteCustomQuest,
    restoreWorkspacePreset,
    saveWorkspacePreset,
    updateWorkspacePresetSnapshot,
    renameWorkspacePreset,
    deleteWorkspacePreset,
    applyWorkspaceTemplate,
    focusOpenCanvasSlot,
    moveTabBetweenSplitAndFloat,
    toggleMinimizeFloating,
    bringFloatingWindowFront,
    enterSoloFullScreen,
    switchOpenCanvasSides,
    toggleLiveFullView,
    closeCanvasTab,
    toggleCanvasTabLock,
    createNote,
    createAndOpenNoteInCanvas,
    addResource,
    createFlashcardDeck,
    createMcqDeck,
    deleteResource,
    updateNote,
    deleteFlashcardDeck,
    deleteMcqDeck,
    toggleFavoriteLaunchItem,
    recordLaunchItemUsage,
    showToast,
  } = useStudy();

  const [deviceMemory, setDeviceMemory] = useState<DeviceMemorySnapshot>(() =>
    getDeviceMemorySnapshot()
  );
  const [activityVersion, setActivityVersion] = useState(0);

  useEffect(() => {
    setDeviceMemory(getDeviceMemorySnapshot());
    setActivityVersion((v) => v + 1);
    const unsubMem = subscribeDeviceMemoryTelemetry(() => {
      setDeviceMemory(getDeviceMemorySnapshot());
    });
    const unsubAct = subscribeWindowActivity(() => {
      setActivityVersion((v) => v + 1);
    });
    return () => {
      unsubMem();
      unsubAct();
    };
  }, []);

  const runningLifecyclePlan = useMemo(
    () =>
      evaluateWindowLifecyclePlan({
        workspace: canvasWorkspace,
        inCanvasSection: true,
        isNativeAndroid: isNativeAndroid(),
        hardwareTier: deviceMemory.hardwareTier,
        pressureLevel: deviceMemory.pressureLevel,
        appBackgroundedSinceMs: deviceMemory.appBackgroundedSinceMs,
        lastActiveAtMap: getWindowActivitySnapshot(),
      }),
    [canvasWorkspace, deviceMemory, activityVersion]
  );

  const lockedTabIdSet = useMemo(
    () => new Set(canvasWorkspace.lockedTabIds || []),
    [canvasWorkspace.lockedTabIds]
  );

  const activeCardDrag = useActiveCardDragPayload();
  const effectiveMode = launchpadMode;
  const isVisible = open !== undefined ? open : launchpadMode !== 'closed';
  const handleClose = () => {
    if (onClose) onClose();
    else setCanvasLauncherOpen(false);
  };

  const initialCanvasMem = useMemo(() => getSectionMemory().canvas, []);
  const [query, setQuery] = useState(initialCanvasMem.launchpadQuery || '');
  const [urlTitle, setUrlTitle] = useState('');
  const [wasPastedUrl, setWasPastedUrl] = useState(false);
  const [subjectId, setSubjectId] = useState('all');
  const [topicId, setTopicId] = useState('');
  const [category, setCategory] = useState<ExtendedLaunchCategory>(() => {
    const k = initialCanvasMem.launchpadFilterKind;
    return CATEGORIES.some((c) => c.id === k) ? (k as ExtendedLaunchCategory) : 'all';
  });
  const [destination, setDestination] = useState<LaunchDestination>('split');
  const [previewItem, setPreviewItem] = useState<LaunchpadCatalogItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [quickCreator, setQuickCreator] = useState<'none' | 'note' | 'flashcard' | 'mcq'>('none');
  const [quickTitle, setQuickTitle] = useState('');
  const [saveGroupDraft, setSaveGroupDraft] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState('');

  useEffect(() => {
    patchSectionMemory('canvas', {
      launchpadQuery: query,
      launchpadFilterKind: category,
    });
  }, [query, category]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveBounds = useMemo<WorkspaceBounds>(
    () => ({
      width: Math.max(320, stageBounds?.width || 960),
      height: Math.max(260, stageBounds?.height || 600),
    }),
    [stageBounds?.height, stageBounds?.width]
  );

  const [floatRect, setFloatRect] = useState<{ x: number; y: number; w: number; h: number }>(() =>
    computeDefaultLaunchpadFloatRect(effectiveBounds)
  );
  const floatHasCustomRectRef = useRef(false);
  const floatInteractionRef = useRef<{
    kind: 'drag' | 'resize';
    pointerId: number;
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
  } | null>(null);

  useEffect(() => {
    setFloatRect((prev) => {
      if (!floatHasCustomRectRef.current) {
        return computeDefaultLaunchpadFloatRect(effectiveBounds);
      }
      return clampFloatingRect(prev, effectiveBounds, 320, 280);
    });
  }, [effectiveBounds]);

  useEffect(() => {
    if (isVisible && effectiveMode === 'floating' && !floatHasCustomRectRef.current) {
      setFloatRect(computeDefaultLaunchpadFloatRect(effectiveBounds));
    }
  }, [effectiveBounds, effectiveMode, isVisible]);

  const clampedFloatRect = useMemo(
    () => clampFloatingRect(floatRect, effectiveBounds, 320, 280),
    [effectiveBounds, floatRect]
  );

  const handleFloatDragStart = (e: React.PointerEvent<HTMLElement>) => {
    if (effectiveMode !== 'floating' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a, [data-no-float-drag="true"]')) {
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    floatHasCustomRectRef.current = true;
    floatInteractionRef.current = {
      kind: 'drag',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      orig: clampedFloatRect,
    };
  };

  const handleFloatResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (effectiveMode !== 'floating' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    floatHasCustomRectRef.current = true;
    floatInteractionRef.current = {
      kind: 'resize',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      orig: clampedFloatRect,
    };
  };

  const handleFloatPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const active = floatInteractionRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    const dx = e.clientX - active.startX;
    const dy = e.clientY - active.startY;
    if (active.kind === 'drag') {
      setFloatRect(
        clampFloatingRect(
          {
            x: active.orig.x + dx,
            y: active.orig.y + dy,
            w: active.orig.w,
            h: active.orig.h,
          },
          effectiveBounds,
          320,
          280
        )
      );
    } else {
      setFloatRect(
        clampFloatingRect(
          {
            x: active.orig.x,
            y: active.orig.y,
            w: active.orig.w + dx,
            h: active.orig.h + dy,
          },
          effectiveBounds,
          320,
          280
        )
      );
    }
  };

  const handleFloatPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const active = floatInteractionRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    floatInteractionRef.current = null;
  };

  useEffect(() => {
    if (!isVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible]);

  const parsedUrl = useMemo(() => {
    const q = query.trim();
    if (!q) return null;
    return parseLaunchpadUrl(q);
  }, [query]);

  const favoriteIds = useMemo(
    () => new Set(canvasWorkspace.favoriteLaunchIds || []),
    [canvasWorkspace.favoriteLaunchIds]
  );

  const filteredTopics = useMemo(
    () => topics.filter((t) => subjectId === 'all' || t.subjectId === subjectId),
    [topics, subjectId]
  );

  const boards = useMemo(
    () => (Array.isArray(canvasWorkspace.boards) ? canvasWorkspace.boards : []),
    [canvasWorkspace.boards]
  );

  const spatialCatalogItems: LaunchpadCatalogItem[] = useMemo(
    () =>
      boards
        .filter((b) => {
          if (subjectId !== 'all' && b.subjectId !== subjectId) return false;
          if (topicId && b.topicId !== topicId) return false;
          const q = parsedUrl ? '' : query.trim().toLowerCase();
          if (q && !b.name.toLowerCase().includes(q) && !'spatial desk board'.includes(q)) return false;
          return true;
        })
        .map((b) => {
          const subj = subjects.find((s) => s.id === b.subjectId);
          const top = topics.find((t) => t.id === b.topicId);
          return {
            id: `spatial:${b.id}`,
            tabKind: 'spatial' as CanvasTabKind,
            category: 'tools' as const,
            entityId: b.id,
            title: b.name,
            subtitle: `Spatial Desk · ${b.cards.length} cards · ${b.stickies.length} stickies`,
            subjectId: b.subjectId || '',
            subjectCode: subj?.code || 'DESK',
            topicId: b.topicId || '',
            topicName: top?.chapter || top?.unit || 'Spatial Desk',
            pinned: false,
            updatedAt: b.updatedAt,
          };
        }),
    [boards, parsedUrl, query, subjectId, subjects, topicId, topics]
  );

  const baseCatalog = useMemo(
    () =>
      buildLaunchpadCatalog({
        notes,
        resources,
        flashcards,
        mcqs,
        topics,
        subjects,
        filterSubjectId: subjectId,
        filterTopicId: topicId,
        filterCategory: 'all',
        query: parsedUrl ? '' : query,
      }),
    [notes, resources, flashcards, mcqs, topics, subjects, subjectId, topicId, parsedUrl, query]
  );

  const allItems = useMemo(
    () => [...baseCatalog, ...spatialCatalogItems],
    [baseCatalog, spatialCatalogItems]
  );

  const savedWorkspaces = canvasWorkspace.savedWorkspaces || [];
  const recentItems = useMemo(
    () => (canvasWorkspace.recentlyOpened || []).slice(0, 8),
    [canvasWorkspace.recentlyOpened]
  );

  const recentCatalogItems = useMemo(() => {
    const q = parsedUrl ? '' : query.trim().toLowerCase();
    return recentItems
      .map((r, idx): LaunchpadCatalogItem => {
        const sub = subjects.find((s) => s.id === r.subjectId);
        const top = topics.find((t) => t.id === r.topicId);
        return {
          id: `recent:${r.kind}:${r.entityId}:${idx}`,
          tabKind: r.kind,
          category:
            r.kind === 'note'
              ? 'notes'
              : r.kind === 'a4'
                ? 'a4'
                : r.kind === 'youtube'
                  ? 'youtube'
                  : r.kind === 'web'
                    ? 'links'
                    : r.kind === 'flashcard'
                      ? 'flashcards'
                      : r.kind === 'mcq'
                        ? 'mcqs'
                        : r.kind === 'doc'
                          ? 'docs'
                          : 'tools',
          entityId: r.entityId,
          title: r.title,
          subtitle: r.url || `Opened ${new Date(r.openedAt).toLocaleDateString()}`,
          subjectId: r.subjectId || '',
          subjectCode: sub?.code || 'RECENT',
          topicId: r.topicId || '',
          topicName: top?.chapter || '',
          url: r.url,
          pinned: false,
          updatedAt: r.openedAt,
        };
      })
      .filter((item) => {
        if (subjectId !== 'all' && item.subjectId !== subjectId) return false;
        if (topicId && item.topicId !== topicId) return false;
        if (q && !`${item.title} ${item.subtitle}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [parsedUrl, query, recentItems, subjectId, subjects, topicId, topics]);

  const customQuests = useMemo(
    () => canvasWorkspace.customQuests || [],
    [canvasWorkspace.customQuests]
  );

  const runningDerived = useMemo(
    () => deriveOpenCanvasStageState(canvasWorkspace, { width: 1100, height: 680 }),
    [canvasWorkspace]
  );

  const destinationOptions = useMemo(() => {
    const splitHint =
      runningDerived.settings.splitMode === 'three-split-classic'
        ? 'Auto-adapts Focus -> 2-Split -> 3-Split Classic'
        : 'Auto-adapts Focus -> 2-Split + Bottom Dock';
    return BASE_DESTINATIONS.map((d) => (d.id === 'split' ? { ...d, hint: splitHint } : d));
  }, [runningDerived.settings.splitMode]);

  useEffect(() => {
    if (!isVisible) return;
    const pref = runningDerived.settings.defaultLaunchTarget;
    if (pref === 'floating') setDestination('floating');
    else if (pref === 'dock') setDestination('dock');
    else setDestination('split');
  }, [
    isVisible,
    runningDerived.settings.defaultLaunchTarget,
  ]);
  const runningTabs = useMemo(
    () => canvasWorkspace.tabs.filter((t) => t.kind !== 'launchpad'),
    [canvasWorkspace.tabs]
  );
  const floatingByTabId = useMemo(
    () => new Map((canvasWorkspace.floatingWindows || []).map((fw) => [fw.tabId, fw])),
    [canvasWorkspace.floatingWindows]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<ExtendedLaunchCategory, number> = {
      all: allItems.length,
      running: runningTabs.length,
      recent: recentCatalogItems.length,
      favorites: 0,
      quests: customQuests.length,
      workspaces: savedWorkspaces.length + BUILT_IN_WORKSPACE_TEMPLATES.length,
      notes: 0,
      a4: 0,
      spatial: spatialCatalogItems.length,
      docs: 0,
      youtube: 0,
      links: 0,
      flashcards: 0,
      mcqs: 0,
      tools: 0,
    };
    for (const item of allItems) {
      if (favoriteIds.has(item.id)) counts.favorites += 1;
      if (item.tabKind === 'note') counts.notes += 1;
      else if (item.tabKind === 'a4') counts.a4 += 1;
      else if (item.tabKind === 'doc') counts.docs += 1;
      else if (item.tabKind === 'youtube') counts.youtube += 1;
      else if (item.tabKind === 'web') counts.links += 1;
      else if (item.tabKind === 'flashcard') counts.flashcards += 1;
      else if (item.tabKind === 'mcq') counts.mcqs += 1;
      else if (
        item.tabKind === 'quiz' ||
        item.tabKind === 'mindmap' ||
        item.tabKind === 'slides' ||
        item.tabKind === 'cheatsheet'
      ) {
        counts.tools += 1;
      }
    }
    return counts;
  }, [allItems, customQuests.length, favoriteIds, recentCatalogItems.length, runningTabs.length, savedWorkspaces.length, spatialCatalogItems.length]);

  const catalog = useMemo(() => {
    let list: LaunchpadCatalogItem[];
    if (category === 'all') list = allItems;
    else if (category === 'recent') list = recentCatalogItems;
    else if (category === 'favorites') list = allItems.filter((item) => favoriteIds.has(item.id));
    else if (category === 'spatial') list = spatialCatalogItems;
    else if (category === 'workspaces' || category === 'quests' || category === 'running') list = [];
    else {
      list = buildLaunchpadCatalog({
        notes,
        resources,
        flashcards,
        mcqs,
        topics,
        subjects,
        filterSubjectId: subjectId,
        filterTopicId: topicId,
        filterCategory: category,
        query: parsedUrl ? '' : query,
      });
    }
    return [...list].sort((a, b) => {
      const fa = favoriteIds.has(a.id) ? 1 : 0;
      const fb = favoriteIds.has(b.id) ? 1 : 0;
      if (fa !== fb) return fb - fa;
      return b.updatedAt - a.updatedAt;
    });
  }, [
    allItems,
    category,
    favoriteIds,
    spatialCatalogItems,
    recentCatalogItems,
    notes,
    resources,
    flashcards,
    mcqs,
    topics,
    subjects,
    subjectId,
    topicId,
    parsedUrl,
    query,
  ]);

  const openTabKeys = useMemo(
    () => new Set(canvasWorkspace.tabs.map((t) => `${t.kind}:${t.entityId}:${t.url || ''}`)),
    [canvasWorkspace.tabs]
  );

  useEffect(() => {
    if (!previewItem && catalog.length > 0) {
      setPreviewItem(catalog[0]);
    }
  }, [catalog, previewItem]);

  if (!isVisible) return null;

  const iconForKind = (kind: CanvasTabKind, url?: string) => {
    if (kind === 'youtube') return <Youtube className="w-4 h-4 text-rose-500 shrink-0" />;
    if (kind === 'web') {
      if (url && (url.includes('drive.google.com') || url.includes('docs.google.com'))) {
        return <HardDrive className="w-4 h-4 text-sky-500 shrink-0" />;
      }
      if (url && (url.includes('.edu') || url.includes('arxiv.org') || url.includes('ac.'))) {
        return <GraduationCap className="w-4 h-4 text-indigo-500 shrink-0" />;
      }
      return <Globe className="w-4 h-4 text-cyan-500 shrink-0" />;
    }
    if (kind === 'doc') return <FileText className="w-4 h-4 text-amber-500 shrink-0" />;
    if (kind === 'a4') return <PenTool className="w-4 h-4 text-emerald-500 shrink-0" />;
    if (kind === 'spatial') return <Layers className="w-4 h-4 text-teal-500 shrink-0" />;
    if (kind === 'flashcard') return <BookOpen className="w-4 h-4 text-violet-500 shrink-0" />;
    if (kind === 'mcq') return <ListChecks className="w-4 h-4 text-orange-500 shrink-0" />;
    if (kind === 'quiz') return <HelpCircle className="w-4 h-4 text-indigo-500 shrink-0" />;
    if (kind === 'mindmap') return <GitBranch className="w-4 h-4 text-emerald-500 shrink-0" />;
    if (kind === 'slides') return <Presentation className="w-4 h-4 text-sky-500 shrink-0" />;
    if (kind === 'cheatsheet') return <BookOpen className="w-4 h-4 text-amber-500 shrink-0" />;
    return <FilePlus2 className="w-4 h-4 text-indigo-500 shrink-0" />;
  };

  const launchItem = (item: LaunchpadCatalogItem, destOverride?: LaunchDestination) => {
    const target = destOverride ?? destination;
    recordLaunchItemUsage(item.id);
    if (item.tabKind === 'spatial') {
      if (target === 'dock') {
        openMaterialInOpenCanvas({
          kind: 'spatial',
          entityId: item.entityId,
          title: item.title,
          subjectId: item.subjectId,
          topicId: item.topicId,
          destination: 'dock',
        });
      } else {
        openSpatialDeskInCanvas(
          item.entityId,
          target === 'floating' ? 'floating' : target === 'split' ? 'split' : 'active-pane'
        );
      }
      handleClose();
      return;
    }
    openMaterialInOpenCanvas({
      kind: item.tabKind,
      entityId: item.entityId,
      title: item.title,
      url: item.url,
      subjectId: item.subjectId,
      topicId: item.topicId,
      destination:
        target === 'floating'
          ? 'floating'
          : target === 'active-pane'
            ? 'focus'
            : target === 'dock'
              ? 'dock'
              : 'split',
    });
    handleClose();
  };

  const handleBatchOpen = (batchMode: 'split' | 'floating') => {
    const picked = selectedIds
      .map((id) => allItems.find((i) => i.id === id))
      .filter((x): x is LaunchpadCatalogItem => Boolean(x));
    if (picked.length === 0) return;

    picked.forEach((item) => {
      openMaterialInOpenCanvas({
        kind: item.tabKind,
        entityId: item.entityId,
        title: item.title,
        url: item.url,
        subjectId: item.subjectId,
        topicId: item.topicId,
        destination: batchMode,
      });
    });
    setSelectedIds([]);
    handleClose();
  };

  const handleLaunchPastedUrl = (e?: React.FormEvent, saveToLibrary = false) => {
    e?.preventDefault();
    if (!parsedUrl) return;
    const resolvedTitle =
      urlTitle.trim() ||
      (parsedUrl.kind === 'youtube'
        ? `YouTube (${parsedUrl.youtubeVideoId})`
        : parsedUrl.kind === 'drive'
          ? 'Google Drive Material'
          : parsedUrl.displayHost);

    const shouldSave = saveToLibrary;
    if (shouldSave) {
      const created = addResource({
        title: resolvedTitle,
        kind: parsedUrl.kind,
        url: parsedUrl.safeUrl,
        subjectId: subjectId === 'all' ? '' : subjectId,
        topicId,
        tags: [parsedUrl.kind, ...(parsedUrl.isInstitutional ? ['institutional'] : [])],
        pinned: false,
      });
      openMaterialInOpenCanvas({
        kind: parsedUrl.kind === 'youtube' ? 'youtube' : 'web',
        entityId: created.id,
        title: created.title,
        url: parsedUrl.safeUrl,
        subjectId: created.subjectId,
        topicId: created.topicId,
        destination:
          destination === 'floating'
            ? 'floating'
            : destination === 'active-pane'
              ? 'focus'
              : destination === 'dock'
                ? 'dock'
                : 'split',
      });
      showToast('Saved link to Resource Library & opened in Canvas', 'success');
    } else {
      openCustomUrlInCanvas(
        parsedUrl.safeUrl,
        resolvedTitle,
        destination === 'dock' ? 'split' : destination,
        {
          temporary: wasPastedUrl,
        }
      );
    }
    setQuery('');
    setUrlTitle('');
    setWasPastedUrl(false);
    handleClose();
  };

  const handleDirectUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const sub = subjectId === 'all' ? '' : subjectId;
    let opened = 0;
    for (const file of Array.from(files).slice(0, 5)) {
      const lower = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lower);
      const isText =
        file.type.startsWith('text/') || /\.(txt|md|markdown|csv|json)$/i.test(lower);
      const kind = isPdf ? 'pdf' : isImage ? 'image' : 'doc';

      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      let extractedText = '';
      if (isText) {
        try {
          extractedText = await file.text();
        } catch {
          extractedText = '';
        }
      }
      const created = addResource({
        title: file.name,
        kind,
        url: '',
        mimeType: file.type,
        fileSizeBytes: file.size,
        dataUrl: dataUrl || undefined,
        extractedText: extractedText ? extractedText.slice(0, 60000) : undefined,
        subjectId: sub,
        topicId,
        tags: [kind, 'uploaded'],
        pinned: false,
      });
      openMaterialInOpenCanvas({
        kind: 'doc',
        entityId: created.id,
        title: created.title,
        subjectId: created.subjectId,
        topicId: created.topicId,
        destination:
          opened === 0
            ? destination === 'floating'
              ? 'floating'
              : destination === 'active-pane'
                ? 'focus'
                : destination === 'dock'
                  ? 'dock'
                  : 'split'
            : 'split',
      });
      opened += 1;
    }
    if (opened > 0) {
      showToast(`Uploaded ${opened} file${opened > 1 ? 's' : ''} to Resource Library & Workspace`, 'success');
      handleClose();
    }
  };

  const handleQuickCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sub = subjectId === 'all' ? '' : subjectId;
    const title = quickTitle.trim();
    const openDest: 'split' | 'focus' | 'floating' | 'dock' =
      destination === 'floating'
        ? 'floating'
        : destination === 'active-pane'
          ? 'focus'
          : destination === 'dock'
            ? 'dock'
            : 'split';
    if (quickCreator === 'note') {
      if (destination === 'dock') {
        const created = createNote({ title: title || 'Untitled Note', subjectId: sub, topicId });
        openMaterialInOpenCanvas({
          kind: 'note',
          entityId: created.id,
          title: created.title,
          subjectId: sub,
          topicId,
          destination: 'dock',
        });
      } else {
        createAndOpenNoteInCanvas(title, sub, topicId, destination);
      }
    } else if (quickCreator === 'flashcard') {
      const deck = createFlashcardDeck({
        title: title || 'New Recall Deck',
        subjectId: sub,
        topicId,
        cards: [],
      });
      openMaterialInOpenCanvas({
        kind: 'flashcard',
        entityId: deck.id,
        title: deck.title,
        subjectId: sub,
        topicId,
        destination: openDest,
      });
    } else if (quickCreator === 'mcq') {
      const deck = createMcqDeck({
        title: title || 'Practice MCQ Set',
        subjectId: sub,
        topicId,
        questions: [],
      });
      openMaterialInOpenCanvas({
        kind: 'mcq',
        entityId: deck.id,
        title: deck.title,
        subjectId: sub,
        topicId,
        destination: openDest,
      });
    }
    setQuickCreator('none');
    setQuickTitle('');
    handleClose();
  };

  const isDocked = effectiveMode === 'docked';
  const isFloatingMode = effectiveMode === 'floating';
  const isCompactFloat = isFloatingMode && clampedFloatRect.w < 680;
  const stackRailTop = isDocked || isCompactFloat;
  const fadeForDrag = Boolean(activeCardDrag && !isDocked);

  const shellContent = (
    <div
      data-testid={isFloatingMode ? 'launchpad-float-window' : 'launchpad-modal-window'}
      style={
        isFloatingMode
          ? {
              left: `${clampedFloatRect.x}px`,
              top: `${clampedFloatRect.y}px`,
              width: `${clampedFloatRect.w}px`,
              height: `${clampedFloatRect.h}px`,
            }
          : undefined
      }
      className={
        isDocked
          ? 'w-full h-full flex flex-col overflow-hidden'
          : isFloatingMode
            ? `absolute pointer-events-auto rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-2xl studio-elev-float flex flex-col overflow-hidden text-[var(--theme-text-primary)] transition-opacity duration-150 ${
                fadeForDrag ? 'opacity-10 pointer-events-none' : ''
              }`
            : 'w-full max-w-6xl h-full max-h-full rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] studio-elev-float flex flex-col overflow-hidden text-[var(--theme-text-primary)]'
      }
    >
      {/* Unified Search + URL Omni-Bar Header */}
      <header
        data-testid="launchpad-header"
        onPointerDown={handleFloatDragStart}
        onPointerMove={handleFloatPointerMove}
        onPointerUp={handleFloatPointerEnd}
        onPointerCancel={handleFloatPointerEnd}
        className={`${
          isDocked || isCompactFloat ? 'px-3 py-2 gap-2' : 'px-4 py-2.5 gap-3'
        } border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between shrink-0 ${
          isFloatingMode ? 'cursor-grab active:cursor-grabbing select-none touch-none' : ''
        }`}
      >
        <div className="flex items-center gap-2">
          {isFloatingMode && (
            <GripHorizontal
              className="w-4 h-4 text-[var(--theme-text-muted)] shrink-0"
              aria-hidden="true"
            />
          )}
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/25 flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4 text-[var(--theme-accent)]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold leading-tight truncate">
              App Manager &amp; Launchpad
            </h2>
            {!isDocked && !isCompactFloat && (
              <p className="text-[11px] text-[var(--theme-text-muted)] truncate">
                {isFloatingMode
                  ? 'Drag header to move · Drag corner to resize · Click outside to interact with stage'
                  : 'Manage running windows, save Study Groups, upload PDFs, or paste YouTube / Drive URLs'}
              </p>
            )}
          </div>
        </div>

        <div className={`flex items-center gap-2 flex-1 min-w-0 ${stackRailTop ? 'w-full flex-wrap' : 'max-w-2xl min-w-[220px]'}`}>
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--theme-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="text"
              data-testid="launchpad-search-input"
              value={query}
              onPaste={(e) => {
                const pasted = e.clipboardData?.getData('text') || '';
                if (pasted && parseLaunchpadUrl(pasted)) setWasPastedUrl(true);
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!e.target.value.trim()) setWasPastedUrl(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (parsedUrl) {
                    e.preventDefault();
                    handleLaunchPastedUrl(undefined, false);
                  } else if (catalog.length > 0) {
                    e.preventDefault();
                    launchItem(catalog[0]);
                  }
                }
              }}
              placeholder="Search notes, PDFs, tools — or paste any URL (YouTube, Drive, Edu Portal)..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setWasPastedUrl(false);
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shrink-0">
            {(
              [
                { id: 'modal', label: 'Full', icon: Maximize2 },
                { id: 'floating', label: 'Float', icon: AppWindow },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`launchpad-mode-${id}`}
                onClick={() => setLaunchpadMode(id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  effectiveMode === id
                    ? 'bg-[var(--theme-accent)] text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                }`}
                title={`Display Launchpad as ${label}`}
              >
                <Icon className="w-3 h-3" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="launchpad-close-btn"
            onClick={handleClose}
            aria-label="Close Launchpad"
            title="Close Launchpad"
            className="p-2 rounded-xl border border-[var(--theme-border)] hover:border-[var(--theme-border-strong)] hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer shrink-0 inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Pasted/Detected URL Bar */}
      {parsedUrl && (
        <form
          data-testid="launchpad-url-strip"
          onSubmit={(e) => handleLaunchPastedUrl(e, false)}
          className="px-4 py-2 bg-[var(--theme-bg-elevated)] border-b border-[var(--theme-border)] flex flex-wrap items-center gap-2 shrink-0"
        >
          {parsedUrl.kind === 'youtube' ? (
            <Youtube className="w-4 h-4 text-rose-500 shrink-0" />
          ) : parsedUrl.kind === 'drive' ? (
            <HardDrive className="w-4 h-4 text-sky-500 shrink-0" />
          ) : parsedUrl.isInstitutional ? (
            <GraduationCap className="w-4 h-4 text-indigo-500 shrink-0" />
          ) : (
            <Globe className="w-4 h-4 text-cyan-500 shrink-0" />
          )}
          <span className="text-xs font-semibold whitespace-nowrap">
            {parsedUrl.kind === 'youtube'
              ? 'YouTube Lecture'
              : parsedUrl.kind === 'drive'
                ? 'Google Drive'
                : parsedUrl.isInstitutional
                  ? `Academic Portal (${parsedUrl.displayHost})`
                  : `Web Page (${parsedUrl.displayHost})`}
          </span>
          <input
            type="text"
            value={urlTitle}
            onChange={(e) => setUrlTitle(e.target.value)}
            placeholder="Optional custom title..."
            className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
          />
          <button
            type="submit"
            data-testid="launchpad-open-temp-url-btn"
            className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Open in {destinationOptions.find((d) => d.id === destination)?.label || 'Canvas'}
          </button>
          <button
            type="button"
            data-testid="launchpad-save-url-btn"
            onClick={() => handleLaunchPastedUrl(undefined, true)}
            className="px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Save to Library &amp; Open
          </button>
        </form>
      )}

      {/* Instant Web Search in Browser bar when user types keywords */}
      {!parsedUrl && query.trim().length >= 2 && (
        <div
          data-testid="launchpad-web-search-strip"
          className="px-4 py-1.5 bg-[var(--theme-bg-elevated)]/70 border-b border-[var(--theme-border)] flex items-center justify-between gap-2 shrink-0"
        >
          <span className="text-xs text-[var(--theme-text-secondary)] inline-flex items-center gap-1.5 truncate">
            <Globe className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            <span className="truncate">
              Search web for <strong className="text-[var(--theme-text-primary)]">&ldquo;{query.trim()}&rdquo;</strong> in Canvas Browser
            </span>
          </span>
          <button
            type="button"
            data-testid="launchpad-search-web-btn"
            onClick={() => {
              const resolved = resolveBrowserInputToUrl(query.trim(), readPreferredSearchEngine());
              if (!resolved) return;
              openMaterialInOpenCanvas({
                kind: 'web',
                entityId: `browser-${Date.now()}`,
                title: resolved.displayLabel,
                url: resolved.url,
                temporary: true,
                destination:
                  destination === 'floating'
                    ? 'floating'
                    : destination === 'active-pane'
                      ? 'focus'
                      : destination === 'dock'
                        ? 'dock'
                        : 'split',
              });
              setQuery('');
              handleClose();
            }}
            className="px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Search in Browser
          </button>
        </div>
      )}

      {/* Quick Create, File Upload & Target Destination Bar */}
      <div
        className={`${
          isDocked ? 'px-3 py-1.5 gap-1.5' : 'px-4 py-2 gap-2'
        } border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between shrink-0`}
      >
        <div className={`flex items-center gap-1.5 ${isDocked ? 'flex-nowrap overflow-x-auto scrollbar-none w-full' : 'flex-wrap'}`}>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv"
            className="hidden"
            onChange={(e) => {
              void handleDirectUploadFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            data-testid="launchpad-upload-btn"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--theme-bg-elevated)] border border-[var(--theme-border)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--theme-accent)]" /> Upload PDF/Doc
          </button>
          <button
            type="button"
            data-testid="launchpad-open-browser-btn"
            onClick={() => {
              openMaterialInOpenCanvas({
                kind: 'web',
                entityId: `browser-${Date.now()}`,
                title: 'Web Browser',
                url: BROWSER_HOME_SENTINEL,
                temporary: true,
                destination:
                  destination === 'floating'
                    ? 'floating'
                    : destination === 'active-pane'
                      ? 'focus'
                      : destination === 'dock'
                        ? 'dock'
                        : 'split',
              });
              handleClose();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 hover:border-cyan-500 text-cyan-700 dark:text-cyan-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-cyan-500" /> Web Browser
          </button>
          <button
            type="button"
            onClick={() => setQuickCreator(quickCreator === 'note' ? 'none' : 'note')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] hover:border-[var(--theme-accent)] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-500" /> Note
          </button>
          <button
            type="button"
            onClick={() => {
              const sub = subjectId === 'all' ? '' : subjectId;
              const n = createNote({ title: 'A4 Drafting Sheet', subjectId: sub, topicId });
              openMaterialInOpenCanvas({
                kind: 'a4',
                entityId: n.id,
                title: `${n.title || 'A4 Sheet'} — A4`,
                subjectId: sub,
                topicId,
                destination:
                  destination === 'floating'
                    ? 'floating'
                    : destination === 'active-pane'
                      ? 'focus'
                      : destination === 'dock'
                        ? 'dock'
                        : 'split',
              });
              handleClose();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] hover:border-[var(--theme-accent)] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <PenTool className="w-3.5 h-3.5 text-emerald-500" /> A4 Sheet
          </button>
          <button
            type="button"
            onClick={() => {
              openSpatialDeskInCanvas(
                undefined,
                destination === 'floating'
                  ? 'floating'
                  : destination === 'split'
                    ? 'split'
                    : 'active-pane'
              );
              handleClose();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] hover:border-[var(--theme-accent)] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-teal-500" /> Spatial Desk
          </button>
          <button
            type="button"
            onClick={() => setQuickCreator(quickCreator === 'flashcard' ? 'none' : 'flashcard')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] hover:border-[var(--theme-accent)] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-violet-500" /> Flashcards
          </button>
          <button
            type="button"
            onClick={() => setQuickCreator(quickCreator === 'mcq' ? 'none' : 'mcq')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] hover:border-[var(--theme-accent)] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <ListChecks className="w-3.5 h-3.5 text-orange-500" /> MCQ Set
          </button>
        </div>

        <div className="flex items-center gap-1.5 max-w-full min-w-0">
          <span className="text-[11px] font-semibold text-[var(--theme-text-muted)] shrink-0">Open into:</span>
          <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] overflow-x-auto scrollbar-none max-w-full">
            {destinationOptions.map((d) => (
              <button
                key={d.id}
                type="button"
                data-testid={`launchpad-dest-${d.id}`}
                onClick={() => setDestination(d.id)}
                title={d.hint}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  destination === d.id
                    ? 'bg-[var(--theme-accent)] text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {quickCreator !== 'none' && (
        <form
          onSubmit={handleQuickCreateSubmit}
          className="px-4 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            autoFocus
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={`Enter ${quickCreator} title...`}
            className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Create &amp; Launch
          </button>
        </form>
      )}

      {/* Responsive 3-Zone Workspace Browser */}
      <div className={`flex-1 min-h-0 flex ${stackRailTop ? 'flex-col' : 'flex-col lg:flex-row'} overflow-hidden`}>
        {/* Left/Top Filter & Category Rail */}
        <aside
          className={`${
            stackRailTop
              ? 'border-b p-2.5 gap-2'
              : 'lg:w-56 border-b lg:border-b-0 lg:border-r p-3 gap-3 overflow-y-auto'
          } border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/50 flex flex-col shrink-0`}
        >
          <div className={stackRailTop ? 'grid grid-cols-2 gap-1.5' : 'space-y-1.5'}>
            <select
              aria-label="Filter by subject"
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setTopicId('');
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium"
            >
              <option value="all">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by topic"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-medium"
            >
              <option value="">All Topics</option>
              {filteredTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.chapter}
                </option>
              ))}
            </select>

            {topicId && (
              <button
                type="button"
                onClick={() => {
                  openTopicAllResourcesInCanvas(topicId);
                  handleClose();
                }}
                className={`${stackRailTop ? 'col-span-2' : ''} w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer`}
              >
                <Sparkles className="w-3.5 h-3.5" /> Open Topic Bundle
              </button>
            )}
          </div>

          <nav
            className={`flex gap-1 overflow-x-auto scrollbar-none ${
              stackRailTop ? 'flex-row' : 'lg:flex-col lg:overflow-x-visible'
            }`}
          >
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                data-testid={`launchpad-cat-${cat.id}`}
                onClick={() => setCategory(cat.id)}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  category === cat.id
                    ? 'bg-[var(--theme-accent)] text-white'
                    : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-surface)]'
                }`}
              >
                <span>{cat.label}</span>
                <span className="text-[11px] font-mono tabular-nums opacity-80">{categoryCounts[cat.id]}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Center Catalog + Open Running Apps Bar + Saved Workspaces + Multi-Select */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {runningTabs.length > 0 && category !== 'running' && (
            <div
              data-testid="launchpad-active-apps-strip"
              className="px-4 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/65 flex items-center justify-between gap-2 overflow-x-auto scrollbar-none shrink-0"
            >
              <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto scrollbar-none">
                <button
                  type="button"
                  data-testid="launchpad-manage-apps-shortcut"
                  onClick={() => setCategory('running')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--theme-accent)]/12 text-[var(--theme-accent)] text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Layers className="w-3 h-3" /> Open Apps ({runningTabs.length})
                </button>
                {runningTabs.slice(0, 6).map((rt) => {
                  const splitIdx = runningDerived.splitTabIds.indexOf(rt.id);
                  const fw = floatingByTabId.get(rt.id);
                  const tag =
                    splitIdx >= 0
                      ? `S${splitIdx + 1}`
                      : fw?.minimized
                        ? 'Rail'
                        : fw
                          ? 'Float'
                          : 'Bg';
                  return (
                    <button
                      key={`strip-${rt.id}`}
                      type="button"
                      onClick={() => {
                        if (splitIdx >= 0) {
                          focusOpenCanvasSlot(splitIdx as 0 | 1 | 2);
                        } else if (fw) {
                          if (fw.minimized) toggleMinimizeFloating(rt.id);
                          bringFloatingWindowFront(rt.id);
                        } else {
                          moveTabBetweenSplitAndFloat(rt.id, 'split');
                        }
                        handleClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-medium max-w-[150px] shrink-0 cursor-pointer"
                      title={`Jump to ${rt.title}`}
                    >
                      {iconForKind(rt.kind, rt.url)}
                      <span className="truncate">{rt.title}</span>
                      <span className="text-[9.5px] font-mono font-bold text-[var(--theme-accent)] shrink-0">
                        {tag}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setCategory('running')}
                className="text-[11px] font-semibold text-[var(--theme-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage All &rarr;
              </button>
            </div>
          )}

          {!query.trim() && recentItems.length > 0 && category !== 'workspaces' && category !== 'recent' && category !== 'running' && (
            <div className="px-4 py-2 border-b border-[var(--theme-border)] flex items-center gap-2 overflow-x-auto scrollbar-none shrink-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--theme-text-muted)] shrink-0">
                <Clock className="w-3.5 h-3.5" /> Recent:
              </span>
              {recentItems.slice(0, 6).map((r, idx) => (
                <div
                  key={`${r.kind}-${r.entityId}-${idx}`}
                  data-testid={`launchpad-recent-pill-${r.kind}-${r.entityId}`}
                  className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-medium max-w-[195px] shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => {
                      openInCanvas({
                        kind: r.kind,
                        entityId: r.entityId,
                        title: r.title,
                        url: r.url,
                        subjectId: r.subjectId,
                        topicId: r.topicId,
                        targetPane: destination,
                      });
                      handleClose();
                    }}
                    className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {iconForKind(r.kind, r.url)}
                    <span className="truncate">{r.title}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${r.title} from recent`}
                    data-testid={`launchpad-recent-delete-${r.kind}-${r.entityId}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeRecentCanvasItem(r.kind, r.entityId);
                    }}
                    title="Remove from Recent"
                    className="p-0.5 rounded text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={clearRecentCanvasItems}
                data-testid="launchpad-clear-recent-btn"
                title="Clear all recent history"
                className="text-[10.5px] font-medium text-[var(--theme-text-muted)] hover:text-rose-500 px-1.5 py-1 rounded-md hover:bg-rose-500/10 cursor-pointer shrink-0 whitespace-nowrap"
              >
                Clear
              </button>
            </div>
          )}

          {selectedIds.length > 0 && (
            <div
              data-testid="launchpad-batch-bar"
              className="px-4 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between gap-2 shrink-0"
            >
              <span className="text-xs font-semibold tabular-nums">
                {selectedIds.length} selected for Canvas
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchOpen('split')}
                  className="px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Open in Split
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchOpen('floating')}
                  className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold cursor-pointer"
                >
                  Floating
                </button>
              </div>
            </div>
          )}

          {category === 'running' ? (
            <div
              data-testid="launchpad-running-manager"
              className="flex-1 overflow-y-auto p-4 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Active Application &amp; Window Manager ({runningTabs.length})
                  </h3>
                  <p className="text-[11px] text-[var(--theme-text-muted)] mt-0.5 tabular-nums">
                    {runningDerived.splitTabIds.length}/3 Split · {runningDerived.floatingWindows.length} Floating ·{' '}
                    {deviceMemory.summaryLabel} · Grace{' '}
                    {Math.max(1, Math.round(runningLifecyclePlan.budget.warmSleepAfterMs / 60_000))}m
                  </p>
                </div>
                {runningDerived.splitTabIds.length >= 2 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => switchOpenCanvasSides('horizontal')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--theme-accent)]" /> Switch Sides
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        toggleLiveFullView(true);
                        handleClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Expand className="w-3.5 h-3.5" /> Live Full-View
                    </button>
                  </div>
                )}
              </div>

              {runningLifecyclePlan.lockAdvisory && (
                <div
                  data-testid="launchpad-lock-advisory"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200"
                >
                  {runningLifecyclePlan.lockAdvisory}
                </div>
              )}

              {(runningDerived.splitTabIds.length +
                runningDerived.floatingWindows.length +
                runningDerived.dockedTabIds.length >=
                2 ||
                runningDerived.floatingWindows.length >= 1 ||
                runningDerived.dockedTabIds.length >= 1) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const allIds = [
                      ...runningDerived.splitTabIds,
                      ...runningDerived.floatingWindows.map((fw) => fw.tabId),
                      ...runningDerived.dockedTabIds,
                    ];
                    const fallbackName = `Study Group — ${allIds
                      .slice(0, 2)
                      .map((id) => runningTabs.find((t) => t.id === id)?.title || '')
                      .filter(Boolean)
                      .join(' + ')}`.slice(0, 60);
                    saveWorkspacePreset(saveGroupDraft.trim() || fallbackName || 'Study Group');
                    setSaveGroupDraft('');
                  }}
                  className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/60 flex flex-wrap items-center gap-2"
                >
                  <BookmarkPlus className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
                  <input
                    type="text"
                    data-testid="launchpad-save-group-input"
                    value={saveGroupDraft}
                    onChange={(e) => setSaveGroupDraft(e.target.value)}
                    placeholder="Save current split, floating & docked layout as Study Group..."
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                  />
                  <button
                    type="submit"
                    data-testid="launchpad-save-group-btn"
                    className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Save Study Group
                  </button>
                </form>
              )}

              {runningTabs.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-[var(--theme-border)] text-center space-y-2">
                  <p className="text-xs font-semibold text-[var(--theme-text-secondary)]">
                    No applications are open right now.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCategory('all')}
                    className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Browse All Materials
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {runningTabs.map((rt) => {
                    const splitIdx = runningDerived.splitTabIds.indexOf(rt.id);
                    const fw = floatingByTabId.get(rt.id);
                    const isLocked = lockedTabIdSet.has(rt.id);
                    const tier: WindowLifecycleTier | undefined =
                      runningLifecyclePlan.tierByTabId[rt.id];
                    const tierLabel =
                      isLocked
                        ? 'Locked'
                        : tier === 'foreground'
                          ? 'Active'
                          : tier === 'audio-exempt'
                            ? 'Playing'
                            : tier === 'warm-cached'
                              ? 'Frozen'
                              : tier === 'cold-sleep'
                                ? 'Sleeping'
                                : 'Active';
                    const statusLabel =
                      splitIdx === 0
                        ? 'Split Slot 1 (Left)'
                        : splitIdx === 1
                          ? 'Split Slot 2 (Right)'
                          : splitIdx === 2
                            ? 'Bottom Peek (Slot 3)'
                            : fw?.minimized
                              ? 'Sidebar Rail (Minimized)'
                              : fw
                                ? 'Floating Window'
                                : 'Background Tab';

                    return (
                      <div
                        key={`mgr-${rt.id}`}
                        data-testid={`running-app-row-${rt.id}`}
                        className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3 flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {iconForKind(rt.kind, rt.url)}
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate text-[var(--theme-text-primary)]">
                              {rt.title}
                            </div>
                            <div className="text-[11px] font-medium text-[var(--theme-text-muted)]">
                              <span className="text-[var(--theme-accent)]">{statusLabel}</span>
                              <span> · </span>
                              <span
                                className={
                                  isLocked
                                    ? 'text-amber-600 dark:text-amber-300 font-semibold'
                                    : ''
                                }
                              >
                                {tierLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-testid={`launchpad-lock-btn-${rt.id}`}
                            aria-pressed={isLocked}
                            onClick={() => toggleCanvasTabLock(rt.id)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                              isLocked
                                ? 'border-amber-500/50 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                                : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-amber-500/60 text-[var(--theme-text-secondary)]'
                            }`}
                            title={
                              isLocked
                                ? 'Locked Awake — protected from smart sleep (click to unlock)'
                                : 'Lock Awake — keep this window in memory'
                            }
                          >
                            {isLocked ? (
                              <Lock className="w-3 h-3" />
                            ) : (
                              <Unlock className="w-3 h-3" />
                            )}
                            <span>{isLocked ? 'Locked' : 'Lock'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (splitIdx >= 0) {
                                focusOpenCanvasSlot(splitIdx as 0 | 1 | 2);
                              } else if (fw) {
                                if (fw.minimized) toggleMinimizeFloating(rt.id);
                                bringFloatingWindowFront(rt.id);
                              } else {
                                moveTabBetweenSplitAndFloat(rt.id, 'split');
                              }
                              handleClose();
                            }}
                            className="px-2 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Focus
                          </button>

                          {splitIdx < 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                moveTabBetweenSplitAndFloat(rt.id, 'split');
                                handleClose();
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Columns2 className="w-3 h-3 text-emerald-500" /> Split
                            </button>
                          )}

                          {splitIdx >= 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                moveTabBetweenSplitAndFloat(rt.id, 'floating');
                                handleClose();
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-sky-500 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <AppWindow className="w-3 h-3 text-sky-500" /> Float
                            </button>
                          )}

                          {fw && !fw.minimized && (
                            <button
                              type="button"
                              onClick={() => toggleMinimizeFloating(rt.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              title="Minimize to Edge Sidebar Rail"
                            >
                              <Minimize2 className="w-3 h-3" /> Rail
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              enterSoloFullScreen(rt.id);
                              handleClose();
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            title="Full Screen (Option A keeps split layout)"
                          >
                            <Maximize2 className="w-3 h-3" />
                          </button>

                          <button
                            type="button"
                            data-testid={`running-app-close-${rt.id}`}
                            aria-label={`Close ${rt.title}`}
                            onClick={() => closeCanvasTab(rt.id)}
                            className="p-1.5 rounded-lg border border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:text-rose-500 hover:border-rose-400 cursor-pointer"
                            title="Close App"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : category === 'quests' ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Learning Sequence Quests ({customQuests.length})
                  </h3>
                  <p className="text-[11px] text-[var(--theme-text-muted)] mt-0.5">
                    Build ordered study journeys across videos, PDFs, notes, flashcards &amp; quizzes.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {topicId && (
                    <button
                      type="button"
                      onClick={() => generateQuestFromTopic(topicId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Auto-Build Topic Quest
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      createCustomQuest({
                        title: 'Focused Revision Quest',
                        templateId: 'deep-mastery',
                        subjectId: subjectId === 'all' ? '' : subjectId,
                        topicId,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Quick Quest
                  </button>
                </div>
              </div>

              {customQuests.length > 0 && (
                <div className="space-y-2.5">
                  {customQuests.map((quest) => {
                    const stats = computeQuestStats(quest);
                    return (
                      <div
                        key={quest.id}
                        className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{quest.title}</div>
                            <div className="text-[11px] text-[var(--theme-text-muted)] mt-0.5 tabular-nums">
                              {stats.completedSteps}/{stats.totalSteps} completed · {stats.totalEstimatedMins} mins
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {quest.steps[0] && (
                              <button
                                type="button"
                                onClick={() => {
                                  launchQuestStepInCanvas(quest.id, quest.activeStepId || quest.steps[0].id);
                                  window.dispatchEvent(new CustomEvent('open-canvas:show-quest-bar'));
                                  handleClose();
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Launch Active Step
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Delete quest ${quest.title}`}
                              onClick={() => deleteCustomQuest(quest.id)}
                              className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {quest.steps.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {quest.steps.map((st, idx) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => {
                                  launchQuestStepInCanvas(quest.id, st.id);
                                  window.dispatchEvent(new CustomEvent('open-canvas:show-quest-bar'));
                                  handleClose();
                                }}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                                  st.completed
                                    ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 line-through'
                                    : st.id === quest.activeStepId
                                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] font-semibold'
                                      : 'border-[var(--theme-border)] hover:border-[var(--theme-accent)]'
                                }`}
                              >
                                {idx + 1}. {st.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Quest Sequence Templates
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {QUEST_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        createCustomQuest({
                          title: tpl.title,
                          templateId: tpl.id,
                          subjectId: subjectId === 'all' ? '' : subjectId,
                          topicId,
                        })
                      }
                      className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
                    >
                      <div className="text-xs font-semibold">{tpl.title}</div>
                      <div className="text-[11px] text-[var(--theme-text-muted)] mt-0.5">{tpl.description}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : category === 'workspaces' ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Saved Study Groups ({savedWorkspaces.length})
                </h3>
                {savedWorkspaces.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-[var(--theme-border)] text-xs text-[var(--theme-text-muted)] text-center">
                    No saved Study Groups yet. Arrange 2–3 windows on Canvas and click Save Group in the top bar or divider menu.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {savedWorkspaces.map((preset) => {
                      const summary = summarizeOpenCanvasSavedGroupPure(
                        preset,
                        canvasWorkspace.tabs
                      );
                      const isEditing = editingGroupId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          data-testid={`launchpad-saved-group-${preset.id}`}
                          className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            {isEditing ? (
                              <form
                                className="flex-1 flex items-center gap-1.5"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const nextName = editingGroupName.trim();
                                  if (nextName) renameWorkspacePreset(preset.id, nextName);
                                  setEditingGroupId(null);
                                }}
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingGroupName}
                                  onChange={(e) => setEditingGroupName(e.target.value)}
                                  className="flex-1 px-2 py-1 rounded-lg border border-[var(--theme-accent)] bg-[var(--theme-bg-elevated)] text-xs focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  aria-label="Save study group name"
                                  className="p-1 rounded-lg bg-[var(--theme-accent)] text-white cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  restoreWorkspacePreset(preset.id);
                                  handleClose();
                                }}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <div className="text-xs font-semibold truncate">{preset.name}</div>
                                <div className="text-[11px] text-[var(--theme-text-muted)] mt-0.5 tabular-nums">
                                  {`${[
                                    summary.splitCount > 0 ? `${summary.splitCount} split` : null,
                                    summary.floatingCount > 0
                                      ? `${summary.floatingCount} floating`
                                      : null,
                                    summary.dockedCount > 0
                                      ? `${summary.dockedCount} docked`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || '0 windows'} · Saved ${new Date(preset.createdAt).toLocaleDateString()}`}
                                </div>
                              </button>
                            )}
                            {!isEditing && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label={`Update ${preset.name} with current layout`}
                                  onClick={() => updateWorkspacePresetSnapshot(preset.id)}
                                  className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer"
                                  title="Update with current Split + Floating + Dock layout"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Rename ${preset.name}`}
                                  onClick={() => {
                                    setEditingGroupId(preset.id);
                                    setEditingGroupName(preset.name);
                                  }}
                                  className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer"
                                  title="Rename saved Study Group"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete study group ${preset.name}`}
                                  onClick={() => deleteWorkspacePreset(preset.id)}
                                  className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                                  title="Delete saved Study Group"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Launch ${preset.name}`}
                                  onClick={() => {
                                    restoreWorkspacePreset(preset.id);
                                    handleClose();
                                  }}
                                  className="p-1.5 rounded-lg text-[var(--theme-accent)] hover:bg-[var(--theme-accent)]/10 cursor-pointer"
                                >
                                  <ArrowRight className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                          {summary.totalCount > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {summary.splitTitles.map((title, i) => (
                                <span
                                  key={`s-${i}`}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 max-w-[150px] truncate"
                                >
                                  Split: {title}
                                </span>
                              ))}
                              {summary.floatingTitles.map((title, i) => (
                                <span
                                  key={`f-${i}`}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/20 max-w-[150px] truncate"
                                >
                                  Float: {title}
                                </span>
                              ))}
                              {summary.dockedTitles.map((title, i) => (
                                <span
                                  key={`d-${i}`}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20 max-w-[150px] truncate"
                                >
                                  Dock: {title}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Study Templates ({BUILT_IN_WORKSPACE_TEMPLATES.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {BUILT_IN_WORKSPACE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        applyWorkspaceTemplate(tpl.id);
                        handleClose();
                      }}
                      className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-left flex items-start gap-2.5 cursor-pointer"
                    >
                      <LayoutTemplate className="w-4 h-4 text-[var(--theme-accent)] mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">{tpl.name}</div>
                        <div className="text-[11px] text-[var(--theme-text-muted)] mt-0.5">
                          {tpl.description}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`flex-1 overflow-y-auto ${
                isDocked ? 'p-2.5 grid-cols-1' : 'p-4 grid-cols-1 md:grid-cols-2'
              } grid gap-2.5 content-start`}
            >
              {category === 'recent' && catalog.length > 0 && (
                <div className="col-span-full flex items-center justify-between pb-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Recent Canvas History ({catalog.length})
                  </span>
                  <button
                    type="button"
                    onClick={clearRecentCanvasItems}
                    data-testid="launchpad-clear-recent-category-btn"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-[11px] font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Clear All Recent
                  </button>
                </div>
              )}
              {catalog.length === 0 ? (
                <div className="col-span-full py-12 text-center text-xs text-[var(--theme-text-muted)] space-y-2">
                  <p>No matching materials. Try another category, upload a PDF, or paste any web/YouTube/Drive URL above.</p>
                </div>
              ) : (
                catalog.map((item) => {
                  const isOpen = openTabKeys.has(`${item.tabKind}:${item.entityId}:${item.url || ''}`);
                  const isFav = favoriteIds.has(item.id);
                  const isSelected = selectedIds.includes(item.id);
                  const isPreview = previewItem?.id === item.id;
                  const isRecentCard = item.id.startsWith('recent:');
                  const isSpatialCard = item.tabKind === 'spatial' && !isRecentCard;
                  const isDeletableMaterial =
                    !isRecentCard &&
                    !isSpatialCard &&
                    (item.id.startsWith('res:') ||
                      item.id.startsWith('note:') ||
                      item.id.startsWith('a4:') ||
                      item.id.startsWith('fc:') ||
                      item.id.startsWith('mcq:'));

                  const handleDeleteMaterial = () => {
                    if (item.id.startsWith('res:')) {
                      deleteResource(item.id.slice(4));
                    } else if (item.id.startsWith('note:') || item.id.startsWith('a4:')) {
                      updateNote(item.entityId, { trashed: true });
                      showToast(`Moved "${item.title}" to Recycle Bin`, 'info');
                    } else if (item.id.startsWith('fc:')) {
                      deleteFlashcardDeck(item.entityId);
                    } else if (item.id.startsWith('mcq:')) {
                      deleteMcqDeck(item.entityId);
                    }
                    setSelectedIds((prev) => prev.filter((x) => x !== item.id));
                    if (previewItem?.id === item.id) setPreviewItem(null);
                  };

                  return (
                    <LaunchableCard
                      key={item.id}
                      data-testid={`launchpad-item-${item.id}`}
                      payload={{
                        kind: item.tabKind,
                        entityId: item.entityId,
                        title: item.title,
                        url: item.url,
                        subjectId: item.subjectId,
                        topicId: item.topicId,
                      }}
                      onDragChange={(p) => onDragPayloadChange?.(p)}
                      onMouseEnter={() => setPreviewItem(item)}
                      className={`group rounded-xl border p-3 flex items-start justify-between gap-2.5 transition-colors cursor-grab active:cursor-grabbing ${
                        isPreview
                          ? 'border-[var(--theme-accent)] bg-[var(--theme-bg-elevated)]'
                          : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-border-strong)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => launchItem(item)}
                        className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="mt-0.5">{iconForKind(item.tabKind, item.url)}</div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[var(--theme-text-muted)] truncate mt-0.5">
                            {item.subjectCode ? `${item.subjectCode} · ` : ''}
                            {item.subtitle}
                            {isOpen ? ' · Open' : ''}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {isRecentCard && (
                          <button
                            type="button"
                            aria-label={`Remove ${item.title} from recent history`}
                            data-testid={`launchpad-recent-card-delete-${item.tabKind}-${item.entityId}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeRecentCanvasItem(item.tabKind, item.entityId);
                            }}
                            className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Delete from recent history"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isSpatialCard && (
                          <button
                            type="button"
                            aria-label={`Delete Spatial Desk ${item.title}`}
                            data-testid={`launchpad-delete-spatial-${item.entityId}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteStudyBoard(item.entityId);
                              if (previewItem?.id === item.id) setPreviewItem(null);
                            }}
                            className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Delete Spatial Desk permanently"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isDeletableMaterial && (
                          <button
                            type="button"
                            aria-label={`Delete ${item.title}`}
                            data-testid={`launchpad-delete-item-${item.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteMaterial();
                            }}
                            className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Move to Recycle Bin"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={isSelected ? `Deselect ${item.title}` : `Select ${item.title}`}
                          onClick={() =>
                            setSelectedIds((prev) =>
                              prev.includes(item.id)
                                ? prev.filter((x) => x !== item.id)
                                : [...prev, item.id]
                            )
                          }
                          className={`p-1.5 rounded-lg border text-[11px] cursor-pointer ${
                            isSelected
                              ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                              : 'border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                          }`}
                          title="Multi-select to batch open"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={isFav ? `Unfavorite ${item.title}` : `Favorite ${item.title}`}
                          onClick={() => toggleFavoriteLaunchItem(item.id)}
                          className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-amber-500 cursor-pointer"
                          title="Toggle favorite"
                        >
                          <Star className={`w-3.5 h-3.5 ${isFav ? 'text-amber-500 fill-amber-400' : ''}`} />
                        </button>
                      </div>
                    </LaunchableCard>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Right Live Preview & Placement Inspector (Full Modal Desktop/Laptop) */}
        {!isDocked && !isFloatingMode && (
          <aside className="hidden lg:flex w-72 border-l border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 p-4 flex-col justify-between gap-4 shrink-0">
            {previewItem ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--theme-text-muted)]">
                  <Eye className="w-3.5 h-3.5" /> Preview Inspector
                </div>
                <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    {iconForKind(previewItem.tabKind, previewItem.url)}
                    <span className="text-xs font-bold leading-snug">{previewItem.title}</span>
                  </div>
                  <p className="text-[11px] text-[var(--theme-text-muted)] leading-relaxed">
                    {previewItem.subtitle}
                  </p>
                  <div className="text-[11px] text-[var(--theme-text-secondary)]">
                    Type: {previewItem.tabKind.toUpperCase()}
                    {previewItem.topicName ? ` · ${previewItem.topicName}` : ''}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--theme-text-muted)]">
                    Open Destination
                  </div>
                  <button
                    type="button"
                    onClick={() => launchItem(previewItem, 'split')}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Columns2 className="w-3.5 h-3.5" /> Open in Open Canvas
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => launchItem(previewItem, 'active-pane')}
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" /> Focus Solo
                    </button>
                    <button
                      type="button"
                      onClick={() => launchItem(previewItem, 'floating')}
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer"
                    >
                      <AppWindow className="w-3 h-3" /> Floating
                    </button>
                  </div>
                  <p className="text-[10px] text-[var(--theme-text-muted)] pt-1">
                    Tip: Drag or long-press any card for Focus / Split / Floating.
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[var(--theme-text-muted)]">
                Select or hover any study item to inspect details and choose a Canvas destination.
              </div>
            )}

            <div className="text-[11px] text-[var(--theme-text-muted)] border-t border-[var(--theme-border)] pt-3 leading-relaxed">
              Shortcuts: <span className="font-mono font-semibold">Alt+L</span> Launchpad ·{' '}
              <span className="font-mono font-semibold">Alt+O</span> Overview ·{' '}
              <span className="font-mono font-semibold">Alt+Shift+S</span> Switch
            </div>
          </aside>
        )}
      </div>

      {/* Bottom-Right Resize Grip (Floating Mode Only) */}
      {isFloatingMode && (
        <div
          role="presentation"
          data-testid="launchpad-float-resize"
          title="Drag to resize Launchpad window"
          onPointerDown={handleFloatResizeStart}
          onPointerMove={handleFloatPointerMove}
          onPointerUp={handleFloatPointerEnd}
          onPointerCancel={handleFloatPointerEnd}
          className="absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize touch-none flex items-end justify-end p-1 text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)]"
        >
          <svg viewBox="0 0 12 12" className="w-3 h-3" aria-hidden="true">
            <path
              d="M11 1L1 11M11 5L5 11M11 9L9 11"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}
    </div>
  );

  if (isDocked) {
    return (
      <div
        role="region"
        aria-label="Canvas Application Launchpad"
        data-testid="canvas-full-launchpad"
        data-launchpad-mode="docked"
        className="w-80 sm:w-96 h-full border-r border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] flex flex-col overflow-hidden text-[var(--theme-text-primary)] shrink-0 z-[55]"
      >
        {shellContent}
      </div>
    );
  }

  if (isFloatingMode) {
    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Canvas Floating Application Launchpad"
        data-testid="canvas-full-launchpad"
        data-launchpad-mode="floating"
        className="absolute inset-0 z-[75] pointer-events-none overflow-hidden"
      >
        {shellContent}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Canvas Application Launchpad"
      data-testid="canvas-full-launchpad"
      data-launchpad-mode="modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className={`absolute inset-0 z-[75] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 transition-opacity duration-150 ${
        fadeForDrag ? 'opacity-0 pointer-events-none' : ''
      }`}
    >
      {shellContent}
    </div>
  );
}
