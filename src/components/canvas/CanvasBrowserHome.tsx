import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Clock,
  Download,
  Globe,
  Highlighter,
  History,
  KeyRound,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BROWSER_SEARCH_ENGINES,
  BROWSER_SHORTCUTS_CHANGED_EVENT,
  addCustomBrowserShortcut,
  deleteBrowserShortcut,
  formatBrowserTabTitle,
  getDefaultBrowserShortcuts,
  getFaviconUrlForSite,
  normalizeShortcutAccent,
  readBrowserShortcuts,
  reorderBrowserShortcut,
  updateBrowserShortcut,
  writeBrowserShortcuts,
  type BrowserBookmark,
  type BrowserHistoryEntry,
  type BrowserQuickSite,
  type BrowserSearchEngineId,
} from '../../lib/canvasBrowserEngine';
import type { BrowserDrawerPanel } from './CanvasBrowserDrawers';
import type { BrowserContextTarget } from './CanvasBrowserContextMenu';

const SHORTCUT_ACCENT_OPTIONS = [
  { id: 'sky', label: 'Sky', hex: '#0284c7' },
  { id: 'indigo', label: 'Indigo', hex: '#2563eb' },
  { id: 'emerald', label: 'Emerald', hex: '#059669' },
  { id: 'amber', label: 'Amber', hex: '#d97706' },
  { id: 'rose', label: 'Rose', hex: '#dc2626' },
  { id: 'violet', label: 'Violet', hex: '#7c3aed' },
  { id: 'slate', label: 'Slate', hex: '#475569' },
] as const;

const SHORTCUT_CATEGORY_TABS: Array<{
  id: 'all' | BrowserQuickSite['category'];
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'study', label: 'Study' },
  { id: 'reference', label: 'Reference' },
  { id: 'tools', label: 'Tools' },
];

function ShortcutWebsiteIcon({
  url,
  title,
  badge,
  accent,
  size = 'md',
}: {
  url: string;
  title: string;
  badge: string;
  accent: string;
  size?: 'sm' | 'md';
}) {
  const faviconUrl = getFaviconUrlForSite(url);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const resolvedHex = normalizeShortcutAccent(accent, title + url);
  const showFavicon = Boolean(faviconUrl) && failedUrl !== faviconUrl;
  const isSm = size === 'sm';

  return (
    <div
      data-testid="shortcut-website-icon"
      style={
        showFavicon
          ? {
              borderColor: `${resolvedHex}32`,
              backgroundColor: `${resolvedHex}10`,
            }
          : {
              borderColor: `${resolvedHex}40`,
              backgroundColor: `${resolvedHex}18`,
              color: resolvedHex,
            }
      }
      className={`${
        isSm ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl'
      } border flex items-center justify-center shrink-0 overflow-hidden`}
    >
      {showFavicon ? (
        <span
          className={`${
            isSm ? 'w-5 h-5 rounded-md' : 'w-7 h-7 rounded-lg'
          } bg-white/95 dark:bg-slate-900/90 flex items-center justify-center overflow-hidden`}
        >
          <img
            src={faviconUrl || ''}
            alt={`${title} icon`}
            loading="lazy"
            decoding="async"
            onError={() => setFailedUrl(faviconUrl)}
            className={isSm ? 'w-3.5 h-3.5 object-contain' : 'w-4.5 h-4.5 object-contain'}
          />
        </span>
      ) : (
        <span className={`${isSm ? 'text-[10px]' : 'text-[11px]'} font-extrabold tracking-tight select-none`}>
          {badge || title.slice(0, 2).toUpperCase()}
        </span>
      )}
    </div>
  );
}

interface CanvasBrowserHomeProps {
  tabId: string;
  searchEngine: BrowserSearchEngineId;
  onChangeSearchEngine: (engine: BrowserSearchEngineId) => void;
  bookmarks: BrowserBookmark[];
  historyItems?: BrowserHistoryEntry[];
  onNavigateInput: (rawInput: string) => void;
  onRemoveBookmark: (url: string) => void;
  isNativeAndroidBrowser: boolean;
  onOpenPanel?: (panel: BrowserDrawerPanel) => void;
  onOpenContextMenu?: (target: BrowserContextTarget) => void;
  onOpenTabSwitcher?: () => void;
  passwordCount?: number;
  accountCount?: number;
  downloadCount?: number;
  clipsCount?: number;
  shieldActive?: boolean;
  shieldModeLabel?: string;
}

export function CanvasBrowserHome({
  tabId,
  searchEngine,
  onChangeSearchEngine,
  bookmarks,
  historyItems = [],
  onNavigateInput,
  onOpenPanel,
  onOpenContextMenu,
  onOpenTabSwitcher,
  passwordCount = 0,
  accountCount = 0,
  downloadCount = 0,
  clipsCount = 0,
  shieldActive = true,
  shieldModeLabel = 'Standard',
}: CanvasBrowserHomeProps) {
  const [query, setQuery] = useState('');
  const [engineDropdownOpen, setEngineDropdownOpen] = useState(false);
  const [quickSites, setQuickSites] = useState<BrowserQuickSite[]>(() => readBrowserShortcuts());
  const [categoryFilter, setCategoryFilter] = useState<'all' | BrowserQuickSite['category']>('all');
  const [shortcutsExpanded, setShortcutsExpanded] = useState(false);
  const [customizeMode, setCustomizeMode] = useState(false);
  const [editingShortcut, setEditingShortcut] = useState<{
    id?: string;
    title: string;
    url: string;
    badge: string;
    category: BrowserQuickSite['category'];
    accent: string;
  } | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  const engineWrapRef = useRef<HTMLDivElement | null>(null);
  const longPressRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const activeEngine =
    BROWSER_SEARCH_ENGINES.find((e) => e.id === searchEngine) || BROWSER_SEARCH_ENGINES[0];

  useEffect(() => {
    if (!engineDropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!engineWrapRef.current?.contains(e.target as Node)) {
        setEngineDropdownOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [engineDropdownOpen]);

  useEffect(() => {
    const syncShortcuts = () => setQuickSites(readBrowserShortcuts());
    window.addEventListener(BROWSER_SHORTCUTS_CHANGED_EVENT, syncShortcuts);
    return () => {
      window.removeEventListener(BROWSER_SHORTCUTS_CHANGED_EVENT, syncShortcuts);
      if (longPressRef.current) window.clearTimeout(longPressRef.current);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onNavigateInput(trimmed);
  };

  const openAddShortcutForm = () => {
    setShortcutError(null);
    setCustomizeMode(true);
    setShortcutsExpanded(true);
    setCategoryFilter('all');
    setEditingShortcut({
      title: '',
      url: '',
      badge: '',
      category: 'study',
      accent: SHORTCUT_ACCENT_OPTIONS[0].hex,
    });
  };

  const openEditShortcutForm = (site: BrowserQuickSite) => {
    setShortcutError(null);
    setCustomizeMode(true);
    setShortcutsExpanded(true);
    setEditingShortcut({
      id: site.id,
      title: site.title,
      url: site.url,
      badge: site.badge,
      category: site.category,
      accent: normalizeShortcutAccent(site.accent, site.title + site.url),
    });
  };

  const handleSaveShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShortcut) return;
    if (!editingShortcut.title.trim()) {
      setShortcutError('Please enter a shortcut name.');
      return;
    }
    if (!editingShortcut.url.trim()) {
      setShortcutError('Please enter a valid website URL (e.g. ncert.nic.in).');
      return;
    }
    let next: BrowserQuickSite[];
    if (editingShortcut.id) {
      const updated = updateBrowserShortcut(quickSites, editingShortcut.id, {
        title: editingShortcut.title,
        url: editingShortcut.url,
        accent: editingShortcut.accent,
        badge: editingShortcut.badge,
      });
      if (!updated.updated) {
        setShortcutError('Enter a valid http(s) website URL.');
        return;
      }
      next = updated.shortcuts.map((s) =>
        s.id === editingShortcut.id ? { ...s, category: editingShortcut.category } : s
      );
    } else {
      const added = addCustomBrowserShortcut(quickSites, {
        title: editingShortcut.title,
        url: editingShortcut.url,
        accent: editingShortcut.accent,
        badge: editingShortcut.badge,
      });
      if (!added || !added.added) {
        setShortcutError('Enter a valid http(s) website URL.');
        return;
      }
      const addedId = added.added.id;
      next = added.shortcuts.map((s) =>
        s.id === addedId ? { ...s, category: editingShortcut.category } : s
      );
    }
    setQuickSites(next);
    writeBrowserShortcuts(next);
    setEditingShortcut(null);
    setShortcutError(null);
  };

  const handleDeleteShortcut = (id: string) => {
    const next = deleteBrowserShortcut(quickSites, id);
    setQuickSites(next);
    writeBrowserShortcuts(next);
    if (editingShortcut?.id === id) setEditingShortcut(null);
  };

  const handleMoveShortcut = (id: string, direction: 'left' | 'right') => {
    const next = reorderBrowserShortcut(quickSites, id, direction);
    setQuickSites(next);
    writeBrowserShortcuts(next);
  };

  const handleResetShortcuts = () => {
    const defaults = getDefaultBrowserShortcuts();
    setQuickSites(defaults);
    writeBrowserShortcuts(defaults);
    setEditingShortcut(null);
    setShortcutError(null);
  };

  const filteredShortcuts = useMemo(() => {
    if (categoryFilter === 'all') return quickSites;
    return quickSites.filter((s) => s.category === categoryFilter);
  }, [categoryFilter, quickSites]);

  const visibleShortcuts =
    shortcutsExpanded || customizeMode ? filteredShortcuts : filteredShortcuts.slice(0, 8);

  const recentVisits = useMemo(() => historyItems.slice(0, 4), [historyItems]);

  return (
    <div
      data-testid={`browser-home-${tabId}`}
      className="flex-1 overflow-y-auto px-4 sm:px-7 py-6 sm:py-9 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] flex flex-col items-center @container"
    >
      <div className="w-full max-w-[820px] my-auto space-y-6">
        {/* Clean Editorial Header */}
        <header className="flex flex-col items-center text-center gap-1.5">
          <div className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/25 flex items-center justify-center shadow-2xs">
              <Globe className="w-4.5 h-4.5 text-[var(--theme-accent)]" />
            </div>
            <h2 className="font-display font-bold text-xl tracking-tight text-[var(--theme-text-primary)]">
              BELIVER Browser
            </h2>
          </div>
          <p className="text-xs text-[var(--theme-text-muted)] max-w-md">
            Distraction-free web research with per-site reading comfort, instant tab search, and study clips.
          </p>
        </header>

        {/* Unified Omnibar with Search Engine Switcher */}
        <form onSubmit={handleSubmit} className="relative w-full max-w-2xl mx-auto">
          <div className="flex items-center gap-1.5 rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] px-2 py-1.5 shadow-sm focus-within:border-[var(--theme-accent)] focus-within:ring-2 focus-within:ring-[var(--theme-accent)]/15 transition-all">
            <div ref={engineWrapRef} className="relative shrink-0">
              <button
                type="button"
                data-testid={`browser-home-engine-trigger-${tabId}`}
                onClick={() => setEngineDropdownOpen((v) => !v)}
                title={`Search engine: ${activeEngine.label}`}
                aria-label={`Search engine: ${activeEngine.label}`}
                aria-expanded={engineDropdownOpen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--theme-bg-surface)] border border-[var(--theme-border)] hover:border-[var(--theme-accent)] text-[11px] font-semibold text-[var(--theme-text-secondary)] cursor-pointer transition-colors"
              >
                <Search className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
                <span>{activeEngine.shortLabel}</span>
                <ChevronDown className="w-3 h-3 text-[var(--theme-text-muted)]" />
              </button>

              {engineDropdownOpen && (
                <div
                  data-testid={`browser-home-engine-menu-${tabId}`}
                  className="absolute left-0 top-full mt-1.5 w-48 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-xl p-1 z-30"
                >
                  {BROWSER_SEARCH_ENGINES.map((eng) => {
                    const selected = eng.id === searchEngine;
                    return (
                      <button
                        key={eng.id}
                        type="button"
                        data-testid={`browser-home-engine-${eng.id}`}
                        onClick={() => {
                          onChangeSearchEngine(eng.id);
                          setEngineDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left cursor-pointer ${
                          selected
                            ? 'bg-[var(--theme-accent)]/12 text-[var(--theme-accent)] font-semibold'
                            : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
                        }`}
                      >
                        <span>{eng.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <input
              type="text"
              data-testid={`browser-home-search-input-${tabId}`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search with ${activeEngine.label} or enter website URL...`}
              className="flex-1 min-w-0 bg-transparent px-1.5 py-1.5 text-sm text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none"
            />

            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="submit"
              data-testid={`browser-home-search-submit-${tabId}`}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer shrink-0"
            >
              <span>Go</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>

        {/* Clean Workspace Utility Bar (Zero box-in-box clutter, crisp horizontal rhythm) */}
        {onOpenPanel && (
          <nav
            aria-label="Browser library and vaults"
            data-testid={`browser-home-vault-strip-${tabId}`}
            className="flex flex-wrap items-center justify-center gap-1.5 pb-1 border-b border-[var(--theme-border)]/70"
          >
            <button
              type="button"
              data-testid={`browser-home-open-clips-${tabId}`}
              onClick={() => onOpenPanel('clips')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] transition-colors cursor-pointer"
            >
              <Highlighter className="w-3.5 h-3.5 text-amber-500" />
              <span>Clips</span>
              <span className="text-[11px] font-mono text-[var(--theme-text-muted)] tabular-nums">
                {clipsCount}
              </span>
            </button>

            <button
              type="button"
              data-testid={`browser-home-open-bookmarks-${tabId}`}
              onClick={() => onOpenPanel('bookmarks')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] transition-colors cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 text-amber-500" />
              <span>Bookmarks</span>
              <span className="text-[11px] font-mono text-[var(--theme-text-muted)] tabular-nums">
                {bookmarks.length}
              </span>
            </button>

            <button
              type="button"
              data-testid={`browser-home-open-history-${tabId}`}
              onClick={() => onOpenPanel('history')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] transition-colors cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-sky-500" />
              <span>History</span>
              {historyItems.length > 0 && (
                <span className="text-[11px] font-mono text-[var(--theme-text-muted)] tabular-nums">
                  {historyItems.length}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid={`browser-home-open-downloads-${tabId}`}
              onClick={() => onOpenPanel('downloads')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>Downloads</span>
              {downloadCount > 0 && (
                <span className="text-[11px] font-mono text-[var(--theme-text-muted)] tabular-nums">
                  {downloadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid={`browser-home-open-passwords-${tabId}`}
              onClick={() => onOpenPanel('passwords')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
              <span>Passwords</span>
              {passwordCount > 0 && (
                <span className="text-[11px] font-mono text-[var(--theme-text-muted)] tabular-nums">
                  {passwordCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid={`browser-home-open-accounts-${tabId}`}
              onClick={() => onOpenPanel('accounts')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] transition-colors cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-sky-500" />
              <span>Accounts</span>
              {accountCount > 0 && (
                <span className="text-[11px] font-mono text-[var(--theme-text-muted)] tabular-nums">
                  {accountCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid={`browser-home-open-shield-${tabId}`}
              onClick={() => onOpenPanel('shield')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] transition-colors cursor-pointer"
            >
              {shieldActive ? (
                <Shield className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <ShieldOff className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
              )}
              <span>{shieldActive ? `Shield · ${shieldModeLabel}` : 'Shield Off'}</span>
            </button>

            {onOpenTabSwitcher && (
              <button
                type="button"
                data-testid={`browser-home-open-switcher-${tabId}`}
                onClick={onOpenTabSwitcher}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--theme-accent)] hover:bg-[var(--theme-accent)]/10 transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Jump to Tab</span>
                <kbd className="hidden @[500px]:inline font-mono text-[10px] text-[var(--theme-text-muted)]">
                  Ctrl+K
                </kbd>
              </button>
            )}
          </nav>
        )}

        {/* Pinned Shortcuts with Clean Category Filter */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <h3 className="text-xs font-semibold text-[var(--theme-text-secondary)] shrink-0">
                Quick Sites
              </h3>
              <div
                role="tablist"
                aria-label="Filter shortcuts by category"
                className="inline-flex items-center rounded-lg bg-[var(--theme-bg-elevated)] p-0.5 border border-[var(--theme-border)]/70"
              >
                {SHORTCUT_CATEGORY_TABS.map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`browser-home-cat-${cat.id}`}
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] font-semibold shadow-2xs'
                          : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {filteredShortcuts.length > 8 && !customizeMode && (
                <button
                  type="button"
                  onClick={() => setShortcutsExpanded((v) => !v)}
                  className="px-2 py-1 rounded-lg border border-[var(--theme-border)] text-[11px] font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
                >
                  {shortcutsExpanded ? 'Less' : `All (${filteredShortcuts.length})`}
                </button>
              )}
              <button
                type="button"
                data-testid={`browser-shortcut-add-btn-${tabId}`}
                onClick={openAddShortcutForm}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer"
              >
                <Plus className="w-3 h-3 text-[var(--theme-accent)]" />
                <span>Add</span>
              </button>
              <button
                type="button"
                data-testid={`browser-shortcut-customize-btn-${tabId}`}
                onClick={() => {
                  setCustomizeMode((v) => !v);
                  if (customizeMode) setEditingShortcut(null);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  customizeMode
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                }`}
              >
                {customizeMode ? <Check className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
                <span>{customizeMode ? 'Done' : 'Edit'}</span>
              </button>
              {customizeMode && (
                <button
                  type="button"
                  data-testid={`browser-shortcut-reset-btn-${tabId}`}
                  onClick={handleResetShortcuts}
                  title="Restore default shortcuts"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-amber-500/50 text-[11px] font-medium text-[var(--theme-text-muted)] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {editingShortcut && (
            <form
              onSubmit={handleSaveShortcut}
              data-testid={`browser-shortcut-editor-${tabId}`}
              className="p-3.5 rounded-2xl border border-[var(--theme-accent)]/40 bg-[var(--theme-bg-elevated)] space-y-2.5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">
                  {editingShortcut.id ? 'Edit Shortcut' : 'Add Shortcut'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingShortcut(null);
                    setShortcutError(null);
                  }}
                  aria-label="Close shortcut editor"
                  className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
                <input
                  type="text"
                  data-testid={`browser-shortcut-title-input-${tabId}`}
                  value={editingShortcut.title}
                  onChange={(e) =>
                    setEditingShortcut((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                  placeholder="Shortcut name (e.g. ICAI BOS)"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
                />
                <input
                  type="text"
                  data-testid={`browser-shortcut-url-input-${tabId}`}
                  value={editingShortcut.url}
                  onChange={(e) =>
                    setEditingShortcut((prev) => (prev ? { ...prev, url: e.target.value } : prev))
                  }
                  placeholder="https://boslive.icai.org"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-[var(--theme-accent)]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    aria-label="Shortcut category"
                    value={editingShortcut.category}
                    onChange={(e) =>
                      setEditingShortcut((prev) =>
                        prev
                          ? { ...prev, category: e.target.value as BrowserQuickSite['category'] }
                          : prev
                      )
                    }
                    className="px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium focus:outline-none focus:border-[var(--theme-accent)]"
                  >
                    <option value="study">Study</option>
                    <option value="reference">Reference</option>
                    <option value="tools">Tools</option>
                  </select>
                  <input
                    type="text"
                    maxLength={3}
                    value={editingShortcut.badge}
                    onChange={(e) =>
                      setEditingShortcut((prev) =>
                        prev ? { ...prev, badge: e.target.value.toUpperCase() } : prev
                      )
                    }
                    placeholder="Icon"
                    className="w-14 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-bold uppercase focus:outline-none focus:border-[var(--theme-accent)]"
                  />
                  <div className="flex items-center gap-1 flex-wrap">
                    {SHORTCUT_ACCENT_OPTIONS.map((opt) => {
                      const active = editingShortcut.accent.toLowerCase() === opt.hex.toLowerCase();
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setEditingShortcut((prev) => (prev ? { ...prev, accent: opt.hex } : prev))
                          }
                          aria-label={`Accent ${opt.label}`}
                          title={opt.label}
                          style={{ backgroundColor: opt.hex }}
                          className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                            active ? 'ring-2 ring-offset-2 ring-[var(--theme-accent)] scale-110' : 'opacity-75 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  data-testid={`browser-shortcut-save-btn-${tabId}`}
                  className="px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Save Shortcut
                </button>
              </div>

              {shortcutError && <div className="text-[11px] text-rose-500 font-medium">{shortcutError}</div>}
            </form>
          )}

          {visibleShortcuts.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--theme-text-muted)] rounded-xl border border-dashed border-[var(--theme-border)]">
              No shortcuts in this category yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 @[460px]:grid-cols-3 @[680px]:grid-cols-4 gap-2">
              {visibleShortcuts.map((site, idx) => (
                <div
                  key={site.id}
                  onContextMenu={(e) => {
                    if (!onOpenContextMenu || customizeMode) return;
                    e.preventDefault();
                    onOpenContextMenu({ url: site.url, title: site.title, source: 'shortcut' });
                  }}
                  onPointerDown={(e) => {
                    if (!onOpenContextMenu || customizeMode || e.pointerType !== 'touch') return;
                    longPressFiredRef.current = false;
                    if (longPressRef.current) window.clearTimeout(longPressRef.current);
                    longPressRef.current = window.setTimeout(() => {
                      longPressFiredRef.current = true;
                      onOpenContextMenu({ url: site.url, title: site.title, source: 'shortcut' });
                    }, 460);
                  }}
                  onPointerUp={() => {
                    if (longPressRef.current) {
                      window.clearTimeout(longPressRef.current);
                      longPressRef.current = null;
                    }
                  }}
                  onPointerCancel={() => {
                    if (longPressRef.current) {
                      window.clearTimeout(longPressRef.current);
                      longPressRef.current = null;
                    }
                  }}
                  className="group relative flex items-center gap-2.5 p-2.5 rounded-xl border border-[var(--theme-border)]/85 bg-[var(--theme-bg-elevated)]/65 hover:border-[var(--theme-accent)]/55 hover:bg-[var(--theme-bg-elevated)] transition-colors"
                >
                  <button
                    type="button"
                    data-testid={`browser-quick-site-${site.id}`}
                    onClick={() => {
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      if (customizeMode) {
                        openEditShortcutForm(site);
                      } else {
                        onNavigateInput(site.url);
                      }
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <ShortcutWebsiteIcon
                      url={site.url}
                      title={site.title}
                      badge={site.badge}
                      accent={site.accent}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">{site.title}</div>
                      <div className="text-[10.5px] font-mono text-[var(--theme-text-muted)] truncate">
                        {site.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                      </div>
                    </div>
                  </button>

                  {customizeMode ? (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Move shortcut ${site.title} left`}
                        onClick={() => handleMoveShortcut(site.id, 'left')}
                        className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === visibleShortcuts.length - 1}
                        aria-label={`Move shortcut ${site.title} right`}
                        onClick={() => handleMoveShortcut(site.id, 'right')}
                        className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit shortcut ${site.title}`}
                        onClick={() => openEditShortcutForm(site)}
                        className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete shortcut ${site.title}`}
                        onClick={() => handleDeleteShortcut(site.id)}
                        className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    onOpenContextMenu && (
                      <button
                        type="button"
                        aria-label={`More actions for ${site.title}`}
                        data-testid={`browser-quick-site-menu-${site.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenContextMenu({ url: site.url, title: site.title, source: 'shortcut' });
                        }}
                        className="p-1 rounded-md text-[var(--theme-text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--theme-text-primary)] cursor-pointer shrink-0"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Continue Studying / Recent Visits Strip (only when real history exists) */}
        {recentVisits.length > 0 && (
          <section
            data-testid={`browser-home-recent-${tabId}`}
            className="space-y-2 pt-2 border-t border-[var(--theme-border)]/70"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--theme-text-secondary)] inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[var(--theme-text-muted)]" />
                Recent Visits
              </h3>
              {onOpenPanel && (
                <button
                  type="button"
                  onClick={() => onOpenPanel('history')}
                  className="text-[11px] font-medium text-[var(--theme-accent)] hover:underline cursor-pointer"
                >
                  All History
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-1.5">
              {recentVisits.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onNavigateInput(entry.url)}
                  className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] border border-transparent hover:border-[var(--theme-border)] text-left transition-colors cursor-pointer min-w-0"
                >
                  <ShortcutWebsiteIcon
                    url={entry.url}
                    title={entry.title}
                    badge={entry.title.slice(0, 2).toUpperCase()}
                    accent="#475569"
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate text-[var(--theme-text-primary)]">
                      {entry.title || formatBrowserTabTitle('', entry.url)}
                    </div>
                    <div className="text-[10.5px] font-mono text-[var(--theme-text-muted)] truncate">
                      {formatBrowserTabTitle('', entry.url)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
