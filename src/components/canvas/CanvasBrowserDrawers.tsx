import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  CheckSquare,
  CloudOff,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDriveDownload,
  Highlighter,
  History,
  Home,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Library,
  Loader2,
  Lock,
  Monitor,
  Moon,
  MoreVertical,
  NotebookPen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  SunDim,
  Trash2,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BROWSER_SEARCH_ENGINES,
  type BrowserBookmark,
  type BrowserClipTag,
  type BrowserDownloadRecord,
  type BrowserHistoryEntry,
  type BrowserReadingComfortMode,
  type BrowserResearchClip,
  type BrowserSearchEngineId,
  type BrowserTabGroup,
  type OfflineWebArticle,
} from '../../lib/canvasBrowserEngine';
import {
  BOOKMARK_GROUP_COLORS,
  classifyBrowserDownload,
  extractDomainHost,
  isHostAllowlisted,
  PRIVATE_DNS_PRESETS,
  resolveEffectivePrivateDns,
  SHIELD_MODE_PRESETS,
  validatePrivateDnsCustomUrl,
  type AccountAuthMethod,
  type AccountProviderId,
  type AccountStatus,
  type BookmarkGroupColor,
  type BrowserAccountRecord,
  type BrowserBookmarkGroup,
  type BrowserSavedPassword,
  type BrowserShieldCategories,
  type BrowserShieldConfig,
  type BrowserShieldMode,
  type PasswordEntryCategory,
  type PrivateDnsConfig,
  type PrivateDnsConnectionTestResult,
  type PrivateDnsProviderId,
} from '../../lib/browserVaultEngine';
import { AccountManagerPanel, PasswordManagerPanel } from './CanvasBrowserVaults';
import type { BrowserContextTarget } from './CanvasBrowserContextMenu';

export type BrowserDrawerPanel =
  | 'none'
  | 'menu'
  | 'clips'
  | 'bookmarks'
  | 'history'
  | 'reader'
  | 'offline'
  | 'downloads'
  | 'tabgroups'
  | 'shield'
  | 'passwords'
  | 'accounts';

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
  currentTitle: string;
  desktopMode: boolean;
  onToggleDesktopMode: () => void;
  adBlockEnabled: boolean;
  blockedCount: number;
  onToggleAdBlock: () => void;
  // Expanded Ad & Tracker Shield
  shieldConfig: BrowserShieldConfig;
  onChangeShieldMode: (mode: BrowserShieldMode) => void;
  onToggleShieldCategory: (category: keyof BrowserShieldCategories) => void;
  onToggleShieldAllowlistHost: (hostOrUrl: string) => void;
  onAddShieldCustomBlockHost: (hostOrUrl: string) => void;
  onRemoveShieldCustomBlockHost: (host: string) => void;
  onChangePrivateDns: (next: PrivateDnsConfig) => void;
  dnsTestLoading?: boolean;
  dnsTestResult?: PrivateDnsConnectionTestResult | null;
  onTestPrivateDns?: (next: PrivateDnsConfig) => void;
  // Zoom & Search
  zoomPercent: number;
  canZoomOut: boolean;
  canZoomIn: boolean;
  onAdjustZoom: (delta: number) => void;
  onResetZoom?: () => void;
  recentlyClosedCount?: number;
  lastClosedTabTitle?: string;
  onReopenClosedTab?: () => void;
  searchEngine: BrowserSearchEngineId;
  onChangeSearchEngine: (engine: BrowserSearchEngineId) => void;
  copiedUrl: boolean;
  onCopyUrl: () => void;
  onToggleFind: () => void;
  onGoHome: () => void;
  onOpenExternalCurrent: () => void;
  onClearCookiesAndData: () => void;
  // Bookmarks + Groups + Batch Actions
  bookmarks: BrowserBookmark[];
  bookmarkGroups: BrowserBookmarkGroup[];
  defaultBookmarkGroupId: string;
  onNavigateUrl: (url: string) => void;
  onOpenNewTab: (url: string, title?: string) => void;
  onRemoveBookmark: (url: string) => void;
  onUpsertBookmark: (entry: {
    id?: string;
    url: string;
    title: string;
    groupId?: string;
    notes?: string;
  }) => void;
  onCreateBookmarkGroup: (name: string, color: BookmarkGroupColor) => BrowserBookmarkGroup | null;
  onUpdateBookmarkGroup: (groupId: string, patch: { name?: string; color?: BookmarkGroupColor }) => void;
  onDeleteBookmarkGroup: (groupId: string, deleteContained: boolean) => void;
  onBatchMoveBookmarks: (bookmarkIds: string[], groupId?: string) => void;
  onBatchDeleteBookmarks: (bookmarkIds: string[]) => void;
  onBatchOpenBookmarksInTabs: (items: BrowserBookmark[]) => void;
  onBatchOpenBookmarksInSplit: (items: BrowserBookmark[]) => void;
  onBatchClipBookmarksToNote: (items: BrowserBookmark[]) => void;
  onBatchExportBookmarks: (bookmarkIds: string[]) => void;
  onOpenContextMenu?: (target: BrowserContextTarget) => void;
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
  // Downloads Vault (App Library + Device Gallery/Files)
  downloads: BrowserDownloadRecord[];
  onOpenDownloadInCanvas: (record: BrowserDownloadRecord) => void;
  onOpenDownloadExternal: (url: string) => void;
  onSendDownloadToLibrary: (record: BrowserDownloadRecord) => void;
  onSaveDownloadToDevice: (record: BrowserDownloadRecord) => void;
  onSendAllDownloadsToLibrary: () => void;
  onRemoveDownload: (id: string) => void;
  onClearAllDownloads: () => void;
  onSaveManualDownloadLink: (url: string, filename: string) => void;
  // Saved Tab Groups
  tabGroups: BrowserTabGroup[];
  savableTabsCount: number;
  onSaveCurrentTabGroup: (name: string) => void;
  onRestoreTabGroup: (group: BrowserTabGroup) => void;
  onDeleteTabGroup: (id: string) => void;
  // Password Manager & Account Manager
  passwords: BrowserSavedPassword[];
  askToSavePasswords: boolean;
  neverSaveDomains: string[];
  isPasswordVaultLocked: boolean;
  hasPasswordVaultPasscode: boolean;
  onToggleAskToSavePasswords: () => void;
  onRemoveNeverSaveDomain: (domain: string) => void;
  onSavePasswordEntry: (draft: {
    id?: string;
    siteName: string;
    url: string;
    username: string;
    password: string;
    category: PasswordEntryCategory;
    linkedAccountId?: string;
    notes?: string;
  }) => void;
  onDeletePasswordEntry: (id: string) => void;
  onQuickLoginPassword: (entry: BrowserSavedPassword) => void;
  onCopySecret: (value: string, label: string) => void;
  onSetVaultPasscode: (passcode: string) => Promise<boolean>;
  onLockPasswordVault: () => Promise<void>;
  onUnlockPasswordVault: (passcode: string) => Promise<boolean>;
  onRemoveVaultPasscode: () => void;
  accounts: BrowserAccountRecord[];
  onSaveAccountRecord: (draft: {
    id?: string;
    provider: AccountProviderId;
    customProviderName?: string;
    displayName: string;
    emailOrHandle: string;
    roleLabel?: string;
    status: AccountStatus;
    twoFactorEnabled: boolean;
    portalUrl?: string;
    recoveryHint?: string;
    notes?: string;
  }) => void;
  onDeleteAccountRecord: (id: string) => void;
  onToggleAccountStatus: (id: string) => void;
  onAddConnectedSite: (
    accountId: string,
    site: { siteName?: string; url: string; authMethod: AccountAuthMethod }
  ) => void;
  onRemoveConnectedSite: (accountId: string, siteId: string) => void;
  // Research Clips & Study Notes
  researchClips?: BrowserResearchClip[];
  pageResearchClips?: BrowserResearchClip[];
  onAddResearchClip?: (input: { content: string; tag: BrowserClipTag }) => void;
  onUpdateResearchClip?: (clipId: string, patch: { content: string; tag: BrowserClipTag }) => void;
  onDeleteResearchClip?: (clipId: string) => void;
  onExportClipsToNote?: (clips: BrowserResearchClip[], title: string, url: string) => void;
  onSendClipsToStudio?: (clips: BrowserResearchClip[], title: string, url: string) => void;
  // Per-Site Reading Comfort
  siteComfortMode?: BrowserReadingComfortMode;
  onChangeSiteComfortMode?: (mode: BrowserReadingComfortMode) => void;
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
  currentTitle,
  desktopMode,
  onToggleDesktopMode,
  adBlockEnabled,
  blockedCount,
  onToggleAdBlock,
  shieldConfig,
  onChangeShieldMode,
  onToggleShieldCategory,
  onToggleShieldAllowlistHost,
  onAddShieldCustomBlockHost,
  onRemoveShieldCustomBlockHost,
  onChangePrivateDns,
  dnsTestLoading = false,
  dnsTestResult = null,
  onTestPrivateDns,
  zoomPercent,
  canZoomOut,
  canZoomIn,
  onAdjustZoom,
  onResetZoom,
  recentlyClosedCount = 0,
  lastClosedTabTitle,
  onReopenClosedTab,
  searchEngine,
  onChangeSearchEngine,
  copiedUrl,
  onCopyUrl,
  onToggleFind,
  onGoHome,
  onOpenExternalCurrent,
  onClearCookiesAndData,
  bookmarks,
  bookmarkGroups,
  defaultBookmarkGroupId,
  onNavigateUrl,
  onOpenNewTab,
  onRemoveBookmark,
  onUpsertBookmark,
  onCreateBookmarkGroup,
  onUpdateBookmarkGroup,
  onDeleteBookmarkGroup,
  onBatchMoveBookmarks,
  onBatchDeleteBookmarks,
  onBatchOpenBookmarksInTabs,
  onBatchOpenBookmarksInSplit,
  onBatchClipBookmarksToNote,
  onBatchExportBookmarks,
  onOpenContextMenu,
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
  onSendDownloadToLibrary,
  onSaveDownloadToDevice,
  onSendAllDownloadsToLibrary,
  onRemoveDownload,
  onClearAllDownloads,
  onSaveManualDownloadLink,
  tabGroups,
  savableTabsCount,
  onSaveCurrentTabGroup,
  onRestoreTabGroup,
  onDeleteTabGroup,
  passwords,
  askToSavePasswords,
  neverSaveDomains,
  isPasswordVaultLocked,
  hasPasswordVaultPasscode,
  onToggleAskToSavePasswords,
  onRemoveNeverSaveDomain,
  onSavePasswordEntry,
  onDeletePasswordEntry,
  onQuickLoginPassword,
  onCopySecret,
  onSetVaultPasscode,
  onLockPasswordVault,
  onUnlockPasswordVault,
  onRemoveVaultPasscode,
  accounts,
  onSaveAccountRecord,
  onDeleteAccountRecord,
  onToggleAccountStatus,
  onAddConnectedSite,
  onRemoveConnectedSite,
  researchClips = [],
  pageResearchClips = [],
  onAddResearchClip,
  onUpdateResearchClip,
  onDeleteResearchClip,
  onExportClipsToNote,
  onSendClipsToStudio,
  siteComfortMode = 'original',
  onChangeSiteComfortMode,
}: CanvasBrowserDrawersProps) {
  const [readerFontSize, setReaderFontSize] = useState(16);
  const [readerTheme, setReaderTheme] = useState<'auto' | 'sepia' | 'dark'>(() =>
    siteComfortMode === 'warm' ? 'sepia' : siteComfortMode === 'night' ? 'dark' : 'auto'
  );
  const [offlineQuery, setOfflineQuery] = useState('');
  const [groupNameInput, setGroupNameInput] = useState('');
  const [manualDlUrl, setManualDlUrl] = useState('');

  // Research Clips state
  const [clipsScope, setClipsScope] = useState<'page' | 'all'>(() =>
    !isHomePage && effectiveUrl ? 'page' : 'all'
  );
  const [clipsTagFilter, setClipsTagFilter] = useState<'all' | BrowserClipTag>('all');
  const [clipsSearch, setClipsSearch] = useState('');
  const [newClipText, setNewClipText] = useState('');
  const [newClipTag, setNewClipTag] = useState<BrowserClipTag>('key-point');
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [editingClipText, setEditingClipText] = useState('');
  const [editingClipTag, setEditingClipTag] = useState<BrowserClipTag>('key-point');

  // Bookmarks Manager state (Groups, Free Edit, Multi-Select Batch Actions)
  const [bmFilterGroup, setBmFilterGroup] = useState<'all' | 'ungrouped' | string>('all');
  const [bmSearch, setBmSearch] = useState('');
  const [bmSelectMode, setBmSelectMode] = useState(false);
  const [bmSelectedIds, setBmSelectedIds] = useState<string[]>([]);
  const [bmBatchMenuOpen, setBmBatchMenuOpen] = useState(false);
  const [bmBatchMoveTarget, setBmBatchMoveTarget] = useState<string>('');
  const [bmNewGroupOpen, setBmNewGroupOpen] = useState(false);
  const [bmNewGroupName, setBmNewGroupName] = useState('');
  const [bmNewGroupColor, setBmNewGroupColor] = useState<BookmarkGroupColor>('indigo');
  const [bmEditingGroupId, setBmEditingGroupId] = useState<string | null>(null);
  const [bmEditGroupName, setBmEditGroupName] = useState('');
  const [bmEditingItem, setBmEditingItem] = useState<{
    id?: string;
    title: string;
    url: string;
    groupId: string;
    notes: string;
  } | null>(null);

  // Shield custom domain & Private DNS inputs
  const [customBlockDraft, setCustomBlockDraft] = useState('');
  const [customAllowDraft, setCustomAllowDraft] = useState('');
  const [customDnsDraft, setCustomDnsDraft] = useState(() => shieldConfig.privateDns?.customUrl || '');
  const [customDnsError, setCustomDnsError] = useState<string | null>(null);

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

  const groupMap = useMemo(
    () => new Map(bookmarkGroups.map((g) => [g.id, g])),
    [bookmarkGroups]
  );

  const filteredBookmarks = useMemo(() => {
    const q = bmSearch.trim().toLowerCase();
    return bookmarks.filter((bm) => {
      if (bmFilterGroup === 'ungrouped' && bm.groupId) return false;
      if (bmFilterGroup !== 'all' && bmFilterGroup !== 'ungrouped' && bm.groupId !== bmFilterGroup) {
        return false;
      }
      if (!q) return true;
      return (
        bm.title.toLowerCase().includes(q) ||
        bm.url.toLowerCase().includes(q) ||
        (bm.notes || '').toLowerCase().includes(q)
      );
    });
  }, [bookmarks, bmFilterGroup, bmSearch]);

  const selectedBookmarkObjects = useMemo(() => {
    const set = new Set(bmSelectedIds);
    return bookmarks.filter((b) => set.has(b.id));
  }, [bookmarks, bmSelectedIds]);

  const toggleSelectBookmark = (id: string) => {
    setBmSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Delegate Password Manager & Account Manager Panels
  if (drawerPanel === 'passwords') {
    return (
      <PasswordManagerPanel
        tabId={tabId}
        currentUrl={isHomePage ? '' : effectiveUrl}
        currentTitle={currentTitle}
        entries={passwords}
        accounts={accounts}
        askToSave={askToSavePasswords}
        neverSaveDomains={neverSaveDomains}
        isVaultLocked={isPasswordVaultLocked}
        hasPasscodeSet={hasPasswordVaultPasscode}
        onBack={() => onSelectPanel('menu')}
        onClose={onClose}
        onToggleAskToSave={onToggleAskToSavePasswords}
        onRemoveNeverSaveDomain={onRemoveNeverSaveDomain}
        onSavePassword={onSavePasswordEntry}
        onDeletePassword={onDeletePasswordEntry}
        onQuickLogin={onQuickLoginPassword}
        onCopySecret={onCopySecret}
        onSetVaultPasscode={onSetVaultPasscode}
        onLockVault={onLockPasswordVault}
        onUnlockVault={onUnlockPasswordVault}
        onRemoveVaultPasscode={onRemoveVaultPasscode}
        onOpenAccountsPanel={() => onSelectPanel('accounts')}
      />
    );
  }

  if (drawerPanel === 'accounts') {
    return (
      <AccountManagerPanel
        tabId={tabId}
        currentUrl={isHomePage ? '' : effectiveUrl}
        currentTitle={currentTitle}
        accounts={accounts}
        passwords={passwords}
        onBack={() => onSelectPanel('menu')}
        onClose={onClose}
        onSaveAccount={onSaveAccountRecord}
        onDeleteAccount={onDeleteAccountRecord}
        onToggleAccountStatus={onToggleAccountStatus}
        onAddConnectedSite={onAddConnectedSite}
        onRemoveConnectedSite={onRemoveConnectedSite}
        onOpenSiteUrl={(url) => {
          onNavigateUrl(url);
          onClose();
        }}
        onOpenPasswordsPanel={() => onSelectPanel('passwords')}
      />
    );
  }

  // Site Research Clips & Study Notes Drawer
  if (drawerPanel === 'clips') {
    const canClipCurrent = !isHomePage && Boolean(effectiveUrl);
    const activeScope: 'page' | 'all' = !canClipCurrent ? 'all' : clipsScope;
    const baseList = activeScope === 'page' ? pageResearchClips : researchClips;
    const q = clipsSearch.trim().toLowerCase();
    const visibleClips = baseList.filter((clip) => {
      if (clipsTagFilter !== 'all' && clip.tag !== clipsTagFilter) return false;
      if (!q) return true;
      return (
        clip.content.toLowerCase().includes(q) ||
        clip.pageTitle.toLowerCase().includes(q) ||
        clip.host.toLowerCase().includes(q)
      );
    });

    const CLIP_TAG_META: Record<
      BrowserClipTag,
      { label: string; badgeClass: string }
    > = {
      'key-point': {
        label: 'Key Point',
        badgeClass: 'text-amber-700 dark:text-amber-300 bg-amber-500/12 border-amber-500/30',
      },
      definition: {
        label: 'Definition',
        badgeClass: 'text-sky-700 dark:text-sky-300 bg-sky-500/12 border-sky-500/30',
      },
      formula: {
        label: 'Formula',
        badgeClass: 'text-violet-700 dark:text-violet-300 bg-violet-500/12 border-violet-500/30',
      },
      question: {
        label: 'Question',
        badgeClass: 'text-rose-700 dark:text-rose-300 bg-rose-500/12 border-rose-500/30',
      },
    };

    const handleCreateClip = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newClipText.trim() || !canClipCurrent) return;
      onAddResearchClip?.({ content: newClipText.trim(), tag: newClipTag });
      setNewClipText('');
      setClipsScope('page');
    };

    return (
      <div
        data-testid={`browser-clips-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-2xl mx-auto space-y-4">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectPanel('menu')}
                className="p-1.5 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
                title="Back to Browser Menu"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <div>
                <h3 className="text-sm font-bold text-[var(--theme-text-primary)] inline-flex items-center gap-1.5">
                  <Highlighter className="w-4 h-4 text-amber-500" />
                  Research Clips
                </h3>
                <p className="text-[11px] text-[var(--theme-text-muted)]">
                  Capture structured study takeaways linked to this webpage and export to Notes.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
            >
              Done
            </button>
          </div>

          {/* Scope Tabs + Export Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-lg bg-[var(--theme-bg-elevated)] p-0.5 border border-[var(--theme-border)]">
              <button
                type="button"
                disabled={!canClipCurrent}
                data-testid={`browser-clips-scope-page-${tabId}`}
                onClick={() => setClipsScope('page')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                  activeScope === 'page'
                    ? 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] font-semibold shadow-2xs'
                    : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                This Page ({pageResearchClips.length})
              </button>
              <button
                type="button"
                data-testid={`browser-clips-scope-all-${tabId}`}
                onClick={() => setClipsScope('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeScope === 'all'
                    ? 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] font-semibold shadow-2xs'
                    : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                All Sites ({researchClips.length})
              </button>
            </div>

            {visibleClips.length > 0 && (
              <div className="flex items-center gap-1.5">
                {onExportClipsToNote && (
                  <button
                    type="button"
                    data-testid={`browser-clips-export-note-${tabId}`}
                    onClick={() =>
                      onExportClipsToNote(
                        visibleClips,
                        activeScope === 'page' ? currentTitle : 'Browser Research Clips',
                        activeScope === 'page' ? effectiveUrl : visibleClips[0]?.url || ''
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
                  >
                    <NotebookPen className="w-3.5 h-3.5" />
                    Export to Note
                  </button>
                )}
                {onSendClipsToStudio && (
                  <button
                    type="button"
                    data-testid={`browser-clips-send-studio-${tabId}`}
                    onClick={() =>
                      onSendClipsToStudio(
                        visibleClips,
                        activeScope === 'page' ? currentTitle : 'Browser Research Clips',
                        activeScope === 'page' ? effectiveUrl : visibleClips[0]?.url || ''
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    To Studio
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Quick Add Clip Composer for Current Webpage */}
          {canClipCurrent ? (
            <form
              onSubmit={handleCreateClip}
              data-testid={`browser-clip-composer-${tabId}`}
              className="p-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--theme-text-muted)]">
                <span className="truncate font-medium text-[var(--theme-text-secondary)]">
                  Clipping from: {currentTitle || extractDomainHost(effectiveUrl)}
                </span>
                <span className="font-mono shrink-0">{extractDomainHost(effectiveUrl)}</span>
              </div>
              <textarea
                rows={2}
                data-testid={`browser-clip-input-${tabId}`}
                value={newClipText}
                onChange={(e) => setNewClipText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && newClipText.trim()) {
                    e.preventDefault();
                    onAddResearchClip?.({ content: newClipText.trim(), tag: newClipTag });
                    setNewClipText('');
                    setClipsScope('page');
                  }
                }}
                placeholder="Write a key point, definition, formula, or revision question from this page..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-accent)] resize-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(['key-point', 'definition', 'formula', 'question'] as BrowserClipTag[]).map(
                    (tagId) => {
                      const meta = CLIP_TAG_META[tagId];
                      const active = newClipTag === tagId;
                      return (
                        <button
                          key={tagId}
                          type="button"
                          data-testid={`browser-clip-tag-${tagId}-${tabId}`}
                          onClick={() => setNewClipTag(tagId)}
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? meta.badgeClass
                              : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                          }`}
                        >
                          {meta.label}
                        </button>
                      );
                    }
                  )}
                </div>
                <button
                  type="submit"
                  disabled={!newClipText.trim()}
                  data-testid={`browser-clip-save-btn-${tabId}`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save Clip
                </button>
              </div>
            </form>
          ) : (
            <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs text-[var(--theme-text-muted)]">
              Open any website tab to capture new page-linked clips. You can still browse and export all saved clips below.
            </div>
          )}

          {/* Filter & Search Row */}
          {baseList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[160px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
                <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
                <input
                  type="text"
                  value={clipsSearch}
                  onChange={(e) => setClipsSearch(e.target.value)}
                  placeholder="Filter clips..."
                  className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {(['all', 'key-point', 'definition', 'formula', 'question'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setClipsTagFilter(t)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer border ${
                      clipsTagFilter === t
                        ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)] font-semibold'
                        : 'border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                    }`}
                  >
                    {t === 'all' ? 'All' : CLIP_TAG_META[t].label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Clips List */}
          {visibleClips.length === 0 ? (
            <div className="py-10 text-center space-y-1.5 rounded-xl border border-dashed border-[var(--theme-border)]">
              <Highlighter className="w-6 h-6 text-[var(--theme-text-muted)] mx-auto opacity-60" />
              <div className="text-xs font-semibold text-[var(--theme-text-secondary)]">
                No clips saved {activeScope === 'page' ? 'for this page' : 'yet'}
              </div>
              <p className="text-[11px] text-[var(--theme-text-muted)]">
                Capture definitions, formulas, or exam takeaways as you read.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {visibleClips.map((clip) => {
                const meta = CLIP_TAG_META[clip.tag] || CLIP_TAG_META['key-point'];
                const isEditing = editingClipId === clip.id;
                return (
                  <div
                    key={clip.id}
                    data-testid={`browser-clip-card-${clip.id}`}
                    className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        {activeScope === 'all' && (
                          <button
                            type="button"
                            onClick={() => {
                              onNavigateUrl(clip.url);
                              onClose();
                            }}
                            className="text-[11px] font-mono text-[var(--theme-accent)] hover:underline truncate cursor-pointer"
                            title={clip.url}
                          >
                            {clip.host} · {clip.pageTitle}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label="Edit clip"
                          onClick={() => {
                            setEditingClipId(clip.id);
                            setEditingClipText(clip.content);
                            setEditingClipTag(clip.tag);
                          }}
                          className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete clip"
                          onClick={() => onDeleteResearchClip?.(clip.id)}
                          className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editingClipText}
                          onChange={(e) => setEditingClipText(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-accent)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none resize-none"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1 flex-wrap">
                            {(['key-point', 'definition', 'formula', 'question'] as BrowserClipTag[]).map(
                              (tid) => (
                                <button
                                  key={tid}
                                  type="button"
                                  onClick={() => setEditingClipTag(tid)}
                                  className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border cursor-pointer ${
                                    editingClipTag === tid
                                      ? CLIP_TAG_META[tid].badgeClass
                                      : 'border-[var(--theme-border)] text-[var(--theme-text-muted)]'
                                  }`}
                                >
                                  {CLIP_TAG_META[tid].label}
                                </button>
                              )
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingClipId(null)}
                              className="px-2 py-1 rounded-md border border-[var(--theme-border)] text-[11px] font-medium cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!editingClipText.trim()) return;
                                onUpdateResearchClip?.(clip.id, {
                                  content: editingClipText.trim(),
                                  tag: editingClipTag,
                                });
                                setEditingClipId(null);
                              }}
                              className="px-2.5 py-1 rounded-md bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs leading-relaxed text-[var(--theme-text-primary)] whitespace-pre-wrap">
                        {clip.content}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Expanded Ad & Tracker Shield Panel
  if (drawerPanel === 'shield') {
    const currentHost = !isHomePage && effectiveUrl ? extractDomainHost(effectiveUrl) : '';
    const currentAllowlisted = currentHost ? isHostAllowlisted(shieldConfig, currentHost) : false;

    return (
      <div
        data-testid={`browser-shield-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-xl mx-auto space-y-4">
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
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Ad &amp; Tracker Shield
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

          {/* Stats + Current Site Per-Site Control */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase text-[var(--theme-text-muted)]">
                  Blocked (Session / Total)
                </div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-emerald-600 dark:text-emerald-400">
                  {blockedCount} / {shieldConfig.totalBlockedLifetime + blockedCount}
                </div>
              </div>
              <Shield className="w-6 h-6 text-emerald-500/75" />
            </div>

            <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase text-[var(--theme-text-muted)]">
                  Current Website
                </div>
                <div className="text-xs font-mono font-semibold truncate mt-0.5">
                  {currentHost || 'Browser Start Page'}
                </div>
              </div>
              {currentHost && (
                <button
                  type="button"
                  data-testid={`shield-site-allowlist-btn-${tabId}`}
                  onClick={() => onToggleShieldAllowlistHost(currentHost)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 ${
                    currentAllowlisted
                      ? 'border-amber-500/40 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                      : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                  }`}
                >
                  {currentAllowlisted ? 'Paused Here' : 'Active Here'}
                </button>
              )}
            </div>
          </div>

          {/* Protection Mode Presets */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Protection Mode
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['off', 'standard', 'strict', 'study-focus'] as BrowserShieldMode[]).map((modeId) => {
                const preset = SHIELD_MODE_PRESETS[modeId];
                const active = shieldConfig.mode === modeId;
                return (
                  <button
                    key={modeId}
                    type="button"
                    data-testid={`shield-mode-${modeId}-${tabId}`}
                    onClick={() => onChangeShieldMode(modeId)}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/12 text-[var(--theme-text-primary)]'
                        : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:border-emerald-500/40'
                    }`}
                  >
                    <div className="text-xs font-bold">{preset.label}</div>
                    <div className="text-[10px] text-[var(--theme-text-muted)] mt-0.5 leading-snug">
                      {preset.shortDesc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Private DNS (Encrypted DoH — AdGuard, Cloudflare, Quad9 + Custom) (#23) */}
          {(() => {
            const dnsCfg = shieldConfig.privateDns || { provider: 'off' as PrivateDnsProviderId, customUrl: '' };
            const effectiveDns = resolveEffectivePrivateDns(dnsCfg);
            return (
              <div
                data-testid={`shield-private-dns-card-${tabId}`}
                className="p-3.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-sky-500" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                      Private DNS (Encrypted DoH)
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    {onTestPrivateDns && (
                      <button
                        type="button"
                        data-testid={`shield-dns-test-btn-${tabId}`}
                        disabled={!effectiveDns.enabled || dnsTestLoading}
                        onClick={() => onTestPrivateDns(dnsCfg)}
                        className="px-2.5 py-0.5 rounded-md border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 disabled:opacity-45 disabled:cursor-not-allowed text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        {dnsTestLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>{dnsTestLoading ? 'Testing...' : 'Test DNS'}</span>
                      </button>
                    )}
                    <span
                      data-testid={`shield-dns-status-${tabId}`}
                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                        effectiveDns.enabled
                          ? 'border-sky-500/40 bg-sky-500/12 text-sky-600 dark:text-sky-300'
                          : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)]'
                      }`}
                    >
                      {effectiveDns.enabled ? effectiveDns.label : 'System Default'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {(['off', 'adguard', 'cloudflare', 'quad9', 'custom'] as PrivateDnsProviderId[]).map(
                    (dnsId) => {
                      const preset = PRIVATE_DNS_PRESETS[dnsId];
                      const active = dnsCfg.provider === dnsId;
                      return (
                        <button
                          key={dnsId}
                          type="button"
                          data-testid={`shield-dns-${dnsId}-${tabId}`}
                          onClick={() => {
                            setCustomDnsError(null);
                            if (dnsId === 'custom') {
                              const currentDraft = customDnsDraft.trim() || dnsCfg.customUrl || '';
                              setCustomDnsDraft(currentDraft);
                              onChangePrivateDns({ provider: 'custom', customUrl: currentDraft });
                            } else {
                              onChangePrivateDns({ provider: dnsId, customUrl: dnsCfg.customUrl });
                            }
                          }}
                          className={`px-2 py-2 rounded-lg border text-center cursor-pointer transition-colors ${
                            active
                              ? 'border-sky-500 bg-sky-500/12 text-[var(--theme-text-primary)] font-bold'
                              : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-sky-500/40 font-semibold'
                          } text-[11px]`}
                        >
                          {preset.shortLabel}
                        </button>
                      );
                    }
                  )}
                </div>

                <div className="text-[10.5px] text-[var(--theme-text-muted)] flex items-center justify-between gap-2">
                  <span>{PRIVATE_DNS_PRESETS[dnsCfg.provider].description}</span>
                </div>

                {effectiveDns.enabled && effectiveDns.dohUrl && dnsCfg.provider !== 'custom' && (
                  <div className="px-2.5 py-1.5 rounded-lg border border-sky-500/25 bg-[var(--theme-bg-surface)] flex items-center gap-1.5 text-[10.5px] font-mono text-sky-600 dark:text-sky-300 truncate">
                    <Globe className="w-3 h-3 shrink-0" />
                    <span className="truncate" data-testid={`shield-dns-endpoint-${tabId}`}>
                      {effectiveDns.dohUrl}
                    </span>
                  </div>
                )}

                {dnsCfg.provider === 'custom' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const check = validatePrivateDnsCustomUrl(customDnsDraft);
                      if (!check.valid) {
                        setCustomDnsError(check.error || 'Invalid Private DNS URL.');
                        return;
                      }
                      setCustomDnsError(null);
                      setCustomDnsDraft(check.normalized);
                      onChangePrivateDns({ provider: 'custom', customUrl: check.normalized });
                    }}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        data-testid={`shield-dns-custom-input-${tabId}`}
                        value={customDnsDraft}
                        onChange={(e) => {
                          setCustomDnsDraft(e.target.value);
                          if (customDnsError) setCustomDnsError(null);
                        }}
                        placeholder="https://dns.nextdns.io/your-id"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="submit"
                        data-testid={`shield-dns-custom-apply-${tabId}`}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        Apply
                      </button>
                    </div>
                    {customDnsError && (
                      <div
                        data-testid={`shield-dns-custom-error-${tabId}`}
                        className="text-[10.5px] text-rose-500 font-medium"
                      >
                        {customDnsError}
                      </div>
                    )}
                    {effectiveDns.enabled && effectiveDns.dohUrl && !customDnsError && (
                      <div
                        data-testid={`shield-dns-endpoint-${tabId}`}
                        className="text-[10.5px] font-mono text-sky-600 dark:text-sky-300 truncate"
                      >
                        Active: {effectiveDns.dohUrl}
                      </div>
                    )}
                  </form>
                )}

                {dnsTestResult && dnsTestResult.provider === dnsCfg.provider && (
                  <div
                    data-testid={`shield-dns-test-result-${tabId}`}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] flex items-center gap-2 ${
                      dnsTestResult.ok
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {dnsTestResult.ok ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      {dnsTestResult.ok ? (
                        <span className="font-medium">
                          {dnsTestResult.latencyMs}ms · example.com → {dnsTestResult.resolvedIp || 'Resolved'}
                          {dnsTestResult.adTestBlocked
                            ? ' · Ad domain sinkholed cleanly'
                            : ' · Encrypted DoH active'}
                        </span>
                      ) : (
                        <span className="font-medium">
                          {dnsTestResult.error || 'Private DNS connection test failed.'}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Granular Category Filters */}
          <div className="p-3.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Filter Categories
            </div>
            {(
              [
                { key: 'ads', label: 'Ads & Sponsored Banners', desc: 'Blocks ad networks, banners, and interstitials' },
                { key: 'trackers', label: 'Cross-Site Trackers & Analytics', desc: 'Blocks tracking pixels and behavioral analytics' },
                { key: 'popups', label: 'Pop-ups & Forced Redirects', desc: 'Prevents unwanted ad tabs and pop-unders' },
                { key: 'cookieBanners', label: 'Cookie Consent Overlays', desc: 'Suppresses repetitive cookie walls while reading' },
                { key: 'distractions', label: 'Study Distraction Blocker', desc: 'Blocks social feed domains during Study Focus' },
              ] as Array<{ key: keyof BrowserShieldCategories; label: string; desc: string }>
            ).map(({ key, label, desc }) => {
              const enabled = shieldConfig.categories[key] && shieldConfig.mode !== 'off';
              return (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 py-1.5 border-b last:border-b-0 border-[var(--theme-border)]/60 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold">{label}</div>
                    <div className="text-[10.5px] text-[var(--theme-text-muted)]">{desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    data-testid={`shield-cat-${key}-${tabId}`}
                    checked={enabled}
                    onChange={() => onToggleShieldCategory(key)}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                  />
                </label>
              );
            })}
          </div>

          {/* Custom Blocked Domains & Allowlist */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2">
              <div className="text-[11px] font-bold inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                Custom Blocklist ({shieldConfig.customBlockedHosts.length})
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!customBlockDraft.trim()) return;
                  onAddShieldCustomBlockHost(customBlockDraft.trim());
                  setCustomBlockDraft('');
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  data-testid={`shield-custom-block-input-${tabId}`}
                  value={customBlockDraft}
                  onChange={(e) => setCustomBlockDraft(e.target.value)}
                  placeholder="domain.com"
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  data-testid={`shield-custom-block-add-${tabId}`}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  Block
                </button>
              </form>
              <div className="flex flex-wrap gap-1">
                {shieldConfig.customBlockedHosts.map((host) => (
                  <span
                    key={host}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[10.5px] font-mono"
                  >
                    {host}
                    <button
                      type="button"
                      onClick={() => onRemoveShieldCustomBlockHost(host)}
                      aria-label={`Unblock ${host}`}
                      className="cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2">
              <div className="text-[11px] font-bold inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                Trusted Allowlist ({shieldConfig.allowlistedHosts.length})
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!customAllowDraft.trim()) return;
                  onToggleShieldAllowlistHost(customAllowDraft.trim());
                  setCustomAllowDraft('');
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={customAllowDraft}
                  onChange={(e) => setCustomAllowDraft(e.target.value)}
                  placeholder="trusted-site.edu"
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  Allow
                </button>
              </form>
              <div className="flex flex-wrap gap-1">
                {shieldConfig.allowlistedHosts.map((host) => (
                  <span
                    key={host}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-mono"
                  >
                    {host}
                    <button
                      type="button"
                      onClick={() => onToggleShieldAllowlistHost(host)}
                      aria-label={`Remove ${host} from allowlist`}
                      className="cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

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
                <button
                  type="button"
                  onClick={() => onResetZoom?.()}
                  disabled={isHomePage || zoomPercent === 100}
                  title="Reset zoom to 100%"
                  className="text-xs font-mono font-bold tabular-nums min-w-[38px] text-center hover:text-[var(--theme-accent)] disabled:cursor-default cursor-pointer"
                >
                  {zoomPercent}%
                </button>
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
                data-testid={`browser-clips-btn-${tabId}`}
                onClick={() => onSelectPanel('clips')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-amber-500 text-left cursor-pointer"
              >
                <Highlighter className="w-4 h-4 text-amber-500" />
                <div className="text-xs font-semibold">Research Clips</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {pageResearchClips.length > 0
                    ? `${pageResearchClips.length} here · ${researchClips.length} total`
                    : `${researchClips.length} saved`}
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-bookmarks-btn-${tabId}`}
                onClick={() => onSelectPanel('bookmarks')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-left cursor-pointer"
              >
                <Bookmark className="w-4 h-4 text-amber-500" />
                <div className="text-xs font-semibold">Bookmarks</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {bookmarks.length} · {bookmarkGroups.length} groups
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-passwords-btn-${tabId}`}
                onClick={() => onSelectPanel('passwords')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-indigo-500 text-left cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-indigo-500" />
                <div className="text-xs font-semibold">Passwords</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {isPasswordVaultLocked ? 'Locked' : `${passwords.length} saved`}
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-accounts-btn-${tabId}`}
                onClick={() => onSelectPanel('accounts')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-sky-500 text-left cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-sky-500" />
                <div className="text-xs font-semibold">Accounts</div>
                <div className="text-[10px] text-[var(--theme-text-muted)] tabular-nums">
                  {accounts.length} profiles
                </div>
              </button>

              <button
                type="button"
                data-testid={`browser-shield-btn-${tabId}`}
                onClick={() => onSelectPanel('shield')}
                className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-emerald-500 text-left cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <div className="text-xs font-semibold">Ad Shield</div>
                <div className="text-[10px] text-[var(--theme-text-muted)]">
                  {SHIELD_MODE_PRESETS[shieldConfig.mode].label}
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
                <div className="text-[10px] text-[var(--theme-text-muted)]">Clean Home</div>
              </button>

              {onReopenClosedTab && (
                <button
                  type="button"
                  data-testid={`browser-menu-reopen-closed-${tabId}`}
                  disabled={recentlyClosedCount === 0}
                  onClick={() => {
                    onReopenClosedTab();
                    onClose();
                  }}
                  className="flex flex-col items-start gap-1 p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] disabled:opacity-40 text-left cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-emerald-500" />
                  <div className="text-xs font-semibold">Reopen Closed</div>
                  <div className="text-[10px] text-[var(--theme-text-muted)] truncate w-full">
                    {recentlyClosedCount > 0
                      ? lastClosedTabTitle || `${recentlyClosedCount} closed`
                      : 'None yet'}
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Settings & Privacy Controls */}
          <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] p-3.5 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Settings &amp; Privacy
            </div>

            {onChangeSiteComfortMode && !isHomePage && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--theme-border)]">
                <div>
                  <div className="text-xs font-semibold">Site Reading Comfort</div>
                  <div className="text-[10.5px] text-[var(--theme-text-muted)]">
                    Remembered per website domain along with your zoom level
                  </div>
                </div>
                <div className="inline-flex items-center rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] p-0.5">
                  {(
                    [
                      { id: 'original', label: 'Normal', icon: Sun },
                      { id: 'warm', label: 'Warm', icon: SunDim },
                      { id: 'night', label: 'Night', icon: Moon },
                      { id: 'contrast', label: 'Crisp', icon: Sparkles },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = siteComfortMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeSiteComfortMode(opt.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          active
                            ? 'bg-[var(--theme-accent)] text-white'
                            : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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
    const activeGroupObj =
      bmFilterGroup !== 'all' && bmFilterGroup !== 'ungrouped'
        ? groupMap.get(bmFilterGroup)
        : undefined;

    return (
      <div
        data-testid={`browser-bookmarks-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-2xl mx-auto space-y-3">
          {/* Header */}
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
                <Bookmark className="w-3.5 h-3.5 text-amber-500" />
                Bookmarks &amp; Groups ({bookmarks.length})
              </h3>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid={`bm-new-group-toggle-${tabId}`}
                onClick={() => setBmNewGroupOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-amber-500" />
                <span>New Group</span>
              </button>
              <button
                type="button"
                data-testid={`bm-add-new-btn-${tabId}`}
                onClick={() =>
                  setBmEditingItem({
                    title: !isHomePage && effectiveUrl ? currentTitle : '',
                    url: !isHomePage && effectiveUrl ? effectiveUrl : '',
                    // Default to the last group where a bookmark was actually stored (#22)
                    groupId: defaultBookmarkGroupId,
                    notes: '',
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
              <button
                type="button"
                data-testid={`bm-batch-select-toggle-${tabId}`}
                onClick={() => {
                  setBmSelectMode((v) => {
                    if (v) {
                      setBmSelectedIds([]);
                      setBmBatchMenuOpen(false);
                    }
                    return !v;
                  });
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                  bmSelectMode || bmSelectedIds.length > 0
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{bmSelectMode ? 'Selecting' : 'Select'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>

          {/* Inline Create Group Form */}
          {bmNewGroupOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!bmNewGroupName.trim()) return;
                const created = onCreateBookmarkGroup(bmNewGroupName.trim(), bmNewGroupColor);
                // Do not auto-switch default bookmark storage target when simply creating a group (#22)
                if (created) {
                  setBmNewGroupName('');
                }
                setBmNewGroupOpen(false);
              }}
              data-testid={`bm-new-group-form-${tabId}`}
              className="p-3 rounded-xl border border-amber-500/40 bg-[var(--theme-bg-elevated)] space-y-2"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  data-testid={`bm-new-group-input-${tabId}`}
                  value={bmNewGroupName}
                  onChange={(e) => setBmNewGroupName(e.target.value)}
                  placeholder="Group name (e.g. Taxation, Research, Portals...)"
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  data-testid={`bm-new-group-submit-${tabId}`}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  Create Group
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-[var(--theme-text-muted)] mr-1">
                  Color:
                </span>
                {BOOKMARK_GROUP_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setBmNewGroupColor(c.id)}
                    aria-label={c.label}
                    className={`w-4 h-4 rounded-full ${c.swatchClass} cursor-pointer ${
                      bmNewGroupColor === c.id ? 'ring-2 ring-offset-1 ring-[var(--theme-accent)]' : 'opacity-70'
                    }`}
                  />
                ))}
              </div>
            </form>
          )}

          {/* Group Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            <button
              type="button"
              onClick={() => setBmFilterGroup('all')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                bmFilterGroup === 'all'
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
              }`}
            >
              All ({bookmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setBmFilterGroup('ungrouped')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                bmFilterGroup === 'ungrouped'
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
              }`}
            >
              Ungrouped ({bookmarks.filter((b) => !b.groupId).length})
            </button>
            {bookmarkGroups.map((grp) => {
              const colorMeta =
                BOOKMARK_GROUP_COLORS.find((c) => c.id === grp.color) || BOOKMARK_GROUP_COLORS[0];
              const count = bookmarks.filter((b) => b.groupId === grp.id).length;
              const selected = bmFilterGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  data-testid={`bm-group-tab-${grp.id}`}
                  onClick={() => setBmFilterGroup(grp.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)]'
                      : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${colorMeta.swatchClass}`} />
                  <span>{grp.name}</span>
                  <span className="text-[10px] font-mono opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Active Group Rename / Delete Strip */}
          {activeGroupObj && (
            <div className="px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between gap-2 text-xs">
              {bmEditingGroupId === activeGroupObj.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdateBookmarkGroup(activeGroupObj.id, { name: bmEditGroupName });
                    setBmEditingGroupId(null);
                  }}
                  className="flex items-center gap-1.5 flex-1"
                >
                  <input
                    type="text"
                    value={bmEditGroupName}
                    onChange={(e) => setBmEditGroupName(e.target.value)}
                    className="flex-1 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <span className="font-semibold">Group: {activeGroupObj.name}</span>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBmEditingGroupId(activeGroupObj.id);
                    setBmEditGroupName(activeGroupObj.name);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium cursor-pointer"
                >
                  <Pencil className="w-3 h-3" /> Rename
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteBookmarkGroup(activeGroupObj.id, false);
                    setBmFilterGroup('all');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/30 text-rose-500 text-[11px] font-medium hover:bg-rose-500/10 cursor-pointer"
                  title="Delete group and keep bookmarks ungrouped"
                >
                  <Trash2 className="w-3 h-3" /> Delete Group
                </button>
              </div>
            </div>
          )}

          {/* Search Bar */}
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
            <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
            <input
              type="text"
              value={bmSearch}
              onChange={(e) => setBmSearch(e.target.value)}
              placeholder="Search bookmarks by title, URL, or note..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>

          {/* Inline Add / Edit Bookmark Form */}
          {bmEditingItem && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!bmEditingItem.url.trim()) return;
                onUpsertBookmark({
                  id: bmEditingItem.id,
                  title: bmEditingItem.title.trim() || extractDomainHost(bmEditingItem.url),
                  url: bmEditingItem.url.trim(),
                  groupId: bmEditingItem.groupId || undefined,
                  notes: bmEditingItem.notes,
                });
                setBmEditingItem(null);
              }}
              data-testid={`bm-edit-form-${tabId}`}
              className="p-3.5 rounded-xl border border-[var(--theme-accent)]/45 bg-[var(--theme-bg-elevated)] space-y-2.5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">
                  {bmEditingItem.id ? 'Edit Bookmark' : 'Add Bookmark'}
                </span>
                <button
                  type="button"
                  onClick={() => setBmEditingItem(null)}
                  className="p-1 text-[var(--theme-text-muted)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  data-testid={`bm-edit-title-${tabId}`}
                  value={bmEditingItem.title}
                  onChange={(e) =>
                    setBmEditingItem((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                  placeholder="Bookmark title"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
                />
                <input
                  type="text"
                  data-testid={`bm-edit-url-${tabId}`}
                  value={bmEditingItem.url}
                  onChange={(e) =>
                    setBmEditingItem((prev) => (prev ? { ...prev, url: e.target.value } : prev))
                  }
                  placeholder="https://example.com"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-[var(--theme-accent)]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  data-testid={`bm-edit-group-${tabId}`}
                  value={bmEditingItem.groupId}
                  onChange={(e) =>
                    setBmEditingItem((prev) => (prev ? { ...prev, groupId: e.target.value } : prev))
                  }
                  aria-label="Bookmark group"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                >
                  <option value="">Ungrouped</option>
                  {bookmarkGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      Group: {g.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={bmEditingItem.notes}
                  onChange={(e) =>
                    setBmEditingItem((prev) => (prev ? { ...prev, notes: e.target.value } : prev))
                  }
                  placeholder="Optional note..."
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBmEditingItem(null)}
                  className="px-3 py-1 rounded-lg border border-[var(--theme-border)] text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid={`bm-edit-save-${tabId}`}
                  className="px-3 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Save Bookmark
                </button>
              </div>
            </form>
          )}

          {/* Multiple Batch Actions Bar & Menu */}
          {(bmSelectMode || bmSelectedIds.length > 0) && (
            <div
              data-testid={`bm-batch-bar-${tabId}`}
              className="p-2.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <span>{bmSelectedIds.length} selected</span>
                  <button
                    type="button"
                    data-testid={`bm-batch-select-all-${tabId}`}
                    onClick={() =>
                      setBmSelectedIds(
                        bmSelectedIds.length === filteredBookmarks.length
                          ? []
                          : filteredBookmarks.map((b) => b.id)
                      )
                    }
                    className="px-2 py-0.5 rounded-md border border-indigo-500/35 bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer"
                  >
                    {bmSelectedIds.length === filteredBookmarks.length ? 'Clear All' : 'Select All'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={bmSelectedIds.length === 0}
                    data-testid={`bm-batch-actions-menu-btn-${tabId}`}
                    onClick={() => setBmBatchMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Batch Actions ({bmSelectedIds.length})</span>
                  </button>
                  <button
                    type="button"
                    disabled={bmSelectedIds.length === 0}
                    data-testid={`bm-batch-delete-btn-${tabId}`}
                    onClick={() => {
                      onBatchDeleteBookmarks(bmSelectedIds);
                      setBmSelectedIds([]);
                      setBmBatchMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-300 hover:text-white disabled:opacity-40 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>

              {bmBatchMenuOpen && bmSelectedIds.length > 0 && (
                <div
                  data-testid={`bm-batch-actions-menu-${tabId}`}
                  className="pt-2 border-t border-indigo-500/25 flex flex-wrap items-center gap-1.5"
                >
                  <div className="inline-flex items-center gap-1 bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] rounded-lg px-2 py-1">
                    <FolderInput className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <select
                      data-testid={`bm-batch-move-select-${tabId}`}
                      value={bmBatchMoveTarget}
                      onChange={(e) => setBmBatchMoveTarget(e.target.value)}
                      aria-label="Target bookmark group"
                      className="bg-transparent text-[11px] font-semibold focus:outline-none"
                    >
                      <option value="">Ungrouped</option>
                      {bookmarkGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid={`bm-batch-move-apply-${tabId}`}
                      onClick={() => {
                        onBatchMoveBookmarks(bmSelectedIds, bmBatchMoveTarget || undefined);
                        setBmSelectedIds([]);
                        setBmBatchMenuOpen(false);
                      }}
                      className="px-2 py-0.5 rounded bg-amber-600 text-white text-[10.5px] font-bold cursor-pointer"
                    >
                      Move
                    </button>
                  </div>

                  <button
                    type="button"
                    data-testid={`bm-batch-open-tabs-${tabId}`}
                    onClick={() => {
                      onBatchOpenBookmarksInTabs(selectedBookmarkObjects);
                      setBmSelectedIds([]);
                      setBmBatchMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Open in Tabs
                  </button>

                  <button
                    type="button"
                    data-testid={`bm-batch-open-split-${tabId}`}
                    onClick={() => {
                      onBatchOpenBookmarksInSplit(selectedBookmarkObjects);
                      setBmSelectedIds([]);
                      setBmBatchMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer"
                  >
                    <Columns2 className="w-3 h-3" /> Open in Split
                  </button>

                  <button
                    type="button"
                    data-testid={`bm-batch-clip-note-${tabId}`}
                    onClick={() => {
                      onBatchClipBookmarksToNote(selectedBookmarkObjects);
                      setBmSelectedIds([]);
                      setBmBatchMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-emerald-500 text-[11px] font-semibold cursor-pointer"
                  >
                    <FilePlus2 className="w-3 h-3 text-emerald-500" /> Clip to Note
                  </button>

                  <button
                    type="button"
                    data-testid={`bm-batch-export-${tabId}`}
                    onClick={() => {
                      onBatchExportBookmarks(bmSelectedIds);
                      setBmBatchMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-sky-500 text-[11px] font-semibold cursor-pointer"
                  >
                    <Download className="w-3 h-3 text-sky-500" /> Export JSON
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Bookmarks List */}
          {filteredBookmarks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)]">
              No bookmarks in this view. Tap the star in the address bar to save pages into groups.
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredBookmarks.map((bm) => {
                const isSelected = bmSelectedIds.includes(bm.id);
                const grp = bm.groupId ? groupMap.get(bm.groupId) : undefined;
                const grpColor = grp
                  ? BOOKMARK_GROUP_COLORS.find((c) => c.id === grp.color) || BOOKMARK_GROUP_COLORS[0]
                  : null;

                return (
                  <div
                    key={bm.id}
                    data-testid={`bm-row-${bm.id}`}
                    onContextMenu={(e) => {
                      if (!onOpenContextMenu) return;
                      e.preventDefault();
                      onOpenContextMenu({ url: bm.url, title: bm.title, source: 'bookmark' });
                    }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/10'
                        : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={isSelected ? `Deselect ${bm.title}` : `Select ${bm.title}`}
                      data-testid={`bm-check-${bm.id}`}
                      onClick={() => {
                        if (!bmSelectMode) setBmSelectMode(true);
                        toggleSelectBookmark(bm.id);
                      }}
                      className={`p-0.5 rounded cursor-pointer shrink-0 ${
                        isSelected ? 'text-indigo-500' : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                      }`}
                    >
                      {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (bmSelectMode) {
                          toggleSelectBookmark(bm.id);
                        } else {
                          onNavigateUrl(bm.url);
                        }
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold truncate">{bm.title}</span>
                        {grp && grpColor && (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${grpColor.badgeClass}`}
                          >
                            {grp.name}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--theme-text-muted)] truncate">
                        {bm.url}
                      </div>
                      {bm.notes && (
                        <div className="text-[10.5px] text-[var(--theme-text-secondary)] truncate mt-0.5">
                          {bm.notes}
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      data-testid={`bm-edit-btn-${bm.id}`}
                      onClick={() =>
                        setBmEditingItem({
                          id: bm.id,
                          title: bm.title,
                          url: bm.url,
                          groupId: bm.groupId || '',
                          notes: bm.notes || '',
                        })
                      }
                      title="Edit bookmark & group"
                      className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-surface)] hover:text-[var(--theme-accent)] cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {onOpenContextMenu && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenContextMenu({ url: bm.url, title: bm.title, source: 'bookmark' })
                        }
                        title="More actions"
                        className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-surface)] cursor-pointer shrink-0"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(bm.url)}
                      title="Delete bookmark"
                      className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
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
    const unsavedLibraryCount = downloads.filter((d) => !d.savedToLibrary).length;
    return (
      <div
        data-testid={`browser-downloads-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
      >
        <div className="max-w-2xl mx-auto space-y-3">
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
              {unsavedLibraryCount > 1 && (
                <button
                  type="button"
                  onClick={onSendAllDownloadsToLibrary}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  <Library className="w-3 h-3" /> Send All to Library ({unsavedLibraryCount})
                </button>
              )}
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
              data-testid={`dl-manual-url-input-${tabId}`}
              value={manualDlUrl}
              onChange={(e) => setManualDlUrl(e.target.value)}
              placeholder="Paste a PDF, image, or study file URL to save to Library or Device..."
              className="flex-1 px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
            />
            <button
              type="submit"
              data-testid={`dl-manual-pin-btn-${tabId}`}
              className="px-3 py-1.5 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Add File
            </button>
          </form>

          {downloads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center text-xs text-[var(--theme-text-muted)] space-y-1">
              <div className="font-semibold text-[var(--theme-text-primary)]">
                Downloads Vault is empty
              </div>
              <p>
                Files downloaded in the browser appear here so you can send them directly to your Application Library or save them to Device Gallery / Files.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {downloads.map((rec) => {
                const info = classifyBrowserDownload(rec);
                const isGallery = info.deviceTarget === 'gallery';
                return (
                  <div
                    key={rec.id}
                    data-testid={`dl-item-${rec.id}`}
                    className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 uppercase">
                            {info.extension}
                          </span>
                          <span className="text-xs font-bold truncate">{rec.filename}</span>
                          {rec.savedToLibrary && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold">
                              <Check className="w-2.5 h-2.5" /> In Library
                            </span>
                          )}
                          {rec.deviceSavedTarget && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-semibold">
                              <Check className="w-2.5 h-2.5" /> Saved to {rec.deviceSavedTarget === 'gallery' ? 'Gallery' : 'Files'}
                            </span>
                          )}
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
                        data-testid={`dl-send-library-${rec.id}`}
                        onClick={() => onSendDownloadToLibrary(rec)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          rec.savedToLibrary
                            ? 'border border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <Library className="w-3 h-3" />
                        {rec.savedToLibrary ? 'Saved in Library' : 'Send to Library'}
                      </button>
                      <button
                        type="button"
                        data-testid={`dl-save-device-${rec.id}`}
                        onClick={() => onSaveDownloadToDevice(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-300 hover:text-white text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        {isGallery ? (
                          <ImageIcon className="w-3 h-3" />
                        ) : (
                          <HardDriveDownload className="w-3 h-3" />
                        )}
                        {info.deviceLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDownloadInCanvas(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" /> Open in Canvas
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDownloadExternal(rec.url)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] text-[11px] font-medium hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" /> External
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
