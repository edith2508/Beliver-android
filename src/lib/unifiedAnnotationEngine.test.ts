import assert from 'node:assert/strict';
import test from 'node:test';
import {
  categorizeNotesForHome,
  collectUnifiedAnnotations,
  filterUnifiedAnnotationsForNote,
} from './unifiedAnnotationEngine';
import type { StudyNote, StudyResource } from '../types/study';

test('collectUnifiedAnnotations combines PDF annotations, Note citations, and Video bookmarks without losing fields', () => {
  const now = Date.now();
  const resources: StudyResource[] = [
    {
      id: 'res-pdf-1',
      title: 'Corporate Law Bare Act',
      kind: 'pdf',
      subjectId: 'sub-law',
      topicId: 'top-1',
      url: '',
      pinned: false,
      tags: ['pdf'],
      annotations: [
        {
          id: 'ann-1',
          page: 12,
          kind: 'highlight',
          xPct: 10,
          yPct: 20,
          wPct: 40,
          hPct: 5,
          color: '#fde047',
          excerptText: 'Section 135 CSR threshold',
          noteText: 'Key CSR limit',
          relatedNoteId: 'note-1',
          createdAt: now - 500,
        },
        {
          id: 'bm-doc-12',
          page: 12,
          kind: 'sticky',
          xPct: 92,
          yPct: 4,
          wPct: 4,
          hPct: 4,
          color: '#f59e0b',
          noteText: '[Bookmark] Page 12',
          createdAt: now - 300,
        },
      ],
      createdAt: now - 1000,
      updatedAt: now,
    },
  ];

  const notes: StudyNote[] = [
    {
      id: 'note-1',
      title: 'CSR Summary',
      contentHtml: '<p>Notes</p>',
      plainText: 'Notes',
      subjectId: 'sub-law',
      topicId: 'top-1',
      paperStyle: 'paper-mode-blank',
      starred: false,
      pinned: true,
      archived: false,
      trashed: false,
      reviewStage: 'exam-ready',
      sources: [
        {
          id: 'src-1',
          kind: 'resource',
          entityId: 'res-pdf-1',
          title: 'Corporate Law Bare Act',
          pageOrSec: 12,
          excerpt: '5 crore net profit',
          addedAt: now - 200,
        },
      ],
      updatedAt: now,
    },
  ];

  const collected = collectUnifiedAnnotations({
    resources,
    notes,
    canvasWorkspace: {
      tabs: [
        {
          id: 'tab-yt',
          kind: 'youtube',
          entityId: 'yt-1',
          title: 'CSR Lecture',
          url: 'https://youtube.com/watch?v=abcdefghijk',
          videoBookmarks: [{ id: 'bm-1', seconds: 145, label: 'CSR Schedule VII' }],
        },
      ],
      materialLinks: [],
    },
  });

  assert.equal(collected.length, 4);
  assert.ok(collected.some((a) => a.annotationKind === 'highlight' && a.pageNumber === 12 && a.relatedNoteId === 'note-1'));
  assert.ok(collected.some((a) => a.annotationKind === 'bookmark' && a.sourceKind === 'pdf' && a.pageNumber === 12));
  assert.ok(collected.some((a) => a.annotationKind === 'citation' && a.excerptText === '5 crore net profit'));
  assert.ok(collected.some((a) => a.annotationKind === 'bookmark' && a.sourceKind === 'youtube' && a.timestampSec === 145));

  const forNote1 = filterUnifiedAnnotationsForNote({
    allAnnotations: collected,
    note: notes[0],
    resources,
  });
  assert.equal(forNote1.length, 3);
});

test('categorizeNotesForHome organizes pinned, recent, folders, and review stages cleanly', () => {
  const now = Date.now();
  const notes: StudyNote[] = [
    {
      id: 'n1',
      title: 'Pinned Note',
      contentHtml: '<p>a</p>',
      plainText: 'a',
      subjectId: 's1',
      topicId: '',
      paperStyle: 'paper-mode-blank',
      starred: false,
      pinned: true,
      archived: false,
      trashed: false,
      reviewStage: 'exam-ready',
      updatedAt: now - 100,
    },
    {
      id: 'n2',
      title: 'Recent Unpinned',
      contentHtml: '<p>b</p>',
      plainText: 'b',
      subjectId: 's2',
      topicId: '',
      paperStyle: 'paper-mode-blank',
      starred: false,
      pinned: false,
      archived: false,
      trashed: false,
      reviewStage: 'unread',
      updatedAt: now,
    },
    {
      id: 'n3',
      title: 'Trashed Note',
      contentHtml: '<p>c</p>',
      plainText: 'c',
      subjectId: 's1',
      topicId: '',
      paperStyle: 'paper-mode-blank',
      starred: false,
      pinned: true,
      archived: false,
      trashed: true,
      reviewStage: 'unread',
      updatedAt: now,
    },
  ];

  const summary = categorizeNotesForHome(notes);
  assert.equal(summary.pinnedNotes.length, 1);
  assert.equal(summary.pinnedNotes[0].id, 'n1');
  assert.equal(summary.recentNotes[0].id, 'n2');
  assert.equal(summary.stageCounts['exam-ready'], 1);
  assert.equal(summary.stageCounts.unread, 1);
});
