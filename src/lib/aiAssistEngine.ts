/**
 * Pure logic helpers for Contextual AI Assist & Master Notes Studio (Phase 5: Items #15 & #17).
 * - Item #15: Canonical YouTube lecture URL extraction + opt-in timestamp inclusion (OFF by default)
 * - Item #17: Pre-flight source readability diagnostics, blank-note detection, and auto knowledge fallback
 */

export interface YoutubeBookmarkLite {
  seconds: number;
  label: string;
  note?: string;
}

export interface ContextualSourceSummary {
  id: string;
  label: string;
  kind: string;
  content: string;
  url?: string;
}

export interface MasterNotesSourceIssue {
  sourceId: string;
  label: string;
  reason: string;
}

export interface MasterNotesSourceDiagnosis {
  issues: MasterNotesSourceIssue[];
  readableCount: number;
  unreadableCount: number;
  shouldFallbackToInternetKnowledge: boolean;
  summaryNotice: string;
}

export function formatSecondsCompactPure(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Extracts a clean 11-char YouTube video ID from watch, youtu.be, shorts, live, or embed URLs
 * or falls back directly to a valid entityId.
 */
export function extractYoutubeVideoIdPure(rawUrl?: string, entityId?: string): string {
  const urlStr = (rawUrl || '').trim();
  if (urlStr) {
    const patterns = [
      /[?&]v=([a-zA-Z0-9_-]{11})/,
      /youtu\.be\/([a-zA-Z0-9_-]{11})/,
      /youtube(?:-nocookie)?\.com\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/,
    ];
    for (const pat of patterns) {
      const m = urlStr.match(pat);
      if (m?.[1]) return m[1];
    }
  }
  const ent = (entityId || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(ent)) return ent;
  return '';
}

/**
 * Resolves the actual canonical YouTube watch URL (without any accidental timestamp parameter)
 * so Contextual AI Assist always receives the real opened lecture link.
 */
export function resolveCanonicalYoutubeUrl(rawUrl?: string, entityId?: string): string {
  const videoId = extractYoutubeVideoIdPure(rawUrl, entityId);
  if (videoId) {
    return `https://www.youtube.com/watch?v=${videoId}`;
  }
  const trimmed = (rawUrl || '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      parsed.searchParams.delete('t');
      parsed.searchParams.delete('start');
      return parsed.toString();
    } catch {
      return trimmed;
    }
  }
  return '';
}

/**
 * Builds the exact YouTube lecture context payload sent to Contextual AI Assist.
 * Always includes the actual opened YouTube lecture link, and ONLY includes the
 * playback timestamp when the user explicitly opts in (`includeTimestamp === true`).
 */
export function buildYoutubeContextPayload(input: {
  title: string;
  url?: string;
  entityId?: string;
  currentSeconds: number;
  includeTimestamp: boolean;
  bookmarks?: YoutubeBookmarkLite[];
}): {
  canonicalUrl: string;
  effectiveUrl: string;
  content: string;
} {
  const canonicalUrl = resolveCanonicalYoutubeUrl(input.url, input.entityId);
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(input.currentSeconds) ? input.currentSeconds : 0));
  const includeTs = Boolean(input.includeTimestamp) && safeSeconds > 0;

  let effectiveUrl = canonicalUrl;
  if (includeTs && canonicalUrl) {
    const sep = canonicalUrl.includes('?') ? '&' : '?';
    effectiveUrl = `${canonicalUrl}${sep}t=${safeSeconds}s`;
  }

  const bookmarksText = (input.bookmarks || [])
    .map((b) => `@${formatSecondsCompactPure(b.seconds)} ${b.label}${b.note ? ` (${b.note})` : ''}`)
    .join('; ');

  const lines = [
    `YouTube Lecture: ${input.title || 'YouTube Video'}`,
    effectiveUrl ? `YouTube Lecture Link: ${effectiveUrl}` : '',
    includeTs ? `Playback Timestamp (user-selected): ${formatSecondsCompactPure(safeSeconds)} (${safeSeconds}s)` : '',
    bookmarksText ? `Saved Bookmarks: ${bookmarksText}` : '',
  ].filter(Boolean);

  return {
    canonicalUrl,
    effectiveUrl,
    content: lines.join('\n'),
  };
}

/**
 * Strips accidental outer markdown code fences (```html ... ```) returned by LLMs
 * so Master Notes Studio always renders crisp semantic HTML.
 */
export function cleanGeneratedNotesHtml(raw: string): string {
  if (!raw) return '';
  let text = raw.trim();
  // Remove leading ```html or ``` fence
  text = text.replace(/^```(?:html|xhtml|markdown|md)?\s*/i, '');
  // Remove trailing ``` fence
  text = text.replace(/\s*```$/i, '');
  return text.trim();
}

/**
 * Checks whether generated HTML notes have meaningful readable text (not blank, whitespace-only,
 * empty tags, or tiny refusal stubs).
 */
export function isGeneratedNotesBlank(raw: string, minVisibleChars = 40): boolean {
  const cleaned = cleanGeneratedNotesHtml(raw);
  if (!cleaned) return true;
  const plain = cleaned
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length < minVisibleChars;
}

/**
 * Audits selected Contextual AI Assist sources before Master Notes generation.
 * Identifies unreadable links (YouTube, Google Drive, external URLs) or text-empty files
 * (e.g., scanned PDFs or blank A4 sheets) and activates transparent internet/general-knowledge fallback.
 */
export function analyzeMasterNotesSources(
  selectedSources: ContextualSourceSummary[]
): MasterNotesSourceDiagnosis {
  if (!selectedSources || selectedSources.length === 0) {
    return {
      issues: [],
      readableCount: 0,
      unreadableCount: 0,
      shouldFallbackToInternetKnowledge: true,
      summaryNotice:
        'No workspace file or note selected — generating comprehensive notes using internet & exam reference knowledge.',
    };
  }

  const issues: MasterNotesSourceIssue[] = [];
  let readableCount = 0;
  let totalMeaningfulChars = 0;

  for (const src of selectedSources) {
    const kind = (src.kind || '').toLowerCase();
    const textOnly = (src.content || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (kind === 'canvas-youtube' || kind === 'youtube') {
      issues.push({
        sourceId: src.id,
        label: src.label,
        reason:
          'YouTube video link cannot be read directly as full transcript text; supplementing with internet & textbook knowledge.',
      });
      continue;
    }

    if (kind === 'canvas-drive' || kind === 'canvas-web' || kind === 'drive' || kind === 'web') {
      if (textOnly.length < 180) {
        issues.push({
          sourceId: src.id,
          label: src.label,
          reason:
            'Linked Drive/Web page could not be read directly (protected or external embed); auto-falling back to internet knowledge.',
        });
        continue;
      }
    }

    if (kind === 'canvas-doc' || kind === 'pdf' || kind === 'doc') {
      if (textOnly.length < 120) {
        issues.push({
          sourceId: src.id,
          label: src.label,
          reason:
            'Selected PDF/document has little or no extractable text (possibly scanned/image-only); supplementing with general knowledge.',
        });
        continue;
      }
    }

    if (kind === 'a4-sheet' || kind === 'canvas-a4') {
      issues.push({
        sourceId: src.id,
        label: src.label,
        reason:
          'Handwritten A4 sheet contains stroke metadata without plain text; supplementing with general exam knowledge.',
      });
      continue;
    }

    if (textOnly.length < 60) {
      issues.push({
        sourceId: src.id,
        label: src.label,
        reason:
          'Selected source has very little readable content; supplementing with internet & textbook knowledge.',
      });
      continue;
    }

    readableCount += 1;
    totalMeaningfulChars += textOnly.length;
  }

  const unreadableCount = issues.length;
  const shouldFallbackToInternetKnowledge =
    readableCount === 0 || totalMeaningfulChars < 200 || unreadableCount > 0;

  let summaryNotice = '';
  if (unreadableCount > 0 && readableCount === 0) {
    summaryNotice = `${unreadableCount} selected source${unreadableCount > 1 ? 's' : ''} could not be read directly. Automatically falling back to internet & authoritative exam knowledge so your notes are never blank.`;
  } else if (unreadableCount > 0 && readableCount > 0) {
    summaryNotice = `${unreadableCount} selected source${unreadableCount > 1 ? 's' : ''} could not be fully read. Combining your ${readableCount} readable source${readableCount > 1 ? 's' : ''} with automatic internet knowledge fallback.`;
  } else if (totalMeaningfulChars < 200) {
    summaryNotice =
      'Selected workspace context is brief. Automatically expanding with internet & exam reference knowledge for full Master Depth.';
  }

  return {
    issues,
    readableCount,
    unreadableCount,
    shouldFallbackToInternetKnowledge,
    summaryNotice,
  };
}
