/**
 * Pure Notes 3.1 Workspace Logic Engine
 * Handles Backlinks & Broken-Link Detection, Reusable Templates,
 * Top-Level Block Manipulation (move/duplicate/delete/convert),
 * Enhanced Checklists (progress, line-to-checklist conversion, toggle, reorder),
 * and Quick Capture / Citation formatting — strictly zero fabricated citations.
 */

import type {
  NoteQuickCapture,
  NoteSourceRef,
  NoteTemplateItem,
  StudyNote,
} from '../types/study';

export const BUILTIN_NOTE_TEMPLATES: NoteTemplateItem[] = [
  {
    id: 'tpl-lecture',
    name: 'Lecture Notes',
    category: 'academic',
    description: 'Structured lecture capture with key concepts, examples, and review actions.',
    paperStyle: 'paper-mode-cornell',
    isBuiltin: true,
    contentHtml:
      '<h1>Lecture Topic</h1><p><strong>Course / Module:</strong> &nbsp;·&nbsp; <strong>Instructor / Source:</strong> </p><h2>Core Concepts</h2><ul><li>Key concept 1 — explanation</li><li>Key concept 2 — explanation</li></ul><h2>Worked Examples &amp; Diagrams</h2><p>Add proofs, calculations, or diagrams here.</p><div data-callout="summary"><strong>Key Takeaway:</strong> Summarize the single biggest idea from this lecture.</div><h2>Action Items</h2><ul class="checklist"><li><input type="checkbox" /> Re-read definitions &amp; highlight weak points</li><li><input type="checkbox" /> Solve 5 practice questions</li></ul>',
  },
  {
    id: 'tpl-revision',
    name: 'Active Revision Sheet',
    category: 'revision',
    description: 'High-yield rapid recall layout with traps, exemptions, and self-test checklist.',
    paperStyle: 'paper-mode-lines',
    isBuiltin: true,
    contentHtml:
      '<h1>Revision Sheet</h1><h2>High-Yield Summary</h2><p>Concise synthesis in your own words.</p><div data-callout="warning"><strong>Common Traps &amp; Exceptions:</strong> List edge cases often tested in exams.</div><h2>Recall Prompts</h2><ul><li>Q1: </li><li>Q2: </li></ul><ul class="checklist"><li><input type="checkbox" /> Blind recall completed without peeking</li><li><input type="checkbox" /> Reviewed linked flashcards / MCQs</li></ul>',
  },
  {
    id: 'tpl-formula',
    name: 'Formula & Theorem Sheet',
    category: 'revision',
    description: 'Compact formula bank with variable definitions and conditions.',
    paperStyle: 'paper-mode-grid',
    isBuiltin: true,
    contentHtml:
      '<h1>Formula &amp; Rules Reference</h1><h2>Core Equations</h2><table><thead><tr><th>Name</th><th>Expression</th><th>Conditions / Units</th></tr></thead><tbody><tr><td>Formula 1</td><td>a² + b² = c²</td><td>Valid when...</td></tr><tr><td>Formula 2</td><td></td><td></td></tr></tbody></table><h2>Boundary Conditions</h2><p>Note domain limits and sign conventions here.</p>',
  },
  {
    id: 'tpl-research',
    name: 'Research & Paper Synthesis',
    category: 'research',
    description: 'Source synthesis with thesis, evidence, methodology, and open questions.',
    paperStyle: 'paper-mode-blank',
    isBuiltin: true,
    contentHtml:
      '<h1>Research Synthesis</h1><h2>Research Question &amp; Thesis</h2><p>State the central claim clearly.</p><h2>Methodology &amp; Evidence</h2><ul><li>Primary dataset / source scope:</li><li>Key findings:</li></ul><div data-callout="note"><strong>Critique &amp; Limitations:</strong> Record gaps or counterarguments observed.</div><h2>Open Questions</h2><ul><li>Question to investigate next:</li></ul>',
  },
  {
    id: 'tpl-reading',
    name: 'Chapter Reading Notes',
    category: 'academic',
    description: 'Textbook/PDF reading companion with section outline and terminology.',
    paperStyle: 'paper-mode-dots',
    isBuiltin: true,
    contentHtml:
      '<h1>Chapter Notes</h1><h2>Key Terminology</h2><ul><li><strong>Term 1:</strong> Definition</li><li><strong>Term 2:</strong> Definition</li></ul><h2>Section Breakdown</h2><p>Capture section-by-section arguments and page references.</p><h2>Questions for Follow-Up</h2><ul class="checklist"><li><input type="checkbox" /> Verify unclear paragraphs in source document</li></ul>',
  },
  {
    id: 'tpl-meeting',
    name: 'Study Group / Seminar',
    category: 'academic',
    description: 'Discussion agenda, decisions made, and follow-up owners.',
    paperStyle: 'paper-mode-lines',
    isBuiltin: true,
    contentHtml:
      '<h1>Session / Seminar Notes</h1><h2>Agenda</h2><ul><li>Topic 1</li><li>Topic 2</li></ul><h2>Discussion Highlights</h2><p>Key points raised during discussion.</p><h2>Follow-Up Checklist</h2><ul class="checklist"><li><input type="checkbox" /> Share clean summary with group</li></ul>',
  },
  {
    id: 'tpl-summary',
    name: 'One-Page Executive Summary',
    category: 'revision',
    description: 'Distilled 3-pillar overview designed for rapid final-week review.',
    paperStyle: 'paper-mode-blank',
    isBuiltin: true,
    contentHtml:
      '<h1>One-Page Summary</h1><div data-callout="tip"><strong>Bottom Line:</strong> 2-sentence core takeaway.</div><h2>Pillar 1</h2><p></p><h2>Pillar 2</h2><p></p><h2>Pillar 3</h2><p></p>',
  },
  {
    id: 'tpl-general',
    name: 'Structured Blank Note',
    category: 'academic',
    description: 'Minimal clean header with overview and next-step checklist.',
    paperStyle: 'paper-mode-blank',
    isBuiltin: true,
    contentHtml:
      '<h1>Untitled Study Note</h1><p>Start writing structured thoughts here.</p><h2>Next Steps</h2><ul class="checklist"><li><input type="checkbox" /> Add key examples</li></ul>',
  },
];

export interface NoteBacklinkReport {
  outgoingIds: string[];
  incomingNotes: Array<{ id: string; title: string; via: 'id' | 'wiki' }>;
  brokenWikiLinks: string[];
}

export function extractWikiLinkTitles(textOrHtml: string): string[] {
  const plain = textOrHtml.replace(/<[^>]+>/g, ' ');
  const matches: string[] = [];
  const regex = /\[\[([^[\]\n]{1,120})\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(plain)) !== null) {
    const title = m[1].trim();
    if (title && !matches.includes(title)) {
      matches.push(title);
    }
  }
  return matches;
}

export function buildNoteBacklinkReport(
  targetNote: StudyNote,
  allNotes: StudyNote[]
): NoteBacklinkReport {
  const activeNotes = allNotes.filter((n) => !n.trashed);
  const byId = new Map(activeNotes.map((n) => [n.id, n]));
  const byLowerTitle = new Map(
    activeNotes
      .filter((n) => n.title.trim().length > 0)
      .map((n) => [n.title.trim().toLowerCase(), n])
  );

  const outgoingSet = new Set<string>();
  for (const id of targetNote.linkedNoteIds || []) {
    if (id !== targetNote.id && byId.has(id)) {
      outgoingSet.add(id);
    }
  }

  const wikiRefs = extractWikiLinkTitles(targetNote.contentHtml || targetNote.plainText || '');
  const brokenWikiLinks: string[] = [];
  for (const refTitle of wikiRefs) {
    const found = byLowerTitle.get(refTitle.toLowerCase());
    if (found && found.id !== targetNote.id) {
      outgoingSet.add(found.id);
    } else if (!found) {
      brokenWikiLinks.push(refTitle);
    }
  }

  const targetLower = targetNote.title.trim().toLowerCase();
  const incomingNotes: Array<{ id: string; title: string; via: 'id' | 'wiki' }> = [];

  for (const other of activeNotes) {
    if (other.id === targetNote.id) continue;
    if ((other.linkedNoteIds || []).includes(targetNote.id)) {
      incomingNotes.push({ id: other.id, title: other.title || 'Untitled Note', via: 'id' });
      continue;
    }
    if (targetLower) {
      const otherWiki = extractWikiLinkTitles(other.contentHtml || other.plainText || '');
      if (otherWiki.some((t) => t.toLowerCase() === targetLower)) {
        incomingNotes.push({ id: other.id, title: other.title || 'Untitled Note', via: 'wiki' });
      }
    }
  }

  return {
    outgoingIds: Array.from(outgoingSet),
    incomingNotes,
    brokenWikiLinks,
  };
}

export interface ChecklistStats {
  total: number;
  done: number;
  percent: number;
}

export function computeChecklistStats(html: string): ChecklistStats {
  if (!html) return { total: 0, done: 0, percent: 0 };
  const inputRegex = /<input\b[^>]*type=["']?checkbox["']?[^>]*>/gi;
  const matches = html.match(inputRegex) || [];
  const total = matches.length;
  if (total === 0) return { total: 0, done: 0, percent: 0 };
  let done = 0;
  for (const tag of matches) {
    if (/\bchecked\b/i.test(tag)) done += 1;
  }
  return {
    total,
    done,
    percent: Math.round((done / total) * 100),
  };
}

export function convertPlainLinesToChecklistHtml(linesText: string): string {
  const lines = linesText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\[\]\sxX]+\s*/, '').trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return '<ul class="checklist"><li><input type="checkbox" /> New task</li></ul>';
  }
  const items = lines
    .map(
      (line) =>
        `<li><input type="checkbox" /> ${line
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')}</li>`
    )
    .join('');
  return `<ul class="checklist">${items}</ul>`;
}

export function toggleChecklistItemInHtml(html: string, checkboxIndex: number): string {
  let seen = -1;
  return html.replace(/<input\b[^>]*type=["']?checkbox["']?[^>]*>/gi, (match) => {
    seen += 1;
    if (seen !== checkboxIndex) return match;
    if (/\bchecked\b/i.test(match)) {
      return match.replace(/\s*\bchecked(?:=["'][^"']*["'])?/gi, '');
    }
    return match.replace(/\/?>$/, ' checked />');
  });
}

export interface ExtractedTopBlock {
  index: number;
  tag: string;
  preview: string;
  rawHtml: string;
}

/**
 * Splits top-level HTML elements cleanly without needing DOMParser in Node unit tests.
 */
export function splitTopLevelHtmlBlocks(html: string): ExtractedTopBlock[] {
  const trimmed = (html || '').trim();
  if (!trimmed) return [];

  const blocks: string[] = [];
  let i = 0;
  const len = trimmed.length;
  const voidTags = new Set(['br', 'hr', 'img', 'input']);

  while (i < len) {
    while (i < len && /\s/.test(trimmed[i])) i += 1;
    if (i >= len) break;

    if (trimmed[i] !== '<') {
      const nextTag = trimmed.indexOf('<', i);
      const textChunk = (nextTag === -1 ? trimmed.slice(i) : trimmed.slice(i, nextTag)).trim();
      if (textChunk) blocks.push(`<p>${textChunk}</p>`);
      if (nextTag === -1) break;
      i = nextTag;
      continue;
    }

    const openMatch = trimmed.slice(i).match(/^<([a-zA-Z0-9-]+)([^>]*)>/);
    if (!openMatch) {
      const next = trimmed.indexOf('<', i + 1);
      i = next === -1 ? len : next;
      continue;
    }

    const tagName = openMatch[1].toLowerCase();
    const isSelfClosing = openMatch[0].endsWith('/>') || voidTags.has(tagName);
    if (isSelfClosing) {
      blocks.push(trimmed.slice(i, i + openMatch[0].length));
      i += openMatch[0].length;
      continue;
    }

    let depth = 1;
    let cursor = i + openMatch[0].length;
    const tagRe = new RegExp(`<(/?)(${tagName})\\b[^>]*>`, 'gi');
    tagRe.lastIndex = cursor;
    let endIdx = len;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(trimmed)) !== null) {
      const closing = m[1] === '/';
      const self = m[0].endsWith('/>');
      if (closing) {
        depth -= 1;
        if (depth === 0) {
          endIdx = m.index + m[0].length;
          break;
        }
      } else if (!self) {
        depth += 1;
      }
    }
    blocks.push(trimmed.slice(i, endIdx));
    i = endIdx;
  }

  return blocks.map((rawHtml, index) => {
    const tagM = rawHtml.match(/^<([a-zA-Z0-9-]+)/);
    const tag = tagM ? tagM[1].toLowerCase() : 'p';
    const preview = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    return { index, tag, preview, rawHtml };
  });
}

export function reorderTopLevelBlock(
  html: string,
  index: number,
  direction: 'up' | 'down'
): string {
  const blocks = splitTopLevelHtmlBlocks(html);
  if (index < 0 || index >= blocks.length) return html;
  const swapIdx = direction === 'up' ? index - 1 : index + 1;
  if (swapIdx < 0 || swapIdx >= blocks.length) return html;
  const arr = blocks.map((b) => b.rawHtml);
  [arr[index], arr[swapIdx]] = [arr[swapIdx], arr[index]];
  return arr.join('');
}

export function duplicateTopLevelBlock(html: string, index: number): string {
  const blocks = splitTopLevelHtmlBlocks(html);
  if (index < 0 || index >= blocks.length) return html;
  const arr = blocks.map((b) => b.rawHtml);
  arr.splice(index + 1, 0, arr[index]);
  return arr.join('');
}

export function deleteTopLevelBlock(html: string, index: number): string {
  const blocks = splitTopLevelHtmlBlocks(html);
  if (index < 0 || index >= blocks.length) return html;
  const arr = blocks.map((b) => b.rawHtml).filter((_, i) => i !== index);
  return arr.join('');
}

export function convertTopLevelBlockTag(
  html: string,
  index: number,
  targetTag: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote'
): string {
  const blocks = splitTopLevelHtmlBlocks(html);
  if (index < 0 || index >= blocks.length) return html;
  const target = blocks[index];
  const inner = target.rawHtml
    .replace(/^<[a-zA-Z0-9-]+[^>]*>/, '')
    .replace(/<\/[a-zA-Z0-9-]+>\s*$/, '');
  const arr = blocks.map((b) => b.rawHtml);
  arr[index] = `<${targetTag}>${inner}</${targetTag}>`;
  return arr.join('');
}

export function buildSourceCitationBlockHtml(source: NoteSourceRef): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const loc =
    typeof source.pageOrSec === 'number'
      ? source.kind === 'youtube'
        ? ` · ${Math.floor(source.pageOrSec / 60)}:${String(source.pageOrSec % 60).padStart(2, '0')}`
        : ` · Page ${source.pageOrSec}`
      : '';
  const body = source.excerpt
    ? `<p>${esc(source.excerpt)}</p>`
    : source.url
      ? `<p><a href="${esc(source.url)}">${esc(source.url)}</a></p>`
      : '';
  return `<div data-callout="note" data-source-id="${esc(source.id)}"><strong>Source: ${esc(source.title)}${esc(loc)}</strong>${body}</div>`;
}

export function quickCaptureToNoteDraft(
  item: NoteQuickCapture,
  fallbackSubjectId = ''
): {
  title: string;
  contentHtml: string;
  subjectId: string;
  topicId: string;
  sources: NoteSourceRef[];
} {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const firstLine = item.text.trim().split(/\r?\n/)[0] || item.sourceTitle || 'Quick Capture Note';
  const title = firstLine.slice(0, 72);
  const paragraphs = item.text
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => `<p>${esc(l)}</p>`)
    .join('');
  const urlBlock = item.url
    ? `<p>Reference: <a href="${esc(item.url)}">${esc(item.sourceTitle || item.url)}</a></p>`
    : '';
  const sources: NoteSourceRef[] = item.url
    ? [
        {
          id: `src-${item.id}`,
          kind: 'url',
          title: item.sourceTitle || item.url,
          url: item.url,
          addedAt: Date.now(),
        },
      ]
    : [];
  return {
    title,
    contentHtml: `<h1>${esc(title)}</h1>${paragraphs || '<p></p>'}${urlBlock}`,
    subjectId: item.subjectId ?? fallbackSubjectId,
    topicId: item.topicId || '',
    sources,
  };
}
