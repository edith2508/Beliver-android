import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  Check,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  HardDrive,
  HelpCircle,
  Layers,
  Link2,
  ListChecks,
  Pin,
  Plus,
  Presentation,
  Search,
  SplitSquareHorizontal,
  Trash2,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { buildResourceBridgeCatalog } from '../../lib/resourceBridgeEngine';
import { buildCrossResourceRelationships, findExistingResourceMatch } from '../../lib/resourceEngine';
import { processUploadedStudyFile } from '../../lib/pdfExtractor';
import { resolveResourceToCanvasTarget } from '../../lib/studyStudioEngine';
import { getSubjectColorTheme } from '../../lib/subjectColors';
import { parseLaunchpadUrl, parseStudyUrl, sanitizeExternalUrl } from '../../lib/urlHelpers';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import { LaunchableCard } from '../common/useCardCanvasLaunch';
import type { ResourceKind, StudyResource, Subject, SyllabusTopic } from '../../types/study';

type LibraryEntryKind =
  | 'youtube'
  | 'drive'
  | 'note'
  | 'doc'
  | 'flashcards'
  | 'mcqs'
  | 'quiz'
  | 'mindmap'
  | 'slides'
  | 'cheatsheet'
  | 'web';

interface ConsolidatedEntry {
  id: string;
  entityId: string;
  kind: LibraryEntryKind;
  sequenceRank: number;
  title: string;
  subtitle: string;
  subjectId: string;
  topicId: string;
  url?: string;
  pinned?: boolean;
  tags: string[];
  extractedText?: string;
  rawResource?: StudyResource;
}

function formatBytesLabel(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const ENTRY_STYLE: Record<
  LibraryEntryKind,
  { label: string; rowCls: string; badgeCls: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  youtube: {
    label: 'YouTube',
    rowCls: 'border-rose-200/90 dark:border-rose-800/70 bg-rose-50/75 dark:bg-rose-950/30',
    badgeCls: 'bg-rose-600 text-white',
    Icon: Youtube,
  },
  drive: {
    label: 'Drive',
    rowCls: 'border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/75 dark:bg-emerald-950/30',
    badgeCls: 'bg-emerald-600 text-white',
    Icon: HardDrive,
  },
  note: {
    label: 'Note',
    rowCls: 'border-blue-200/90 dark:border-blue-800/70 bg-blue-50/75 dark:bg-blue-950/30',
    badgeCls: 'bg-blue-600 text-white',
    Icon: BookOpen,
  },
  doc: {
    label: 'Doc / PDF',
    rowCls: 'border-indigo-200/90 dark:border-indigo-800/70 bg-indigo-50/75 dark:bg-indigo-950/30',
    badgeCls: 'bg-indigo-600 text-white',
    Icon: FileText,
  },
  flashcards: {
    label: 'Flashcards',
    rowCls: 'border-pink-200/90 dark:border-pink-800/70 bg-pink-50/75 dark:bg-pink-950/30',
    badgeCls: 'bg-pink-600 text-white',
    Icon: Brain,
  },
  mcqs: {
    label: 'MCQs',
    rowCls: 'border-amber-200/90 dark:border-amber-800/70 bg-amber-50/75 dark:bg-amber-950/30',
    badgeCls: 'bg-amber-600 text-white',
    Icon: ListChecks,
  },
  quiz: {
    label: 'Quiz',
    rowCls: 'border-indigo-200/90 dark:border-indigo-800/70 bg-indigo-50/75 dark:bg-indigo-950/30',
    badgeCls: 'bg-indigo-600 text-white',
    Icon: HelpCircle,
  },
  mindmap: {
    label: 'Mind Map',
    rowCls: 'border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/75 dark:bg-emerald-950/30',
    badgeCls: 'bg-emerald-600 text-white',
    Icon: GitBranch,
  },
  slides: {
    label: 'Slides',
    rowCls: 'border-sky-200/90 dark:border-sky-800/70 bg-sky-50/75 dark:bg-sky-950/30',
    badgeCls: 'bg-sky-600 text-white',
    Icon: Presentation,
  },
  cheatsheet: {
    label: 'Cheat Sheet',
    rowCls: 'border-violet-200/90 dark:border-violet-800/70 bg-violet-50/75 dark:bg-violet-950/30',
    badgeCls: 'bg-violet-600 text-white',
    Icon: BookOpen,
  },
  web: {
    label: 'Web Link',
    rowCls: 'border-violet-200/90 dark:border-violet-800/70 bg-violet-50/75 dark:bg-violet-950/30',
    badgeCls: 'bg-violet-600 text-white',
    Icon: Globe,
  },
};

export function ResourceLibraryView() {
  const {
    subjects,
    topics,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    addResource,
    updateResource,
    deleteResource,
    updateNote,
    deleteNotePermanently,
    deleteFlashcardDeck,
    deleteMcqDeck,
    openInCanvas,
    openTopicAllResourcesInCanvas,
    addArtifactToActiveQuest,
    generateQuestFromTopic,
    setActiveSection,
    setSelectedNoteId,
    showToast,
  } = useStudy();

  const initialResMem = useRef(getSectionMemory().resources).current;
  const [search, setSearch] = useState(initialResMem.search);
  const [searchAllSubjects, setSearchAllSubjects] = useState(initialResMem.searchAllSubjects);
  const [kindFilter, setKindFilter] = useState<'all' | 'youtube' | 'drive' | 'docs' | 'practice' | 'web'>(
    initialResMem.kindFilter
  );
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'type' | 'pinned' | 'alpha'>('type');
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (
      initialResMem.activeTab &&
      (initialResMem.activeTab === 'general' || subjects.some((s) => s.id === initialResMem.activeTab))
    ) {
      return initialResMem.activeTab;
    }
    return subjects[0]?.id || 'general';
  }); // 'general' | subjectId

  // Unified Add / Upload Resource Center State
  const [centerOpen, setCenterOpen] = useState(initialResMem.centerOpen);
  const [centerMode, setCenterMode] = useState<'upload' | 'url'>(initialResMem.centerMode);
  const [centerSubjectId, setCenterSubjectId] = useState(initialResMem.centerSubjectId || subjects[0]?.id || '');
  const [centerTopicId, setCenterTopicId] = useState(initialResMem.centerTopicId);
  const [centerTagsText, setCenterTagsText] = useState(initialResMem.centerTagsText);

  useEffect(() => {
    if (activeTab !== 'general' && !subjects.some((s) => s.id === activeTab)) {
      setActiveTab(subjects[0]?.id || 'general');
    }
    if (centerSubjectId && !subjects.some((s) => s.id === centerSubjectId)) {
      setCenterSubjectId(subjects[0]?.id || '');
      setCenterTopicId('');
    }
  }, [activeTab, centerSubjectId, subjects]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadTitleOverride, setUploadTitleOverride] = useState('');
  const [uploadingBusy, setUploadingBusy] = useState(false);
  const [dropActive, setDropActive] = useState(false);

  const [linkTitle, setLinkTitle] = useState(initialResMem.linkTitle);
  const [linkUrl, setLinkUrl] = useState(initialResMem.linkUrl);

  const [editingRes, setEditingRes] = useState<StudyResource | null>(() => {
    if (initialResMem.editingResId) {
      return resources.find((r) => r.id === initialResMem.editingResId) || null;
    }
    return null;
  });
  const [editTagsText, setEditTagsText] = useState(initialResMem.editTagsText);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ConsolidatedEntry | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(mainScrollRef, 'resources:main', { restoreKey: activeTab });

  useEffect(() => {
    patchSectionMemory('resources', {
      activeTab,
      search,
      searchAllSubjects,
      kindFilter,
      centerOpen,
      centerMode,
      centerSubjectId,
      centerTopicId,
      centerTagsText,
      linkTitle,
      linkUrl,
      editingResId: editingRes?.id || null,
      editTagsText,
    });
  }, [
    activeTab,
    search,
    searchAllSubjects,
    kindFilter,
    centerOpen,
    centerMode,
    centerSubjectId,
    centerTopicId,
    centerTagsText,
    linkTitle,
    linkUrl,
    editingRes,
    editTagsText,
  ]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const subjectIndexMap = useMemo(() => new Map(subjects.map((s, idx) => [s.id, idx])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const bridgeByLookup = useMemo(() => {
    const catalog = buildResourceBridgeCatalog({
      subjects,
      topics,
      resources,
      notes,
      a4Sheets,
      flashcards,
      mcqs,
      canvasWorkspace,
    });
    const m = new Map<string, (typeof catalog)[number]>();
    for (const item of catalog) {
      m.set(item.entityId, item);
      if (item.resourceId) m.set(item.resourceId, item);
    }
    return m;
  }, [a4Sheets, canvasWorkspace, flashcards, mcqs, notes, resources, subjects, topics]);

  const crossGraph = useMemo(
    () =>
      buildCrossResourceRelationships({
        resources,
        notes,
        flashcards,
        mcqs,
        materialLinks: canvasWorkspace.materialLinks,
      }),
    [resources, notes, flashcards, mcqs, canvasWorkspace.materialLinks]
  );

  useEffect(() => {
    if (!centerOpen && !editingRes && !deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteTarget) setDeleteTarget(null);
        else if (editingRes) setEditingRes(null);
        else if (centerOpen) setCenterOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [centerOpen, editingRes, deleteTarget]);

  const consolidatedEntries = useMemo<ConsolidatedEntry[]>(() => {
    const items: ConsolidatedEntry[] = [];
    const linkedDeckIds = new Set(
      resources.map((r) => r.linkedEntityId).filter((id): id is string => Boolean(id))
    );

    for (const r of resources) {
      const kind: LibraryEntryKind =
        r.kind === 'youtube'
          ? 'youtube'
          : r.kind === 'drive'
            ? 'drive'
            : r.kind === 'web'
              ? 'web'
              : r.kind === 'flashcards'
                ? 'flashcards'
                : r.kind === 'mcqs'
                  ? 'mcqs'
                  : r.kind === 'quiz'
                    ? 'quiz'
                    : r.kind === 'mindmap'
                      ? 'mindmap'
                      : r.kind === 'slides'
                        ? 'slides'
                        : r.kind === 'cheatsheet'
                          ? 'cheatsheet'
                          : 'doc';

      const rankMap: Record<LibraryEntryKind, number> = {
        youtube: 0,
        drive: 1,
        note: 2,
        doc: 3,
        flashcards: 4,
        mcqs: 5,
        quiz: 6,
        mindmap: 7,
        slides: 8,
        cheatsheet: 9,
        web: 10,
      };
      items.push({
        id: `res:${r.id}`,
        entityId: r.linkedEntityId || r.id,
        kind,
        sequenceRank: rankMap[kind],
        title: r.title,
        subtitle:
          r.url ||
          (kind === 'flashcards' ||
          kind === 'mcqs' ||
          kind === 'quiz' ||
          kind === 'mindmap' ||
          kind === 'slides' ||
          kind === 'cheatsheet'
            ? `Study Studio · ${ENTRY_STYLE[kind].label}`
            : [r.mimeType || 'Uploaded Document', formatBytesLabel(r.fileSizeBytes)].filter(Boolean).join(' · ')),
        subjectId: r.subjectId || '',
        topicId: r.topicId || '',
        url: r.url || undefined,
        pinned: r.pinned,
        tags: r.tags || [],
        extractedText: r.extractedText,
        rawResource: r,
      });
    }

    for (const n of notes) {
      if (n.trashed) continue;
      items.push({
        id: `note:${n.id}`,
        entityId: n.id,
        kind: 'note',
        sequenceRank: 2,
        title: n.title,
        subtitle: n.plainText.slice(0, 90) || 'Smart Note & A4 Workspace',
        subjectId: n.subjectId || '',
        topicId: n.topicId || '',
        pinned: n.pinned,
        tags: ['note', n.paperStyle],
      });
    }

    for (const fc of flashcards) {
      if (linkedDeckIds.has(fc.id)) continue;
      items.push({
        id: `fc:${fc.id}`,
        entityId: fc.id,
        kind: 'flashcards',
        sequenceRank: 4,
        title: fc.title,
        subtitle: `${fc.cards.length} Active Recall card(s)`,
        subjectId: fc.subjectId || '',
        topicId: fc.topicId || '',
        tags: ['flashcards'],
      });
    }

    for (const mq of mcqs) {
      if (linkedDeckIds.has(mq.id)) continue;
      items.push({
        id: `mcq:${mq.id}`,
        entityId: mq.id,
        kind: 'mcqs',
        sequenceRank: 5,
        title: mq.title,
        subtitle: `${mq.questions.length} MCQ question(s)`,
        subjectId: mq.subjectId || '',
        topicId: mq.topicId || '',
        tags: ['mcqs'],
      });
    }

    return items.sort(
      (a, b) =>
        a.sequenceRank - b.sequenceRank ||
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        a.title.localeCompare(b.title)
    );
  }, [resources, notes, flashcards, mcqs]);

  const tabCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let general = 0;
    for (const item of consolidatedEntries) {
      if (!item.subjectId) {
        general += 1;
      } else {
        counts.set(item.subjectId, (counts.get(item.subjectId) || 0) + 1);
      }
    }
    return { bySubject: counts, general };
  }, [consolidatedEntries]);

  const filteredEntries = useMemo(() => {
    const tokens = search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return consolidatedEntries.filter((item) => {
      if (!searchAllSubjects) {
        if (activeTab === 'general') {
          if (item.subjectId) return false;
        } else if (item.subjectId !== activeTab) {
          return false;
        }
      }

      if (pinnedOnly && !item.pinned) return false;

      if (kindFilter === 'youtube' && item.kind !== 'youtube') return false;
      if (kindFilter === 'drive' && item.kind !== 'drive') return false;
      if (kindFilter === 'docs' && item.kind !== 'doc' && item.kind !== 'note') return false;
      if (
        kindFilter === 'practice' &&
        item.kind !== 'flashcards' &&
        item.kind !== 'mcqs' &&
        item.kind !== 'quiz' &&
        item.kind !== 'mindmap' &&
        item.kind !== 'slides' &&
        item.kind !== 'cheatsheet'
      ) {
        return false;
      }
      if (kindFilter === 'web' && item.kind !== 'web') return false;

      if (tokens.length > 0) {
        const sub = subjectMap.get(item.subjectId);
        const top = topicMap.get(item.topicId);
        const hay = `${item.title} ${item.subtitle} ${item.kind} ${item.url || ''} ${item.extractedText || ''} ${item.tags.join(' ')} ${sub?.code || ''} ${sub?.name || ''} ${top?.chapter || ''} ${top?.unit || ''}`.toLowerCase();
        if (!tokens.every((tok) => hay.includes(tok))) return false;
      }

      return true;
    });
  }, [consolidatedEntries, search, searchAllSubjects, activeTab, kindFilter, pinnedOnly, subjectMap, topicMap]);

  // Group entries cleanly without legacy "Vault" naming
  const groupedCards = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        subject?: Subject;
        topic?: SyllabusTopic;
        heading: string;
        subHeading: string;
        items: ConsolidatedEntry[];
      }
    >();

    for (const item of filteredEntries) {
      const sub = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
      const top = item.topicId ? topicMap.get(item.topicId) : undefined;
      const key = top ? `topic:${top.id}` : sub ? `sub:${sub.id}:general` : 'general:library';

      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, {
          key,
          subject: sub,
          topic: top,
          heading: top ? top.chapter : sub ? `${sub.name} — Subject Resources` : 'General Resources',
          subHeading: top
            ? `${sub?.code || 'SUB'} • ${top.unit}`
            : sub
              ? `${sub.code} • Subject-level materials`
              : 'Cross-subject references & tools',
          items: [item],
        });
      }
    }

    return Array.from(groups.values()).map((g) => ({
      ...g,
      items: [...g.items].sort((a, b) => {
        if (sortBy === 'pinned') {
          return (
            Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
            a.sequenceRank - b.sequenceRank ||
            a.title.localeCompare(b.title)
          );
        }
        if (sortBy === 'alpha') {
          return a.title.localeCompare(b.title);
        }
        return (
          a.sequenceRank - b.sequenceRank ||
          Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
          a.title.localeCompare(b.title)
        );
      }),
    }));
  }, [filteredEntries, subjectMap, topicMap, sortBy]);

  const openUnifiedCenter = (opts?: { mode?: 'upload' | 'url'; subjectId?: string; topicId?: string; files?: File[] }) => {
    const fallbackSubj = activeTab !== 'general' ? activeTab : subjects[0]?.id || '';
    setCenterMode(opts?.mode || 'upload');
    setCenterSubjectId(opts?.subjectId !== undefined ? opts.subjectId : fallbackSubj);
    setCenterTopicId(opts?.topicId ?? '');
    if (opts?.files) {
      setPendingFiles(opts.files);
    }
    setCenterOpen(true);
  };

  const handleQueueFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    setPendingFiles((prev) => [...prev, ...incoming]);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingFiles.length === 0) {
      showToast('Select or drop at least one document to upload.', 'error');
      return;
    }
    setUploadingBusy(true);
    try {
      const extraTags = centerTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      for (let i = 0; i < pendingFiles.length; i += 1) {
        const file = pendingFiles[i];
        const processed = await processUploadedStudyFile(file);
        const defaultName = processed.name.replace(/\.[^.]+$/, '');
        const customTitle =
          pendingFiles.length === 1 && uploadTitleOverride.trim()
            ? uploadTitleOverride.trim()
            : uploadTitleOverride.trim()
              ? `${uploadTitleOverride.trim()} (${i + 1})`
              : defaultName;

        addResource({
          title: customTitle,
          kind: processed.kind,
          subjectId: centerSubjectId,
          topicId: centerTopicId,
          url: '',
          mimeType: processed.mimeType,
          fileSizeBytes: processed.sizeBytes,
          dataUrl: processed.dataUrl,
          extractedText: processed.extractedText,
          annotations: [],
          pinned: false,
          tags: Array.from(new Set([processed.kind, ...extraTags])),
        });
      }
      setPendingFiles([]);
      setUploadTitleOverride('');
      setCenterTagsText('');
      setCenterOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read one of the selected files.';
      showToast(`Upload failed: ${msg}`, 'error');
    } finally {
      setUploadingBusy(false);
    }
  };

  const handleAddUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLaunchpadUrl(linkUrl) || parseStudyUrl(linkUrl);
    if (!parsed) {
      showToast('Please enter a valid http:// or https:// URL', 'error');
      return;
    }
    const existing = findExistingResourceMatch(resources, { url: parsed.safeUrl });
    if (existing) {
      showToast(`"${existing.title}" is already saved in your Resource Library`, 'info');
      setLinkTitle('');
      setLinkUrl('');
      setCenterOpen(false);
      return;
    }
    const resolvedKind: ResourceKind =
      parsed.kind === 'youtube' ? 'youtube' : parsed.kind === 'drive' ? 'drive' : 'web';
    const extraTags = centerTagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    addResource({
      title: linkTitle.trim() || parsed.displayHost,
      kind: resolvedKind,
      subjectId: centerSubjectId,
      topicId: centerTopicId,
      url: parsed.safeUrl,
      pinned: false,
      tags: Array.from(new Set([resolvedKind, ...extraTags])),
    });

    setLinkTitle('');
    setLinkUrl('');
    setCenterTagsText('');
    setCenterOpen(false);
  };

  const openEntryInCanvas = (entry: ConsolidatedEntry, targetPane: 'active' | 'split' | 'floating') => {
    if (entry.rawResource) {
      const resolved = resolveResourceToCanvasTarget(entry.rawResource);
      openInCanvas({
        ...resolved,
        targetPane,
      });
      return;
    }

    const tabKind =
      entry.kind === 'youtube'
        ? 'youtube'
        : entry.kind === 'drive' || entry.kind === 'web'
          ? 'web'
          : entry.kind === 'note'
            ? 'note'
            : entry.kind === 'flashcards'
              ? 'flashcard'
              : entry.kind === 'mcqs'
                ? 'mcq'
                : 'doc';

    openInCanvas({
      kind: tabKind,
      entityId: entry.entityId,
      title: entry.title,
      url: entry.url,
      subjectId: entry.subjectId,
      topicId: entry.topicId,
      targetPane,
    });
  };

  const handleCopyUrl = async (entry: ConsolidatedEntry) => {
    if (!entry.url) return;
    try {
      await navigator.clipboard.writeText(entry.url);
      setCopiedId(entry.id);
      showToast('Resource URL copied', 'success');
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      showToast('Unable to access clipboard', 'error');
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRes) return;
    let nextUrl = editingRes.url || '';
    let nextKind = editingRes.kind;
    if (nextUrl.trim()) {
      const parsed = parseLaunchpadUrl(nextUrl) || parseStudyUrl(nextUrl);
      if (!parsed) {
        showToast('Please enter a valid http:// or https:// URL', 'error');
        return;
      }
      nextUrl = parsed.safeUrl;
      if (editingRes.kind === 'youtube' || editingRes.kind === 'drive' || editingRes.kind === 'web') {
        nextKind = parsed.kind === 'youtube' ? 'youtube' : parsed.kind === 'drive' ? 'drive' : 'web';
      }
    }
    const tags = editTagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    updateResource(editingRes.id, {
      title: editingRes.title.trim() || 'Untitled Resource',
      kind: nextKind,
      subjectId: editingRes.subjectId,
      topicId: editingRes.topicId,
      url: nextUrl,
      tags,
    });
    setEditingRes(null);
    showToast('Resource details updated', 'success');
  };

  const handleConfirmEntryDelete = (permanent: boolean) => {
    if (!deleteTarget) return;
    if (deleteTarget.rawResource) {
      deleteResource(deleteTarget.rawResource.id);
    } else if (deleteTarget.kind === 'note') {
      if (permanent) {
        deleteNotePermanently(deleteTarget.entityId);
        showToast(`Deleted note "${deleteTarget.title}" permanently`, 'info');
      } else {
        updateNote(deleteTarget.entityId, { trashed: true });
        showToast(`Moved note "${deleteTarget.title}" to Trash`, 'info');
      }
    } else if (deleteTarget.kind === 'flashcards') {
      deleteFlashcardDeck(deleteTarget.entityId);
    } else if (deleteTarget.kind === 'mcqs') {
      deleteMcqDeck(deleteTarget.entityId);
    }
    setDeleteTarget(null);
  };

  return (
    <div
      className="h-full flex flex-col min-h-0"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDropActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDropActive(false);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setDropActive(false);
          openUnifiedCenter({
            mode: 'upload',
            files: Array.from(e.dataTransfer.files),
          });
        }
      }}
    >
      {/* Top Search & Consolidated Upload / Add Center Trigger */}
      <div className="px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search videos, Drive, notes, PDFs, decks..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border"
            />
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {filteredEntries.length} item{filteredEntries.length === 1 ? '' : 's'}
          </span>

          <button
            type="button"
            onClick={() => setSearchAllSubjects((v) => !v)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
              searchAllSubjects
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
            title="Toggle searching across all subjects regardless of active subject tab"
          >
            {searchAllSubjects ? 'Searching: All Subjects' : 'Scope: Active Tab'}
          </button>

          <button
            type="button"
            data-testid="resources-pinned-only-btn"
            onClick={() => setPinnedOnly((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
              pinnedOnly
                ? 'bg-amber-500 text-white border-amber-500'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400'
            }`}
            title="Show only pinned resources and notes"
          >
            <Pin className="w-3 h-3" />
            <span>Pinned</span>
          </button>

          <select
            aria-label="Sort resources"
            data-testid="resources-sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'type' | 'pinned' | 'alpha')}
            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold"
          >
            <option value="type">Sort: Type Sequence</option>
            <option value="pinned">Sort: Pinned First</option>
            <option value="alpha">Sort: A–Z</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            data-testid="open-add-resource-center"
            onClick={() => openUnifiedCenter({ mode: 'upload' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap shadow-sm hover:opacity-95"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Add / Upload Resource</span>
          </button>
        </div>
      </div>

      {/* Subject Tabs + GENERAL Tab + Type Filter */}
      <div className="px-4 md:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          {subjects.map((s, idx) => {
            const theme = getSubjectColorTheme(s, idx);
            const selected = activeTab === s.id;
            const count = tabCounts.bySubject.get(s.id) || 0;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveTab(s.id);
                  setSearchAllSubjects(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap border transition-all ${
                  selected ? `${theme.tabActiveCls} border-transparent` : `${theme.badgeCls} hover:opacity-90`
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${selected ? 'bg-white' : theme.dotCls}`} />
                <span>{s.code}</span>
                <span className={`text-[10px] tabular-nums ${selected ? 'opacity-85' : 'opacity-70'}`}>
                  {count}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setActiveTab('general');
              setSearchAllSubjects(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap border transition-all ${
              activeTab === 'general'
                ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                : 'bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300'
            }`}
          >
            <span>GENERAL</span>
            <span className={`text-[10px] tabular-nums ${activeTab === 'general' ? 'opacity-85' : 'opacity-70'}`}>
              {tabCounts.general}
            </span>
          </button>
        </div>

        {/* Sequence Category Filter */}
        <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 overflow-x-auto scrollbar-none">
          {(
            [
              { id: 'all', label: 'All Types' },
              { id: 'youtube', label: 'YouTube' },
              { id: 'drive', label: 'Drive' },
              { id: 'docs', label: 'Notes & Docs' },
              { id: 'practice', label: 'Study Tools' },
              { id: 'web', label: 'Web' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKindFilter(f.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                kindFilter === f.id
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div
        ref={mainScrollRef}
        className={`flex-1 overflow-y-auto p-4 md:p-6 space-y-4 relative ${dropActive ? 'ring-2 ring-inset ring-emerald-500 bg-emerald-50/20' : ''}`}
      >
        {/* Sequence Color Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
            <span className="text-slate-400 uppercase tracking-wider mr-1">Sequence:</span>
            {(['youtube', 'drive', 'note', 'doc', 'flashcards', 'mcqs', 'quiz', 'mindmap', 'slides', 'cheatsheet', 'web'] as LibraryEntryKind[]).map((k) => (
              <span key={k} className={`px-2 py-0.5 rounded ${ENTRY_STYLE[k].badgeCls}`}>
                {ENTRY_STYLE[k].label}
              </span>
            ))}
          </div>
          <span className="text-[11px] text-slate-500 hidden sm:inline">
            Tip: Drop any PDF/image anywhere here to attach to Subject &amp; Topic.
          </span>
        </div>

        {/* Grouped Consolidated Resource Cards */}
        {groupedCards.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
            <p className="text-sm font-semibold">No resources match the current filters.</p>
            <p className="text-xs text-slate-500">
              Reset your active filters, switch to another subject tab, or add a new file or link.
            </p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {(search.trim() || kindFilter !== 'all' || pinnedOnly || !searchAllSubjects) && (
                <button
                  type="button"
                  data-testid="resources-reset-filters-btn"
                  onClick={() => {
                    setSearch('');
                    setKindFilter('all');
                    setPinnedOnly(false);
                    setSearchAllSubjects(true);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold hover:border-indigo-400 cursor-pointer"
                >
                  Reset Filters &amp; Show All Subjects
                </button>
              )}
              <button
                type="button"
                onClick={() => openUnifiedCenter({ mode: 'upload' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add / Upload Resource
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {groupedCards.map((group) => {
              const subIdx = group.subject ? subjectIndexMap.get(group.subject.id) ?? 0 : 0;
              const subTheme = getSubjectColorTheme(group.subject, subIdx);

              return (
                <section
                  key={group.key}
                  className={`beliver-cv-auto rounded-2xl border p-4 space-y-3 shadow-xs ${
                    group.subject
                      ? `${subTheme.softBgCls} ${subTheme.borderCls}`
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  {/* Group Card Header */}
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-700/60">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-extrabold shrink-0 ${
                            group.subject
                              ? subTheme.badgeCls
                              : 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800'
                          }`}
                        >
                          {group.subject?.code || 'GENERAL'}
                        </span>
                        <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white truncate">
                          {group.heading}
                        </h3>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {group.subHeading} • {group.items.length} item(s)
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {group.topic && (
                        <>
                          <button
                            type="button"
                            onClick={() => openTopicAllResourcesInCanvas(group.topic!.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-[11px] font-bold cursor-pointer"
                            title="Open all items for this topic together in Open Canvas (Stage + Wings)"
                          >
                            <Layers className="w-3 h-3" /> Canvas Topic
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              generateQuestFromTopic(group.topic!.id);
                              setActiveSection('canvas');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold hover:border-indigo-400 cursor-pointer"
                            title="Build an ordered Study Quest from this topic's materials and open in Canvas"
                          >
                            <Compass className="w-3 h-3 text-indigo-500" /> Quest
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          openUnifiedCenter({
                            mode: 'upload',
                            subjectId: group.subject?.id || '',
                            topicId: group.topic?.id || '',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold hover:border-indigo-400 cursor-pointer"
                        title="Upload document or add URL directly to this topic"
                      >
                        <Plus className="w-3 h-3" /> Add
                      </button>
                    </div>
                  </div>

                  {/* Color-Coded Sequenced Resource Rows */}
                  <div className="space-y-2">
                    {group.items.map((entry) => {
                      const style = ENTRY_STYLE[entry.kind];
                      const Icon = style.Icon;
                      const safeExtUrl = entry.url ? sanitizeExternalUrl(entry.url) : null;
                      const bridgeItem =
                        (entry.rawResource ? bridgeByLookup.get(entry.rawResource.id) : undefined) ||
                        bridgeByLookup.get(entry.entityId);
                      const questCount = bridgeItem?.questRefs.length || 0;
                      const relatedCount =
                        (entry.rawResource ? crossGraph.byId.get(entry.rawResource.id)?.length : undefined) ??
                        crossGraph.byId.get(entry.entityId)?.length ??
                        0;
                      const placementText =
                        bridgeItem && bridgeItem.openPlacement !== 'closed'
                          ? bridgeItem.openPlacement === 'stage'
                            ? 'On Stage'
                            : bridgeItem.openPlacement === 'extended'
                              ? 'Extended Wing'
                              : bridgeItem.openPlacement === 'floating'
                                ? 'Floating'
                                : 'Shelf'
                          : null;

                      const launchKind =
                        entry.rawResource
                          ? resolveResourceToCanvasTarget(entry.rawResource).kind
                          : entry.kind === 'youtube'
                            ? 'youtube'
                            : entry.kind === 'drive' || entry.kind === 'web'
                              ? 'web'
                              : entry.kind === 'note'
                                ? 'note'
                                : entry.kind === 'flashcards'
                                  ? 'flashcard'
                                  : entry.kind === 'mcqs'
                                    ? 'mcq'
                                    : 'doc';

                      return (
                        <LaunchableCard
                          key={entry.id}
                          data-testid={`resource-entry-card-${entry.id}`}
                          payload={{
                            kind: launchKind,
                            entityId: entry.entityId,
                            title: entry.title,
                            url: entry.url,
                            subjectId: entry.subjectId,
                            topicId: entry.topicId,
                          }}
                          className={`rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-2 ${style.rowCls}`}
                        >
                          <div className="flex items-start gap-2.5 min-w-[180px] flex-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 mt-0.5 ${style.badgeCls}`}
                            >
                              <Icon className="w-3 h-3" />
                              <span>{style.label}</span>
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {entry.title}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate font-mono">
                                {entry.subtitle}
                                {relatedCount > 0 ? ` · ${relatedCount} linked` : ''}
                                {questCount > 0 ? ` · In ${questCount} Quest${questCount > 1 ? 's' : ''}` : ''}
                                {placementText ? ` · ${placementText}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 flex-wrap">
                            <button
                              type="button"
                              onClick={() => openEntryInCanvas(entry, 'active')}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold hover:bg-indigo-700 cursor-pointer"
                            >
                              Canvas
                            </button>
                            <button
                              type="button"
                              onClick={() => openEntryInCanvas(entry, 'split')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[10px] font-bold cursor-pointer"
                              title="Open in Open Canvas Split"
                            >
                              <SplitSquareHorizontal className="w-3 h-3" /> Split
                            </button>
                            <button
                              type="button"
                              onClick={() => openEntryInCanvas(entry, 'floating')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold cursor-pointer"
                              title="Open as Desktop Floating Window in Canvas"
                            >
                              Float
                            </button>
                            {bridgeItem && (
                              <button
                                type="button"
                                onClick={() => addArtifactToActiveQuest(bridgeItem)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[10px] font-bold hover:border-indigo-400 cursor-pointer"
                                title="Add this material as a step in the active Canvas Study Quest"
                              >
                                <Compass className="w-3 h-3 text-indigo-500" /> + Quest
                              </button>
                            )}

                            {entry.kind === 'note' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedNoteId(entry.entityId);
                                  setActiveSection('notes');
                                }}
                                className="px-2 py-1 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 text-[10px] font-bold cursor-pointer"
                              >
                                Editor
                              </button>
                            )}

                            {safeExtUrl && (
                              <>
                                <button
                                  type="button"
                                  aria-label={`Copy link for ${entry.title}`}
                                  onClick={() => void handleCopyUrl(entry)}
                                  className="p-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 cursor-pointer"
                                  title="Copy URL"
                                >
                                  {copiedId === entry.id ? (
                                    <Check className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                                <a
                                  href={safeExtUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open external link for ${entry.title}`}
                                  className="p-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                                  title="Open external link"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </>
                            )}

                            {entry.rawResource && (
                              <>
                                <button
                                  type="button"
                                  aria-label={entry.rawResource.pinned ? `Unpin ${entry.title}` : `Pin ${entry.title}`}
                                  onClick={() =>
                                    updateResource(entry.rawResource!.id, { pinned: !entry.rawResource!.pinned })
                                  }
                                  className={`p-1 rounded-lg cursor-pointer ${
                                    entry.rawResource.pinned ? 'text-amber-500' : 'text-slate-400 hover:text-slate-600'
                                  }`}
                                >
                                  <Pin className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Edit resource ${entry.title}`}
                                  onClick={() => {
                                    setEditingRes({ ...entry.rawResource! });
                                    setEditTagsText((entry.rawResource!.tags || []).join(', '));
                                  }}
                                  className="p-1 rounded-lg text-slate-500 hover:text-indigo-500 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}

                            {/* Direct Delete across Resources, Notes, Flashcards & MCQs */}
                            <button
                              type="button"
                              aria-label={`Delete ${entry.kind} ${entry.title}`}
                              onClick={() => setDeleteTarget(entry)}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                              title={`Delete ${style.label}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </LaunchableCard>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Unified Add & Upload Resource Center Modal */}
      {centerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unified Add and Upload Resource Center"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-emerald-50/70 via-teal-50/50 to-indigo-50/70 dark:from-emerald-950/30 dark:via-teal-950/20 dark:to-indigo-950/30">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-indigo-600 text-white flex items-center justify-center">
                  <FolderOpen className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                    Add &amp; Upload Resource Center
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Attach PDFs, images, text notes, YouTube, Drive, or web links directly to any Subject &amp; Topic
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close Add Resource Center"
                onClick={() => setCenterOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setCenterMode('upload')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                    centerMode === 'upload'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Documents</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCenterMode('url')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                    centerMode === 'url'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Add URL / YouTube / Drive</span>
                </button>
              </div>

              {/* Shared Subject & Topic Attachment Controls */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-2.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Attach To Syllabus Location
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block text-xs font-semibold space-y-1">
                    <span>Subject</span>
                    <select
                      aria-label="Resource target subject"
                      value={centerSubjectId}
                      onChange={(e) => {
                        setCenterSubjectId(e.target.value);
                        setCenterTopicId('');
                      }}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border"
                    >
                      <option value="">General Resources</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold space-y-1">
                    <span>Topic / Chapter</span>
                    <select
                      aria-label="Resource target topic"
                      value={centerTopicId}
                      onChange={(e) => setCenterTopicId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border"
                    >
                      <option value="">Subject-General</option>
                      {topics
                        .filter((t) => !centerSubjectId || t.subjectId === centerSubjectId)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.chapter}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <label className="block text-xs font-semibold space-y-1">
                  <span>Tags (optional, comma-separated)</span>
                  <input
                    type="text"
                    value={centerTagsText}
                    onChange={(e) => setCenterTagsText(e.target.value)}
                    placeholder="e.g. revision, rtp, amendments"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border"
                  />
                </label>
              </div>

              {centerMode === 'upload' ? (
                <form onSubmit={handleUploadSubmit} className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                    onChange={(e) => {
                      handleQueueFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleQueueFiles(e.dataTransfer.files);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-6 text-center cursor-pointer hover:border-emerald-500 transition-colors space-y-1.5"
                  >
                    <Upload className="w-6 h-6 text-emerald-600 mx-auto" />
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Click to choose files or drag &amp; drop PDF, PNG/JPG, TXT/MD/CSV
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Text is automatically extracted from PDFs &amp; docs for search and AI context grounding.
                    </div>
                  </div>

                  {pendingFiles.length > 0 && (
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold space-y-1">
                        <span>Custom Title (optional)</span>
                        <input
                          type="text"
                          value={uploadTitleOverride}
                          onChange={(e) => setUploadTitleOverride(e.target.value)}
                          placeholder="Leave blank to use filename"
                          className="w-full px-3 py-1.5 text-xs rounded-lg border"
                        />
                      </label>
                      <div className="max-h-32 overflow-y-auto space-y-1.5">
                        {pendingFiles.map((f, idx) => (
                          <div
                            key={`${f.name}-${idx}`}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          >
                            <span className="truncate font-semibold">{f.name}</span>
                            <button
                              type="button"
                              onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setCenterOpen(false)}
                      className="px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={uploadingBusy || pendingFiles.length === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingBusy ? 'Processing...' : `Upload & Attach (${pendingFiles.length})`}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleAddUrlSubmit} className="space-y-3">
                  <label className="block text-xs font-semibold space-y-1">
                    <span>Resource Title</span>
                    <input
                      type="text"
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      placeholder="e.g. AS 21 Revision Marathon Lecture"
                      className="w-full px-3 py-2 text-xs rounded-lg border"
                    />
                  </label>
                  <label className="block text-xs font-semibold space-y-1">
                    <span>Study URL (YouTube, Google Drive, or Web)</span>
                    <input
                      type="url"
                      required
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://youtube.com/... or https://drive.google.com/..."
                      className="w-full px-3 py-2 text-xs rounded-lg border"
                    />
                  </label>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setCenterOpen(false)}
                      className="px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Save to Library
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Resource Modal */}
      {editingRes && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Resource"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">Edit Resource Metadata</h3>
              <button type="button" onClick={() => setEditingRes(null)} className="text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block text-xs font-semibold space-y-1">
              <span>Title</span>
              <input
                type="text"
                required
                value={editingRes.title}
                onChange={(e) => setEditingRes({ ...editingRes, title: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg border"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold space-y-1">
                <span>Subject</span>
                <select
                  value={editingRes.subjectId}
                  onChange={(e) => setEditingRes({ ...editingRes, subjectId: e.target.value, topicId: '' })}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border"
                >
                  <option value="">General Resources</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold space-y-1">
                <span>Topic</span>
                <select
                  value={editingRes.topicId}
                  onChange={(e) => setEditingRes({ ...editingRes, topicId: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border"
                >
                  <option value="">Subject-General</option>
                  {topics
                    .filter((t) => !editingRes.subjectId || t.subjectId === editingRes.subjectId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.chapter}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            {editingRes.url && (
              <label className="block text-xs font-semibold space-y-1">
                <span>URL</span>
                <input
                  type="url"
                  value={editingRes.url}
                  onChange={(e) => setEditingRes({ ...editingRes, url: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border"
                />
              </label>
            )}
            <label className="block text-xs font-semibold space-y-1">
              <span>Tags (comma separated)</span>
              <input
                type="text"
                value={editTagsText}
                onChange={(e) => setEditTagsText(e.target.value)}
                placeholder="formula, high-yield, lecture"
                className="w-full px-3 py-2 text-xs rounded-lg border"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingRes(null)} className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Direct Delete Confirmation Modal (Resources, Notes, Flashcards, MCQs) */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Resource Deletion"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xl">
            <h4 className="font-display font-bold text-sm text-rose-600 dark:text-rose-400">
              Delete {ENTRY_STYLE[deleteTarget.kind].label}?
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {deleteTarget.kind === 'note'
                ? `Choose whether to move "${deleteTarget.title}" to Note Trash or permanently delete it.`
                : `Are you sure you want to delete "${deleteTarget.title}"? This removes it immediately and cleanly closes any open Canvas panes referencing it.`}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              {deleteTarget.kind === 'note' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleConfirmEntryDelete(false)}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Move to Trash
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmEntryDelete(true)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Delete Permanently
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleConfirmEntryDelete(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Delete
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
