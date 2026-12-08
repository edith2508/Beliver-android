import type { StudyResource, Subject, SyllabusTopic } from '../types/study';

export const GENERAL_SUBJECT_ID = '__general__';

export function filterTopicLibraryResources(params: {
  resources: StudyResource[];
  subjectId: string;
  topicId: string;
}): StudyResource[] {
  const { resources, subjectId, topicId } = params;
  if (!subjectId || subjectId === GENERAL_SUBJECT_ID || !topicId) {
    return [];
  }
  return resources.filter(
    (r) => r.topicId === topicId && (!r.subjectId || r.subjectId === subjectId)
  );
}

export function resolveGeneratorSubmissionTarget(params: {
  subjectId: string;
  selectedTopicId: string;
  manualTopicText: string;
  subjects: Subject[];
  topics: SyllabusTopic[];
  fallbackExamName: string;
}): {
  subjectId: string;
  topicId: string;
  subjectName: string;
  topicName: string;
  isGeneral: boolean;
} {
  const { subjectId, selectedTopicId, manualTopicText, subjects, topics, fallbackExamName } = params;

  if (subjectId === GENERAL_SUBJECT_ID) {
    return {
      subjectId: '',
      topicId: '',
      subjectName: 'General',
      topicName: manualTopicText.trim() || 'General Studies',
      isGeneral: true,
    };
  }

  const subjectObj = subjects.find((s) => s.id === subjectId);
  const topicObj = topics.find((t) => t.id === selectedTopicId);
  const subjectName = subjectObj?.name || fallbackExamName || 'General';
  const topicName = topicObj?.chapter || manualTopicText.trim() || subjectName;

  return {
    subjectId: subjectObj?.id || '',
    topicId: topicObj?.id || '',
    subjectName,
    topicName,
    isGeneral: false,
  };
}
