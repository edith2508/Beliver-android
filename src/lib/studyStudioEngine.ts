import type {
  CanvasTabKind,
  StudyCheatSheetArtifact,
  StudyMindMapArtifact,
  StudyMindMapNode,
  StudyQuizArtifact,
  StudyQuizQuestion,
  StudyResource,
  StudySlidesArtifact,
  StudyToolArtifactPayload,
} from '../types/study';

export type StudioSourceKind = 'file' | 'url' | 'youtube' | 'note' | 'resource';

export interface StudioSourceItem {
  id: string;
  originId?: string;
  title: string;
  kind: StudioSourceKind;
  content: string;
  url?: string;
  enabled: boolean;
  addedAt: number;
}

export function addStudioSource(
  list: StudioSourceItem[],
  incoming: Omit<StudioSourceItem, 'enabled' | 'addedAt'> & { enabled?: boolean; addedAt?: number }
): StudioSourceItem[] {
  const normalizedTitle = (incoming.title || '').trim() || 'Study Source';
  const normalizedOrigin = incoming.originId || '';
  const normalizedUrl = (incoming.url || '').trim();

  const duplicate = list.some((item) => {
    if (normalizedOrigin && item.originId === normalizedOrigin) return true;
    if (normalizedUrl && item.url && item.url === normalizedUrl) return true;
    return item.id === incoming.id;
  });

  if (duplicate) {
    return list;
  }

  return [
    ...list,
    {
      ...incoming,
      title: normalizedTitle,
      url: normalizedUrl || undefined,
      enabled: incoming.enabled ?? true,
      addedAt: incoming.addedAt ?? Date.now(),
    },
  ];
}

export function removeStudioSource(list: StudioSourceItem[], id: string): StudioSourceItem[] {
  return list.filter((item) => item.id !== id);
}

export function toggleStudioSource(list: StudioSourceItem[], id: string): StudioSourceItem[] {
  return list.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item));
}

export function buildStudioSourceContext(
  sources: StudioSourceItem[],
  maxTotalChars = 16000
): Array<{ title: string; kind: string; content: string }> {
  const active = sources.filter((s) => s.enabled);
  if (active.length === 0) return [];

  const perSourceBudget = Math.max(800, Math.floor(maxTotalChars / active.length));
  const out: Array<{ title: string; kind: string; content: string }> = [];
  let remaining = maxTotalChars;

  for (const s of active) {
    if (remaining <= 0) break;
    const rawBody = (s.content || '').trim() || (s.url ? `Reference link: ${s.url}` : s.title);
    const sliceLimit = Math.min(perSourceBudget, remaining);
    const trimmed = rawBody.slice(0, sliceLimit);
    remaining -= trimmed.length;
    out.push({
      title: s.title,
      kind: s.kind,
      content: s.url && !trimmed.includes(s.url) ? `URL: ${s.url}\n${trimmed}` : trimmed,
    });
  }

  return out;
}

function normalizeMindMapNode(raw: unknown, prefix = 'node', depth = 0): StudyMindMapNode {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : 'Concept Node';
  const summary = typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : undefined;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : prefix;
  const rawChildren = Array.isArray(obj.children) && depth < 4 ? obj.children : [];
  const children = rawChildren.map((child, idx) =>
    normalizeMindMapNode(child, `${prefix}-${idx + 1}`, depth + 1)
  );
  return {
    id,
    label,
    ...(summary ? { summary } : {}),
    ...(children.length > 0 ? { children } : {}),
  };
}

export function normalizeStudyToolPayload(
  toolType: StudyToolArtifactPayload['toolType'],
  raw: unknown,
  meta: { title: string; subjectName: string; topicName: string }
): StudyToolArtifactPayload {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const fallbackTitle = (typeof data.title === 'string' && data.title.trim()) || meta.title;

  if (toolType === 'quiz') {
    const rawQuestions = Array.isArray(data.questions) ? data.questions : [];
    const questions: StudyQuizQuestion[] = rawQuestions
      .map((q, idx): StudyQuizQuestion | null => {
        if (!q || typeof q !== 'object') return null;
        const row = q as Record<string, unknown>;
        const prompt = typeof row.prompt === 'string' ? row.prompt.trim() : '';
        if (!prompt) return null;
        const qTypeRaw = row.questionType;
        const questionType: StudyQuizQuestion['questionType'] =
          qTypeRaw === 'true-false' || qTypeRaw === 'short' ? qTypeRaw : 'mcq';
        let options = Array.isArray(row.options)
          ? row.options.map((o) => String(o).trim()).filter(Boolean)
          : undefined;
        if (questionType === 'true-false' && (!options || options.length < 2)) {
          options = ['True', 'False'];
        }
        let correctAnswer = typeof row.correctAnswer === 'string' ? row.correctAnswer.trim() : '';
        if (options && options.length > 0 && !options.includes(correctAnswer)) {
          correctAnswer = options[0];
        }
        return {
          id: typeof row.id === 'string' && row.id.trim() ? row.id.trim() : `quiz-q-${idx + 1}`,
          questionType,
          prompt,
          options,
          correctAnswer: correctAnswer || 'See explanation',
          explanation:
            typeof row.explanation === 'string' && row.explanation.trim()
              ? row.explanation.trim()
              : 'Review the core concept.',
        };
      })
      .filter((x): x is StudyQuizQuestion => x !== null);

    const out: StudyQuizArtifact = {
      toolType: 'quiz',
      title: fallbackTitle,
      subjectName: meta.subjectName,
      topicName: meta.topicName,
      questions,
      submitted: false,
    };
    return out;
  }

  if (toolType === 'mindmap') {
    const rootRaw = data.root || {
      id: 'root',
      label: meta.topicName || fallbackTitle,
      summary: meta.subjectName,
      children: Array.isArray(data.branches) ? data.branches : [],
    };
    const root = normalizeMindMapNode(rootRaw, 'mm-root', 0);
    const out: StudyMindMapArtifact = {
      toolType: 'mindmap',
      title: fallbackTitle,
      subtitle: typeof data.subtitle === 'string' ? data.subtitle.trim() : `${meta.subjectName} · ${meta.topicName}`,
      root,
    };
    return out;
  }

  if (toolType === 'slides') {
    const rawSlides = Array.isArray(data.slides) ? data.slides : [];
    const slides = rawSlides
      .map((s, idx) => {
        if (!s || typeof s !== 'object') return null;
        const row = s as Record<string, unknown>;
        const title = typeof row.title === 'string' && row.title.trim() ? row.title.trim() : `Slide ${idx + 1}`;
        const bullets = Array.isArray(row.bullets)
          ? row.bullets.map((b) => String(b).trim()).filter(Boolean)
          : [];
        const keyTakeaway =
          typeof row.keyTakeaway === 'string' && row.keyTakeaway.trim()
            ? row.keyTakeaway.trim()
            : bullets[0] || '';
        const speakerNotes =
          typeof row.speakerNotes === 'string' && row.speakerNotes.trim()
            ? row.speakerNotes.trim()
            : undefined;
        return {
          slideNumber: idx + 1,
          title,
          bullets,
          keyTakeaway,
          ...(speakerNotes ? { speakerNotes } : {}),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const out: StudySlidesArtifact = {
      toolType: 'slides',
      title: fallbackTitle,
      subtitle: typeof data.subtitle === 'string' ? data.subtitle.trim() : `${meta.subjectName} · ${meta.topicName}`,
      slides,
    };
    return out;
  }

  const rawSections = Array.isArray(data.sections) ? data.sections : [];
  const sections = rawSections
    .map((sec, idx) => {
      if (!sec || typeof sec !== 'object') return null;
      const row = sec as Record<string, unknown>;
      const heading =
        typeof row.heading === 'string' && row.heading.trim()
          ? row.heading.trim()
          : `Section ${idx + 1}`;
      const points = Array.isArray(row.points)
        ? row.points.map((p) => String(p).trim()).filter(Boolean)
        : [];
      const formulas = Array.isArray(row.formulas)
        ? row.formulas.map((f) => String(f).trim()).filter(Boolean)
        : [];
      const examTraps = Array.isArray(row.examTraps)
        ? row.examTraps.map((t) => String(t).trim()).filter(Boolean)
        : [];
      return {
        heading,
        points,
        ...(formulas.length > 0 ? { formulas } : {}),
        ...(examTraps.length > 0 ? { examTraps } : {}),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const cheat: StudyCheatSheetArtifact = {
    toolType: 'cheatsheet',
    title: fallbackTitle,
    subtitle: typeof data.subtitle === 'string' ? data.subtitle.trim() : `${meta.subjectName} · ${meta.topicName}`,
    sections,
  };
  return cheat;
}

export function updateQuizAnswerInPayload(
  payload: StudyQuizArtifact,
  questionId: string,
  answer: string
): StudyQuizArtifact {
  return {
    ...payload,
    questions: payload.questions.map((q) => (q.id === questionId ? { ...q, userAnswer: answer } : q)),
  };
}

export function scoreQuizPayload(payload: StudyQuizArtifact): {
  total: number;
  answered: number;
  correct: number;
  pct: number;
} {
  let answered = 0;
  let correct = 0;
  for (const q of payload.questions) {
    const userVal = (q.userAnswer || '').trim();
    if (!userVal) continue;
    answered += 1;
    if (q.questionType === 'short') {
      const target = q.correctAnswer.trim().toLowerCase();
      const given = userVal.toLowerCase();
      if (given === target || (target.length >= 4 && given.includes(target))) {
        correct += 1;
      }
    } else if (userVal.toLowerCase() === q.correctAnswer.trim().toLowerCase()) {
      correct += 1;
    }
  }
  const total = payload.questions.length;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  return { total, answered, correct, pct };
}

export function resolveResourceToCanvasTarget(resource: StudyResource): {
  kind: CanvasTabKind;
  entityId: string;
  title: string;
  url?: string;
  subjectId: string;
  topicId: string;
} {
  if (resource.kind === 'flashcards') {
    return {
      kind: 'flashcard',
      entityId: resource.linkedEntityId || resource.id,
      title: resource.title,
      subjectId: resource.subjectId,
      topicId: resource.topicId,
    };
  }
  if (resource.kind === 'mcqs') {
    return {
      kind: 'mcq',
      entityId: resource.linkedEntityId || resource.id,
      title: resource.title,
      subjectId: resource.subjectId,
      topicId: resource.topicId,
    };
  }
  if (
    resource.kind === 'quiz' ||
    resource.kind === 'mindmap' ||
    resource.kind === 'slides' ||
    resource.kind === 'cheatsheet'
  ) {
    return {
      kind: resource.kind,
      entityId: resource.id,
      title: resource.title,
      subjectId: resource.subjectId,
      topicId: resource.topicId,
    };
  }
  if (resource.kind === 'youtube') {
    return {
      kind: 'youtube',
      entityId: resource.id,
      title: resource.title,
      url: resource.url || undefined,
      subjectId: resource.subjectId,
      topicId: resource.topicId,
    };
  }
  if (resource.kind === 'drive' || resource.kind === 'web') {
    return {
      kind: 'web',
      entityId: resource.id,
      title: resource.title,
      url: resource.url || undefined,
      subjectId: resource.subjectId,
      topicId: resource.topicId,
    };
  }
  return {
    kind: 'doc',
    entityId: resource.id,
    title: resource.title,
    url: resource.url || undefined,
    subjectId: resource.subjectId,
    topicId: resource.topicId,
  };
}

export function buildArtifactSearchText(payload: StudyToolArtifactPayload): string {
  if (payload.toolType === 'quiz') {
    return payload.questions
      .map((q) => `${q.prompt} ${q.correctAnswer} ${q.explanation}`)
      .join('\n')
      .slice(0, 6000);
  }
  if (payload.toolType === 'mindmap') {
    const lines: string[] = [];
    const walk = (node: StudyMindMapNode) => {
      lines.push(node.summary ? `${node.label}: ${node.summary}` : node.label);
      (node.children || []).forEach(walk);
    };
    walk(payload.root);
    return lines.join('\n').slice(0, 6000);
  }
  if (payload.toolType === 'slides') {
    return payload.slides
      .map((s) => `Slide ${s.slideNumber}: ${s.title}\n${s.bullets.join(' · ')}\nTakeaway: ${s.keyTakeaway}`)
      .join('\n\n')
      .slice(0, 6000);
  }
  return payload.sections
    .map(
      (sec) =>
        `${sec.heading}\n${sec.points.join('\n')}\n${(sec.formulas || []).join('\n')}\n${(sec.examTraps || []).join('\n')}`
    )
    .join('\n\n')
    .slice(0, 6000);
}

export function formatCheatSheetToNoteHtml(artifact: StudyCheatSheetArtifact): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const sectionsHtml = artifact.sections
    .map((sec) => {
      const pts = sec.points.map((p) => `<li>${esc(p)}</li>`).join('');
      const fms =
        sec.formulas && sec.formulas.length > 0
          ? `<div class="callout-block callout-formula"><strong>Key Formulas / Provisions</strong><ul>${sec.formulas
              .map((f) => `<li>${esc(f)}</li>`)
              .join('')}</ul></div>`
          : '';
      const traps =
        sec.examTraps && sec.examTraps.length > 0
          ? `<div class="callout-block callout-trap"><strong>Exam Traps</strong><ul>${sec.examTraps
              .map((t) => `<li>${esc(t)}</li>`)
              .join('')}</ul></div>`
          : '';
      return `<h3>${esc(sec.heading)}</h3>${pts ? `<ul>${pts}</ul>` : ''}${fms}${traps}`;
    })
    .join('');

  return `<h2>${esc(artifact.title)}</h2>${artifact.subtitle ? `<p><em>${esc(artifact.subtitle)}</em></p>` : ''}${sectionsHtml}`;
}
