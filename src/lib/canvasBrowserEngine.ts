import { sanitizeExternalUrl } from './urlHelpers';

export type BrowserSearchEngineId = 'google' | 'duckduckgo' | 'wikipedia' | 'scholar';

export interface BrowserSearchEngine {
  id: BrowserSearchEngineId;
  label: string;
  shortLabel: string;
  searchUrlTemplate: string;
  homeUrl: string;
}

export interface BrowserQuickSite {
  id: string;
  title: string;
  url: string;
  category: 'search' | 'study' | 'reference' | 'tools';
  accent: string;
  badge: string;
}

export interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface ResolvedBrowserNavigation {
  url: string;
  displayLabel: string;
  mode: 'url' | 'search';
  engineId?: BrowserSearchEngineId;
}

export interface NativeWebViewRectInput {
  slotLeft: number;
  slotTop: number;
  slotWidth: number;
  slotHeight: number;
  stageLeft?: number;
  stageTop?: number;
  stageRight?: number;
  stageBottom?: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface NativeWebViewRectResult {
  visible: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const BROWSER_HOME_SENTINEL = 'beliver://browser-home';
const BOOKMARKS_STORAGE_KEY = 'beliver_canvas_browser_bookmarks_v1';
const ENGINE_STORAGE_KEY = 'beliver_canvas_browser_engine_v1';

export const BROWSER_SEARCH_ENGINES: BrowserSearchEngine[] = [
  {
    id: 'google',
    label: 'Google Search',
    shortLabel: 'Google',
    searchUrlTemplate: 'https://www.google.com/search?q={q}',
    homeUrl: 'https://www.google.com',
  },
  {
    id: 'duckduckgo',
    label: 'DuckDuckGo',
    shortLabel: 'DDG',
    searchUrlTemplate: 'https://duckduckgo.com/?q={q}',
    homeUrl: 'https://duckduckgo.com',
  },
  {
    id: 'wikipedia',
    label: 'Wikipedia',
    shortLabel: 'Wiki',
    searchUrlTemplate: 'https://en.wikipedia.org/w/index.php?search={q}',
    homeUrl: 'https://en.wikipedia.org',
  },
  {
    id: 'scholar',
    label: 'Google Scholar',
    shortLabel: 'Scholar',
    searchUrlTemplate: 'https://scholar.google.com/scholar?q={q}',
    homeUrl: 'https://scholar.google.com',
  },
];

export const BROWSER_QUICK_SITES: BrowserQuickSite[] = [
  {
    id: 'qs-google',
    title: 'Google',
    url: 'https://www.google.com',
    category: 'search',
    accent: '#2563eb',
    badge: 'G',
  },
  {
    id: 'qs-wikipedia',
    title: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    category: 'reference',
    accent: '#475569',
    badge: 'W',
  },
  {
    id: 'qs-scholar',
    title: 'Google Scholar',
    url: 'https://scholar.google.com',
    category: 'study',
    accent: '#0284c7',
    badge: 'S',
  },
  {
    id: 'qs-khan',
    title: 'Khan Academy',
    url: 'https://www.khanacademy.org',
    category: 'study',
    accent: '#059669',
    badge: 'K',
  },
  {
    id: 'qs-arxiv',
    title: 'arXiv Papers',
    url: 'https://arxiv.org',
    category: 'reference',
    accent: '#b91c1c',
    badge: 'aX',
  },
  {
    id: 'qs-ncert',
    title: 'NCERT Books',
    url: 'https://ncert.nic.in/textbook.php',
    category: 'study',
    accent: '#d97706',
    badge: 'NC',
  },
  {
    id: 'qs-nptel',
    title: 'NPTEL Courses',
    url: 'https://nptel.ac.in',
    category: 'study',
    accent: '#7c3aed',
    badge: 'NP',
  },
  {
    id: 'qs-youtube',
    title: 'YouTube',
    url: 'https://www.youtube.com',
    category: 'tools',
    accent: '#dc2626',
    badge: 'YT',
  },
  {
    id: 'qs-drive',
    title: 'Google Drive',
    url: 'https://drive.google.com',
    category: 'tools',
    accent: '#16a34a',
    badge: 'GD',
  },
  {
    id: 'qs-github',
    title: 'GitHub',
    url: 'https://github.com',
    category: 'tools',
    accent: '#1e293b',
    badge: 'GH',
  },
];

const UNSAFE_SCHEME_RE = /^(javascript|data|vbscript|file|content|blob|about|chrome|chrome-extension|intent):/i;

export function isBrowserHomeUrl(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  return !trimmed || trimmed === BROWSER_HOME_SENTINEL;
}

export function isSafeHttpUrl(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isGoogleAuthUrl(raw?: string | null): boolean {
  if (!raw || !isSafeHttpUrl(raw)) return false;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'accounts.google.com' || host.endsWith('.accounts.google.com');
  } catch {
    return false;
  }
}

export function getSearchEngineConfig(engineId?: BrowserSearchEngineId): BrowserSearchEngine {
  return (
    BROWSER_SEARCH_ENGINES.find((e) => e.id === engineId) || BROWSER_SEARCH_ENGINES[0]
  );
}

/**
 * Resolves any user omni-bar input into a safe http(s) URL:
 * - Rejects unsafe schemes (`javascript:`, `file:`, `data:`, etc.)
 * - Normalizes direct URLs / domains (`wikipedia.org`, `https://...`, `localhost:3000`)
 * - Converts natural search queries (`"indian polity articles"`) to the chosen search engine
 */
export function resolveBrowserInputToUrl(
  rawInput: string,
  engineId: BrowserSearchEngineId = 'google'
): ResolvedBrowserNavigation | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return null;

  if (UNSAFE_SCHEME_RE.test(trimmed)) {
    return null;
  }

  // Explicit http(s) URL
  if (/^https?:\/\//i.test(trimmed)) {
    const safe = sanitizeExternalUrl(trimmed);
    if (!safe) return null;
    try {
      const parsed = new URL(safe);
      return {
        url: safe,
        displayLabel: parsed.hostname.replace(/^www\./, ''),
        mode: 'url',
      };
    } catch {
      return null;
    }
  }

  // Domain-like string without spaces (e.g. "wikipedia.org", "en.wikipedia.org/wiki/DNA", "localhost:8080")
  const hasSpaces = /\s/.test(trimmed);
  const looksLikeDomain =
    !hasSpaces &&
    (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:].*)?$/i.test(trimmed) ||
      /^localhost(:\d+)?([/?#].*)?$/i.test(trimmed));

  if (looksLikeDomain) {
    const withProto = /^localhost/i.test(trimmed) ? `http://${trimmed}` : `https://${trimmed}`;
    const safe = sanitizeExternalUrl(withProto);
    if (safe) {
      try {
        const parsed = new URL(safe);
        return {
          url: safe,
          displayLabel: parsed.hostname.replace(/^www\./, ''),
          mode: 'url',
        };
      } catch {
        // fall through to search
      }
    }
  }

  // Otherwise treat as a real web search query
  const engine = getSearchEngineConfig(engineId);
  const searchUrl = engine.searchUrlTemplate.replace('{q}', encodeURIComponent(trimmed));
  return {
    url: searchUrl,
    displayLabel: `${trimmed} — ${engine.shortLabel}`,
    mode: 'search',
    engineId: engine.id,
  };
}

/**
 * Pure geometry intersection for pinning a native Android WebView exactly inside the visible
 * Canvas pane slot (clipped by stage boundaries and viewport edges).
 */
export function computeNativeWebViewRect(input: NativeWebViewRectInput): NativeWebViewRectResult {
  const minLeft = Math.max(0, input.stageLeft ?? 0);
  const minTop = Math.max(0, input.stageTop ?? 0);
  const maxRight = Math.min(input.viewportWidth, input.stageRight ?? input.viewportWidth);
  const maxBottom = Math.min(input.viewportHeight, input.stageBottom ?? input.viewportHeight);

  const slotRight = input.slotLeft + input.slotWidth;
  const slotBottom = input.slotTop + input.slotHeight;

  const clippedLeft = Math.max(minLeft, input.slotLeft);
  const clippedTop = Math.max(minTop, input.slotTop);
  const clippedRight = Math.min(maxRight, slotRight);
  const clippedBottom = Math.min(maxBottom, slotBottom);

  const width = Math.round(clippedRight - clippedLeft);
  const height = Math.round(clippedBottom - clippedTop);

  if (width < 32 || height < 32) {
    return { visible: false, x: 0, y: 0, width: 0, height: 0 };
  }

  return {
    visible: true,
    x: Math.round(clippedLeft),
    y: Math.round(clippedTop),
    width,
    height,
  };
}

export function formatBrowserTabTitle(title?: string | null, url?: string | null): string {
  const cleanTitle = (title || '').trim();
  if (cleanTitle && cleanTitle !== BROWSER_HOME_SENTINEL) {
    return cleanTitle.length > 48 ? `${cleanTitle.slice(0, 45)}...` : cleanTitle;
  }
  if (!url || isBrowserHomeUrl(url)) return 'Web Browser';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '') || 'Web Browser';
  } catch {
    return 'Web Browser';
  }
}

export function readBrowserBookmarks(): BrowserBookmark[] {
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BrowserBookmark =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.url === 'string' &&
        isSafeHttpUrl(item.url)
    );
  } catch {
    return [];
  }
}

export function writeBrowserBookmarks(bookmarks: BrowserBookmark[]): void {
  try {
    window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks.slice(0, 60)));
  } catch {
    // ignore storage quota errors
  }
}

export function toggleBrowserBookmarkList(
  existing: BrowserBookmark[],
  candidate: { url: string; title: string }
): { bookmarks: BrowserBookmark[]; added: boolean } {
  const safe = sanitizeExternalUrl(candidate.url);
  if (!safe) return { bookmarks: existing, added: false };
  const normalizedTarget = safe.replace(/\/+$/, '');
  const idx = existing.findIndex((b) => b.url.replace(/\/+$/, '') === normalizedTarget);
  if (idx >= 0) {
    return {
      bookmarks: existing.filter((_, i) => i !== idx),
      added: false,
    };
  }
  const nextItem: BrowserBookmark = {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: formatBrowserTabTitle(candidate.title, safe),
    url: safe,
    createdAt: Date.now(),
  };
  return {
    bookmarks: [nextItem, ...existing].slice(0, 60),
    added: true,
  };
}

export function readPreferredSearchEngine(): BrowserSearchEngineId {
  try {
    const saved = window.localStorage.getItem(ENGINE_STORAGE_KEY);
    if (BROWSER_SEARCH_ENGINES.some((e) => e.id === saved)) {
      return saved as BrowserSearchEngineId;
    }
  } catch {
    // ignore
  }
  return 'google';
}

export function writePreferredSearchEngine(engineId: BrowserSearchEngineId): void {
  try {
    window.localStorage.setItem(ENGINE_STORAGE_KEY, engineId);
  } catch {
    // ignore
  }
}
