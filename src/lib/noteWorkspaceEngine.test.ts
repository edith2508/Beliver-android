import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_NOTE_TEMPLATES,
  buildNoteBacklinkReport,
  buildSourceCitationBlockHtml,
  computeChecklistStats,
  convertPlainLinesToChecklistHtml,
  convertTopLevelBlockTag,
  deleteTopLevelBlock,
  duplicateTopLevelBlock,
  quickCaptureToNoteDraft,
  reorderTopLevelBlock,
  toggleChecklistItemInHtml,
} from './noteWorkspaceEngine';
import type { StudyNote } from '../types/study';

function makeNote(partial: Partial<StudyNote>): StudyNote {
  return {
    id: partial.id || 'n1',
    title: partial.title || 'Sample Note',
    contentHtml: partial.contentHtml || '<p>Hello</p>',
    plainText: partial.plainText || 'Hello',
    subjectId: '',
    topicId: '',
    paperStyle: 'paper-mode-blank',
    starred: false,
    pinned: false,
    archived: false,
    trashed: false,
    updatedAt: 1000,
    ...partial,
  };
}

test('noteWorkspaceEngine: backlinks detect explicit IDs, wiki links, and broken links accurately', () => {
  const n1 = makeNote({
    id: 'n1',
    title: 'Corporate Law',
    contentHtml: '<p>See [[Agency Principles]] and [[Missing Section 99]]</p>',
    linkedNoteIds: ['n2'],
  });
  const n2 = makeNote({
    id: 'n2',
    title: 'Agency Principles',
    contentHtml: '<p>Back to [[Corporate Law]]</p>',
  });
  const n3 = makeNote({
    id: 'n3',
    title: 'Audit Notes',
    linkedNoteIds: ['n1'],
  });

  const report = buildNoteBacklinkReport(n1, [n1, n2, n3]);
  assert.deepEqual(report.outgoingIds, ['n2']);
  assert.deepEqual(report.brokenWikiLinks, ['Missing Section 99']);
  assert.equal(report.incomingNotes.length, 2);
  assert.ok(report.incomingNotes.some((i) => i.id === 'n2' && i.via === 'wiki'));
  assert.ok(report.incomingNotes.some((i) => i.id === 'n3' && i.via === 'id'));
});

test('noteWorkspaceEngine: checklist stats, conversion, and toggling work cleanly', () => {
  const html = convertPlainLinesToChecklistHtml('Read Chapter 4\n- Solve 10 MCQs\nReview notes');
  assert.deepEqual(computeChecklistStats(html), { total: 3, done: 0, percent: 0 });
  const toggled = toggleChecklistItemInHtml(html, 1);
  assert.deepEqual(computeChecklistStats(toggled), { total: 3, done: 1, percent: 33 });
  const untoggled = toggleChecklistItemInHtml(toggled, 1);
  assert.deepEqual(computeChecklistStats(untoggled), { total: 3, done: 0, percent: 0 });
});

test('noteWorkspaceEngine: top-level block reorder, duplicate, convert, delete', () => {
  const html = '<h1>Title</h1><p>First</p><p>Second</p>';
  const swapped = reorderTopLevelBlock(html, 1, 'down');
  assert.equal(swapped, '<h1>Title</h1><p>Second</p><p>First</p>');

  const duped = duplicateTopLevelBlock(swapped, 1);
  assert.equal(duped, '<h1>Title</h1><p>Second</p><p>Second</p><p>First</p>');

  const converted = convertTopLevelBlockTag(duped, 1, 'h2');
  assert.equal(converted, '<h1>Title</h1><h2>Second</h2><p>Second</p><p>First</p>');

  const deleted = deleteTopLevelBlock(converted, 2);
  assert.equal(deleted, '<h1>Title</h1><h2>Second</h2><p>First</p>');
});

test('noteWorkspaceEngine: templates, quick capture conversion, and honest source citations', () => {
  assert.ok(BUILTIN_NOTE_TEMPLATES.length >= 8);
  const draft = quickCaptureToNoteDraft({
    id: 'qc-1',
    kind: 'url',
    text: 'Check amendment rule\nSecond line',
    url: 'https://example.org/statute',
    sourceTitle: 'Statute PDF',
    subjectId: 'sub-1',
    createdAt: 10,
  });
  assert.equal(draft.title, 'Check amendment rule');
  assert.equal(draft.sources.length, 1);
  assert.ok(draft.contentHtml.includes('https://example.org/statute'));

  const citeHtml = buildSourceCitationBlockHtml({
    id: 's1',
    kind: 'youtube',
    title: 'Lecture 4',
    pageOrSec: 125,
    addedAt: 20,
  });
  assert.ok(citeHtml.includes('Lecture 4 · 2:05'));
});
