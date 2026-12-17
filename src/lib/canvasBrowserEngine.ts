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
  groupId?: string;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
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
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host.startsWith('accounts.google.') ||
      host === 'accounts.youtube.com' ||
      host.endsWith('.accounts.google.com') ||
      ((host === 'www.youtube.com' || host === 'm.youtube.com' || host === 'youtube.com') &&
        path.startsWith('/signin'))
    );
  } catch {
    return false;
  }
}

export function isGoogleSignInBlockedState(
  url?: string | null,
  title?: string | null
): { isGoogleAuth: boolean; isBlocked: boolean } {
  const isGoogleAuth = isGoogleAuthUrl(url);
  const lowerTitle = (title || '').trim().toLowerCase();
  const isBlocked =
    isGoogleAuth &&
    (lowerTitle.includes("couldn't sign you in") ||
      lowerTitle.includes('could not sign you in') ||
      lowerTitle.includes('cannot sign you in') ||
      lowerTitle.includes('not be secure') ||
      lowerTitle.includes('sign-in blocked'));
  return { isGoogleAuth, isBlocked };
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

// ============================================================================
// Multi-Tab Inner Browser State & History (Isolated Per Canvas Browser Pane)
// ============================================================================

export interface InnerBrowserTab {
  id: string;
  title: string;
  url: string;
  historyEntries: string[];
  historyIndex: number;
  desktopMode: boolean;
  zoom: number;
  createdAt: number;
  /** User Keep-Awake lock protecting this inner tab from warm-freeze deep sleep */
  locked?: boolean;
  /** Pinned compact tab anchored to the left of the tab strip & protected from bulk close */
  pinned?: boolean;
}

export interface ClosedBrowserTabRecord {
  id: string;
  title: string;
  url: string;
  desktopMode: boolean;
  zoom: number;
  closedAt: number;
}

export interface OmniboxSuggestionItem {
  id: string;
  kind: 'open-tab' | 'bookmark' | 'history' | 'quick-site';
  title: string;
  url: string;
  subtitle: string;
  innerTabId?: string;
}

export interface InnerBrowserPaneState {
  tabs: InnerBrowserTab[];
  activeTabId: string;
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

const HISTORY_STORAGE_KEY = 'beliver_canvas_browser_history_v1';
const PANE_TABS_STORAGE_PREFIX = 'beliver_canvas_browser_tabs_v1_';
const MAX_INNER_TABS = 12;
const MAX_HISTORY_ENTRIES = 120;

export function makeNativeBrowserTabPrefix(canvasTabId: string): string {
  return `${canvasTabId}::`;
}

export function makeNativeBrowserTabKey(canvasTabId: string, innerTabId: string): string {
  return `${canvasTabId}::${innerTabId}`;
}

export function createInnerBrowserTab(
  initialUrl?: string | null,
  initialTitle?: string | null,
  desktopMode = true
): InnerBrowserTab {
  const safeInitial =
    initialUrl && !isBrowserHomeUrl(initialUrl) && isSafeHttpUrl(initialUrl)
      ? sanitizeExternalUrl(initialUrl) || BROWSER_HOME_SENTINEL
      : BROWSER_HOME_SENTINEL;
  const id = `btab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    title:
      safeInitial === BROWSER_HOME_SENTINEL
        ? 'New Tab'
        : formatBrowserTabTitle(initialTitle, safeInitial),
    url: safeInitial,
    historyEntries: [safeInitial],
    historyIndex: 0,
    desktopMode,
    zoom: 1,
    createdAt: Date.now(),
  };
}

export function initInnerBrowserPaneState(
  initialUrl?: string | null,
  initialTitle?: string | null
): InnerBrowserPaneState {
  const firstTab = createInnerBrowserTab(initialUrl, initialTitle, true);
  return {
    tabs: [firstTab],
    activeTabId: firstTab.id,
  };
}

export function addInnerBrowserTab(
  state: InnerBrowserPaneState,
  initialUrl?: string | null,
  initialTitle?: string | null
): InnerBrowserPaneState {
  const newTab = createInnerBrowserTab(initialUrl, initialTitle, true);
  const trimmedTabs =
    state.tabs.length >= MAX_INNER_TABS ? state.tabs.slice(-(MAX_INNER_TABS - 1)) : state.tabs;
  return {
    tabs: [...trimmedTabs, newTab],
    activeTabId: newTab.id,
  };
}

export function selectInnerBrowserTab(
  state: InnerBrowserPaneState,
  innerTabId: string
): InnerBrowserPaneState {
  if (!state.tabs.some((t) => t.id === innerTabId)) return state;
  return {
    ...state,
    activeTabId: innerTabId,
  };
}

export function closeInnerBrowserTab(
  state: InnerBrowserPaneState,
  innerTabId: string
): { nextState: InnerBrowserPaneState; closedTabId: string | null } {
  const idx = state.tabs.findIndex((t) => t.id === innerTabId);
  if (idx < 0) {
    return { nextState: state, closedTabId: null };
  }
  if (state.tabs.length === 1) {
    const fresh = createInnerBrowserTab(BROWSER_HOME_SENTINEL, 'New Tab', true);
    return {
      nextState: {
        tabs: [fresh],
        activeTabId: fresh.id,
      },
      closedTabId: innerTabId,
    };
  }
  const remaining = state.tabs.filter((t) => t.id !== innerTabId);
  const nextActiveId =
    state.activeTabId === innerTabId
      ? remaining[Math.min(idx, remaining.length - 1)].id
      : state.activeTabId;
  return {
    nextState: {
      tabs: remaining,
      activeTabId: nextActiveId,
    },
    closedTabId: innerTabId,
  };
}

export function navigateInnerBrowserTab(
  state: InnerBrowserPaneState,
  innerTabId: string,
  targetUrl: string,
  title?: string | null
): InnerBrowserPaneState {
  const normalizedTarget = isBrowserHomeUrl(targetUrl)
    ? BROWSER_HOME_SENTINEL
    : sanitizeExternalUrl(targetUrl);
  if (!normalizedTarget) return state;

  return {
    ...state,
    tabs: state.tabs.map((tab) => {
      if (tab.id !== innerTabId) return tab;
      const sliced = tab.historyEntries.slice(0, tab.historyIndex + 1);
      const current = sliced[sliced.length - 1];
      const nextEntries =
        current === normalizedTarget ? sliced : [...sliced, normalizedTarget].slice(-50);
      return {
        ...tab,
        url: normalizedTarget,
        title:
          normalizedTarget === BROWSER_HOME_SENTINEL
            ? 'New Tab'
            : formatBrowserTabTitle(title, normalizedTarget),
        historyEntries: nextEntries,
        historyIndex: nextEntries.length - 1,
      };
    }),
  };
}

export function stepInnerBrowserTabHistory(
  state: InnerBrowserPaneState,
  innerTabId: string,
  direction: 'back' | 'forward'
): InnerBrowserPaneState {
  return {
    ...state,
    tabs: state.tabs.map((tab) => {
      if (tab.id !== innerTabId) return tab;
      const nextIndex =
        direction === 'back'
          ? Math.max(0, tab.historyIndex - 1)
          : Math.min(tab.historyEntries.length - 1, tab.historyIndex + 1);
      if (nextIndex === tab.historyIndex) return tab;
      const nextUrl = tab.historyEntries[nextIndex] || BROWSER_HOME_SENTINEL;
      return {
        ...tab,
        historyIndex: nextIndex,
        url: nextUrl,
        title: nextUrl === BROWSER_HOME_SENTINEL ? 'New Tab' : formatBrowserTabTitle('', nextUrl),
      };
    }),
  };
}

export function updateInnerBrowserTabMeta(
  state: InnerBrowserPaneState,
  innerTabId: string,
  patch: Partial<Pick<InnerBrowserTab, 'title' | 'url' | 'desktopMode' | 'zoom'>>
): InnerBrowserPaneState {
  return {
    ...state,
    tabs: state.tabs.map((tab) => {
      if (tab.id !== innerTabId) return tab;
      const nextUrl =
        patch.url !== undefined
          ? isBrowserHomeUrl(patch.url)
            ? BROWSER_HOME_SENTINEL
            : sanitizeExternalUrl(patch.url) || tab.url
          : tab.url;
      const nextZoom =
        patch.zoom !== undefined ? Math.max(0.5, Math.min(2.2, patch.zoom)) : tab.zoom;
      const nextTitle =
        patch.title !== undefined
          ? nextUrl === BROWSER_HOME_SENTINEL
            ? 'New Tab'
            : formatBrowserTabTitle(patch.title, nextUrl)
          : tab.title;
      return {
        ...tab,
        url: nextUrl,
        title: nextTitle,
        desktopMode: patch.desktopMode !== undefined ? patch.desktopMode : tab.desktopMode,
        zoom: nextZoom,
      };
    }),
  };
}

export function recordBrowserHistoryList(
  existing: BrowserHistoryEntry[],
  candidate: { url: string; title?: string }
): BrowserHistoryEntry[] {
  if (isBrowserHomeUrl(candidate.url)) return existing;
  const safe = sanitizeExternalUrl(candidate.url);
  if (!safe) return existing;
  const cleanTitle = formatBrowserTabTitle(candidate.title, safe);
  const now = Date.now();
  const normalizedTarget = safe.replace(/\/+$/, '');
  const deduped = existing.filter((item) => item.url.replace(/\/+$/, '') !== normalizedTarget);
  const nextEntry: BrowserHistoryEntry = {
    id: `bh-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    url: safe,
    visitedAt: now,
  };
  return [nextEntry, ...deduped].slice(0, MAX_HISTORY_ENTRIES);
}

export function removeBrowserHistoryEntry(
  existing: BrowserHistoryEntry[],
  entryId: string
): BrowserHistoryEntry[] {
  return existing.filter((item) => item.id !== entryId);
}

export function readBrowserHistory(): BrowserHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BrowserHistoryEntry =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.url === 'string' &&
        isSafeHttpUrl(item.url)
    );
  } catch {
    return [];
  }
}

export function writeBrowserHistory(entries: BrowserHistoryEntry[]): void {
  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES))
    );
  } catch {
    // ignore quota errors
  }
}

export function readBrowserPaneTabs(
  canvasTabId: string,
  fallbackUrl?: string | null,
  fallbackTitle?: string | null
): InnerBrowserPaneState {
  try {
    const raw = window.localStorage.getItem(`${PANE_TABS_STORAGE_PREFIX}${canvasTabId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as InnerBrowserPaneState;
      if (parsed && Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
        const sanitizedTabs: InnerBrowserTab[] = parsed.tabs
          .filter((t) => Boolean(t) && typeof t.id === 'string')
          .map((t) => {
            const safeUrl = isBrowserHomeUrl(t.url)
              ? BROWSER_HOME_SENTINEL
              : sanitizeExternalUrl(t.url) || BROWSER_HOME_SENTINEL;
            const entries =
              Array.isArray(t.historyEntries) && t.historyEntries.length > 0
                ? t.historyEntries.filter((u) => isBrowserHomeUrl(u) || isSafeHttpUrl(u))
                : [safeUrl];
            const safeEntries = entries.length > 0 ? entries : [safeUrl];
            const idx =
              typeof t.historyIndex === 'number'
                ? Math.max(0, Math.min(safeEntries.length - 1, t.historyIndex))
                : safeEntries.length - 1;
            return {
              id: t.id,
              title:
                safeUrl === BROWSER_HOME_SENTINEL
                  ? 'New Tab'
                  : formatBrowserTabTitle(t.title, safeUrl),
              url: safeUrl,
              historyEntries: safeEntries,
              historyIndex: idx,
              desktopMode: typeof t.desktopMode === 'boolean' ? t.desktopMode : true,
              zoom: typeof t.zoom === 'number' ? Math.max(0.5, Math.min(2.2, t.zoom)) : 1,
              createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
              locked: Boolean(t.locked),
              pinned: Boolean(t.pinned),
            };
          });
        if (sanitizedTabs.length > 0) {
          const activeId = sanitizedTabs.some((t) => t.id === parsed.activeTabId)
            ? parsed.activeTabId
            : sanitizedTabs[0].id;
          return {
            tabs: sanitizedTabs,
            activeTabId: activeId,
          };
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return initInnerBrowserPaneState(fallbackUrl, fallbackTitle);
}

export function writeBrowserPaneTabs(canvasTabId: string, state: InnerBrowserPaneState): void {
  try {
    window.localStorage.setItem(`${PANE_TABS_STORAGE_PREFIX}${canvasTabId}`, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function clearBrowserPaneTabs(canvasTabId: string): void {
  try {
    window.localStorage.removeItem(`${PANE_TABS_STORAGE_PREFIX}${canvasTabId}`);
  } catch {
    // ignore
  }
}

// ============================================================================
// Ad Blocker Preference, Offline Articles, Downloads Vault & Saved Tab Groups
// ============================================================================

export interface OfflineWebArticle {
  id: string;
  title: string;
  url: string;
  excerpt: string;
  paragraphs: string[];
  savedAt: number;
  wordCount: number;
}

export interface BrowserDownloadRecord {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  sizeBytes?: number;
  savedToLibrary?: boolean;
  libraryResourceId?: string;
  deviceSavedTarget?: 'gallery' | 'files';
  deviceSavedAt?: number;
  downloadedAt: number;
}

export interface BrowserTabGroup {
  id: string;
  name: string;
  tabs: Array<{ title: string; url: string; desktopMode?: boolean }>;
  createdAt: number;
}

const ADBLOCK_STORAGE_KEY = 'beliver_canvas_browser_adblock_v1';
const OFFLINE_ARTICLES_STORAGE_KEY = 'beliver_canvas_browser_offline_articles_v1';
const DOWNLOADS_VAULT_STORAGE_KEY = 'beliver_canvas_browser_downloads_v1';
const TAB_GROUPS_STORAGE_KEY = 'beliver_canvas_browser_tab_groups_v1';

export function readAdBlockEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(ADBLOCK_STORAGE_KEY);
    if (raw === null) return true; // Optional, defaults ON
    return raw === 'true';
  } catch {
    return true;
  }
}

export function writeAdBlockEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ADBLOCK_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function saveOfflineArticleList(
  existing: OfflineWebArticle[],
  candidate: { title: string; url: string; paragraphs: string[] }
): OfflineWebArticle[] {
  const safeUrl = sanitizeExternalUrl(candidate.url);
  if (!safeUrl) return existing;
  const cleanParagraphs = candidate.paragraphs
    .map((p) => (p || '').replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0)
    .slice(0, 120);
  if (cleanParagraphs.length === 0) return existing;
  const cleanTitle = formatBrowserTabTitle(candidate.title, safeUrl);
  const fullText = cleanParagraphs.join(' ');
  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  const excerpt = cleanParagraphs[0].slice(0, 180);
  const normalizedTarget = safeUrl.replace(/\/+$/, '');
  const deduped = existing.filter((a) => a.url.replace(/\/+$/, '') !== normalizedTarget);
  const item: OfflineWebArticle = {
    id: `off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    url: safeUrl,
    excerpt,
    paragraphs: cleanParagraphs,
    savedAt: Date.now(),
    wordCount,
  };
  return [item, ...deduped].slice(0, 40);
}

export function deleteOfflineArticleList(
  existing: OfflineWebArticle[],
  articleId: string
): OfflineWebArticle[] {
  return existing.filter((a) => a.id !== articleId);
}

export function readOfflineArticles(): OfflineWebArticle[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_ARTICLES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a): a is OfflineWebArticle =>
        Boolean(a) &&
        typeof a.id === 'string' &&
        typeof a.url === 'string' &&
        Array.isArray(a.paragraphs) &&
        isSafeHttpUrl(a.url)
    );
  } catch {
    return [];
  }
}

export function writeOfflineArticles(articles: OfflineWebArticle[]): void {
  try {
    window.localStorage.setItem(OFFLINE_ARTICLES_STORAGE_KEY, JSON.stringify(articles.slice(0, 40)));
  } catch {
    // ignore quota errors
  }
}

export function recordBrowserDownloadList(
  existing: BrowserDownloadRecord[],
  incoming: { filename?: string; url: string; mimeType?: string; sizeBytes?: number }
): BrowserDownloadRecord[] {
  const safeUrl = sanitizeExternalUrl(incoming.url);
  if (!safeUrl) return existing;
  const fallbackName = (() => {
    try {
      const seg = new URL(safeUrl).pathname.split('/').filter(Boolean).pop();
      return seg || 'download-file';
    } catch {
      return 'download-file';
    }
  })();
  const filename = (incoming.filename || fallbackName).trim().slice(0, 120) || 'download-file';
  const rec: BrowserDownloadRecord = {
    id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    filename,
    url: safeUrl,
    mimeType: (incoming.mimeType || 'application/octet-stream').trim(),
    sizeBytes:
      typeof incoming.sizeBytes === 'number' && incoming.sizeBytes > 0
        ? incoming.sizeBytes
        : undefined,
    downloadedAt: Date.now(),
  };
  const deduped = existing.filter((item) => item.url !== safeUrl);
  return [rec, ...deduped].slice(0, 80);
}

export function removeBrowserDownloadList(
  existing: BrowserDownloadRecord[],
  downloadId: string
): BrowserDownloadRecord[] {
  return existing.filter((item) => item.id !== downloadId);
}

export function readBrowserDownloads(): BrowserDownloadRecord[] {
  try {
    const raw = window.localStorage.getItem(DOWNLOADS_VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (d): d is BrowserDownloadRecord =>
        Boolean(d) &&
        typeof d.id === 'string' &&
        typeof d.url === 'string' &&
        isSafeHttpUrl(d.url)
    );
  } catch {
    return [];
  }
}

export function writeBrowserDownloads(records: BrowserDownloadRecord[]): void {
  try {
    window.localStorage.setItem(DOWNLOADS_VAULT_STORAGE_KEY, JSON.stringify(records.slice(0, 80)));
  } catch {
    // ignore
  }
}

export function saveBrowserTabGroupList(
  existing: BrowserTabGroup[],
  name: string,
  tabs: InnerBrowserTab[]
): BrowserTabGroup[] {
  const cleanName = (name || '').trim().slice(0, 60) || `Study Session ${existing.length + 1}`;
  const validTabs = tabs
    .filter((t) => !isBrowserHomeUrl(t.url) && isSafeHttpUrl(t.url))
    .map((t) => ({
      title: formatBrowserTabTitle(t.title, t.url),
      url: t.url,
      desktopMode: t.desktopMode,
    }));
  if (validTabs.length === 0) return existing;
  const group: BrowserTabGroup = {
    id: `tgrp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    tabs: validTabs.slice(0, MAX_INNER_TABS),
    createdAt: Date.now(),
  };
  return [group, ...existing].slice(0, 30);
}

export function deleteBrowserTabGroupList(
  existing: BrowserTabGroup[],
  groupId: string
): BrowserTabGroup[] {
  return existing.filter((g) => g.id !== groupId);
}

export function restoreTabGroupToPaneState(group: BrowserTabGroup): InnerBrowserPaneState {
  const restored = group.tabs
    .filter((t) => isSafeHttpUrl(t.url))
    .slice(0, MAX_INNER_TABS)
    .map((t) => createInnerBrowserTab(t.url, t.title, t.desktopMode !== false));
  if (restored.length === 0) {
    return initInnerBrowserPaneState(BROWSER_HOME_SENTINEL, 'New Tab');
  }
  return {
    tabs: restored,
    activeTabId: restored[0].id,
  };
}

export function readBrowserTabGroups(): BrowserTabGroup[] {
  try {
    const raw = window.localStorage.getItem(TAB_GROUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is BrowserTabGroup =>
        Boolean(g) &&
        typeof g.id === 'string' &&
        typeof g.name === 'string' &&
        Array.isArray(g.tabs)
    );
  } catch {
    return [];
  }
}

export function writeBrowserTabGroups(groups: BrowserTabGroup[]): void {
  try {
    window.localStorage.setItem(TAB_GROUPS_STORAGE_KEY, JSON.stringify(groups.slice(0, 30)));
  } catch {
    // ignore
  }
}

// ============================================================================
// Multi-Window Browser Continuity, Tab Transfer & Favicon Helpers
// ============================================================================

export interface BrowserWindowTargetSummary {
  id: string;
  title: string;
  windowNumber: number;
  url?: string;
}

/**
 * Stable native Android WebView key tied directly to the inner tab ID.
 * Because the key does not include the outer Canvas window ID, moving a tab
 * between Browser Window A and Browser Window B transfers the LIVE WebView
 * with zero reload, zero lost scroll position, and zero lost login/form state.
 */
export function getStableNativeBrowserKey(innerTabId: string): string {
  return innerTabId;
}

const FAVICON_FALLBACK_ONLY_HOSTS = new Set(['nptel.ac.in', 'www.nptel.ac.in', 'localhost', '127.0.0.1']);

export function getFaviconUrlForSite(rawUrl?: string | null): string | null {
  if (!rawUrl || isBrowserHomeUrl(rawUrl) || !isSafeHttpUrl(rawUrl)) return null;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (!host || FAVICON_FALLBACK_ONLY_HOSTS.has(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      return null;
    }
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
  } catch {
    return null;
  }
}

export function isGoogleDriveUrl(rawUrl?: string): boolean {
  if (!rawUrl || isBrowserHomeUrl(rawUrl)) return false;
  const trimmed = rawUrl.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host === 'drive.google.com' || host === 'docs.google.com' || host.endsWith('.drive.google.com');
  } catch {
    return false;
  }
}

export function isDedicatedBrowserCanvasTab(tab: { kind: string; entityId?: string; url?: string }): boolean {
  if (tab.kind !== 'web') return false;
  if (tab.entityId && tab.entityId.startsWith('browser-')) return true;
  if (tab.entityId && tab.entityId.startsWith('drive-')) return false;
  const raw = (tab.url || '').trim().toLowerCase();
  if (!raw || raw === BROWSER_HOME_SENTINEL) return true;
  // Keep dedicated Google Drive viewer tabs distinct from BELIVER Web Browser windows
  if (isGoogleDriveUrl(raw)) {
    return false;
  }
  return true;
}

export function resolveOtherBrowserWindows(
  allCanvasTabs: Array<{ id: string; kind: string; entityId?: string; title: string; url?: string }>,
  currentCanvasTabId: string
): BrowserWindowTargetSummary[] {
  const browserWindows = allCanvasTabs.filter((t) => isDedicatedBrowserCanvasTab(t));
  const out: BrowserWindowTargetSummary[] = [];
  browserWindows.forEach((win, idx) => {
    if (win.id === currentCanvasTabId) return;
    out.push({
      id: win.id,
      title: formatBrowserTabTitle(win.title, win.url),
      windowNumber: idx + 1,
      url: win.url,
    });
  });
  return out;
}

export function duplicateInnerBrowserTab(
  state: InnerBrowserPaneState,
  innerTabId: string
): InnerBrowserPaneState {
  const idx = state.tabs.findIndex((t) => t.id === innerTabId);
  if (idx < 0) return state;
  const src = state.tabs[idx];
  const copy = createInnerBrowserTab(src.url, src.title, src.desktopMode);
  copy.zoom = src.zoom;
  const nextTabs = [...state.tabs];
  nextTabs.splice(idx + 1, 0, copy);
  const trimmed =
    nextTabs.length > MAX_INNER_TABS ? nextTabs.slice(-MAX_INNER_TABS) : nextTabs;
  return {
    tabs: trimmed,
    activeTabId: copy.id,
  };
}

export function closeOtherInnerBrowserTabs(
  state: InnerBrowserPaneState,
  keepInnerTabId: string
): { nextState: InnerBrowserPaneState; closedTabIds: string[]; closedTabs: InnerBrowserTab[] } {
  const keep = state.tabs.find((t) => t.id === keepInnerTabId);
  if (!keep) return { nextState: state, closedTabIds: [], closedTabs: [] };
  const remaining = state.tabs.filter((t) => t.id === keepInnerTabId || Boolean(t.pinned));
  const closedTabs = state.tabs.filter((t) => t.id !== keepInnerTabId && !t.pinned);
  const closedTabIds = closedTabs.map((t) => t.id);
  return {
    nextState: {
      tabs: remaining.length > 0 ? remaining : [keep],
      activeTabId: keep.id,
    },
    closedTabIds,
    closedTabs,
  };
}

export function closeInnerBrowserTabsToRight(
  state: InnerBrowserPaneState,
  pivotInnerTabId: string
): { nextState: InnerBrowserPaneState; closedTabIds: string[]; closedTabs: InnerBrowserTab[] } {
  const idx = state.tabs.findIndex((t) => t.id === pivotInnerTabId);
  if (idx < 0 || idx === state.tabs.length - 1) {
    return { nextState: state, closedTabIds: [], closedTabs: [] };
  }
  const closedTabs: InnerBrowserTab[] = [];
  const remaining: InnerBrowserTab[] = [];
  state.tabs.forEach((t, i) => {
    if (i > idx && !t.pinned) {
      closedTabs.push(t);
    } else {
      remaining.push(t);
    }
  });
  const closedIdSet = new Set(closedTabs.map((t) => t.id));
  const nextActiveId = closedIdSet.has(state.activeTabId) ? pivotInnerTabId : state.activeTabId;
  return {
    nextState: {
      tabs: remaining,
      activeTabId: nextActiveId,
    },
    closedTabIds: closedTabs.map((t) => t.id),
    closedTabs,
  };
}

export function togglePinInnerBrowserTab(
  state: InnerBrowserPaneState,
  innerTabId: string
): InnerBrowserPaneState {
  if (!state.tabs.some((t) => t.id === innerTabId)) return state;
  const toggled = state.tabs.map((t) =>
    t.id === innerTabId ? { ...t, pinned: !t.pinned } : t
  );
  const pinned = toggled.filter((t) => t.pinned);
  const unpinned = toggled.filter((t) => !t.pinned);
  return {
    ...state,
    tabs: [...pinned, ...unpinned],
  };
}

export function pushRecentlyClosedBrowserTabs(
  existing: ClosedBrowserTabRecord[],
  closedTabs: InnerBrowserTab[],
  maxItems = 15
): ClosedBrowserTabRecord[] {
  const now = Date.now();
  const additions: ClosedBrowserTabRecord[] = closedTabs
    .filter((t) => !isBrowserHomeUrl(t.url) && isSafeHttpUrl(t.url))
    .map((t, idx) => ({
      id: `closed-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: formatBrowserTabTitle(t.title, t.url),
      url: t.url,
      desktopMode: t.desktopMode,
      zoom: t.zoom,
      closedAt: now + idx,
    }));
  if (additions.length === 0) return existing;
  return [...additions.reverse(), ...existing].slice(0, maxItems);
}

export function popRecentlyClosedBrowserTab(
  existing: ClosedBrowserTabRecord[]
): { restored: ClosedBrowserTabRecord | null; remaining: ClosedBrowserTabRecord[] } {
  if (existing.length === 0) return { restored: null, remaining: existing };
  const [restored, ...remaining] = existing;
  return { restored, remaining };
}

export function buildOmniboxSuggestions(
  rawQuery: string,
  sources: {
    bookmarks: BrowserBookmark[];
    history: BrowserHistoryEntry[];
    openTabs: InnerBrowserTab[];
    activeInnerTabId?: string;
    quickSites?: BrowserQuickSite[];
    limit?: number;
  }
): OmniboxSuggestionItem[] {
  const q = (rawQuery || '').trim().toLowerCase();
  const limit = sources.limit ?? 7;
  if (!q || q.length < 1) return [];

  const seenUrls = new Set<string>();
  const scored: Array<{ score: number; item: OmniboxSuggestionItem }> = [];

  const scoreMatch = (title: string, url: string, baseBoost: number): number => {
    const t = title.toLowerCase();
    const u = url.toLowerCase();
    const cleanHost = u.replace(/^https?:\/\/(www\.)?/, '');
    if (cleanHost.startsWith(q)) return baseBoost + 90;
    if (t.startsWith(q)) return baseBoost + 75;
    if (cleanHost.includes(q)) return baseBoost + 50;
    if (t.includes(q)) return baseBoost + 40;
    if (u.includes(q)) return baseBoost + 25;
    return -1;
  };

  for (const tab of sources.openTabs) {
    if (tab.id === sources.activeInnerTabId || isBrowserHomeUrl(tab.url)) continue;
    const score = scoreMatch(tab.title || '', tab.url, 40);
    if (score >= 0) {
      const key = `tab:${tab.id}`;
      seenUrls.add(tab.url.replace(/\/+$/, '').toLowerCase());
      scored.push({
        score,
        item: {
          id: key,
          kind: 'open-tab',
          title: formatBrowserTabTitle(tab.title, tab.url),
          url: tab.url,
          subtitle: 'Switch to open tab',
          innerTabId: tab.id,
        },
      });
    }
  }

  for (const bm of sources.bookmarks) {
    const norm = bm.url.replace(/\/+$/, '').toLowerCase();
    if (seenUrls.has(norm)) continue;
    const score = scoreMatch(bm.title || '', bm.url, 30);
    if (score >= 0) {
      seenUrls.add(norm);
      scored.push({
        score,
        item: {
          id: `bm:${bm.id}`,
          kind: 'bookmark',
          title: bm.title || formatBrowserTabTitle('', bm.url),
          url: bm.url,
          subtitle: bm.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60),
        },
      });
    }
  }

  for (const h of sources.history) {
    const norm = h.url.replace(/\/+$/, '').toLowerCase();
    if (seenUrls.has(norm)) continue;
    const score = scoreMatch(h.title || '', h.url, 15);
    if (score >= 0) {
      seenUrls.add(norm);
      scored.push({
        score,
        item: {
          id: `hist:${h.id}`,
          kind: 'history',
          title: h.title || formatBrowserTabTitle('', h.url),
          url: h.url,
          subtitle: h.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60),
        },
      });
    }
  }

  for (const qs of sources.quickSites || BROWSER_QUICK_SITES) {
    const norm = qs.url.replace(/\/+$/, '').toLowerCase();
    if (seenUrls.has(norm)) continue;
    const score = scoreMatch(qs.title || '', qs.url, 10);
    if (score >= 0) {
      seenUrls.add(norm);
      scored.push({
        score,
        item: {
          id: `qs:${qs.id}`,
          kind: 'quick-site',
          title: qs.title,
          url: qs.url,
          subtitle: qs.url.replace(/^https?:\/\/(www\.)?/, ''),
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}

export function extractInnerBrowserTab(
  state: InnerBrowserPaneState,
  innerTabId: string
): {
  movedTab: InnerBrowserTab | null;
  nextSourceState: InnerBrowserPaneState;
  wasLastTab: boolean;
} {
  const idx = state.tabs.findIndex((t) => t.id === innerTabId);
  if (idx < 0) {
    return { movedTab: null, nextSourceState: state, wasLastTab: false };
  }
  const movedTab = state.tabs[idx];
  if (state.tabs.length === 1) {
    const fresh = createInnerBrowserTab(BROWSER_HOME_SENTINEL, 'New Tab', true);
    return {
      movedTab,
      nextSourceState: {
        tabs: [fresh],
        activeTabId: fresh.id,
      },
      wasLastTab: true,
    };
  }
  const remaining = state.tabs.filter((t) => t.id !== innerTabId);
  const nextActiveId =
    state.activeTabId === innerTabId
      ? remaining[Math.min(idx, remaining.length - 1)].id
      : state.activeTabId;
  return {
    movedTab,
    nextSourceState: {
      tabs: remaining,
      activeTabId: nextActiveId,
    },
    wasLastTab: false,
  };
}

export function receiveInnerBrowserTab(
  state: InnerBrowserPaneState,
  incomingTab: InnerBrowserTab
): InnerBrowserPaneState {
  // Prevent duplicate IDs if somehow already present
  const withoutDup = state.tabs.filter((t) => t.id !== incomingTab.id);
  // If target window currently has only 1 blank Start Page tab, replace it cleanly
  if (withoutDup.length === 1 && isBrowserHomeUrl(withoutDup[0].url)) {
    return {
      tabs: [incomingTab],
      activeTabId: incomingTab.id,
    };
  }
  const trimmed =
    withoutDup.length >= MAX_INNER_TABS
      ? withoutDup.slice(-(MAX_INNER_TABS - 1))
      : withoutDup;
  return {
    tabs: [...trimmed, incomingTab],
    activeTabId: incomingTab.id,
  };
}

// ============================================================================
// Customizable Quick Study & Web Shortcuts (Persisted & Synced Across Windows)
// ============================================================================

const SHORTCUTS_STORAGE_KEY = 'beliver_canvas_browser_shortcuts_v1';
export const BROWSER_SHORTCUTS_CHANGED_EVENT = 'beliver:browser-shortcuts-changed';
export const MAX_BROWSER_SHORTCUTS = 24;

export const SHORTCUT_ACCENT_PALETTE = [
  '#2563eb',
  '#0284c7',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#0d9488',
  '#475569',
  '#db2777',
  '#1e293b',
] as const;

export function normalizeShortcutUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    const safe = sanitizeExternalUrl(trimmed);
    return safe && isSafeHttpUrl(safe) ? safe : null;
  }
  const hasSpaces = /\s/.test(trimmed);
  const looksLikeDomain =
    !hasSpaces &&
    (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:].*)?$/i.test(trimmed) ||
      /^localhost(:\d+)?([/?#].*)?$/i.test(trimmed));
  if (!looksLikeDomain) return null;
  const candidate = /^localhost/i.test(trimmed) ? `http://${trimmed}` : `https://${trimmed}`;
  const safe = sanitizeExternalUrl(candidate);
  return safe && isSafeHttpUrl(safe) ? safe : null;
}

export function deriveShortcutBadge(title: string, url: string): string {
  const cleaned = (title || '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return (host.slice(0, 2) || 'W').toUpperCase();
  } catch {
    return 'W';
  }
}

export function pickShortcutAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return SHORTCUT_ACCENT_PALETTE[hash % SHORTCUT_ACCENT_PALETTE.length];
}

export function getDefaultBrowserShortcuts(): BrowserQuickSite[] {
  return BROWSER_QUICK_SITES.map((s) => ({ ...s }));
}

export function readBrowserShortcuts(): BrowserQuickSite[] {
  try {
    const raw = window.localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (raw === null) return getDefaultBrowserShortcuts();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return getDefaultBrowserShortcuts();
    return parsed
      .filter((item): item is BrowserQuickSite => {
        if (!item || typeof item !== 'object') return false;
        const candidate = item as Partial<BrowserQuickSite>;
        return (
          typeof candidate.id === 'string' &&
          typeof candidate.title === 'string' &&
          typeof candidate.url === 'string' &&
          isSafeHttpUrl(candidate.url)
        );
      })
      .slice(0, MAX_BROWSER_SHORTCUTS)
      .map((item) => ({
        id: item.id,
        title: item.title.trim().slice(0, 48) || formatBrowserTabTitle('', item.url),
        url: sanitizeExternalUrl(item.url) || item.url,
        category: item.category || 'study',
        accent:
          typeof item.accent === 'string' && /^#[0-9a-f]{3,8}$/i.test(item.accent)
            ? item.accent
            : pickShortcutAccent(item.title || item.url),
        badge:
          typeof item.badge === 'string' && item.badge.trim()
            ? item.badge.trim().slice(0, 2).toUpperCase()
            : deriveShortcutBadge(item.title, item.url),
      }));
  } catch {
    return getDefaultBrowserShortcuts();
  }
}

export function writeBrowserShortcuts(shortcuts: BrowserQuickSite[]): void {
  try {
    window.localStorage.setItem(
      SHORTCUTS_STORAGE_KEY,
      JSON.stringify(shortcuts.slice(0, MAX_BROWSER_SHORTCUTS))
    );
    window.dispatchEvent(new CustomEvent(BROWSER_SHORTCUTS_CHANGED_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function normalizeShortcutAccent(raw?: string, fallbackSeed = ''): string {
  const trimmed = (raw || '').trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return trimmed;
  // Gracefully map legacy Tailwind color classes from earlier builds back to clean hex accents
  if (trimmed.includes('sky')) return '#0284c7';
  if (trimmed.includes('emerald')) return '#059669';
  if (trimmed.includes('violet') || trimmed.includes('purple')) return '#7c3aed';
  if (trimmed.includes('amber') || trimmed.includes('orange')) return '#d97706';
  if (trimmed.includes('rose') || trimmed.includes('red')) return '#dc2626';
  if (trimmed.includes('teal') || trimmed.includes('cyan')) return '#0d9488';
  if (trimmed.includes('pink')) return '#db2777';
  if (trimmed.includes('indigo') || trimmed.includes('blue')) return '#2563eb';
  return pickShortcutAccent(fallbackSeed);
}

export function addCustomBrowserShortcut(
  existing: BrowserQuickSite[],
  input: { title?: string; url: string; accent?: string; badge?: string }
): { shortcuts: BrowserQuickSite[]; added: BrowserQuickSite | null } {
  const safeUrl = normalizeShortcutUrl(input.url);
  if (!safeUrl) return { shortcuts: existing, added: null };
  const resolvedTitle =
    (input.title || '').trim().slice(0, 48) || formatBrowserTabTitle('', safeUrl);
  const accent = normalizeShortcutAccent(input.accent, resolvedTitle + safeUrl);
  const customBadge = (input.badge || '').trim().slice(0, 2).toUpperCase();
  const added: BrowserQuickSite = {
    id: `qs-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: resolvedTitle,
    url: safeUrl,
    category: 'study',
    accent,
    badge: customBadge || deriveShortcutBadge(resolvedTitle, safeUrl),
  };
  return {
    shortcuts: [...existing, added].slice(0, MAX_BROWSER_SHORTCUTS),
    added,
  };
}

export function updateBrowserShortcut(
  existing: BrowserQuickSite[],
  id: string,
  patch: { title?: string; url?: string; accent?: string; badge?: string }
): { shortcuts: BrowserQuickSite[]; updated: boolean } {
  let updated = false;
  const next = existing.map((item) => {
    if (item.id !== id) return item;
    let nextUrl = item.url;
    if (patch.url !== undefined) {
      const normalized = normalizeShortcutUrl(patch.url);
      if (!normalized) return item;
      nextUrl = normalized;
    }
    const nextTitle =
      patch.title !== undefined
        ? patch.title.trim().slice(0, 48) || formatBrowserTabTitle('', nextUrl)
        : item.title;
    const nextAccent =
      patch.accent !== undefined
        ? normalizeShortcutAccent(patch.accent, nextTitle + nextUrl)
        : normalizeShortcutAccent(item.accent, nextTitle + nextUrl);
    const customBadge =
      patch.badge !== undefined ? patch.badge.trim().slice(0, 2).toUpperCase() : undefined;
    updated = true;
    return {
      ...item,
      title: nextTitle,
      url: nextUrl,
      accent: nextAccent,
      badge:
        customBadge !== undefined
          ? customBadge || deriveShortcutBadge(nextTitle, nextUrl)
          : item.badge || deriveShortcutBadge(nextTitle, nextUrl),
    };
  });
  return { shortcuts: next, updated };
}

export function deleteBrowserShortcut(
  existing: BrowserQuickSite[],
  id: string
): BrowserQuickSite[] {
  return existing.filter((item) => item.id !== id);
}

export function reorderBrowserShortcut(
  existing: BrowserQuickSite[],
  id: string,
  direction: 'left' | 'right'
): BrowserQuickSite[] {
  const idx = existing.findIndex((item) => item.id === id);
  if (idx < 0) return existing;
  const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= existing.length) return existing;
  const copy = [...existing];
  const [moved] = copy.splice(idx, 1);
  copy.splice(targetIdx, 0, moved);
  return copy;
}

export function pinSiteToBrowserShortcuts(
  existing: BrowserQuickSite[],
  input: { title?: string; url: string }
): { shortcuts: BrowserQuickSite[]; status: 'added' | 'exists' | 'invalid' } {
  const safeUrl = normalizeShortcutUrl(input.url);
  if (!safeUrl) return { shortcuts: existing, status: 'invalid' };
  const normKey = safeUrl.replace(/\/+$/, '').toLowerCase();
  if (existing.some((s) => s.url.replace(/\/+$/, '').toLowerCase() === normKey)) {
    return { shortcuts: existing, status: 'exists' };
  }
  const { shortcuts, added } = addCustomBrowserShortcut(existing, {
    title: input.title,
    url: safeUrl,
  });
  if (!added) return { shortcuts: existing, status: 'invalid' };
  return { shortcuts, status: 'added' };
}

// ============================================================================
// Native Android WebView Geometric Occlusion Cutouts (Floating Windows / Dock)
// ============================================================================

export interface NativeWebViewRectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NativeWebViewOccluderCandidate {
  rect: NativeWebViewRectBox;
  zIndex: number;
  radius?: number;
}

export interface NativeWebViewOccluderRect extends NativeWebViewRectBox {
  radius: number;
}

/**
 * Computes clipped viewport-space cutout rectangles for higher-z HTML surfaces
 * (floating windows, bottom dock grab arrow / tray, side rails, drag HUDs) that
 * overlap a lower-z native Android WebView slot.
 */
export function computeNativeWebViewOccluders(
  slotRect: NativeWebViewRectBox,
  slotZIndex: number,
  candidates: NativeWebViewOccluderCandidate[]
): NativeWebViewOccluderRect[] {
  if (slotRect.width < 4 || slotRect.height < 4 || candidates.length === 0) return [];
  const sx1 = slotRect.x;
  const sy1 = slotRect.y;
  const sx2 = slotRect.x + slotRect.width;
  const sy2 = slotRect.y + slotRect.height;

  const result: NativeWebViewOccluderRect[] = [];
  for (const cand of candidates) {
    if (!cand || cand.zIndex <= slotZIndex) continue;
    const r = cand.rect;
    if (!r || r.width < 2 || r.height < 2) continue;
    const ix1 = Math.max(sx1, r.x);
    const iy1 = Math.max(sy1, r.y);
    const ix2 = Math.min(sx2, r.x + r.width);
    const iy2 = Math.min(sy2, r.y + r.height);
    if (ix2 - ix1 < 2 || iy2 - iy1 < 2) continue;

    result.push({
      x: Math.floor(ix1),
      y: Math.floor(iy1),
      width: Math.ceil(ix2 - ix1),
      height: Math.ceil(iy2 - iy1),
      radius: Math.max(0, Math.round(cand.radius ?? 0)),
    });
  }
  return result;
}

// ============================================================================
// Android / Samsung / OnePlus 4-Stage Internal Multi-Tab Browser Sleep Engine
// ============================================================================

export type InnerBrowserTabLifecycleTier =
  | 'active'
  | 'locked'
  | 'warm-frozen'
  | 'deep-sleep';

export interface EvaluateInnerBrowserLifecycleInput {
  tabs: InnerBrowserTab[];
  activeTabId: string;
  lastActiveAtMap?: Record<string, number>;
  hardwareTier?: 'compact' | 'standard' | 'performance' | 'flagship';
  pressureLevel?: 0 | 1 | 2 | 3;
  nowMs?: number;
  warmSleepAfterMs?: number;
  /** Default true: untouched restored non-active inner tabs boot dormant (0% CPU/RAM) */
  coldStartLazyBoot?: boolean;
}

export interface InnerBrowserLifecyclePlan {
  tierByInnerTabId: Record<string, InnerBrowserTabLifecycleTier>;
  /** Inner tab IDs whose native WebView should remain allocated (active + locked + warm-frozen) */
  keepLiveInnerTabIds: string[];
  /** Inner tab IDs protected from background memory trimming (active + user-locked) */
  protectedInnerTabIds: string[];
  /** Inner tab IDs that are in Deep Sleep (0% RAM / 0% CPU — URL & history preserved) */
  sleepingInnerTabIds: string[];
  maxWarmInnerTabs: number;
  warmSleepAfterMs: number;
  counts: {
    active: number;
    locked: number;
    warmFrozen: number;
    deepSleep: number;
  };
}

const INNER_WARM_CAP_BY_TIER: Record<'compact' | 'standard' | 'performance' | 'flagship', number> = {
  compact: 1,
  standard: 2,
  performance: 3,
  flagship: 4,
};

const INNER_GRACE_MS_BY_TIER: Record<'compact' | 'standard' | 'performance' | 'flagship', number> = {
  compact: 180_000, // 3 min
  standard: 240_000, // 4 min
  performance: 300_000, // 5 min
  flagship: 300_000, // 5 min
};

export function toggleInnerBrowserTabLock(
  state: InnerBrowserPaneState,
  innerTabId: string,
  forceLocked?: boolean
): InnerBrowserPaneState {
  let changed = false;
  const nextTabs = state.tabs.map((tab) => {
    if (tab.id !== innerTabId) return tab;
    const nextLocked = forceLocked !== undefined ? forceLocked : !tab.locked;
    if (Boolean(tab.locked) === nextLocked) return tab;
    changed = true;
    return { ...tab, locked: nextLocked };
  });
  return changed ? { ...state, tabs: nextTabs } : state;
}

export function evaluateInnerBrowserTabsLifecycle(
  input: EvaluateInnerBrowserLifecycleInput
): InnerBrowserLifecyclePlan {
  const {
    tabs,
    activeTabId,
    lastActiveAtMap = {},
    hardwareTier = 'standard',
    pressureLevel = 0,
    nowMs = Date.now(),
    coldStartLazyBoot = true,
  } = input;

  let maxWarmInnerTabs = INNER_WARM_CAP_BY_TIER[hardwareTier] ?? 2;
  let warmSleepAfterMs =
    typeof input.warmSleepAfterMs === 'number'
      ? input.warmSleepAfterMs
      : INNER_GRACE_MS_BY_TIER[hardwareTier] ?? 240_000;

  if (pressureLevel === 1) {
    maxWarmInnerTabs = Math.max(1, maxWarmInnerTabs - 1);
    warmSleepAfterMs = Math.max(60_000, Math.round(warmSleepAfterMs * 0.5));
  } else if (pressureLevel >= 2) {
    maxWarmInnerTabs = 0;
    warmSleepAfterMs = 0;
  }

  const tierByInnerTabId: Record<string, InnerBrowserTabLifecycleTier> = {};
  const warmCandidates: Array<{ id: string; lastActive: number }> = [];

  for (const tab of tabs) {
    if (tab.id === activeTabId) {
      tierByInnerTabId[tab.id] = 'active';
      continue;
    }

    // New Tab / Home pages have no native WebView or heavy iframe; never consume warm RAM slots
    if (isBrowserHomeUrl(tab.url)) {
      tierByInnerTabId[tab.id] = 'deep-sleep';
      continue;
    }

    const lastActive = lastActiveAtMap[tab.id] ?? 0;

    // Cold-Start Lazy Boot: untouched restored non-active inner tabs boot dormant at 0% battery/RAM
    if (coldStartLazyBoot && lastActive <= 0) {
      tierByInnerTabId[tab.id] = 'deep-sleep';
      continue;
    }

    // User-locked inner tabs stay protected unless under Level 3 Critical crash shield
    if (tab.locked && pressureLevel < 3) {
      tierByInnerTabId[tab.id] = 'locked';
      continue;
    }

    const inactiveMs = lastActive > 0 ? Math.max(0, nowMs - lastActive) : 0;
    if (warmSleepAfterMs === 0 || (lastActive > 0 && inactiveMs >= warmSleepAfterMs)) {
      tierByInnerTabId[tab.id] = 'deep-sleep';
      continue;
    }

    warmCandidates.push({ id: tab.id, lastActive });
  }

  // Keep most recently visited unlocked inner tabs warm-frozen up to the RAM-tier cap
  warmCandidates.sort((a, b) => b.lastActive - a.lastActive);
  warmCandidates.forEach((cand, idx) => {
    tierByInnerTabId[cand.id] = idx < maxWarmInnerTabs ? 'warm-frozen' : 'deep-sleep';
  });

  const keepLiveInnerTabIds: string[] = [];
  const protectedInnerTabIds: string[] = [];
  const sleepingInnerTabIds: string[] = [];
  const counts = { active: 0, locked: 0, warmFrozen: 0, deepSleep: 0 };

  for (const tab of tabs) {
    const tier = tierByInnerTabId[tab.id] || 'deep-sleep';
    if (tier === 'active') {
      counts.active += 1;
      if (!isBrowserHomeUrl(tab.url)) {
        keepLiveInnerTabIds.push(tab.id);
        protectedInnerTabIds.push(tab.id);
      }
    } else if (tier === 'locked') {
      counts.locked += 1;
      keepLiveInnerTabIds.push(tab.id);
      protectedInnerTabIds.push(tab.id);
    } else if (tier === 'warm-frozen') {
      counts.warmFrozen += 1;
      keepLiveInnerTabIds.push(tab.id);
    } else {
      counts.deepSleep += 1;
      sleepingInnerTabIds.push(tab.id);
    }
  }

  return {
    tierByInnerTabId,
    keepLiveInnerTabIds,
    protectedInnerTabIds,
    sleepingInnerTabIds,
    maxWarmInnerTabs,
    warmSleepAfterMs,
    counts,
  };
}

// Shared session activity registry for inner browser tabs across Canvas panes & PersistentWebDriveLayer
const innerBrowserActivityMap: Record<string, number> = {};
const innerBrowserActivityListeners = new Set<() => void>();

export function recordInnerBrowserTabActive(innerTabId: string, nowMs: number = Date.now()): void {
  if (!innerTabId) return;
  const prev = innerBrowserActivityMap[innerTabId] || 0;
  innerBrowserActivityMap[innerTabId] = nowMs;
  if (prev === 0 || nowMs - prev >= 1000) {
    innerBrowserActivityListeners.forEach((fn) => fn());
  }
}

export function getInnerBrowserActivitySnapshot(): Record<string, number> {
  return { ...innerBrowserActivityMap };
}

export function pruneInnerBrowserActivity(validInnerTabIds: Set<string>): void {
  let removed = false;
  for (const id of Object.keys(innerBrowserActivityMap)) {
    if (!validInnerTabIds.has(id)) {
      delete innerBrowserActivityMap[id];
      removed = true;
    }
  }
  if (removed) {
    innerBrowserActivityListeners.forEach((fn) => fn());
  }
}

export function subscribeInnerBrowserActivity(listener: () => void): () => void {
  innerBrowserActivityListeners.add(listener);
  return () => {
    innerBrowserActivityListeners.delete(listener);
  };
}

// ============================================================================
// Feature 1: Instant Tab Switcher & Command Search Engine
// ============================================================================

export type BrowserCommandItemKind =
  | 'open-tab'
  | 'closed-tab'
  | 'tab-group'
  | 'bookmark'
  | 'history';

export interface BrowserCommandItem {
  id: string;
  kind: BrowserCommandItemKind;
  title: string;
  subtitle: string;
  url?: string;
  tabId?: string;
  groupId?: string;
  closedIndex?: number;
  isActive?: boolean;
  isPinned?: boolean;
  isLocked?: boolean;
  isSleeping?: boolean;
  tabCount?: number;
}

export interface BuildBrowserCommandItemsInput {
  query: string;
  tabs: InnerBrowserTab[];
  activeTabId: string;
  sleepingTabIds?: Set<string>;
  recentlyClosedTabs?: Array<{ title: string; url: string; closedAt?: number }>;
  tabGroups?: BrowserTabGroup[];
  bookmarks?: BrowserBookmark[];
  history?: BrowserHistoryEntry[];
  limit?: number;
}

function scoreCommandMatch(query: string, title: string, subtitle: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = title.toLowerCase();
  const s = subtitle.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (s.startsWith(q)) return 65;
  if (t.includes(q)) return 50;
  if (s.includes(q)) return 35;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((tok) => t.includes(tok) || s.includes(tok))) {
    return 25;
  }
  return 0;
}

export function buildBrowserCommandItems(
  input: BuildBrowserCommandItemsInput
): BrowserCommandItem[] {
  const q = (input.query || '').trim();
  const limit = Math.max(6, input.limit ?? 24);
  const sleeping = input.sleepingTabIds ?? new Set<string>();
  const scored: Array<{ item: BrowserCommandItem; rank: number; order: number }> = [];
  let seq = 0;

  const seenUrls = new Set<string>();

  for (const tab of input.tabs) {
    const isHome = isBrowserHomeUrl(tab.url);
    const title = tab.title || (isHome ? 'Start Page' : formatBrowserTabTitle('', tab.url));
    const subtitle = isHome ? 'Start Page' : formatBrowserTabTitle('', tab.url);
    const match = scoreCommandMatch(q, title, `${subtitle} ${tab.url}`);
    if (match <= 0) continue;
    if (!isHome && tab.url) seenUrls.add(tab.url.replace(/\/+$/, '').toLowerCase());
    const baseBonus = tab.id === input.activeTabId ? 24 : tab.pinned ? 20 : 18;
    scored.push({
      item: {
        id: `cmd-open-${tab.id}`,
        kind: 'open-tab',
        title,
        subtitle,
        url: tab.url,
        tabId: tab.id,
        isActive: tab.id === input.activeTabId,
        isPinned: Boolean(tab.pinned),
        isLocked: Boolean(tab.locked),
        isSleeping: sleeping.has(tab.id),
      },
      rank: match + baseBonus,
      order: seq++,
    });
  }

  for (let i = 0; i < (input.recentlyClosedTabs || []).length; i++) {
    const closed = input.recentlyClosedTabs![i];
    if (!closed || isBrowserHomeUrl(closed.url)) continue;
    const title = closed.title || formatBrowserTabTitle('', closed.url);
    const subtitle = formatBrowserTabTitle('', closed.url);
    const match = scoreCommandMatch(q, title, `${subtitle} ${closed.url}`);
    if (match <= 0) continue;
    scored.push({
      item: {
        id: `cmd-closed-${i}-${closed.url}`,
        kind: 'closed-tab',
        title,
        subtitle,
        url: closed.url,
        closedIndex: i,
      },
      rank: match + 12,
      order: seq++,
    });
  }

  for (const grp of input.tabGroups || []) {
    const title = grp.name;
    const subtitle = `${grp.tabs.length} saved tab${grp.tabs.length === 1 ? '' : 's'}`;
    const tabHints = grp.tabs.map((t) => `${t.title} ${t.url}`).join(' ');
    const match = scoreCommandMatch(q, title, `${subtitle} ${tabHints}`);
    if (match <= 0) continue;
    scored.push({
      item: {
        id: `cmd-group-${grp.id}`,
        kind: 'tab-group',
        title,
        subtitle,
        groupId: grp.id,
        tabCount: grp.tabs.length,
      },
      rank: match + 10,
      order: seq++,
    });
  }

  for (const bm of input.bookmarks || []) {
    if (!bm.url || isBrowserHomeUrl(bm.url)) continue;
    const title = bm.title || formatBrowserTabTitle('', bm.url);
    const subtitle = formatBrowserTabTitle('', bm.url);
    const match = scoreCommandMatch(q, title, `${subtitle} ${bm.url}`);
    if (match <= 0) continue;
    const norm = bm.url.replace(/\/+$/, '').toLowerCase();
    seenUrls.add(norm);
    scored.push({
      item: {
        id: `cmd-bm-${bm.id}`,
        kind: 'bookmark',
        title,
        subtitle,
        url: bm.url,
      },
      rank: match + 6,
      order: seq++,
    });
  }

  if (q.length > 0) {
    for (const h of input.history || []) {
      if (!h.url || isBrowserHomeUrl(h.url)) continue;
      const norm = h.url.replace(/\/+$/, '').toLowerCase();
      if (seenUrls.has(norm)) continue;
      const title = h.title || formatBrowserTabTitle('', h.url);
      const subtitle = formatBrowserTabTitle('', h.url);
      const match = scoreCommandMatch(q, title, `${subtitle} ${h.url}`);
      if (match <= 0) continue;
      seenUrls.add(norm);
      scored.push({
        item: {
          id: `cmd-hist-${h.id}`,
          kind: 'history',
          title,
          subtitle,
          url: h.url,
        },
        rank: match + 2,
        order: seq++,
      });
    }
  }

  scored.sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : a.order - b.order));
  return scored.slice(0, limit).map((entry) => entry.item);
}

// ============================================================================
// Feature 2: Per-Site Research Clips & Study Notes Vault
// ============================================================================

export type BrowserClipTag = 'key-point' | 'definition' | 'formula' | 'question';

export interface BrowserResearchClip {
  id: string;
  url: string;
  urlKey: string;
  pageTitle: string;
  host: string;
  content: string;
  tag: BrowserClipTag;
  createdAt: number;
  updatedAt: number;
}

export const BROWSER_CLIPS_STORAGE_KEY = 'beliver_canvas_browser_clips_v1';
export const BROWSER_CLIPS_CHANGED_EVENT = 'beliver-browser-clips-changed';
const MAX_BROWSER_RESEARCH_CLIPS = 250;

export function normalizeClipUrlKey(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || isBrowserHomeUrl(trimmed) || !isSafeHttpUrl(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    const search = u.search || '';
    return `${u.protocol}//${host}${pathname}${search}`;
  } catch {
    return trimmed.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();
  }
}

export function readBrowserResearchClips(): BrowserResearchClip[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BROWSER_CLIPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is BrowserResearchClip =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.url === 'string' &&
          typeof item.content === 'string' &&
          isSafeHttpUrl(item.url)
      )
      .slice(0, MAX_BROWSER_RESEARCH_CLIPS);
  } catch {
    return [];
  }
}

export function writeBrowserResearchClips(clips: BrowserResearchClip[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BROWSER_CLIPS_STORAGE_KEY,
      JSON.stringify(clips.slice(0, MAX_BROWSER_RESEARCH_CLIPS))
    );
    window.dispatchEvent(new CustomEvent(BROWSER_CLIPS_CHANGED_EVENT));
  } catch {
    // ignore storage quota failures
  }
}

export function addBrowserResearchClip(
  existing: BrowserResearchClip[],
  input: {
    url: string;
    pageTitle?: string;
    content: string;
    tag?: BrowserClipTag;
  }
): { clips: BrowserResearchClip[]; added: BrowserResearchClip | null } {
  const urlKey = normalizeClipUrlKey(input.url);
  const content = (input.content || '').trim();
  if (!urlKey || !content) return { clips: existing, added: null };

  const now = Date.now();
  const host = formatBrowserTabTitle('', input.url);
  const tag: BrowserClipTag =
    input.tag && ['key-point', 'definition', 'formula', 'question'].includes(input.tag)
      ? input.tag
      : 'key-point';
  const added: BrowserResearchClip = {
    id: `bclip-${now}-${Math.random().toString(36).slice(2, 6)}`,
    url: input.url.trim(),
    urlKey,
    pageTitle: (input.pageTitle || '').trim() || host,
    host,
    content: content.slice(0, 2000),
    tag,
    createdAt: now,
    updatedAt: now,
  };
  return {
    clips: [added, ...existing].slice(0, MAX_BROWSER_RESEARCH_CLIPS),
    added,
  };
}

export function updateBrowserResearchClip(
  existing: BrowserResearchClip[],
  clipId: string,
  patch: { content?: string; tag?: BrowserClipTag }
): { clips: BrowserResearchClip[]; updated: boolean } {
  let updated = false;
  const next = existing.map((clip) => {
    if (clip.id !== clipId) return clip;
    const nextContent =
      patch.content !== undefined ? patch.content.trim().slice(0, 2000) : clip.content;
    if (!nextContent) return clip;
    const nextTag =
      patch.tag && ['key-point', 'definition', 'formula', 'question'].includes(patch.tag)
        ? patch.tag
        : clip.tag;
    updated = true;
    return {
      ...clip,
      content: nextContent,
      tag: nextTag,
      updatedAt: Date.now(),
    };
  });
  return { clips: next, updated };
}

export function deleteBrowserResearchClip(
  existing: BrowserResearchClip[],
  clipId: string
): BrowserResearchClip[] {
  return existing.filter((clip) => clip.id !== clipId);
}

export function getResearchClipsForUrl(
  clips: BrowserResearchClip[],
  url: string
): BrowserResearchClip[] {
  const key = normalizeClipUrlKey(url);
  if (!key) return [];
  return clips.filter((clip) => clip.urlKey === key);
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CLIP_TAG_LABELS: Record<BrowserClipTag, string> = {
  'key-point': 'Key Point',
  definition: 'Definition',
  formula: 'Formula',
  question: 'Question',
};

export function formatClipsForStudyNoteHtml(
  clips: BrowserResearchClip[],
  sourceTitle: string,
  sourceUrl: string
): string {
  if (clips.length === 0) return '';
  const safeTitle = escapeHtmlText(sourceTitle || formatBrowserTabTitle('', sourceUrl));
  const safeUrl = isSafeHttpUrl(sourceUrl) ? escapeHtmlText(sourceUrl) : '';
  const itemsHtml = clips
    .map((clip) => {
      const label = CLIP_TAG_LABELS[clip.tag] || 'Key Point';
      const body = escapeHtmlText(clip.content).replace(/\n/g, '<br/>');
      return `<li><strong>[${label}]</strong> ${body}</li>`;
    })
    .join('');
  const linkHtml = safeUrl
    ? `<p><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a></p>`
    : '';
  return `<blockquote><p><strong>Web Research Clips — ${safeTitle}</strong></p><ul>${itemsHtml}</ul>${linkHtml}</blockquote><p></p>`;
}

export function formatClipsForPlainText(
  clips: BrowserResearchClip[],
  sourceTitle: string,
  sourceUrl: string
): string {
  if (clips.length === 0) return '';
  const lines = [
    `Web Research Clips — ${sourceTitle || formatBrowserTabTitle('', sourceUrl)}`,
    `Source: ${sourceUrl}`,
    '',
    ...clips.map((c) => `- [${CLIP_TAG_LABELS[c.tag] || 'Key Point'}] ${c.content}`),
  ];
  return lines.join('\n');
}

// ============================================================================
// Feature 3: Per-Site Reading Comfort & Remembered Zoom Engine
// ============================================================================

export type BrowserReadingComfortMode = 'original' | 'warm' | 'night' | 'contrast';

export interface BrowserSiteAppearancePref {
  host: string;
  comfort: BrowserReadingComfortMode;
  zoomPct: number;
  updatedAt: number;
}

export const BROWSER_SITE_PREFS_STORAGE_KEY = 'beliver_canvas_browser_site_prefs_v1';
export const BROWSER_SITE_PREFS_CHANGED_EVENT = 'beliver-browser-site-prefs-changed';
const MAX_BROWSER_SITE_PREFS = 160;

export function normalizeSitePrefHost(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || isBrowserHomeUrl(trimmed) || !isSafeHttpUrl(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    return host || null;
  } catch {
    return null;
  }
}

export function clampBrowserZoomPct(zoomPct: number): number {
  if (!Number.isFinite(zoomPct)) return 100;
  return Math.min(200, Math.max(60, Math.round(zoomPct)));
}

export function readBrowserSitePrefs(): Record<string, BrowserSiteAppearancePref> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BROWSER_SITE_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, BrowserSiteAppearancePref> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Partial<BrowserSiteAppearancePref>;
      const comfort: BrowserReadingComfortMode =
        entry.comfort && ['original', 'warm', 'night', 'contrast'].includes(entry.comfort)
          ? entry.comfort
          : 'original';
      const zoomPct = clampBrowserZoomPct(entry.zoomPct ?? 100);
      if (comfort === 'original' && zoomPct === 100) continue;
      clean[key.toLowerCase()] = {
        host: key.toLowerCase(),
        comfort,
        zoomPct,
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
      };
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeBrowserSitePrefs(prefs: Record<string, BrowserSiteAppearancePref>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.values(prefs)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_BROWSER_SITE_PREFS);
    const trimmed: Record<string, BrowserSiteAppearancePref> = {};
    for (const entry of entries) {
      trimmed[entry.host] = entry;
    }
    window.localStorage.setItem(BROWSER_SITE_PREFS_STORAGE_KEY, JSON.stringify(trimmed));
    window.dispatchEvent(new CustomEvent(BROWSER_SITE_PREFS_CHANGED_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function getBrowserSitePref(
  prefs: Record<string, BrowserSiteAppearancePref>,
  rawUrl: string
): BrowserSiteAppearancePref | null {
  const host = normalizeSitePrefHost(rawUrl);
  if (!host) return null;
  return prefs[host] || null;
}

export function upsertBrowserSitePref(
  existing: Record<string, BrowserSiteAppearancePref>,
  rawUrl: string,
  patch: { comfort?: BrowserReadingComfortMode; zoomPct?: number }
): Record<string, BrowserSiteAppearancePref> {
  const host = normalizeSitePrefHost(rawUrl);
  if (!host) return existing;
  const prev = existing[host];
  const comfort =
    patch.comfort !== undefined ? patch.comfort : prev?.comfort ?? 'original';
  const zoomPct =
    patch.zoomPct !== undefined
      ? clampBrowserZoomPct(patch.zoomPct)
      : prev?.zoomPct ?? 100;

  if (comfort === 'original' && zoomPct === 100) {
    if (!prev) return existing;
    const copy = { ...existing };
    delete copy[host];
    return copy;
  }

  return {
    ...existing,
    [host]: {
      host,
      comfort,
      zoomPct,
      updatedAt: Date.now(),
    },
  };
}

export function resetBrowserSitePref(
  existing: Record<string, BrowserSiteAppearancePref>,
  rawUrl: string
): Record<string, BrowserSiteAppearancePref> {
  const host = normalizeSitePrefHost(rawUrl);
  if (!host || !existing[host]) return existing;
  const copy = { ...existing };
  delete copy[host];
  return copy;
}





