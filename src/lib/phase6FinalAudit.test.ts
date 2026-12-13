import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCompanionStorage,
  captureCompanionStorage,
  computeCompanionCounts,
  createArchiveV3,
  createArchiveV3Async,
  decryptArchiveV3,
  DEFAULT_MODULE_SELECTION,
  encryptArchiveV3,
  inspectBackupPayload,
  mergeStudyStates,
  sanitizeCompanionStorageMap,
  type StorageLike,
} from './backupEngine';
import {
  buildRecycleBinItemsPure,
  cleanCanvasWorkspaceOnPermanentEntityDelete,
  cleanupNotesAndA4AfterPermanentNoteDeletes,
  findExpiredRecycleBinItems,
  findOrphanedA4SheetIds,
  getRecycleAgeStatus,
  resolveRestoredParentAssignment,
} from './recycleBinEngine';
import type { FullStudyState } from './db';
import { createEmptyStudyState } from './seedData';
import type {
  CanvasStudyBoard,
  CanvasStudyQuest,
  FlashcardDeck,
  McqDeck,
  NoteA4SheetRecord,
  StudyNote,
  StudyResource,
  Subject,
  SyllabusTopic,
} from '../types/study';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('Backup v3 captures allowlisted companion storage cleanly and excludes ephemeral/foreign keys', () => {
  const storage = createMemoryStorage({
    'beliver.stickyNotes.v1': JSON.stringify([{ id: 's1', text: 'Sec 139 Companies Act' }]),
    'beliver.reminders.v1': JSON.stringify({
      enabled: true,
      customReminders: [{ id: 'r1', title: 'Revise SA 700', time: '09:00', enabled: true }],
    }),
    beliver_browser_bookmarks_v1: JSON.stringify([
      { id: 'b1', title: 'ICAI BOS', url: 'https://boslive.icai.org' },
    ]),
    'beliver_browser_tabs_v1:pane-main': JSON.stringify([{ id: 't1', url: 'https://example.org' }]),
    'beliver_drive_reader_annotations_v1:res-1': JSON.stringify([{ id: 'a1', text: 'Key point' }]),
    'beliver.autoBackup.snapshot.v1': '{"huge":"ephemeral-excluded"}',
    'foreign.unrelated.key': 'must-never-leak',
  });

  const captured = captureCompanionStorage(storage);
  assert.ok('beliver.stickyNotes.v1' in captured);
  assert.ok('beliver.reminders.v1' in captured);
  assert.ok('beliver_browser_bookmarks_v1' in captured);
  assert.ok('beliver_browser_tabs_v1:pane-main' in captured);
  assert.ok('beliver_drive_reader_annotations_v1:res-1' in captured);
  assert.equal('beliver.autoBackup.snapshot.v1' in captured, false);
  assert.equal('foreign.unrelated.key' in captured, false);

  const sanitized = sanitizeCompanionStorageMap({
    'beliver.stickyNotes.v1': '[{"id":"s1"}]',
    'beliver.autoBackup.snapshot.v1': 'drop-me',
    badKey: 'drop-me',
  });
  assert.deepEqual(Object.keys(sanitized), ['beliver.stickyNotes.v1']);

  const counts = computeCompanionCounts(captured);
  assert.equal(counts.companionKeys, 5);
  assert.equal(counts.stickyNotes, 1);
  assert.equal(counts.reminders, 1);
  assert.equal(counts.bookmarks, 1);
  assert.equal(counts.browserTabPanes, 1);
});

test('Backup v3 applyCompanionStorage handles replace vs smart merge cleanly', () => {
  const storage = createMemoryStorage({
    'beliver.stickyNotes.v1': JSON.stringify([{ id: 's-cur', text: 'Existing sticky' }]),
    beliver_browser_bookmarks_v1: JSON.stringify([
      { id: 'bm-1', title: 'Existing BM', url: 'https://a.example' },
    ]),
    'beliver.reminders.v1': JSON.stringify({
      enabled: true,
      dailyReminderTime: '08:30',
      customReminders: [{ id: 'rem-1', title: 'Existing Rem', time: '08:30' }],
    }),
    beliver_browser_history_v1: JSON.stringify([{ id: 'h1', url: 'https://old.example' }]),
    'external.keep.me': 'untouched',
  });

  const incomingMerge = {
    'beliver.stickyNotes.v1': JSON.stringify([
      { id: 's-cur', text: 'Duplicate sticky should not overwrite' },
      { id: 's-new', text: 'Incoming sticky' },
    ]),
    beliver_browser_bookmarks_v1: JSON.stringify([
      { id: 'bm-1', title: 'Duplicate URL', url: 'https://a.example' },
      { id: 'bm-2', title: 'New BM', url: 'https://b.example' },
    ]),
    'beliver.reminders.v1': JSON.stringify({
      enabled: true,
      dailyReminderTime: '07:00',
      customReminders: [
        { id: 'rem-1', title: 'Dup', time: '08:30' },
        { id: 'rem-2', title: 'New Rem', time: '18:00' },
      ],
    }),
  };

  const mergeRes = applyCompanionStorage(incomingMerge, 'merge', storage);
  assert.equal(mergeRes.appliedKeys, 3);
  const mergedStickies = JSON.parse(storage.getItem('beliver.stickyNotes.v1')!);
  assert.equal(mergedStickies.length, 2);
  const mergedBms = JSON.parse(storage.getItem('beliver_browser_bookmarks_v1')!);
  assert.equal(mergedBms.length, 2);
  const mergedRem = JSON.parse(storage.getItem('beliver.reminders.v1')!);
  assert.equal(mergedRem.customReminders.length, 2);
  assert.equal(storage.getItem('external.keep.me'), 'untouched');

  const replaceRes = applyCompanionStorage(
    { 'beliver.stickyNotes.v1': JSON.stringify([{ id: 'only', text: 'Clean replace' }]) },
    'replace',
    storage
  );
  assert.equal(replaceRes.appliedKeys, 1);
  assert.ok(replaceRes.removedKeys >= 3);
  assert.equal(storage.getItem('beliver_browser_history_v1'), null);
  assert.equal(storage.getItem('external.keep.me'), 'untouched');
});

test('Backup v3 archive creation, SHA-256 checksum, AES-256 encryption, and inspection compatibility', async () => {
  const baseState: FullStudyState = createEmptyStudyState();
  baseState.subjects.push({
    id: 'sub-audit',
    code: 'AUD',
    name: 'Auditing',
    examDate: '2026-11-15',
    colorTheme: 'indigo',
  });
  baseState.noteQuickCaptures = [
    {
      id: 'qc-1',
      kind: 'excerpt',
      text: 'SA 200 Overall Objectives',
      createdAt: 1000,
    },
  ];
  baseState.noteCustomTemplates = [
    {
      id: 'tpl-1',
      name: 'Audit Case Brief',
      category: 'custom',
      description: 'Facts / Law / Conclusion',
      contentHtml: '<p>Facts</p>',
      createdAt: 1000,
    },
  ];
  baseState.canvasWorkspace.boards = [
    {
      id: 'board-1',
      name: 'Audit Desk',
      updatedAt: 2000,
      cards: [],
      stickies: [],
      zones: [],
      connectors: [],
      viewport: { panX: 0, panY: 0, zoom: 1 },
    },
  ];

  const companion = {
    beliver_browser_bookmarks_v1: JSON.stringify([
      { id: 'bm-v3', title: 'Audit Portal', url: 'https://audit.example' },
    ]),
  };

  const syncArchive = createArchiveV3(baseState, companion);
  assert.equal(syncArchive.format, 'beliver-archive-v3');
  assert.equal(syncArchive.version, 3);
  assert.equal(syncArchive.counts.subjects, 1);
  assert.equal(syncArchive.counts.boards, 1);
  assert.equal(syncArchive.counts.companion?.bookmarks, 1);

  const asyncArchive = await createArchiveV3Async(baseState, companion);
  assert.ok(asyncArchive.sha256 && /^[a-f0-9]{64}$/.test(asyncArchive.sha256));

  const inspectedV3 = inspectBackupPayload(JSON.stringify(asyncArchive));
  assert.equal(inspectedV3.formatLabel, 'BELIVER Archive v3');
  assert.equal(inspectedV3.checksumValid, true);
  assert.equal(inspectedV3.state?.noteQuickCaptures?.length, 1);
  assert.equal(inspectedV3.state?.noteCustomTemplates?.length, 1);
  assert.ok(inspectedV3.companionStorage?.beliver_browser_bookmarks_v1);

  // Tamper test flags checksum invalid
  const tampered = structuredClone(asyncArchive);
  tampered.payload.subjects[0].name = 'Tampered Auditing';
  const inspectedTampered = inspectBackupPayload(JSON.stringify(tampered));
  assert.equal(inspectedTampered.checksumValid, false);

  // Encrypted v3 round-trip
  const envelope = await encryptArchiveV3(baseState, 'BeliverSecret#2026', companion);
  assert.equal(envelope.format, 'beliver-archive-v3');
  assert.equal(envelope.encrypted, true);

  const inspectedEnc = inspectBackupPayload(JSON.stringify(envelope));
  assert.equal(inspectedEnc.formatLabel, 'Encrypted Vault');
  assert.equal(inspectedEnc.encrypted, true);

  const unlocked = await decryptArchiveV3(envelope, 'BeliverSecret#2026');
  assert.equal(unlocked.encrypted, false);
  assert.equal(unlocked.checksumValid, true);
  assert.equal(unlocked.state?.noteQuickCaptures?.length, 1);
  assert.ok(unlocked.companionStorage?.beliver_browser_bookmarks_v1);

  await assert.rejects(
    () => decryptArchiveV3(envelope, 'WrongPassphrase'),
    /Incorrect passphrase|corrupted/i
  );

  // Backward compatibility: Legacy HTML JSON format
  const legacyHtmlJson = JSON.stringify({
    subjects: [{ id: 'sub-leg', name: 'Taxation', code: 'TAX' }],
    inventory: [{ id: 'top-leg', subjectId: 'sub-leg', chapter: 'GST Supply', hours: 3 }],
  });
  const inspectedLegacy = inspectBackupPayload(legacyHtmlJson);
  assert.equal(inspectedLegacy.formatLabel, 'Legacy HTML Backup');
  assert.equal(inspectedLegacy.state?.subjects[0].code, 'TAX');
  assert.equal(inspectedLegacy.state?.topics[0].chapter, 'GST Supply');

  // mergeStudyStates merges quick captures, templates, and canvas boards/quests
  const curState = createEmptyStudyState();
  const merged = mergeStudyStates(curState, baseState, {
    mode: 'merge',
    modules: DEFAULT_MODULE_SELECTION,
  });
  assert.equal(merged.noteQuickCaptures?.length, 1);
  assert.equal(merged.noteCustomTemplates?.length, 1);
  assert.equal(merged.canvasWorkspace.boards?.length, 1);
});

test('Recycle Bin v2 aggregates all 6 entity kinds, deduplicates linked decks, enforces 30d retention & cascades cleanly', () => {
  const now = 1_780_000_000_000;
  const DAY = 24 * 60 * 60 * 1000;

  const subjects: Subject[] = [
    {
      id: 'sub-1',
      code: 'FR',
      name: 'Financial Reporting',
      examDate: '2026-11-01',
      colorTheme: 'blue',
    },
  ];
  const topics: SyllabusTopic[] = [
    {
      id: 'top-1',
      subjectId: 'sub-1',
      unit: 'Leases',
      chapter: 'Ind AS 116 Leases',
      hours: 4,
      weightage: 'A',
      difficulty: 'medium',
      assignedDate: '',
      completed: false,
      completionDate: '',
      revisionLevel: 0,
      revisionDates: [],
      revisionHistory: [],
    },
  ];

  const resources: StudyResource[] = [
    {
      id: 'res-fc',
      title: 'Leases Flashcard Pack',
      kind: 'flashcards',
      url: '',
      linkedEntityId: 'fc-linked',
      subjectId: 'sub-1',
      topicId: 'top-1',
      pinned: false,
      tags: [],
      createdAt: now - 10 * DAY,
      updatedAt: now - 2 * DAY,
      trashed: true,
      trashedAt: now - 2 * DAY,
    },
    {
      id: 'res-old',
      title: 'Old Expired PDF',
      kind: 'pdf',
      url: '',
      subjectId: 'sub-1',
      topicId: '',
      pinned: false,
      tags: [],
      createdAt: now - 40 * DAY,
      updatedAt: now - 35 * DAY,
      trashed: true,
      trashedAt: now - 35 * DAY,
    },
  ];

  const notes: StudyNote[] = [
    {
      id: 'note-trashed',
      title: 'Ind AS 116 Summary',
      contentHtml: '<p>Right of use asset</p>',
      plainText: 'Right of use asset',
      subjectId: 'sub-1',
      topicId: 'top-1',
      paperStyle: 'paper-mode-lines',
      starred: false,
      pinned: false,
      archived: false,
      linkedNoteIds: [],
      updatedAt: now - 1 * DAY,
      trashed: true,
      trashedAt: now - 1 * DAY,
    },
    {
      id: 'note-survivor',
      title: 'Surviving Note',
      contentHtml: '<p>References trashed note</p>',
      plainText: 'References trashed note',
      subjectId: 'sub-1',
      topicId: 'top-1',
      paperStyle: 'paper-mode-lines',
      starred: false,
      pinned: false,
      archived: false,
      linkedNoteIds: ['note-trashed'],
      updatedAt: now,
      trashed: false,
    },
  ];

  const a4Sheets: NoteA4SheetRecord[] = [
    {
      noteId: 'note-trashed',
      updatedAt: now - DAY,
      pages: [{ id: 'p1', background: 'lined', strokes: [] }],
    },
    {
      noteId: 'note-survivor',
      updatedAt: now,
      pages: [{ id: 'p2', background: 'lined', strokes: [] }],
    },
  ];

  const flashcards: FlashcardDeck[] = [
    {
      id: 'fc-linked',
      title: 'Leases Flashcard Pack',
      subjectId: 'sub-1',
      topicId: 'top-1',
      cards: [
        {
          id: 'c1',
          question: 'ROU',
          answer: 'Asset',
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextDueDate: '2026-12-14',
        },
      ],
      updatedAt: now,
      trashed: true,
      trashedAt: now - 2 * DAY,
    },
    {
      id: 'fc-standalone',
      title: 'Standalone Cards',
      subjectId: 'sub-1',
      topicId: 'top-1',
      cards: [
        {
          id: 'c2',
          question: 'Q',
          answer: 'A',
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextDueDate: '2026-12-14',
        },
      ],
      updatedAt: now,
      trashed: true,
      trashedAt: now - 3 * DAY,
    },
  ];

  const mcqs: McqDeck[] = [
    {
      id: 'mcq-1',
      title: 'Ind AS 115 Drill',
      subjectId: 'sub-1',
      topicId: 'top-1',
      questions: [],
      updatedAt: now,
      trashed: true,
      trashedAt: now - 4 * DAY,
    },
  ];

  const trashedBoards: Array<CanvasStudyBoard & { trashedAt: number }> = [
    {
      id: 'board-trash',
      name: 'Trashed FR Desk',
      subjectId: 'sub-1',
      topicId: 'top-1',
      updatedAt: now - 5 * DAY,
      trashedAt: now - 5 * DAY,
      cards: [],
      stickies: [],
      zones: [],
      connectors: [],
      viewport: { panX: 0, panY: 0, zoom: 1 },
    },
  ];

  const trashedQuests: Array<CanvasStudyQuest & { trashedAt: number }> = [
    {
      id: 'quest-trash',
      title: 'Leases Quest',
      subjectId: 'sub-1',
      topicId: 'top-1',
      steps: [
        {
          id: 'st1',
          title: 'Read',
          kind: 'read',
          targetKind: 'resource',
          estimatedMins: 15,
          completed: true,
          order: 0,
        },
      ],
      createdAt: now - 6 * DAY,
      updatedAt: now - 6 * DAY,
      trashedAt: now - 6 * DAY,
    },
  ];

  const items = buildRecycleBinItemsPure({
    subjects,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    trashedBoards,
    trashedQuests,
  });

  // fc-linked is deduplicated because res-fc already represents it
  assert.equal(items.length, 7);
  assert.deepEqual(
    items.map((i) => i.entityKind),
    ['note', 'resource', 'flashcard', 'mcq', 'board', 'quest', 'resource']
  );
  assert.equal(items[0].subKind, 'note+a4');
  assert.equal(items[0].a4PageCount, 1);
  assert.equal(items[0].subjectCode, 'FR');

  // 30-day retention & expired detection
  assert.equal(getRecycleAgeStatus(now - 29 * DAY, now).expired, false);
  assert.equal(getRecycleAgeStatus(now - 30 * DAY, now).expired, true);
  const expired = findExpiredRecycleBinItems(items, now);
  assert.deepEqual(
    expired.map((i) => i.id),
    ['res-old']
  );

  // Restore orphan parent safety
  const validAssign = resolveRestoredParentAssignment({
    subjectId: 'sub-1',
    topicId: 'top-1',
    subjects,
    topics,
  });
  assert.deepEqual(validAssign, { subjectId: 'sub-1', topicId: 'top-1', parentMissing: false });

  const missingAssign = resolveRestoredParentAssignment({
    subjectId: 'sub-deleted',
    topicId: 'top-1',
    subjects,
    topics,
  });
  assert.deepEqual(missingAssign, { subjectId: '', topicId: '', parentMissing: true });

  // Permanent note deletion removes linked A4 sheet & dangling linkedNoteIds
  const cascade = cleanupNotesAndA4AfterPermanentNoteDeletes({
    deletedNoteIds: ['note-trashed'],
    notes,
    a4Sheets,
  });
  assert.deepEqual(cascade.removedA4NoteIds, ['note-trashed']);
  assert.equal(cascade.remainingA4Sheets.length, 1);
  assert.equal(cascade.remainingA4Sheets[0].noteId, 'note-survivor');
  assert.equal(cascade.updatedReferenceNotes.length, 1);
  assert.deepEqual(cascade.updatedReferenceNotes[0].linkedNoteIds, []);
  assert.deepEqual(findOrphanedA4SheetIds(cascade.remainingNotes, a4Sheets), ['note-trashed']);

  // Canvas workspace cascade cleanup across tabs, closedTabs, recents, favorites, trashedBoards/Quests
  const baseState = createEmptyStudyState();
  baseState.canvasWorkspace = {
    ...baseState.canvasWorkspace,
    tabs: [
      {
        id: 'tab-q',
        kind: 'note',
        entityId: 'note-trashed',
        title: 'Trashed Note',
      },
    ],
    closedTabs: [
      {
        id: 'tab-c',
        kind: 'note',
        entityId: 'note-trashed',
        title: 'Closed Trashed Note',
      },
    ],
    recentlyOpened: [
      {
        kind: 'note',
        entityId: 'note-trashed',
        title: 'Trashed Note',
        openedAt: now,
      },
    ],
    favoriteLaunchIds: ['note:note-trashed', 'note:note-survivor'],
    trashedBoards,
    trashedQuests,
  };

  const cleanedWs = cleanCanvasWorkspaceOnPermanentEntityDelete(baseState.canvasWorkspace, [
    'note-trashed',
    'board-trash',
    'quest-trash',
  ]);
  assert.equal(cleanedWs.tabs.length, 0);
  assert.equal(cleanedWs.closedTabs?.length, 0);
  assert.equal(cleanedWs.recentlyOpened?.length, 0);
  assert.deepEqual(cleanedWs.favoriteLaunchIds, ['note:note-survivor']);
  assert.equal(cleanedWs.trashedBoards?.length, 0);
  assert.equal(cleanedWs.trashedQuests?.length, 0);
});
