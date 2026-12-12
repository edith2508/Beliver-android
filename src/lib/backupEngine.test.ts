import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDeterministicChecksum,
  createArchiveV2,
  DEFAULT_MODULE_SELECTION,
  decryptArchiveV2,
  encryptArchiveV2,
  inspectBackupPayload,
  mergeStudyStates,
} from './backupEngine';
import { createSeedDataset } from './seedData';

test('createArchiveV2 + inspectBackupPayload verifies checksum and counts cleanly', () => {
  const state = createSeedDataset();
  const archive = createArchiveV2(state);
  assert.equal(archive.format, 'beliver-archive-v2');
  assert.equal(archive.checksum, computeDeterministicChecksum(state));

  const inspected = inspectBackupPayload(JSON.stringify(archive), state);
  assert.equal(inspected.formatLabel, 'BELIVER Archive v2');
  assert.equal(inspected.encrypted, false);
  assert.equal(inspected.checksumValid, true);
  assert.equal(inspected.counts?.subjects, state.subjects.length);
  assert.equal(inspected.counts?.topics, state.topics.length);
  assert.equal(inspected.counts?.mcqs, state.mcqs.length);
});

test('inspectBackupPayload detects tampered checksum on v2 archive', () => {
  const state = createSeedDataset();
  const archive = createArchiveV2(state);
  archive.payload.subjects[0].name = 'Tampered Subject';
  const inspected = inspectBackupPayload(JSON.stringify(archive), state);
  assert.equal(inspected.checksumValid, false);
  assert.ok(inspected.warnings.length > 0);
});

test('inspectBackupPayload migrates legacy HTML backup format into FullStudyState', () => {
  const legacyHtmlBackup = {
    subjects: [{ id: 's-1', name: 'Direct Tax', code: 'DT' }],
    inventory: [
      {
        id: 'ch-1',
        subjectId: 's-1',
        unit: 'Module 1',
        chapter: 'Residential Status',
        hours: 4,
        weightage: 'A',
        difficulty: 'hard',
        completed: true,
        completionDate: '2026-04-01',
        revisionLevel: 1,
        nextReviewDate: '2026-04-04',
      },
    ],
    notes: [
      {
        id: 'n-1',
        title: 'Sec 6 Notes',
        content: '<p>182 days rule</p>',
        subjectId: 's-1',
        chapterId: 'ch-1',
        updatedAt: 1000,
      },
    ],
    flashcards: [
      {
        id: 'fc-1',
        title: 'DT Cards',
        subjectId: 's-1',
        chapterId: 'ch-1',
        cards: [{ question: 'Sec 6(1)?', answer: '182 days in India' }],
      },
    ],
    mcqs: [
      {
        id: 'mcq-1',
        title: 'DT Caselets',
        subjectId: 's-1',
        chapterId: 'ch-1',
        items: [
          {
            question: 'Resident days?',
            options: ['182', '90'],
            correctAnswer: '182',
            explanation: 'Sec 6(1)',
          },
        ],
        userAnswers: { 0: 0 },
      },
    ],
    targetExamName: 'CA Final',
    dates: { start: '2026-01-01', end: '2026-05-01', exam: '2026-05-15' },
  };

  const inspected = inspectBackupPayload(JSON.stringify(legacyHtmlBackup));
  assert.equal(inspected.formatLabel, 'Legacy HTML Backup');
  assert.ok(inspected.state);
  assert.equal(inspected.state.topics[0].chapter, 'Residential Status');
  assert.equal(inspected.state.notes[0].topicId, 'ch-1');
  assert.equal(inspected.state.flashcards[0].topicId, 'ch-1');
  assert.equal(inspected.state.mcqs[0].questions[0].selectedOption, '182');
  assert.equal(inspected.state.preferences.targetExam, 'CA Final');
});

test('mergeStudyStates respects selective module toggles and merge deduplication', () => {
  const current = createSeedDataset();
  const incoming = createSeedDataset();

  // Incoming adds a brand new note and modifies an MCQ bank, but syllabus toggle is OFF
  incoming.subjects = [{ id: 'sub-new', name: 'New Only', code: 'NEW', examDate: '' }];
  incoming.notes = [
    {
      ...current.notes[0],
      id: 'note-extra-99',
      title: 'Merged Extra Note',
      updatedAt: Date.now() + 5000,
    },
  ];

  const merged = mergeStudyStates(current, incoming, {
    mode: 'merge',
    modules: {
      ...DEFAULT_MODULE_SELECTION,
      syllabus: false,
      flashcards: false,
      mcqs: false,
      resources: false,
      preferences: false,
    },
  });

  // Syllabus untouched because syllabus=false
  assert.equal(merged.subjects.length, current.subjects.length);
  // Notes merged: keeps existing + adds new note
  assert.equal(merged.notes.length, current.notes.length + 1);
  assert.ok(merged.notes.some((n) => n.id === 'note-extra-99'));
});

test('inspectBackupPayload rejects corrupt JSON cleanly', () => {
  assert.throws(() => inspectBackupPayload('{bad json'), /not valid JSON/i);
  assert.throws(() => inspectBackupPayload(JSON.stringify({ hello: 'world' })), /Unrecognized backup format/i);
});

test('encryptArchiveV2 + decryptArchiveV2 round-trip works and rejects wrong passphrase', async () => {
  const state = createSeedDataset();
  const encrypted = await encryptArchiveV2(state, 'ranker-secret-99');
  assert.equal(encrypted.encrypted, true);

  const preInspect = inspectBackupPayload(JSON.stringify(encrypted), state);
  assert.equal(preInspect.encrypted, true);
  assert.equal(preInspect.state, null);

  const decrypted = await decryptArchiveV2(encrypted, 'ranker-secret-99', state);
  assert.equal(decrypted.encrypted, false);
  assert.equal(decrypted.checksumValid, true);
  assert.equal(decrypted.counts?.subjects, state.subjects.length);

  await assert.rejects(
    () => decryptArchiveV2(encrypted, 'wrong-pass'),
    /Wrong passphrase/i
  );
});

test('mergeStudyStates merges subjectIntervals and topicIntervals per key without losing local overrides', () => {
  const current = createSeedDataset();
  current.scheduleConfig.subjectIntervals = { subA: [1, 2, 4] };
  current.scheduleConfig.topicIntervals = { topLocal: [1, 3, 5] };

  const incoming = createSeedDataset();
  incoming.scheduleConfig.subjectIntervals = { subB: [2, 5, 10] };
  incoming.scheduleConfig.topicIntervals = { topIncoming: [1, 4, 7] };

  const merged = mergeStudyStates(current, incoming, {
    mode: 'merge',
    modules: DEFAULT_MODULE_SELECTION,
  });

  assert.deepEqual(merged.scheduleConfig.subjectIntervals.subA, [1, 2, 4]);
  assert.deepEqual(merged.scheduleConfig.subjectIntervals.subB, [2, 5, 10]);
  assert.deepEqual(merged.scheduleConfig.topicIntervals.topLocal, [1, 3, 5]);
  assert.deepEqual(merged.scheduleConfig.topicIntervals.topIncoming, [1, 4, 7]);
});

