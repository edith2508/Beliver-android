import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  CloudOff,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  History,
  Home,
  Layers,
  Loader2,
  Monitor,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldOff,
  Smartphone,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BROWSER_SEARCH_ENGINES,
  type BrowserBookmark,
  type BrowserDownloadRecord,
  type BrowserHistoryEntry,
  type BrowserSearchEngineId,
  type BrowserTabGroup,
  type OfflineWebArticle,
} from '../../lib/canvasBrowserEngine';

export type BrowserDrawerPanel =
  | 'none'
  | 'menu'
  | 'bookmarks'
  | 'history'
  | 'reader'
  | 'offline'
  | 'downloads'
  | 'tabgroups';

export interface ActiveReaderArticle {
  title: string;
  url: string;
  paragraphs: string[];
  isSavedOffline?: boolean;
}

interface CanvasBrowserDrawersProps {
  tabId: string;
  drawerPanel: Exclude<BrowserDrawerPanel, 'none'>;
  onSelectPanel: (panel: BrowserDrawerPanel) => void;
  onClose: () => void;
  // Menu / Settings Controls
  isHomePage: boolean;
  effectiveUrl: string;
  desktopMode: boolean;
  onToggleDesktopMode: () => void;
  adBlockEnabled: boolean;
  blockedCount: number;
  onToggleAdBlock: () => void;
  zoomPercent: number;
  canZoomOut: boolean;
  canZoomIn: boolean;
  onAdjustZoom: (delta: number) => void;
  searchEngine: BrowserSearchEngineId;
  onChangeSearchEngine: (engine: BrowserSearchEngineId) => void;
  copiedUrl: boolean;
  onCopyUrl: () => void;
  onToggleFind: () => void;
  onGoHome: () => void;
  onOpenExternalCurrent: () => void;
  onClearCookiesAndData: () => void;
  // Bookmarks
  bookmarks: BrowserBookmark[];
  onNavigateUrl: (url: string) => void;
  onOpenNewTab: (url: string, title?: string) => void;
  onRemoveBookmark: (url: string) => void;
  // History
  historyItems: BrowserHistoryEntry[];
  onDeleteHistoryItem: (id: string) => void;
  onClearAllHistory: () => void;
  // Reader Mode
  readerLoading: boolean;
  readerArticle: ActiveReaderArticle | null;
  readerError: string | null;
  onRetryReader: () => void;
  onSaveArticleOffline: (article: ActiveReaderArticle) => void;
  onSaveArticleToNote: (article: ActiveReaderArticle) => void;
  onSendArticleToStudio: (article: ActiveReaderArticle) => void;
  // Offline Articles
  offlineArticles: OfflineWebArticle[];
  canSaveCurrentPageOffline: boolean;
  onTriggerSaveCurrentOffline: () => void;
  onOpenOfflineArticle: (article: OfflineWebArticle) => void;
  onDeleteOfflineArticle: (id: string) => void;
  // Downloads Vault
  downloads: BrowserDownloadRecord[];
  onOpenDownloadInCanvas: (record: BrowserDownloadRecord) => void;
  onOpenDownloadExternal: (url: string) => void;
  onRemoveDownload: (id: string) => void;
  onClearAllDownloads: () => void;
  onSaveManualDownloadLink: (url: string, filename: string) => void;
  // Saved Tab Groups
  tabGroups: BrowserTabGroup[];
  savableTabsCount: number;
  onSaveCurrentTabGroup: (name: string) => void;
  onRestoreTabGroup: (group: BrowserTabGroup) => void;
  onDeleteTabGroup: (id: string) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CanvasBrowserDrawers({
  tabId,
  drawerPanel,
  onSelectPanel,
  onClose,
  isHomePage,
  effectiveUrl,
  desktopMode,
  onToggleDesktopMode,
  adBlockEnabled,
  blockedCount,
  onToggleAdBlock,
  zoomPercent,
  canZoomOut,
  canZoomIn,
  onAdjustZoom,
  searchEngine,
  onChangeSearchEngine,
  copiedUrl,
  onCopyUrl,
  onToggleFind,
  onGoHome,
  onOpenExternalCurrent,
  onClearCookiesAndData,
  bookmarks,
  onNavigateUrl,
  onOpenNewTab,
  onRemoveBookmark,
  historyItems,
  onDeleteHistoryItem,
  onClearAllHistory,
  readerLoading,
  readerArticle,
  readerError,
  onRetryReader,
  onSaveArticleOffline,
  onSaveArticleToNote,
  onSendArticleToStudio,
  offlineArticles,
  canSaveCurrentPageOffline,
  onTriggerSaveCurrentOffline,
  onOpenOfflineArticle,
  onDeleteOfflineArticle,
  downloads,
  onOpenDownloadInCanvas,
  onOpenDownloadExternal,
  onRemoveDownload,
  onClearAllDownloads,
  onSaveManualDownloadLink,
  tabGroups,
  savableTabsCount,
  onSaveCurrentTabGroup,
  onRestoreTabGroup,
  onDeleteTabGroup,
}: CanvasBrowserDrawersProps) {
  const [readerFontSize, setReaderFontSize] = useState(16);
  const [readerTheme, setReaderTheme] = useState<'auto' | 'sepia' | 'dark'>('auto');
  const [offlineQuery, setOfflineQuery] = useState('');
  const [groupNameInput, setGroupNameInput] = useState('');
  const [manualDlUrl, setManualDlUrl] = useState('');

  const filteredOffline = useMemo(() => {
    const q = offlineQuery.trim().toLowerCase();
    if (!q) return offlineArticles;
    return offlineArticles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.url.toLowerCase().includes(q) ||
        a.excerpt.toLowerCase().includes(q)
    );
  }, [offlineArticles, offlineQuery]);

  // Dedicated Browser Menu & Settings Panel
  if (drawerPanel === 'menu') {
    return (
      <div
        data-testid={`browser-settings-menu-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-xl mx-auto space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
              Browser Menu &amp; Settings
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
            >
              Done
            </button>
          </div>

          {/* Quick Site Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onToggleDesktopMode}
              data-testid={`browser-desktop-toggle-${tabId}`}
              data-desktop={desktopMode ? 'true' : 'false'}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                desktopMode
                  ? 'border-[var(--theme-accent)]/50 bg-[var(--theme-accent)]/10 text-[var(--theme-text-primary)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {desktopMode ? (
                  <Monitor className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
                ) : (
                  <Smartphone className="w-4 h-4 text-[var(--theme-text-muted)] shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {desktopMode ? 'Desktop Site' : 'Mobile Site'}
                  </div>
                  <div className="text-[10px] text-[var(--theme-text-muted)]">Default ON</div>
                </div>
              </div>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                  desktopMode
                    ? 'bg-[var(--theme-accent)] text-white'
                    : 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)]'
                }`}
              >
                {desktopMode ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleAdBlock}
              data-testid={`browser-adblock-toggle-${tabId}`}
              data-enabled={adBlockEnabled ? 'true' : 'false'}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                adBlockEnabled
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-[var(--theme-text-primary)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {adBlockEnabled ? (
                  <Shield className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <ShieldOff className="w-4 h-4 text-[var(--theme-text-muted)] shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Ad Blocker</div>
                  <div className="text-[10px] text-[var(--theme-text-muted)] truncate">
                    {adBlockEnabled
                      ? blockedCount > 0
                        ? `${blockedCount} blocked`
                        : 'Optional · Active'
                      : 'Paused'}
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                  adBlockEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)]'
                }`}
              >
                {adBlockEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <div className="flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
              <span className="text-xs font-semibold text-[var(--theme-text-secondary)]">Zoom</span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onAdjustZoom(-0.1)}
                  disabled={isHomePage || !canZoomOut}
                  aria-label="Browser zoom out"
                  className="p-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] disabled:opacity-35 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono font-bold tabular-nums min-w-[38px] text-center">
                  {zoomPercent}%
                </span>
                <button
                  type="button"
                  onClick={() => onAdjustZoom(0.1)}
                  disabled={isHomePage || !canZoomIn}
                  aria-label="Browser zoom in"
                  className="p-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] disabled:opacity-35 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Browser Vaults & Page Tools */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Library &amp; Page Tools
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                data-testid={`browser-bookmarks-btn-${tabId}`}
                onClick={() => onSelectPanel('bookmarks')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
              >
                <Bookmark className="w-4 h-4 text-amber-500" />
                <div className="text-xs font-semibold">Bookmarks</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {bookmarks.length} saved
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-history-btn-${tabId}`}
                onClick={() => onSelectPanel('history')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
              >
                <History className="w-4 h-4 text-[var(--theme-accent)]" />
                <div className="text-xs font-semibold">History</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {historyItems.length} pages
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-offline-btn-${tabId}`}
                onClick={() => onSelectPanel('offline')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
              >
                <CloudOff className="w-4 h-4 text-emerald-500" />
                <div className="text-xs font-semibold">Offline Read</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {offlineArticles.length} articles
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-downloads-btn-${tabId}`}
                onClick={() => onSelectPanel('downloads')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
              >
                <Download className="w-4 h-4 text-sky-500" />
                <div className="text-xs font-semibold">Downloads</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {downloads.length} files
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-tabgroups-btn-${tabId}`}
                onClick={() => onSelectPanel('tabgroups')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
              >
                <Layers className="w-4 h-4 text-violet-500" />
                <div className="text-xs font-semibold">Tab Groups</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {tabGroups.length} sessions
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-find-btn-${tabId}`}
                disabled={isHomePage}
                onClick={onToggleFind}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] disabled:opacity-40 text-left cursor-pointer"
              >
                <Search className="w-4 h-4 text-[var(--theme-text-secondary)]" />
                <div className="text-xs font-semibold">Find in Page</div>
                <div className="text-[10px] text-[var(--theme-text-muted)]">Search text</div>
              </button>

              <button
                type="button"
                data-testid={`browser-copy-url-${tabId}`}
                disabled={isHomePage}
                onClick={onCopyUrl}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] disabled:opacity-40 text-left cursor-pointer"
              >
                {copiedUrl ? (
                  <Check className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Copy className="w-4 h-4 text-[var(--theme-text-secondary)]" />
                )}
                <div className="text-xs font-semibold">{copiedUrl ? 'Copied' : 'Copy Link'}</div>
                <div className="text-[10px] text-[var(--theme-text-muted)]">Clipboard</div>
              </button>

              <button
                type="button"
                onClick={onGoHome}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
              >
                <Home className="w-4 h-4 text-[var(--theme-accent)]" />
                <div className="text-xs font-semibold">Start Page</div>
                <div className="text-[10px] text-[var(--theme-text-muted)]">Speed Dial</div>
              </button>
            </div>
          </div>

          {/* Settings & Privacy Controls */}
          <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] p-3.5 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Settings &amp; Privacy
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold">Default Search Engine</div>
                <div className="text-[10.5px] text-[var(--theme-text-muted)]">
                  Used when typing search queries into the address bar
                </div>
              </div>
              <select
                aria-label="Default browser search engine"
                data-testid={`browser-settings-engine-${tabId}`}
                value={searchEngine}
                onChange={(e) => onChangeSearchEngine(e.target.value as BrowserSearchEngineId)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-semibold text-[var(--theme-text-primary)] cursor-pointer focus:outline-none focus:border-[var(--theme-accent)]"
              >
                {BROWSER_SEARCH_ENGINES.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-2.5 border-t border-[var(--theme-border)] flex flex-wrap items-center gap-2">
              {!isHomePage && effectiveUrl && (
                <button
                  type="button"
                  onClick={onOpenExternalCurrent}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in System Chrome
                </button>
              )}
              <button
                type="button"
                onClick={onClearAllHistory}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 hover:bg-rose-500/15 text-rose-500 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear History
              </button>
              <button
                type="button"
                data-testid={`browser-clear-cookies-btn-${tabId}`}
                onClick={onClearCookiesAndData}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/5 hover:bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-semibold cursor-pointer"
              >
                <ShieldOff className="w-3.5 h-3.5" />
                Clear Cookies &amp; Logins
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (drawerPanel === 'bookmarks') {
    return (
      <div
        data-testid={`browser-bookmarks-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectPanel('menu')}
                className="p-1 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
                title="Back to Browser Menu"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-amber-500" />
                Browser Bookmarks ({bookmarks.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
            >
              Done
            </button>
          </div>
          {bookmarks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)]">
              No bookmarks yet. Tap the star icon in the address bar on any page to save it here.
            </div>
          ) : (
            <div className="space-y-1.5">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)]"
                >
                  <button
                    type="button"
                    onClick={() => onNavigateUrl(bm.url)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold truncate">{bm.title}</div>
                    <div className="text-[10px] font-mono text-[var(--theme-text-muted)] truncate">
                      {bm.url}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNewTab(bm.url, bm.title)}
                    title="Open in new tab"
                    className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-surface)] hover:text-[var(--theme-accent)] cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveBookmark(bm.url)}
                    title="Delete bookmark"
                    className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (drawerPanel === 'history') {
    return (
      <div
        data-testid={`browser-history-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectPanel('menu')}
                className="p-1 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
                title="Back to Browser Menu"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
                Recent Browsing History ({historyItems.length})
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              {historyItems.length > 0 && (
                <button
                  type="button"
                  data-testid={`browser-history-clear-all-${tabId}`}
                  onClick={onClearAllHistory}
                  className="px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-500 text-xs font-medium hover:bg-rose-500/10 cursor-pointer"
                >
                  Clear All
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
          {historyItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)]">
              Pages you visit in BELIVER Browser stay private inside this app and can be deleted anytime.
            </div>
          ) : (
            <div className="space-y-1.5">
              {historyItems.map((item) => (
                <div
                  key={item.id}
                  data-testid={`browser-history-item-${item.id}`}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)]"
                >
                  <button
                    type="button"
                    onClick={() => onNavigateUrl(item.url)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold truncate">{item.title}</div>
                    <div className="text-[10px] font-mono text-[var(--theme-text-muted)] truncate">
                      {item.url}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNewTab(item.url, item.title)}
                    title="Open in new tab"
                    className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-surface)] hover:text-[var(--theme-accent)] cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete history entry ${item.title}`}
                    data-testid="browser-history-delete-item"
                    onClick={() => onDeleteHistoryItem(item.id)}
                    title="Delete from history"
                    className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (drawerPanel === 'reader') {
    const readerSurfaceClass =
      readerTheme === 'sepia'
        ? 'bg-[#f6efe2] text-[#2f261b]'
        : readerTheme === 'dark'
          ? 'bg-slate-950 text-slate-100'
          : 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)]';

    return (
      <div
        data-testid={`browser-reader-panel-${tabId}`}
        className={`flex-1 overflow-y-auto flex flex-col ${readerSurfaceClass}`}
      >
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/95 backdrop-blur text-[var(--theme-text-primary)]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--theme-accent)]" />
            <span className="text-xs font-bold">Distraction-Free Reader</span>
            <div className="inline-flex items-center rounded-lg border border-[var(--theme-border)] overflow-hidden text-[11px]">
              <button
                type="button"
                onClick={() => setReaderFontSize((s) => Math.max(13, s - 1))}
                className="px-2 py-0.5 hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                title="Decrease text size"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setReaderFontSize((s) => Math.min(24, s + 1))}
                className="px-2 py-0.5 border-l border-[var(--theme-border)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                title="Increase text size"
              >
                A+
              </button>
            </div>
            <div className="inline-flex items-center rounded-lg border border-[var(--theme-border)] overflow-hidden text-[10px] font-semibold">
              {(['auto', 'sepia', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setReaderTheme(t)}
                  className={`px-2 py-0.5 capitalize cursor-pointer ${
                    readerTheme === t
                      ? 'bg-[var(--theme-accent)] text-white'
                      : 'hover:bg-[var(--theme-bg-surface)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {readerArticle && (
              <>
                <button
                  type="button"
                  data-testid={`reader-save-offline-btn-${tabId}`}
                  onClick={() => onSaveArticleOffline(readerArticle)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <CloudOff className="w-3 h-3" />
                  Save Offline
                </button>
                <button
                  type="button"
                  data-testid={`reader-save-note-btn-${tabId}`}
                  onClick={() => onSaveArticleToNote(readerArticle)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                >
                  <FilePlus2 className="w-3 h-3" />
                  Save to Note
                </button>
                <button
                  type="button"
                  data-testid={`reader-send-studio-btn-${tabId}`}
                  onClick={() => onSendArticleToStudio(readerArticle)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-indigo-500 text-[11px] font-semibold hover:bg-indigo-500/20 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  Study Studio
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-surface)] cursor-pointer"
            >
              Exit Reader
            </button>
          </div>
        </div>

        <div className="flex-1 p-5 sm:p-8 max-w-2xl mx-auto w-full">
          {readerLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs opacity-75">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--theme-accent)]" />
              <span>Extracting clean study text...</span>
            </div>
          ) : readerError ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 text-center space-y-3">
              <div className="text-sm font-bold">Could not extract clean text from this page</div>
              <p className="text-xs opacity-75">{readerError}</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onRetryReader}
                  className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Retry Extraction
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-lg border border-[var(--theme-border)] text-xs font-semibold cursor-pointer"
                >
                  Back to Page
                </button>
              </div>
            </div>
          ) : readerArticle ? (
            <article className="space-y-4 leading-relaxed" style={{ fontSize: `${readerFontSize}px` }}>
              <header className="space-y-1.5 pb-3 border-b border-current/15">
                <h1 className="text-xl sm:text-2xl font-display font-extrabold leading-snug">
                  {readerArticle.title}
                </h1>
                <div className="text-[11px] font-mono opacity-65 truncate">{readerArticle.url}</div>
              </header>
              {readerArticle.paragraphs.map((para, idx) => (
                <p key={idx} className="leading-[1.75]">
                  {para}
                </p>
              ))}
            </article>
          ) : null}
        </div>
      </div>
    );
  }

  if (drawerPanel === 'offline') {
    return (
      <div
        data-testid={`browser-offline-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-xl mx-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectPanel('menu')}
                className="p-1 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
                title="Back to Browser Menu"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
                <CloudOff className="w-3.5 h-3.5 text-emerald-500" />
                Offline Web Articles ({offlineArticles.length})
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              {canSaveCurrentPageOffline && (
                <button
                  type="button"
                  data-testid={`browser-save-current-offline-${tabId}`}
                  onClick={onTriggerSaveCurrentOffline}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  + Save Current Page
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>

          {offlineArticles.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
              <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
              <input
                type="text"
                value={offlineQuery}
                onChange={(e) => setOfflineQuery(e.target.value)}
                placeholder="Search saved offline articles..."
                className="flex-1 bg-transparent text-xs focus:outline-none"
              />
            </div>
          )}

          {filteredOffline.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)] space-y-1">
              <div className="font-semibold text-[var(--theme-text-primary)]">
                No offline articles saved yet
              </div>
              <p>
                Open any study webpage and tap <strong>Study → Save Offline</strong> to read it anytime with zero internet.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredOffline.map((article) => (
                <div
                  key={article.id}
                  data-testid={`offline-article-card-${article.id}`}
                  className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{article.title}</div>
                      <div className="text-[10px] font-mono text-[var(--theme-text-muted)] truncate">
                        {article.wordCount} words · Saved {new Date(article.savedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete offline article ${article.title}`}
                      onClick={() => onDeleteOfflineArticle(article.id)}
                      className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--theme-text-muted)] line-clamp-2">
                    {article.excerpt}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenOfflineArticle(article)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <BookOpen className="w-3 h-3" /> Read Offline
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveArticleToNote({
                          title: article.title,
                          url: article.url,
                          paragraphs: article.paragraphs,
                          isSavedOffline: true,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-[11px] font-semibold hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                    >
                      <FilePlus2 className="w-3 h-3" /> Save to Note
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateUrl(article.url)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-[11px] font-semibold hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" /> Open Live
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (drawerPanel === 'downloads') {
    return (
      <div
        data-testid={`browser-downloads-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-xl mx-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectPanel('menu')}
                className="p-1 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
                title="Back to Browser Menu"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-sky-500" />
                Downloads Vault ({downloads.length})
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              {downloads.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAllDownloads}
                  className="px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-500 text-xs font-medium hover:bg-rose-500/10 cursor-pointer"
                >
                  Clear Vault
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualDlUrl.trim()) return;
              onSaveManualDownloadLink(manualDlUrl.trim(), '');
              setManualDlUrl('');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="url"
              value={manualDlUrl}
              onChange={(e) => setManualDlUrl(e.target.value)}
              placeholder="Pin a direct PDF or study file URL to Downloads Vault..."
              className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Pin File
            </button>
          </form>

          {downloads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)] space-y-1">
              <div className="font-semibold text-[var(--theme-text-primary)]">
                Downloads Vault is empty
              </div>
              <p>
                PDFs, question papers, and files downloaded inside BELIVER Browser appear here for 1-tap opening in Canvas Study.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {downloads.map((rec) => {
                const isPdf =
                  rec.mimeType.toLowerCase().includes('pdf') ||
                  rec.filename.toLowerCase().endsWith('.pdf') ||
                  rec.url.toLowerCase().includes('.pdf');
                return (
                  <div
                    key={rec.id}
                    className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-500 uppercase">
                            {isPdf ? 'PDF' : 'FILE'}
                          </span>
                          <span className="text-xs font-bold truncate">{rec.filename}</span>
                        </div>
                        <div className="text-[10px] font-mono text-[var(--theme-text-muted)] truncate mt-0.5">
                          {formatBytes(rec.sizeBytes) ? `${formatBytes(rec.sizeBytes)} · ` : ''}
                          {new Date(rec.downloadedAt).toLocaleString([], {
                            month: 'short',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${rec.filename}`}
                        onClick={() => onRemoveDownload(rec.id)}
                        className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDownloadInCanvas(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" /> Open in Canvas Study
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDownloadExternal(rec.url)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-[11px] font-semibold hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" /> Chrome
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Saved Browser Tab Groups (Reusable Study Sessions)
  return (
    <div
      data-testid={`browser-tabgroups-panel-${tabId}`}
      className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
    >
      <div className="max-w-xl mx-auto space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectPanel('menu')}
              className="p-1 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              title="Back to Browser Menu"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-violet-500" />
              Saved Study Tab Groups ({tabGroups.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
          >
            Done
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSaveCurrentTabGroup(groupNameInput);
            setGroupNameInput('');
          }}
          className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2"
        >
          <div className="text-[11px] font-semibold">
            Save currently open website tabs ({savableTabsCount} ready) as a reusable Study Session
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              data-testid={`browser-tabgroup-name-input-${tabId}`}
              value={groupNameInput}
              onChange={(e) => setGroupNameInput(e.target.value)}
              placeholder="e.g. Taxation Research, Biology Revision..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
            />
            <button
              type="submit"
              data-testid={`browser-tabgroup-save-btn-${tabId}`}
              disabled={savableTabsCount === 0}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Save Group
            </button>
          </div>
        </form>

        {tabGroups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)]">
            Open 2 or more research tabs and save them here to reopen your entire study session in 1 tap.
          </div>
        ) : (
          <div className="space-y-2">
            {tabGroups.map((group) => (
              <div
                key={group.id}
                data-testid={`browser-tabgroup-card-${group.id}`}
                className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{group.name}</div>
                    <div className="text-[10px] font-mono text-[var(--theme-text-muted)]">
                      {group.tabs.length} tab{group.tabs.length === 1 ? '' : 's'} · Saved{' '}
                      {new Date(group.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete tab group ${group.name}`}
                    onClick={() => onDeleteTabGroup(group.id)}
                    className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {group.tabs.slice(0, 4).map((t, i) => (
                    <span
                      key={i}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] truncate max-w-[160px]"
                    >
                      {t.title}
                    </span>
                  ))}
                  {group.tabs.length > 4 && (
                    <span className="text-[10px] px-2 py-0.5 text-[var(--theme-text-muted)]">
                      +{group.tabs.length - 4} more
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  data-testid={`browser-tabgroup-open-btn-${group.id}`}
                  onClick={() => onRestoreTabGroup(group)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Layers className="w-3 h-3" /> Reopen Study Session ({group.tabs.length}{' '}
                  {group.tabs.length === 1 ? 'tab' : 'tabs'})
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
