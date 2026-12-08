import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERAL_SUBJECT_ID,
  filterTopicLibraryResources,
  resolveGeneratorSubmissionTarget,
} from './generatorGrounding';
import type { StudyResource, Subject, SyllabusTopic } from '../types/study';

const subjects: Subject[] = [
  { id: 'sub-1', code: 'ACC', name: 'Advanced Accounting', examDate: '' },
  { id: 'sub-2', code: 'LAW', name: 'Corporate Law', examDate: '' },
];

const topics: SyllabusTopic[] = [
  {
    id: 'top-1',
    subjectId: 'sub-1',
    unit: 'U1',
    chapter: 'AS 21 Consolidation',
    hours: 4,
    weightage: 'A',
    difficulty: 'hard',
    assignedDate: '2026-11-30',
    completed: false,
    completionDate: '',
    revisionLevel: 0,
    revisionDates: [],
    revisionHistory: [],
  },
  {
    id: 'top-2',
    subjectId: 'sub-1',
    unit: 'U1',
    chapter: 'AS 14 Amalgamation',
    hours: 3,
    weightage: 'B',
    difficulty: 'medium',
    assignedDate: '2026-11-30',
    completed: false,
    completionDate: '',
    revisionLevel: 0,
    revisionDates: [],
    revisionHistory: [],
  },
];

const resources: StudyResource[] = [
  {
    id: 'res-1',
    title: 'AS 21 PDF Notes',
    kind: 'pdf',
    subjectId: 'sub-1',
    topicId: 'top-1',
    url: '',
    extractedText: 'Consolidation rules',
    pinned: false,
    tags: [],
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'res-2',
    title: 'AS 21 Lecture Video',
    kind: 'youtube',
    subjectId: 'sub-1',
    topicId: 'top-1',
    url: 'https://youtu.be/dQw4w9WgXcQ',
    pinned: false,
    tags: [],
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'res-3',
    title: 'AS 14 Summary',
    kind: 'pdf',
    subjectId: 'sub-1',
    topicId: 'top-2',
    url: '',
    extractedText: 'Amalgamation rules',
    pinned: false,
    tags: [],
    createdAt: 1,
    updatedAt: 1,
  },
];

test('filterTopicLibraryResources returns only resources of the selected subject & topic including links without extractedText', () => {
  const matched = filterTopicLibraryResources({
    resources,
    subjectId: 'sub-1',
    topicId: 'top-1',
  });
  assert.deepEqual(
    matched.map((r) => r.id),
    ['res-1', 'res-2']
  );
});

test('filterTopicLibraryResources returns empty array for General subject or empty topic', () => {
  assert.deepEqual(
    filterTopicLibraryResources({
      resources,
      subjectId: GENERAL_SUBJECT_ID,
      topicId: 'top-1',
    }),
    []
  );
  assert.deepEqual(
    filterTopicLibraryResources({
      resources,
      subjectId: 'sub-1',
      topicId: '',
    }),
    []
  );
});

test('resolveGeneratorSubmissionTarget supports General manual topics without syllabus binding', () => {
  const res = resolveGeneratorSubmissionTarget({
    subjectId: GENERAL_SUBJECT_ID,
    selectedTopicId: 'top-1',
    manualTopicText: 'Time Management Tricks',
    subjects,
    topics,
    fallbackExamName: 'CA Inter',
  });
  assert.equal(res.isGeneral, true);
  assert.equal(res.subjectId, '');
  assert.equal(res.topicId, '');
  assert.equal(res.subjectName, 'General');
  assert.equal(res.topicName, 'Time Management Tricks');
});
