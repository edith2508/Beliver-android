export type ParsedResourceUrl = {
  safeUrl: string;
  embedUrl: string | null;
  kind: 'youtube' | 'drive' | 'web';
  youtubeVideoId?: string;
  displayHost: string;
  embedLikelyBlocked: boolean;
};

export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.includes('.') && !trimmed.includes(' ')
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (url.pathname === '/watch') {
        return url.searchParams.get('v');
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') {
        return parts[1] || null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function extractYouTubeStartSeconds(rawUrl: string): number {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return 0;
  try {
    const url = new URL(safe);
    const t = url.searchParams.get('t') || url.searchParams.get('start') || '';
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    let total = 0;
    const h = t.match(/(\d+)h/i);
    const m = t.match(/(\d+)m/i);
    const s = t.match(/(\d+)s/i);
    if (h) total += Number(h[1]) * 3600;
    if (m) total += Number(m[1]) * 60;
    if (s) total += Number(s[1]);
    return total;
  } catch {
    return 0;
  }
}

export function parseStudyUrl(rawUrl: string, startSecondsOverride?: number): ParsedResourceUrl | null {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return null;

  const url = new URL(safeUrl);
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const ytId = extractYouTubeVideoId(safeUrl);

  if (ytId) {
    const startSec =
      typeof startSecondsOverride === 'number' && startSecondsOverride > 0
        ? Math.floor(startSecondsOverride)
        : extractYouTubeStartSeconds(safeUrl);
    const params = new URLSearchParams({
      rel: '0',
      modestbranding: '1',
      enablejsapi: '1',
    });
    if (startSec > 0) params.set('start', String(startSec));
    return {
      safeUrl,
      embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?${params.toString()}`,
      kind: 'youtube',
      youtubeVideoId: ytId,
      displayHost: 'youtube.com',
      embedLikelyBlocked: false,
    };
  }

  if (host.includes('drive.google.com') || host.includes('docs.google.com')) {
    let embedUrl = safeUrl;
    const fileMatch = safeUrl.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
    const folderMatch = safeUrl.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([^/?#]+)/i);
    const queryFileId =
      host.includes('drive.google.com') &&
      (url.pathname === '/open' || url.pathname === '/uc' || url.pathname === '/viewer')
        ? url.searchParams.get('id')
        : null;

    if (fileMatch?.[1]) {
      embedUrl = `https://drive.google.com/file/d/${encodeURIComponent(fileMatch[1])}/preview`;
    } else if (queryFileId) {
      embedUrl = `https://drive.google.com/file/d/${encodeURIComponent(queryFileId)}/preview`;
    } else if (folderMatch?.[1]) {
      embedUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderMatch[1])}#list`;
    } else if (host.includes('docs.google.com')) {
      const docsMatch = safeUrl.match(/docs\.google\.com\/(document|spreadsheets|presentation|forms)\/d\/([^/?#]+)/i);
      if (docsMatch?.[1] && docsMatch?.[2]) {
        const docType = docsMatch[1].toLowerCase();
        const docId = encodeURIComponent(docsMatch[2]);
        embedUrl =
          docType === 'forms'
            ? `https://docs.google.com/forms/d/${docId}/viewform?embedded=true`
            : `https://docs.google.com/${docType}/d/${docId}/preview`;
      } else if (!safeUrl.includes('/preview')) {
        embedUrl = safeUrl.replace(/\/(edit|view)(\?.*)?$/, '/preview');
      }
    }
    return {
      safeUrl,
      embedUrl,
      kind: 'drive',
      displayHost: host.includes('docs.google.com') ? 'docs.google.com' : 'drive.google.com',
      embedLikelyBlocked: false,
    };
  }

  const knownBlockedHosts = [
    'notion.so',
    'github.com',
    'chatgpt.com',
    'claude.ai',
    'x.com',
    'twitter.com',
    'linkedin.com',
    'medium.com',
    'coursera.org',
    'udemy.com',
    'edx.org',
    'khanacademy.org',
    'accounts.google.com',
    'google.com',
    'youtube.com',
  ];

  const isKnownBlocked = knownBlockedHosts.some((b) => host === b || host.endsWith(`.${b}`));

  return {
    safeUrl,
    embedUrl: safeUrl,
    kind: 'web',
    displayHost: host,
    embedLikelyBlocked: isKnownBlocked && !host.includes('youtube.com'),
  };
}

export function isInstitutionalAcademicHost(rawUrl: string): boolean {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase();
    return (
      host.endsWith('.edu') ||
      host.includes('.edu.') ||
      host.endsWith('.ac.uk') ||
      host.endsWith('.ac.in') ||
      host.includes('arxiv.org') ||
      host.includes('mit.edu') ||
      host.includes('stanford.edu') ||
      host.includes('harvard.edu') ||
      host.includes('nptel.ac.in') ||
      host.includes('libretexts.org') ||
      host.includes('openstax.org') ||
      host.includes('wikipedia.org') ||
      host.includes('wikimedia.org') ||
      host.includes('ncbi.nlm.nih.gov') ||
      host.includes('pubmed.')
    );
  } catch {
    return false;
  }
}

export function looksLikeNavigableUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.includes(' ')) return false;
  if (/^https?:\/\//i.test(trimmed)) return Boolean(sanitizeExternalUrl(trimmed));
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:].*)?$/i.test(trimmed)) {
    return Boolean(sanitizeExternalUrl(trimmed));
  }
  return false;
}

export function parseLaunchpadUrl(
  rawUrl: string,
  startSecondsOverride?: number
): (ParsedResourceUrl & { isInstitutional: boolean }) | null {
  if (!looksLikeNavigableUrl(rawUrl)) return null;
  const parsed = parseStudyUrl(rawUrl, startSecondsOverride);
  if (!parsed) return null;
  return {
    ...parsed,
    isInstitutional: isInstitutionalAcademicHost(parsed.safeUrl),
  };
}

export function parseCanvasSupportedUrl(
  rawUrl: string,
  startSecondsOverride?: number
): ParsedResourceUrl | null {
  const parsed = parseStudyUrl(rawUrl, startSecondsOverride);
  if (!parsed) return null;
  if (parsed.kind !== 'youtube' && parsed.kind !== 'drive') return null;
  return parsed;
}

export function isDirectVideoUrl(rawUrl: string): boolean {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return false;
  try {
    const parsed = new URL(safe);
    return /\.(mp4|webm|ogg|m4v|mov)(\?.*)?$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export interface DriveUrlClassification {
  isDrive: boolean;
  driveKind: 'pdf-or-file' | 'document' | 'spreadsheets' | 'presentation' | 'forms' | 'folder' | 'web';
  fileId?: string;
  isDocumentLike: boolean;
  displayLabel: string;
}

export function classifyDriveUrl(rawUrl: string): DriveUrlClassification {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) {
    return { isDrive: false, driveKind: 'web', isDocumentLike: false, displayLabel: 'Web' };
  }
  try {
    const url = new URL(safe);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!host.includes('drive.google.com') && !host.includes('docs.google.com')) {
      return { isDrive: false, driveKind: 'web', isDocumentLike: false, displayLabel: host };
    }
    const fileMatch = safe.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
    const folderMatch = safe.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([^/?#]+)/i);
    const queryFileId =
      host.includes('drive.google.com') &&
      (url.pathname === '/open' || url.pathname === '/uc' || url.pathname === '/viewer')
        ? url.searchParams.get('id')
        : null;
    const docsMatch = safe.match(/docs\.google\.com\/(document|spreadsheets|presentation|forms)\/d\/([^/?#]+)/i);

    if (folderMatch?.[1]) {
      return {
        isDrive: true,
        driveKind: 'folder',
        fileId: folderMatch[1],
        isDocumentLike: false,
        displayLabel: 'Drive Folder',
      };
    }
    if (docsMatch?.[1] && docsMatch?.[2]) {
      const kind = docsMatch[1].toLowerCase() as 'document' | 'spreadsheets' | 'presentation' | 'forms';
      const isDoc = kind === 'document' || kind === 'presentation';
      return {
        isDrive: true,
        driveKind: kind,
        fileId: docsMatch[2],
        isDocumentLike: isDoc,
        displayLabel:
          kind === 'document'
            ? 'Google Doc'
            : kind === 'presentation'
              ? 'Google Slides'
              : kind === 'spreadsheets'
                ? 'Google Sheet'
                : 'Google Form',
      };
    }
    if (fileMatch?.[1] || queryFileId) {
      return {
        isDrive: true,
        driveKind: 'pdf-or-file',
        fileId: fileMatch?.[1] || queryFileId || undefined,
        isDocumentLike: true,
        displayLabel: 'Drive Document',
      };
    }
    return {
      isDrive: true,
      driveKind: 'pdf-or-file',
      isDocumentLike: true,
      displayLabel: 'Drive File',
    };
  } catch {
    return { isDrive: false, driveKind: 'web', isDocumentLike: false, displayLabel: 'Web' };
  }
}

