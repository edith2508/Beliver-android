import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Layers,
  Pin,
  Plus,
  Search,
  Square,
  Star,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { attachSafePointerSession } from '../../lib/gestureEngine';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import type { NoteAccentColor, NoteReviewStage, StudyNote, Subject, SyllabusTopic } from '../../types/study';
import { SubjectTopicTagStrip } from '../common/SubjectTopicTagStrip';
import { useCardCanvasLaunchProps } from '../common/useCardCanvasLaunch';
import { RichNoteEditor } from './RichNoteEditor';

type StageFilter = 'active' | NoteReviewStage | 'starred' | 'trash';

const NOTE_ACCENT_STYLES: Record<
  NoteAccentColor,
  { barCls: string; dotCls: string; label: string }
> = {
  default: {
    barCls: 'bg-slate-300 dark:bg-slate-700',
    dotCls: 'bg-slate-400',
    label: 'Default',
  },
  red: {
    barCls: 'bg-rose-500',
    dotCls: 'bg-rose-500',
    label: 'Red',
  },
  blue: {
    barCls: 'bg-blue-500',
    dotCls: 'bg-blue-500',
    label: 'Blue',
  },
  green: {
    barCls: 'bg-emerald-500',
    dotCls: 'bg-emerald-500',
    label: 'Green',
  },
  yellow: {
    barCls: 'bg-amber-400',
    dotCls: 'bg-amber-400',
    label: 'Yellow',
  },
};

const STAGE_BADGE: Record<NoteReviewStage, { label: string; cls: string }> = {
  unread: {
    label: 'Unread',
    cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  summarized: {
    label: 'Summarized',
    cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  },
  revised: {
    label: 'Revised',
    cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  },
  'exam-ready': {
    label: 'Exam-Ready',
    cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
};

interface NoteCardItemProps {
  note: StudyNote;
  isSelected: boolean;
  multiSelectMode: boolean;
  isMultiChecked: boolean;
  subjects: Subject[];
  topics: SyllabusTopic[];
  onSelect: (id: string) => void;
  onToggleMulti: (id: string) => void;
  onPin: (id: string, nextPinned: boolean) => void;
  onStar: (id: string, nextStarred: boolean) => void;
  onOpenCanvas: (note: StudyNote) => void;
  onTrash: (id: string, nextTrashed: boolean) => void;
  onDeletePermanent: (id: string) => void;
}

const NoteCardItem = React.memo(function NoteCardItemInner({
  note: n,
  isSelected,
  multiSelectMode,
  isMultiChecked,
  subjects,
  topics,
  onSelect,
  onToggleMulti,
  onPin,
  onStar,
  onOpenCanvas,
  onTrash,
  onDeletePermanent,
}: NoteCardItemProps) {
  const stage = STAGE_BADGE[n.reviewStage || 'unread'];
  const accent = NOTE_ACCENT_STYLES[n.color || 'default'];
  const cardLaunchProps = useCardCanvasLaunchProps(
    {
      kind: 'note',
      entityId: n.id,
      title: n.title || 'Untitled Note',
      subjectId: n.subjectId,
      topicId: n.topicId,
    },
    { ignoreInteractiveChildren: true }
  );
  return (
    <div
      {...cardLaunchProps}
      data-testid={`note-card-${n.id}`}
      className={`beliver-cv-auto p-3 rounded-xl border shadow-xs transition-colors flex gap-2.5 ${
        isSelected
          ? 'bg-indigo-50/80 dark:bg-indigo-950/35 border-indigo-400 dark:border-indigo-700 ring-1 ring-indigo-500/20'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
      }`}
    >
      <div className={`w-1 rounded-sm shrink-0 ${accent.barCls}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          {multiSelectMode && !n.trashed && (
            <button
              type="button"
              aria-label={`Select ${n.title || 'Untitled Note'} for Canvas`}
              onClick={() => onToggleMulti(n.id)}
              className="mt-0.5 text-indigo-600 cursor-pointer shrink-0"
            >
              {isMultiChecked ? (
                <CheckSquare className="w-3.5 h-3.5" />
              ) : (
                <Square className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelect(n.id)}
            aria-pressed={isSelected}
            className="text-left flex-1 min-w-0 cursor-pointer"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`w-2 h-2 rounded-xs shrink-0 ${accent.dotCls}`}
                title={`Accent: ${accent.label}`}
              />
              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {n.title || 'Untitled Note'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
              {n.plainText || 'Empty note'}
            </div>
          </button>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              aria-label={`Pin ${n.title || 'Untitled Note'}`}
              onClick={() => onPin(n.id, !n.pinned)}
              className={`p-1 rounded cursor-pointer ${
                n.pinned ? 'text-indigo-600' : 'text-slate-300 hover:text-slate-500'
              }`}
            >
              <Pin className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label={`Star ${n.title || 'Untitled Note'}`}
              onClick={() => onStar(n.id, !n.starred)}
              className={`p-1 rounded cursor-pointer ${
                n.starred ? 'text-amber-500' : 'text-slate-300 hover:text-slate-500'
              }`}
            >
              <Star className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="mt-1.5">
          <SubjectTopicTagStrip
            subjectId={n.subjectId}
            topicId={n.topicId}
            subjects={subjects}
            topics={topics}
          />
        </div>

        <div className="mt-2 flex items-center justify-between gap-1 text-[10px] flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            <span className={`px-1.5 py-0.5 rounded font-semibold ${stage.cls}`}>
              {stage.label}
            </span>
            {n.locked && (
              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-bold">
                Locked
              </span>
            )}
            {n.reminder && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 font-semibold tabular-nums"
                title={`Reminder: ${n.reminder}`}
              >
                <Bell className="w-2.5 h-2.5" />
                {n.reminder.slice(5, 16).replace('T', ' ')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenCanvas(n)}
              className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
            >
              <Layers className="w-3 h-3" /> Canvas
            </button>

            {n.trashed ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onTrash(n.id, false)}
                  className="text-emerald-600 hover:underline cursor-pointer"
                >
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePermanent(n.id)}
                  className="text-rose-600 hover:underline cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-label={`Move ${n.title || 'Untitled Note'} to trash`}
                onClick={() => onTrash(n.id, true)}
                className="text-slate-400 hover:text-rose-500 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

export function NotesView() {
  const {
    subjects,
    topics,
    notes,
    selectedNoteId,
    setSelectedNoteId,
    createNote,
    updateNote,
    deleteNotePermanently,
    openInCanvas,
    openMultipleNotesInCanvas,
    sectionFocusMode,
  } = useStudy();

  const initialNotesMem = React.useRef(getSectionMemory().notes).current;
  const [search, setSearch] = useState(initialNotesMem.search);
  const [subjectFilter, setSubjectFilter] = useState(initialNotesMem.subjectFilter);
  const [topicFilter, setTopicFilter] = useState(initialNotesMem.topicFilter);
  const [viewMode, setViewMode] = useState<StageFilter>(initialNotesMem.viewMode);
  const [railCollapsed, setRailCollapsed] = useState(initialNotesMem.railCollapsed);
  const [railWidth, setRailWidth] = useState(initialNotesMem.railWidth || 296);

  const [multiSelectMode, setMultiSelectMode] = useState(initialNotesMem.multiSelectMode);
  const [selectedForCanvasIds, setSelectedForCanvasIds] = useState<string[]>(
    initialNotesMem.selectedForCanvasIds
  );

  const [compactListOpen, setCompactListOpen] = useState(initialNotesMem.compactListOpen);
  const notesListScrollRef = React.useRef<HTMLDivElement | null>(null);
  useScrollMemory(notesListScrollRef, 'notes:rail');

  React.useEffect(() => {
    patchSectionMemory('notes', {
      search,
      subjectFilter,
      topicFilter,
      viewMode,
      railCollapsed,
      railWidth,
      multiSelectMode,
      selectedForCanvasIds,
      compactListOpen,
    });
  }, [
    search,
    subjectFilter,
    topicFilter,
    viewMode,
    railCollapsed,
    railWidth,
    multiSelectMode,
    selectedForCanvasIds,
    compactListOpen,
  ]);

  const handleStartRailDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.innerWidth < 1024) return;
    e.preventDefault();
    const startX = e.clientX;
    const origW = railWidth;
    attachSafePointerSession({
      element: e.currentTarget,
      pointerId: e.pointerId,
      onMove: (ev) => {
        const next = Math.max(228, Math.min(460, Math.round(origW + (ev.clientX - startX))));
        setRailWidth(next);
      },
      onEnd: () => {},
    });
  };

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (viewMode === 'trash') return n.trashed;
        if (n.trashed) return false;
        if (viewMode === 'starred' && !n.starred) return false;
        if (
          (viewMode === 'unread' ||
            viewMode === 'summarized' ||
            viewMode === 'revised' ||
            viewMode === 'exam-ready') &&
          (n.reviewStage || 'unread') !== viewMode
        ) {
          return false;
        }
        if (subjectFilter !== 'all' && n.subjectId !== subjectFilter) return false;
        if (topicFilter !== 'all' && n.topicId !== topicFilter) return false;
        if (q && !`${n.title} ${n.plainText}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, search, subjectFilter, topicFilter, viewMode]);

  const activeNote =
    (selectedNoteId ? notes.find((n) => n.id === selectedNoteId && !n.trashed) : null) || null;

  const filterTopics = useMemo(
    () => topics.filter((t) => subjectFilter === 'all' || t.subjectId === subjectFilter),
    [topics, subjectFilter]
  );

  const toggleMultiSelectId = React.useCallback((id: string) => {
    setSelectedForCanvasIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleSelectCard = React.useCallback(
    (id: string) => {
      setSelectedNoteId(selectedNoteId === id ? null : id);
      setCompactListOpen(false);
    },
    [selectedNoteId, setSelectedNoteId]
  );

  const handlePinCard = React.useCallback(
    (id: string, nextPinned: boolean) => {
      updateNote(id, { pinned: nextPinned });
    },
    [updateNote]
  );

  const handleStarCard = React.useCallback(
    (id: string, nextStarred: boolean) => {
      updateNote(id, { starred: nextStarred });
    },
    [updateNote]
  );

  const handleTrashCard = React.useCallback(
    (id: string, nextTrashed: boolean) => {
      updateNote(id, { trashed: nextTrashed });
    },
    [updateNote]
  );

  const handleOpenCardInCanvas = React.useCallback(
    (n: StudyNote) => {
      openInCanvas({
        kind: 'note',
        entityId: n.id,
        title: n.title || 'Untitled Note',
        targetPane: 'active',
      });
    },
    [openInCanvas]
  );

  const showCompactRailOnSmall = !activeNote || compactListOpen;

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      {/* Left Notes Index Rail (Full side-by-side at lg+, collapsible drawer strip below lg when editing) */}
      {!sectionFocusMode && (
        <aside
          style={!railCollapsed ? ({ '--notes-rail-w': `${railWidth}px` } as React.CSSProperties) : undefined}
          className={`no-print border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col shrink-0 overflow-hidden transition-[height] ${
            showCompactRailOnSmall ? 'flex' : 'hidden lg:flex'
          } ${
            railCollapsed
              ? 'w-full lg:w-12'
              : `w-full lg:w-[var(--notes-rail-w)] flex-1 lg:flex-none lg:max-h-full`
          }`}
        >
          {railCollapsed ? (
            <div className="p-2 flex lg:flex-col items-center justify-between lg:justify-start gap-2">
              <button
                type="button"
                aria-label="Expand notes list"
                onClick={() => setRailCollapsed(false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 lg:p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-xs font-semibold"
                title="Expand Notes List"
              >
                <ChevronRight className="w-4 h-4" />
                <span className="lg:hidden tabular-nums">Notes ({filteredNotes.length})</span>
              </button>
              <button
                type="button"
                aria-label="Create new note"
                onClick={() => {
                  createNote({
                    subjectId: subjectFilter === 'all' ? subjects[0]?.id || '' : subjectFilter,
                  });
                  setCompactListOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 lg:p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer text-xs font-semibold"
                title="New Note"
              >
                <Plus className="w-4 h-4" />
                <span className="lg:hidden">New Note</span>
              </button>
            </div>
          ) : (
            <>
              <div className="p-2.5 lg:p-3 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="notes-new-note-btn"
                    onClick={() => {
                      createNote({
                        subjectId: subjectFilter === 'all' ? subjects[0]?.id || '' : subjectFilter,
                      });
                      setCompactListOpen(false);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 lg:py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Note
                  </button>
                  <button
                    type="button"
                    data-testid="notes-multi-select-toggle"
                    onClick={() => {
                      setMultiSelectMode((v) => !v);
                      if (multiSelectMode) setSelectedForCanvasIds([]);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 lg:py-2 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      multiSelectMode
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                    title="Select multiple notes to launch together in Canvas"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Select</span>
                  </button>
                  {activeNote && (
                    <button
                      type="button"
                      onClick={() => setCompactListOpen(false)}
                      className="lg:hidden inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Editor
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Collapse notes rail"
                    onClick={() => setRailCollapsed(true)}
                    className="hidden lg:inline-flex p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    title="Collapse Notes List"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                {multiSelectMode && (
                  <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 text-[11px]">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                      {selectedForCanvasIds.length} selected
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="notes-open-selected-canvas-btn"
                        disabled={selectedForCanvasIds.length === 0}
                        onClick={() => {
                          openMultipleNotesInCanvas(selectedForCanvasIds);
                          setMultiSelectMode(false);
                          setSelectedForCanvasIds([]);
                        }}
                        className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        Open in Canvas
                      </button>
                    </div>
                  </div>
                )}

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search pure study notes..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border"
                  />
                </div>

                {/* Two-row Responsive Filters (Subject/Topic Selects + Wrapping Review Stage Chips) */}
                <div data-testid="notes-filter-strip" className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Filter notes by subject"
                      value={subjectFilter}
                      onChange={(e) => {
                        setSubjectFilter(e.target.value);
                        setTopicFilter('all');
                      }}
                      className="w-full min-w-0 text-[11px] px-2 py-1 rounded-md border"
                    >
                      <option value="all">All Subjects</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter notes by topic"
                      value={topicFilter}
                      onChange={(e) => setTopicFilter(e.target.value)}
                      className="w-full min-w-0 text-[11px] px-2 py-1 rounded-md border"
                    >
                      <option value="all">All Topics</option>
                      {filterTopics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.chapter}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'active', label: 'All' },
                        { id: 'unread', label: 'Unread' },
                        { id: 'summarized', label: 'Summarized' },
                        { id: 'revised', label: 'Revised' },
                        { id: 'exam-ready', label: 'Exam-Ready' },
                        { id: 'starred', label: 'Starred' },
                        { id: 'trash', label: 'Trash' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setViewMode(m.id)}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer border whitespace-nowrap ${
                          viewMode === m.id
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                ref={notesListScrollRef}
                data-testid="notes-card-list"
                className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 bg-slate-50/60 dark:bg-slate-955/40"
              >
                {filteredNotes.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No notes match this stage/filter.</div>
                ) : (
                  filteredNotes.map((n) => (
                    <NoteCardItem
                      key={n.id}
                      note={n}
                      isSelected={activeNote?.id === n.id}
                      multiSelectMode={multiSelectMode}
                      isMultiChecked={selectedForCanvasIds.includes(n.id)}
                      subjects={subjects}
                      topics={topics}
                      onSelect={handleSelectCard}
                      onToggleMulti={toggleMultiSelectId}
                      onPin={handlePinCard}
                      onStar={handleStarCard}
                      onOpenCanvas={handleOpenCardInCanvas}
                      onTrash={handleTrashCard}
                      onDeletePermanent={deleteNotePermanently}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </aside>
      )}
      {!sectionFocusMode && !railCollapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to resize notes sidebar"
          data-gesture-scope="split-divider"
          onPointerDown={handleStartRailDrag}
          onDoubleClick={() => setRailWidth(296)}
          title="Drag to resize notes list · Double-click to reset"
          className="no-print hidden lg:flex w-1.5 bg-slate-200/70 dark:bg-slate-800 hover:bg-indigo-500/80 cursor-col-resize items-center justify-center shrink-0 transition-colors touch-none"
        />
      )}

      {/* Right Rich Note Editor */}
      <section
        className={`flex-1 min-w-0 min-h-0 overflow-hidden flex-col ${
          showCompactRailOnSmall && activeNote ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Compact List Switcher below lg */}
        {activeNote && !sectionFocusMode && (
          <div className="no-print lg:hidden px-2.5 sm:px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 flex items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="notes-mobile-show-list-btn"
                onClick={() => setCompactListOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-3 h-3" />
                <span className="tabular-nums">Notes ({filteredNotes.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  createNote({
                    subjectId: subjectFilter === 'all' ? subjects[0]?.id || '' : subjectFilter,
                  });
                  setCompactListOpen(false);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-600 text-white font-semibold cursor-pointer whitespace-nowrap"
                title="New Note"
              >
                <Plus className="w-3 h-3" /> New
              </button>
            </div>
          </div>
        )}

        {activeNote ? (
          <RichNoteEditor note={activeNote} />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Notes Workspace Ready
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
              Click any note card in the left list to open it, or create a new study note.
            </p>
            <div className="flex items-center gap-2 flex-wrap justify-center">
              <button
                type="button"
                onClick={() =>
                  createNote({
                    subjectId: subjectFilter === 'all' ? subjects[0]?.id || '' : subjectFilter,
                  })
                }
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                + Create New Note
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
