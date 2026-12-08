import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCrossResourceRelationships,
  cleanCanvasAfterResourceDelete,
  findExistingResourceMatch,
  initWebHistoryState,
  isKnownIframeBlockedHost,
  normalizeResourceUrlKey,
  pushWebHistoryEntry,
  stepWebHistoryBack,
  stepWebHistoryForward,
} from './resourceEngine';
import { migrateCanvasWorkspaceV2ToV3, openItemInFluidWorkspace } from './canvasFluidEngine';
import type { CanvasWorkspaceState, StudyNote, StudyResource } from '../types/study';

test('normalizeResourceUrlKey canonicalizes YouTube and Google Drive URLs', () => {
  assert.equal(
    normalizeResourceUrlKey('https://youtu.be/dQw4w9WgXcQ?t=42'),
    normalizeResourceUrlKey('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  );
  assert.equal(
    normalizeResourceUrlKey('https://drive.google.com/file/d/abc123XYZ/view?usp=sharing'),
    normalizeResourceUrlKey('https://drive.google.com/file/d/abc123XYZ/preview')
  );
  assert.equal(
    normalizeResourceUrlKey('https://en.wikipedia.org/wiki/Standard_Costing/'),
    normalizeResourceUrlKey('https://en.wikipedia.org/wiki/Standard_Costing')
  );
});

test('isKnownIframeBlockedHost separates blocked portals from embeddable Drive/Wikipedia/Docs links', () => {
  assert.equal(isKnownIframeBlockedHost('https://github.com/openai'), true);
  assert.equal(isKnownIframeBlockedHost('https://notion.so/study-hub'), true);
  assert.equal(isKnownIframeBlockedHost('https://drive.google.com/drive/my-drive'), true);
  assert.equal(isKnownIframeBlockedHost('https://drive.google.com/file/d/12345/view'), false);
  assert.equal(isKnownIframeBlockedHost('https://docs.google.com/document/d/doc-1/edit'), false);
  assert.equal(isKnownIframeBlockedHost('https://en.wikipedia.org/wiki/IFRS_15'), false);
});

test('Web history supports independent stack push, back, forward, and branch truncation', () => {
  let state = initWebHistoryState('https://en.wikipedia.org/wiki/Accounting');
  assert.equal(state.currentUrl, 'https://en.wikipedia.org/wiki/Accounting');
  assert.equal(state.index, 0);

  state = pushWebHistoryEntry(state, 'https://arxiv.org/abs/2301.00001');
  state = pushWebHistoryEntry(state, 'https://openstax.org/subjects');
  assert.equal(state.history.length, 3);
  assert.equal(state.index, 2);

  state = stepWebHistoryBack(state);
  assert.equal(state.currentUrl, 'https://arxiv.org/abs/2301.00001');
  assert.equal(state.index, 1);

  state = stepWebHistoryForward(state);
  assert.equal(state.currentUrl, 'https://openstax.org/subjects');

  state = stepWebHistoryBack(state);
  state = pushWebHistoryEntry(state, 'https://libretexts.org/');
  assert.equal(state.history.length, 3);
  assert.equal(state.currentUrl, 'https://libretexts.org/');
});

test('findExistingResourceMatch prevents duplicate YouTube/Drive/Web resources', () => {
  const now = Date.now();
  const resources: StudyResource[] = [
    {
      id: 'res-1',
      title: 'AS 11 Lecture',
      kind: 'youtube',
      subjectId: 'sub-1',
      topicId: 'top-1',
      url: 'https://www.youtube.com/watch?v=abc123def45',
      pinned: false,
      tags: ['youtube'],
      createdAt: now,
      updatedAt: now,
    },
  ];
  const hit = findExistingResourceMatch(resources, { url: 'https://youtu.be/abc123def45?t=90' });
  assert.ok(hit);
  assert.equal(hit.id, 'res-1');
  assert.equal(findExistingResourceMatch(resources, { url: 'https://arxiv.org/abs/1234' }), null);
});

test('buildCrossResourceRelationships builds bidirectional video <-> pdf <-> note links', () => {
  const now = Date.now();
  const resources: StudyResource[] = [
    {
      id: 'res-pdf',
      title: 'Ind AS 115 Bare Act',
      kind: 'pdf',
      subjectId: 's1',
      topicId: 't1',
      url: '',
      pinned: false,
      tags: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'res-vid',
      title: 'Ind AS 115 Video',
      kind: 'youtube',
      subjectId: 's1',
      topicId: 't1',
      url: 'https://youtube.com/watch?v=xyz98765432',
      pinned: false,
      tags: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
  const notes: StudyNote[] = [
    {
      id: 'note-1',
      title: 'Revenue Summary',
      contentHtml: '<p>Notes</p>',
      plainText: 'Notes',
      subjectId: 's1',
      topicId: 't2',
      paperStyle: 'paper-mode-blank',
      color: 'default',
      reminder: '',
      fontSize: 'base',
      reviewStage: 'unread',
      sources: [{ id: 'src-1', kind: 'resource', entityId: 'res-pdf', title: 'Ind AS 115 Bare Act', pageOrSec: 4, addedAt: now }],
      starred: false,
      pinned: false,
      archived: false,
      trashed: false,
      updatedAt: now,
    },
  ];

  const graph = buildCrossResourceRelationships({
    resources,
    notes,
    flashcards: [],
    mcqs: [],
  });
  const pdfRels = graph.byId.get('res-pdf') || [];
  assert.ok(pdfRels.some((r) => r.id === 'res-vid' && r.reason === 'topic'));
  assert.ok(pdfRels.some((r) => r.id === 'note-1' && r.reason === 'citation'));
  const noteRels = graph.byId.get('note-1') || [];
  assert.ok(noteRels.some((r) => r.id === 'res-pdf' && r.pageOrSec === 4));
});

test('cleanCanvasAfterResourceDelete removes open tabs, floating windows, closedTabs, and materialLinks for deleted resource', () => {
  let ws: CanvasWorkspaceState = migrateCanvasWorkspaceV2ToV3({ tabs: [] });
  ws = openItemInFluidWorkspace(ws, {
    kind: 'doc',
    entityId: 'res-delete-me',
    title: 'Delete PDF',
    targetPane: 'active-pane',
  });
  ws = openItemInFluidWorkspace(ws, {
    kind: 'note',
    entityId: 'note-keep',
    title: 'Keep Note',
    targetPane: 'split',
  });
  ws = {
    ...ws,
    materialLinks: [
      {
        id: 'lnk-1',
        sourceKind: 'doc',
        sourceEntityId: 'res-delete-me',
        targetKind: 'note',
        targetEntityId: 'note-keep',
        createdAt: Date.now(),
      },
    ],
  };

  const cleaned = cleanCanvasAfterResourceDelete(ws, { id: 'res-delete-me' });
  assert.equal(cleaned.tabs.some((t) => t.entityId === 'res-delete-me'), false);
  assert.equal(cleaned.tabs.some((t) => t.entityId === 'note-keep'), true);
  assert.equal(cleaned.materialLinks?.length || 0, 0);
});
