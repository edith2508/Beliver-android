import React from 'react';
import { getSubjectColorTheme } from '../../lib/subjectColors';
import type { Subject, SyllabusTopic } from '../../types/study';

interface SubjectTopicTagStripProps {
  subjectId: string;
  topicId: string;
  subjects: Subject[];
  topics: SyllabusTopic[];
  extraBadge?: React.ReactNode;
}

export function SubjectTopicTagStrip({
  subjectId,
  topicId,
  subjects,
  topics,
  extraBadge,
}: SubjectTopicTagStripProps) {
  const subIdx = subjects.findIndex((s) => s.id === subjectId);
  const sub = subIdx >= 0 ? subjects[subIdx] : undefined;
  const topic = topicId ? topics.find((t) => t.id === topicId) : undefined;
  const theme = getSubjectColorTheme(sub, subIdx >= 0 ? subIdx : 0);

  return (
    <div
      data-testid="subject-topic-tag-strip"
      className="flex items-center gap-1 flex-nowrap whitespace-nowrap overflow-hidden"
    >
      {!sub && !topic ? (
        <span className="text-[9px] font-black tracking-wider px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 uppercase">
          GENERAL
        </span>
      ) : sub && !topic ? (
        <>
          <span
            className={`text-[9px] font-black tracking-wider px-1.5 py-0.5 rounded border shrink-0 uppercase ${theme.badgeCls}`}
          >
            {sub.code || sub.name}
          </span>
          <span className="text-[9px] font-black tracking-wider px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 uppercase">
            EXTRA
          </span>
        </>
      ) : (
        <>
          {sub && (
            <span
              className={`text-[9px] font-black tracking-wider px-1.5 py-0.5 rounded border shrink-0 uppercase ${theme.badgeCls}`}
            >
              {sub.code || sub.name}
            </span>
          )}
          {topic && (
            <span
              title={topic.chapter}
              className="text-[9px] font-bold px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 truncate max-w-[140px]"
            >
              {topic.chapter}
            </span>
          )}
        </>
      )}
      {extraBadge}
    </div>
  );
}
