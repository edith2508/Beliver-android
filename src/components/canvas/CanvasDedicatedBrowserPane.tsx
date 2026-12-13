import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FolderPlus,
  Globe,
  HardDrive,
  Home,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogIn,
  Moon,
  MoreVertical,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  ShieldOff,
  Sparkles,
  Star,
  Unlock,
  UserCheck,
  X,
  Youtube,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import type { CanvasTab } from '../../types/study';
import { resolveApiUrl } from '../../lib/apiConfig';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import { addStudioSource } from '../../lib/studyStudioEngine';
import { resolveCanvasStudySettings } from '../../lib/canvasSettingsEngine';
import { extractYouTubeVideoId, sanitizeExternalUrl } from '../../lib/urlHelpers';
import {
  addInnerBrowserTab,
  BROWSER_HOME_SENTINEL,
  closeInnerBrowserTab,
  closeOtherInnerBrowserTabs,
  deleteBrowserTabGroupList,
  deleteOfflineArticleList,
  duplicateInnerBrowserTab,
  evaluateInnerBrowserTabsLifecycle,
  extractInnerBrowserTab,
  formatBrowserTabTitle,
  getFaviconUrlForSite,
  getInnerBrowserActivitySnapshot,
  getStableNativeBrowserKey,
  isBrowserHomeUrl,
  isGoogleAuthUrl,
  isGoogleDriveUrl,
  isGoogleSignInBlockedState,
  isSafeHttpUrl,
  navigateInnerBrowserTab,
  pinSiteToBrowserShortcuts,
  readAdBlockEnabled,
  readBrowserBookmarks,
  readBrowserDownloads,
  readBrowserHistory,
  readBrowserPaneTabs,
  readBrowserShortcuts,
  readBrowserTabGroups,
  readOfflineArticles,
  readPreferredSearchEngine,
  receiveInnerBrowserTab,
  recordBrowserDownloadList,
  recordBrowserHistoryList,
  recordInnerBrowserTabActive,
  removeBrowserDownloadList,
  removeBrowserHistoryEntry,
  resolveBrowserInputToUrl,
  resolveOtherBrowserWindows,
  restoreTabGroupToPaneState,
  saveBrowserTabGroupList,
  saveOfflineArticleList,
  selectInnerBrowserTab,
  stepInnerBrowserTabHistory,
  toggleBrowserBookmarkList,
  toggleInnerBrowserTabLock,
  updateInnerBrowserTabMeta,
  writeAdBlockEnabled,
  writeBrowserBookmarks,
  writeBrowserDownloads,
  writeBrowserHistory,
  writeBrowserPaneTabs,
  writeBrowserShortcuts,
  writeBrowserTabGroups,
  writeOfflineArticles,
  writePreferredSearchEngine,
  type BrowserBookmark,
  type BrowserDownloadRecord,
  type BrowserHistoryEntry,
  type BrowserSearchEngineId,
  type BrowserTabGroup,
  type InnerBrowserPaneState,
  type OfflineWebArticle,
} from '../../lib/canvasBrowserEngine';
import {
  getDeviceMemorySnapshot,
  subscribeDeviceMemoryTelemetry,
  type DeviceMemorySnapshot,
} from '../../lib/deviceMemoryTelemetry';
import {
  addConnectedSiteToAccount,
  addShieldCustomBlockedHost,
  applyShieldModePreset,
  batchDeleteBookmarks,
  batchMoveBookmarksToGroup,
  BOOKMARK_GROUP_COLORS,
  classifyBrowserDownload,
  createBookmarkGroup,
  decryptPasswordEntries,
  deleteAccountRecord,
  deleteBookmarkGroup,
  deletePasswordEntry,
  encryptPasswordEntries,
  exportBookmarksPayload,
  extractDomainHost,
  isShieldEffectiveForSite,
  markPasswordUsed,
  matchAccountsForUrl,
  matchPasswordsForUrl,
  normalizeUrlKey,
  readAccountRecords,
  readBookmarkGroups,
  readLastSavedBookmarkGroupId,
  readPasswordVaultStorage,
  readShieldConfig,
  removeConnectedSiteFromAccount,
  removeShieldCustomBlockedHost,
  resolveDefaultBookmarkGroupId,
  resolveEffectivePrivateDns,
  setShieldPrivateDns,
  SHIELD_MODE_PRESETS,
  toggleShieldHostAllowlist,
  updateBookmarkGroup,
  upsertAccountRecord,
  upsertBookmarkWithGroup,
  upsertPasswordEntry,
  writeAccountRecords,
  writeBookmarkGroups,
  writeLastSavedBookmarkGroupId,
  writePasswordVaultStorage,
  writeShieldConfig,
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
  encodeDnsWireQueryPure,
  parseDnsWireResponsePure,
  type PasswordVaultStorageState,
  type PrivateDnsConnectionTestResult,
  type PrivateDnsConfig,
} from '../../lib/browserVaultEngine';
import {
  consumeSpawnedBrowserWindowTab,
  dispatchMoveTabToBrowserWindow,
  queueSpawnedBrowserWindowTab,
  subscribeBrowserWindowIncomingTabs,
} from '../../lib/canvasBrowserWindowBus';
import {
  isNativeBrowserAvailable,
  nativeBrowserClearCookiesAndData,
  nativeBrowserClearHistory,
  nativeBrowserSetPrivateDns,
  nativeBrowserSetShieldConfig,
  nativeBrowserTestPrivateDns,
  nativeBrowserCloseTab,
  nativeBrowserExtractPage,
  nativeBrowserFindInPage,
  nativeBrowserFindNext,
  nativeBrowserGoBack,
  nativeBrowserGoForward,
  nativeBrowserHideTab,
  nativeBrowserLoadUrl,
  nativeBrowserReload,
  nativeBrowserRetryGoogleSignIn,
  nativeBrowserSetAdBlock,
  nativeBrowserSetDesktopMode,
  nativeBrowserStop,
  openInAndroidCustomTab,
  openInExternalAndroidBrowser,
  subscribeNativeBrowserContextLink,
  subscribeNativeBrowserDownload,
  subscribeNativeBrowserNewTab,
  subscribeNativeBrowserState,
  type NativeBrowserStateEvent,
} from '../../lib/canvasBrowserBridge';
import {
  notifyWebDriveSlotsLayoutMoved,
  registerWebDriveSlot,
} from './webDriveSessionRegistry';
import { CanvasBrowserHome } from './CanvasBrowserHome';
import {
  CanvasBrowserDrawers,
  type ActiveReaderArticle,
  type BrowserDrawerPanel,
} from './CanvasBrowserDrawers';
import {
  CanvasBrowserContextMenu,
  type BrowserContextTarget,
} from './CanvasBrowserContextMenu';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function BrowserSiteFavicon({ url, isHome, loading }: { url: string; isHome: boolean; loading: boolean }) {
  const [failed, setFailed] = useState(false);
  const faviconUrl = useMemo(() => getFaviconUrlForSite(url), [url]);

  useEffect(() => {
    setFailed(false);
  }, [faviconUrl]);

  if (loading) {
    return <Loader2 className="w-3 h-3 animate-spin text-[var(--theme-accent)] shrink-0" />;
  }
  if (isHome) {
    return <Home className="w-3 h-3 text-[var(--theme-accent)] shrink-0" />;
  }
  if (faviconUrl && !failed) {
    return (
      <img
        src={faviconUrl}
        alt=""
        width={14}
        height={14}
        onError={() => setFailed(true)}
        className="w-3.5 h-3.5 rounded-xs shrink-0 object-contain"
      />
    );
  }
  return <Globe className="w-3 h-3 text-[var(--theme-text-muted)] shrink-0" />;
}

export function CanvasDedicatedBrowserPane({
  tab,
  slotZIndex = 14,
  slotOpacity = 1,
}: {
  tab: CanvasTab;
  slotZIndex?: number;
  slotOpacity?: number;
}) {
  const {
    canvasWorkspace,
    notes,
    updateNote,
    createNote,
    addResource,
    openInCanvas,
    closeCanvasTab,
    updateCanvasTabMeta,
    setActiveSection,
    showToast,
  } = useStudy();

  const canvasSettings = useMemo(() => resolveCanvasStudySettings(canvasWorkspace), [canvasWorkspace]);

  const isNativeAndroidBrowser = isNativeBrowserAvailable();

  const [paneState, setPaneState] = useState<InnerBrowserPaneState>(() => {
    const spawned = consumeSpawnedBrowserWindowTab(tab.entityId);
    if (spawned) {
      return { tabs: [spawned], activeTabId: spawned.id };
    }
    return readBrowserPaneTabs(tab.id, tab.url, tab.title);
  });

  const [searchEngine, setSearchEngine] = useState<BrowserSearchEngineId>(() =>
    readPreferredSearchEngine()
  );
  const [adBlockEnabled, setAdBlockEnabled] = useState<boolean>(() => readAdBlockEnabled());
  const [shieldConfig, setShieldConfig] = useState<BrowserShieldConfig>(() => readShieldConfig());
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(() => readBrowserBookmarks());
  const [bookmarkGroups, setBookmarkGroups] = useState<BrowserBookmarkGroup[]>(() =>
    readBookmarkGroups()
  );
  const [lastSavedBookmarkGroupId, setLastSavedBookmarkGroupId] = useState<string>(() =>
    readLastSavedBookmarkGroupId()
  );
  const defaultBookmarkGroupId = useMemo(
    () => resolveDefaultBookmarkGroupId(bookmarkGroups, lastSavedBookmarkGroupId),
    [bookmarkGroups, lastSavedBookmarkGroupId]
  );
  const [historyItems, setHistoryItems] = useState<BrowserHistoryEntry[]>(() =>
    readBrowserHistory()
  );
  const [offlineArticles, setOfflineArticles] = useState<OfflineWebArticle[]>(() =>
    readOfflineArticles()
  );
  const [downloads, setDownloads] = useState<BrowserDownloadRecord[]>(() =>
    readBrowserDownloads()
  );
  const [tabGroups, setTabGroups] = useState<BrowserTabGroup[]>(() => readBrowserTabGroups());

  // Password Manager & Account Manager state
  const [vaultStorage, setVaultStorage] = useState<PasswordVaultStorageState>(() =>
    readPasswordVaultStorage()
  );
  const [unlockedPasswords, setUnlockedPasswords] = useState<BrowserSavedPassword[]>(() => {
    const st = readPasswordVaultStorage();
    return st.locked ? [] : st.entries || [];
  });
  const activePasscodeRef = useRef<string | null>(null);
  const [accounts, setAccounts] = useState<BrowserAccountRecord[]>(() => readAccountRecords());

  const [drawerPanel, setDrawerPanel] = useState<BrowserDrawerPanel>('none');
  const [studyMenuOpen, setStudyMenuOpen] = useState(false);
  const [tabMenuTargetId, setTabMenuTargetId] = useState<string | null>(null);
  const [contextTarget, setContextTarget] = useState<BrowserContextTarget | null>(null);

  // Interactive Bookmark & Group Popover
  const [bookmarkPopover, setBookmarkPopover] = useState<{
    id?: string;
    title: string;
    url: string;
    groupId: string;
    notes: string;
    creatingGroup: boolean;
    newGroupName: string;
    newGroupColor: BookmarkGroupColor;
  } | null>(null);

  // Omnibar Quick Login Popover
  const [quickLoginPopoverOpen, setQuickLoginPopoverOpen] = useState(false);
  const [quickSaveDraft, setQuickSaveDraft] = useState<{
    open: boolean;
    username: string;
    password: string;
  }>({ open: false, username: '', password: '' });

  const [readerLoading, setReaderLoading] = useState(false);
  const [readerArticle, setReaderArticle] = useState<ActiveReaderArticle | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [dnsTestLoading, setDnsTestLoading] = useState(false);
  const [dnsTestResult, setDnsTestResult] = useState<PrivateDnsConnectionTestResult | null>(null);
  const [reloadNonceMap, setReloadNonceMap] = useState<Record<string, number>>({});
  const [iframeFailedMap, setIframeFailedMap] = useState<Record<string, boolean>>({});
  const [nativeMetaMap, setNativeMetaMap] = useState<
    Record<
      string,
      {
        url: string;
        title: string;
        canGoBack: boolean;
        canGoForward: boolean;
        loading: boolean;
        progress: number;
        isSecure: boolean;
        blockedCount: number;
        error?: string;
      }
    >
  >({});

  const slotElRef = useRef<HTMLDivElement | null>(null);
  const omniInputRef = useRef<HTMLInputElement | null>(null);
  const omniFocusedRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const ownedTabIdsRef = useRef<Set<string>>(new Set(paneState.tabs.map((t) => t.id)));

  useEffect(() => {
    ownedTabIdsRef.current = new Set(paneState.tabs.map((t) => t.id));
  }, [paneState.tabs]);

  // Sync full Shield config (mode, categories, allowlist, custom blocklist) to native Android engine
  useEffect(() => {
    if (isNativeAndroidBrowser) {
      const effectiveEnabled = adBlockEnabled && shieldConfig.mode !== 'off';
      nativeBrowserSetAdBlock(effectiveEnabled);
      nativeBrowserSetShieldConfig({
        enabled: effectiveEnabled,
        mode: shieldConfig.mode,
        categories: shieldConfig.categories,
        allowlistedHosts: shieldConfig.allowlistedHosts,
        customBlockedHosts: shieldConfig.customBlockedHosts,
      });
    }
  }, [adBlockEnabled, shieldConfig, isNativeAndroidBrowser]);

  // Persist inner tabs cleanly per Canvas browser pane
  useEffect(() => {
    writeBrowserPaneTabs(tab.id, paneState);
  }, [tab.id, paneState]);

  // Receive tabs moved live from other BELIVER Browser windows
  useEffect(() => {
    return subscribeBrowserWindowIncomingTabs(tab.id, (incomingTabs) => {
      setDrawerPanel('none');
      setStudyMenuOpen(false);
      setTabMenuTargetId(null);
      setPaneState((prev) => {
        let next = prev;
        for (const t of incomingTabs) {
          next = receiveInnerBrowserTab(next, t);
        }
        writeBrowserPaneTabs(tab.id, next);
        return next;
      });
    });
  }, [tab.id]);

  // Close menus cleanly on Escape
  useEffect(() => {
    if (!studyMenuOpen && !tabMenuTargetId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStudyMenuOpen(false);
        setTabMenuTargetId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studyMenuOpen, tabMenuTargetId]);

  const activeInnerTab = useMemo(() => {
    return (
      paneState.tabs.find((t) => t.id === paneState.activeTabId) || paneState.tabs[0]
    );
  }, [paneState]);

  // 4-Stage Android / Samsung / OnePlus Internal Multi-Tab Browser Lifecycle
  const [deviceMemory, setDeviceMemory] = useState<DeviceMemorySnapshot>(() =>
    getDeviceMemorySnapshot()
  );
  const [innerLifecycleClockMs, setInnerLifecycleClockMs] = useState<number>(() => Date.now());
  const prevSleepingInnerIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const syncMem = () => {
      setDeviceMemory(getDeviceMemorySnapshot());
      setInnerLifecycleClockMs(Date.now());
    };
    return subscribeDeviceMemoryTelemetry(syncMem);
  }, []);

  // Mark ONLY the actively viewed inner tab as touched so restored background tabs boot Cold Dormant (0% battery)
  useEffect(() => {
    if (!activeInnerTab?.id) return;
    recordInnerBrowserTabActive(activeInnerTab.id);
    setInnerLifecycleClockMs(Date.now());
  }, [activeInnerTab?.id]);

  const innerLifecyclePlan = useMemo(
    () =>
      evaluateInnerBrowserTabsLifecycle({
        tabs: paneState.tabs,
        activeTabId: activeInnerTab.id,
        lastActiveAtMap: getInnerBrowserActivitySnapshot(),
        hardwareTier: deviceMemory.hardwareTier,
        pressureLevel: deviceMemory.pressureLevel,
        nowMs: innerLifecycleClockMs,
      }),
    [
      paneState.tabs,
      activeInnerTab.id,
      deviceMemory.hardwareTier,
      deviceMemory.pressureLevel,
      innerLifecycleClockMs,
    ]
  );

  // Low-power sweep timer ONLY when >=1 inner tab is sitting in warm-frozen waiting for grace timeout
  useEffect(() => {
    if (innerLifecyclePlan.counts.warmFrozen === 0 || innerLifecyclePlan.warmSleepAfterMs <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setInnerLifecycleClockMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [innerLifecyclePlan.counts.warmFrozen, innerLifecyclePlan.warmSleepAfterMs]);

  // When an inner tab transitions into Deep Sleep on native Android, immediately release its Chromium WebView RAM
  // while keeping its URL, title, history, zoom & desktop mode intact in paneState for 1-tap wake!
  useEffect(() => {
    const nextSleeping = new Set(innerLifecyclePlan.sleepingInnerTabIds);
    if (isNativeAndroidBrowser) {
      for (const id of nextSleeping) {
        if (!prevSleepingInnerIdsRef.current.has(id)) {
          nativeBrowserCloseTab(getStableNativeBrowserKey(id));
        }
      }
    }
    prevSleepingInnerIdsRef.current = nextSleeping;
  }, [innerLifecyclePlan.sleepingInnerTabIds, isNativeAndroidBrowser]);

  const handleToggleInnerTabLock = useCallback(
    (innerTabId: string) => {
      const target = paneState.tabs.find((t) => t.id === innerTabId);
      if (!target) return;
      const willLock = !target.locked;
      if (willLock) {
        recordInnerBrowserTabActive(innerTabId);
      }
      setPaneState((prev) => toggleInnerBrowserTabLock(prev, innerTabId, willLock));
      setInnerLifecycleClockMs(Date.now());
      showToast(
        willLock
          ? 'Browser tab locked awake — protected from sleep'
          : 'Browser tab unlocked — will freeze & sleep when idle',
        'info'
      );
    },
    [paneState.tabs, showToast]
  );

  const activeNativeKey = getStableNativeBrowserKey(activeInnerTab.id);
  const activeNativeMeta = nativeMetaMap[activeNativeKey];
  const isHomePage = isBrowserHomeUrl(activeInnerTab.url);
  const effectiveUrl = isHomePage
    ? ''
    : (isNativeAndroidBrowser && activeNativeMeta?.url) || activeInnerTab.url;
  const effectiveTitle = isHomePage
    ? 'New Tab'
    : (isNativeAndroidBrowser && activeNativeMeta?.title) || activeInnerTab.title;

  const [omniValue, setOmniValue] = useState<string>(() => (isHomePage ? '' : effectiveUrl));

  useEffect(() => {
    if (!omniFocusedRef.current) {
      setOmniValue(isHomePage ? '' : effectiveUrl);
    }
  }, [activeInnerTab.id, effectiveUrl, isHomePage]);

  // Sync outer Canvas tab title/url with active inner browser tab
  useEffect(() => {
    const desiredTitle = isHomePage
      ? 'Web Browser'
      : formatBrowserTabTitle(effectiveTitle, effectiveUrl);
    const desiredUrl = isHomePage ? BROWSER_HOME_SENTINEL : effectiveUrl;
    if (tab.title !== desiredTitle || tab.url !== desiredUrl) {
      updateCanvasTabMeta(tab.id, {
        title: desiredTitle,
        url: desiredUrl,
      });
    }
  }, [tab.id, tab.title, tab.url, effectiveTitle, effectiveUrl, isHomePage, updateCanvasTabMeta]);

  const otherBrowserWindows = useMemo(
    () => resolveOtherBrowserWindows(canvasWorkspace.tabs, tab.id),
    [canvasWorkspace.tabs, tab.id]
  );

  // Subscribe to native Android WebView state, download, new-tab, and long-press link events
  useEffect(() => {
    if (!isNativeAndroidBrowser) return;

    const unsubState = subscribeNativeBrowserState((ev: NativeBrowserStateEvent) => {
      if (!ownedTabIdsRef.current.has(ev.tabId)) return;
      const innerTabId = ev.tabId;
      setNativeMetaMap((prev) => ({
        ...prev,
        [innerTabId]: {
          url: ev.url || '',
          title: ev.title || '',
          canGoBack: Boolean(ev.canGoBack),
          canGoForward: Boolean(ev.canGoForward),
          loading: Boolean(ev.loading),
          progress: ev.progress ?? 100,
          isSecure: Boolean(ev.isSecure),
          blockedCount: ev.blockedCount ?? 0,
          error: ev.error,
        },
      }));

      if (ev.url && isSafeHttpUrl(ev.url)) {
        setPaneState((prev) =>
          updateInnerBrowserTabMeta(prev, innerTabId, {
            url: ev.url,
            title: ev.title || undefined,
          })
        );
        if (!ev.loading) {
          setHistoryItems((prev) => {
            const next = recordBrowserHistoryList(prev, {
              url: ev.url,
              title: ev.title || undefined,
            });
            writeBrowserHistory(next);
            return next;
          });
        }
      }
    });

    const unsubDownload = subscribeNativeBrowserDownload((ev) => {
      if (!ownedTabIdsRef.current.has(ev.tabId)) return;
      if (ev.url && isSafeHttpUrl(ev.url)) {
        setDownloads((prev) => {
          const next = recordBrowserDownloadList(prev, {
            url: ev.url,
            filename: ev.filename,
            mimeType: ev.mimeType,
            sizeBytes: ev.contentLength,
          });
          writeBrowserDownloads(next);
          return next;
        });
      }
      showToast(`Saved ${ev.filename || 'file'} to Downloads Vault`, 'success');
    });

    const unsubNewTab = subscribeNativeBrowserNewTab((ev) => {
      if (!ownedTabIdsRef.current.has(ev.tabId)) return;
      if (ev.url && isSafeHttpUrl(ev.url)) {
        nativeBrowserHideTab(ev.tabId);
        setPaneState((prev) => addInnerBrowserTab(prev, ev.url));
      }
    });

    const unsubContextLink = subscribeNativeBrowserContextLink((ev) => {
      if (!ownedTabIdsRef.current.has(ev.tabId)) return;
      if (ev.url && isSafeHttpUrl(ev.url)) {
        setContextTarget({
          url: ev.url,
          title: formatBrowserTabTitle('', ev.url),
          source: 'link',
        });
      }
    });

    return () => {
      unsubState();
      unsubDownload();
      unsubNewTab();
      unsubContextLink();
    };
  }, [isNativeAndroidBrowser, showToast]);

  const recordHistoryVisit = useCallback((url: string, title?: string) => {
    if (isBrowserHomeUrl(url)) return;
    setHistoryItems((prev) => {
      const next = recordBrowserHistoryList(prev, { url, title });
      writeBrowserHistory(next);
      return next;
    });
  }, []);

  const resolveTargetPaneFromBrowserPolicy = useCallback((): 'split' | 'dock' | 'floating' => {
    if (canvasSettings.browserLinkOpenPolicy === 'bottom-dock') return 'dock';
    if (canvasSettings.browserLinkOpenPolicy === 'floating') return 'floating';
    return 'split';
  }, [canvasSettings.browserLinkOpenPolicy]);

  const detectedYoutubeVideoId = useMemo(() => {
    return extractYouTubeVideoId(effectiveUrl) || extractYouTubeVideoId(omniValue);
  }, [effectiveUrl, omniValue]);

  const isYoutubePageOrInput = useMemo(() => {
    if (detectedYoutubeVideoId) return true;
    const candidate = (effectiveUrl || omniValue || '').toLowerCase();
    return candidate.includes('youtube.com') || candidate.includes('youtu.be');
  }, [detectedYoutubeVideoId, effectiveUrl, omniValue]);

  const isDrivePageOrInput = useMemo(() => {
    return isGoogleDriveUrl(effectiveUrl) || isGoogleDriveUrl(omniValue);
  }, [effectiveUrl, omniValue]);

  const handleOpenInCanvasDrive = useCallback(
    (overrideUrl?: string, overrideTitle?: string) => {
      setStudyMenuOpen(false);
      setTabMenuTargetId(null);
      const candidate = (overrideUrl || effectiveUrl || omniValue || '').trim();
      const safe = sanitizeExternalUrl(candidate);
      if (!safe || !isGoogleDriveUrl(safe)) {
        showToast('Open a Google Drive, Docs, Sheets, or Slides link first.', 'info');
        return;
      }
      const rawTitle = overrideTitle || effectiveTitle;
      const cleanTitle =
        rawTitle && rawTitle !== 'New Tab' && rawTitle !== 'Web Browser'
          ? formatBrowserTabTitle(rawTitle, safe)
          : 'Google Drive';

      openInCanvas({
        kind: 'web',
        entityId: `drive-viewer-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: cleanTitle,
        url: safe,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
        targetPane: resolveTargetPaneFromBrowserPolicy(),
      });
      showToast(`Opened "${cleanTitle}" in Canvas Drive Viewer`, 'success');
    },
    [
      effectiveTitle,
      effectiveUrl,
      omniValue,
      openInCanvas,
      resolveTargetPaneFromBrowserPolicy,
      showToast,
      tab.subjectId,
      tab.topicId,
    ]
  );

  const handleSendYoutubeToPlayer = useCallback(
    (overrideUrl?: string, overrideTitle?: string) => {
      setStudyMenuOpen(false);
      setTabMenuTargetId(null);
      const rawCandidate = overrideUrl || effectiveUrl || omniValue;
      const ytId = extractYouTubeVideoId(rawCandidate);
      const targetUrl = ytId
        ? `https://www.youtube.com/watch?v=${ytId}`
        : rawCandidate && (rawCandidate.includes('youtube.com') || rawCandidate.includes('youtu.be'))
          ? rawCandidate
          : 'https://www.youtube.com/watch?v=8mAITcNt710';
      const resolvedId = ytId || extractYouTubeVideoId(targetUrl) || `yt-${Date.now()}`;
      const rawTitle = overrideTitle || effectiveTitle;
      const cleanTitle =
        rawTitle && rawTitle !== 'New Tab' && rawTitle !== 'Web Browser'
          ? formatBrowserTabTitle(rawTitle, targetUrl)
          : `YouTube Lecture (${resolvedId})`;

      openInCanvas({
        kind: 'youtube',
        entityId: `yt-browser-${resolvedId}`,
        title: cleanTitle,
        url: targetUrl,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
        targetPane: resolveTargetPaneFromBrowserPolicy(),
      });
      showToast(`Sent "${cleanTitle}" directly to Canvas YouTube Player`, 'success');
    },
    [
      effectiveTitle,
      effectiveUrl,
      omniValue,
      openInCanvas,
      resolveTargetPaneFromBrowserPolicy,
      showToast,
      tab.subjectId,
      tab.topicId,
    ]
  );

  const navigateActiveTabToInput = useCallback(
    (rawInput: string) => {
      const resolved = resolveBrowserInputToUrl(rawInput, searchEngine);
      if (!resolved) {
        showToast('Enter a valid search query or http(s) website address.', 'error');
        return;
      }
      setDrawerPanel('none');
      setStudyMenuOpen(false);
      setTabMenuTargetId(null);

      // Honor Browser YouTube Policy: auto-route YouTube video links directly to YouTube Player when configured
      const autoYtId = extractYouTubeVideoId(resolved.url);
      if (autoYtId && canvasSettings.browserYoutubePolicy === 'auto-send-to-player') {
        handleSendYoutubeToPlayer(resolved.url, resolved.displayLabel);
        return;
      }

      setIframeFailedMap((prev) => ({ ...prev, [activeInnerTab.id]: false }));
      setPaneState((prev) =>
        navigateInnerBrowserTab(prev, activeInnerTab.id, resolved.url, resolved.displayLabel)
      );
      recordHistoryVisit(resolved.url, resolved.displayLabel);
      setOmniValue(resolved.url);
      omniFocusedRef.current = false;
      omniInputRef.current?.blur();
      if (isNativeAndroidBrowser) {
        void nativeBrowserLoadUrl(activeNativeKey, resolved.url);
      }
    },
    [
      activeInnerTab.id,
      activeNativeKey,
      canvasSettings.browserYoutubePolicy,
      handleSendYoutubeToPlayer,
      isNativeAndroidBrowser,
      recordHistoryVisit,
      searchEngine,
      showToast,
    ]
  );

  const openUrlInNewInnerTab = useCallback(
    (rawUrl?: string, title?: string) => {
      setDrawerPanel('none');
      setStudyMenuOpen(false);
      setTabMenuTargetId(null);
      if (isNativeAndroidBrowser) {
        nativeBrowserHideTab(activeNativeKey);
      }
      setPaneState((prev) => addInnerBrowserTab(prev, rawUrl, title));
      if (rawUrl && isSafeHttpUrl(rawUrl)) {
        recordHistoryVisit(rawUrl, title);
      }
    },
    [activeNativeKey, isNativeAndroidBrowser, recordHistoryVisit]
  );

  const handleSelectInnerTab = useCallback(
    (targetInnerId: string) => {
      setStudyMenuOpen(false);
      if (targetInnerId === activeInnerTab.id) {
        if (drawerPanel !== 'none') {
          setDrawerPanel('none');
          setTabMenuTargetId(null);
        } else {
          // Clicking the already-active tab toggles its Tab Action Menu cleanly
          setTabMenuTargetId((prev) => (prev === targetInnerId ? null : targetInnerId));
        }
        return;
      }
      setDrawerPanel('none');
      setTabMenuTargetId(null);
      setFindOpen(false);
      setFindQuery('');
      if (isNativeAndroidBrowser) {
        nativeBrowserHideTab(activeNativeKey);
      }
      setPaneState((prev) => selectInnerBrowserTab(prev, targetInnerId));
    },
    [activeInnerTab.id, activeNativeKey, drawerPanel, isNativeAndroidBrowser]
  );

  const handleCloseInnerTab = useCallback(
    (targetInnerId: string) => {
      setTabMenuTargetId(null);
      const nativeKey = getStableNativeBrowserKey(targetInnerId);
      if (isNativeAndroidBrowser) {
        nativeBrowserCloseTab(nativeKey);
      }
      setNativeMetaMap((prev) => {
        if (!prev[nativeKey]) return prev;
        const copy = { ...prev };
        delete copy[nativeKey];
        return copy;
      });
      setPaneState((prev) => closeInnerBrowserTab(prev, targetInnerId).nextState);
    },
    [isNativeAndroidBrowser]
  );

  const handleDuplicateInnerTab = useCallback(
    (targetInnerId: string) => {
      setTabMenuTargetId(null);
      if (isNativeAndroidBrowser) {
        nativeBrowserHideTab(activeNativeKey);
      }
      setPaneState((prev) => duplicateInnerBrowserTab(prev, targetInnerId));
    },
    [activeNativeKey, isNativeAndroidBrowser]
  );

  const handleCloseOtherInnerTabs = useCallback(
    (keepInnerId: string) => {
      setTabMenuTargetId(null);
      const result = closeOtherInnerBrowserTabs(paneState, keepInnerId);
      if (isNativeAndroidBrowser) {
        for (const closedId of result.closedTabIds) {
          nativeBrowserCloseTab(getStableNativeBrowserKey(closedId));
        }
      }
      setPaneState(result.nextState);
    },
    [isNativeAndroidBrowser, paneState]
  );

  const handleReloadInnerTab = useCallback(
    (targetInnerId: string) => {
      setTabMenuTargetId(null);
      const target = paneState.tabs.find((t) => t.id === targetInnerId);
      if (!target || isBrowserHomeUrl(target.url)) return;
      const nativeKey = getStableNativeBrowserKey(targetInnerId);
      if (isNativeAndroidBrowser) {
        nativeBrowserReload(nativeKey);
      } else {
        setIframeFailedMap((prev) => ({ ...prev, [targetInnerId]: false }));
        setReloadNonceMap((prev) => ({
          ...prev,
          [targetInnerId]: (prev[targetInnerId] || 0) + 1,
        }));
      }
    },
    [isNativeAndroidBrowser, paneState.tabs]
  );

  // Move tab to an existing open Browser Canvas Window (zero reload!)
  const handleMoveTabToExistingWindow = useCallback(
    (targetInnerId: string, targetCanvasTabId: string, targetLabel: string) => {
      setTabMenuTargetId(null);
      const { movedTab, nextSourceState, wasLastTab } = extractInnerBrowserTab(
        paneState,
        targetInnerId
      );
      if (!movedTab) return;
      if (isNativeAndroidBrowser) {
        nativeBrowserHideTab(getStableNativeBrowserKey(movedTab.id));
      }
      writeBrowserPaneTabs(tab.id, nextSourceState);
      const targetExistingState = readBrowserPaneTabs(
        targetCanvasTabId,
        BROWSER_HOME_SENTINEL,
        'New Tab'
      );
      writeBrowserPaneTabs(
        targetCanvasTabId,
        receiveInnerBrowserTab(targetExistingState, movedTab)
      );
      dispatchMoveTabToBrowserWindow(targetCanvasTabId, movedTab);
      setPaneState(nextSourceState);
      if (wasLastTab) {
        closeCanvasTab(tab.id);
      }
      showToast(`Moved "${movedTab.title}" to ${targetLabel}`, 'success');
    },
    [closeCanvasTab, isNativeAndroidBrowser, paneState, showToast, tab.id]
  );

  // Move tab into a brand-new Split Browser Canvas Window (zero reload!)
  const handleMoveTabToNewSplitWindow = useCallback(
    (targetInnerId: string) => {
      setTabMenuTargetId(null);
      const { movedTab, nextSourceState } = extractInnerBrowserTab(paneState, targetInnerId);
      if (!movedTab) return;
      if (isNativeAndroidBrowser) {
        nativeBrowserHideTab(getStableNativeBrowserKey(movedTab.id));
      }
      const spawnEntityId = `browser-split-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      queueSpawnedBrowserWindowTab(spawnEntityId, movedTab);
      writeBrowserPaneTabs(tab.id, nextSourceState);
      setPaneState(nextSourceState);
      openInCanvas({
        kind: 'web',
        entityId: spawnEntityId,
        title: formatBrowserTabTitle(movedTab.title, movedTab.url),
        url: movedTab.url,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
        targetPane: 'split',
      });
      showToast(`Opened "${movedTab.title}" in Split Browser Window`, 'success');
    },
    [isNativeAndroidBrowser, openInCanvas, paneState, showToast, tab.id, tab.subjectId, tab.topicId]
  );

  const handleGoHome = useCallback(() => {
    setDrawerPanel('none');
    setStudyMenuOpen(false);
    setTabMenuTargetId(null);
    setFindOpen(false);
    setFindQuery('');
    if (isNativeAndroidBrowser) {
      nativeBrowserHideTab(activeNativeKey);
    }
    setPaneState((prev) =>
      navigateInnerBrowserTab(prev, activeInnerTab.id, BROWSER_HOME_SENTINEL, 'New Tab')
    );
    setOmniValue('');
  }, [activeInnerTab.id, activeNativeKey, isNativeAndroidBrowser]);

  const canGoBack = isNativeAndroidBrowser
    ? Boolean(activeNativeMeta?.canGoBack) || activeInnerTab.historyIndex > 0
    : activeInnerTab.historyIndex > 0;

  const canGoForward = isNativeAndroidBrowser
    ? Boolean(activeNativeMeta?.canGoForward) ||
      activeInnerTab.historyIndex < activeInnerTab.historyEntries.length - 1
    : activeInnerTab.historyIndex < activeInnerTab.historyEntries.length - 1;

  const handleGoBack = useCallback(async () => {
    setDrawerPanel('none');
    setStudyMenuOpen(false);
    setTabMenuTargetId(null);
    if (isNativeAndroidBrowser && !isHomePage) {
      const steppedNative = await nativeBrowserGoBack(activeNativeKey);
      if (steppedNative) return;
    }
    if (activeInnerTab.historyIndex > 0) {
      const prevUrl = activeInnerTab.historyEntries[activeInnerTab.historyIndex - 1];
      setPaneState((prev) => stepInnerBrowserTabHistory(prev, activeInnerTab.id, 'back'));
      if (isNativeAndroidBrowser) {
        if (isBrowserHomeUrl(prevUrl)) {
          nativeBrowserHideTab(activeNativeKey);
        } else if (prevUrl && isSafeHttpUrl(prevUrl)) {
          void nativeBrowserLoadUrl(activeNativeKey, prevUrl);
        }
      }
    }
  }, [activeInnerTab, activeNativeKey, isHomePage, isNativeAndroidBrowser]);

  const handleGoForward = useCallback(async () => {
    setDrawerPanel('none');
    setStudyMenuOpen(false);
    setTabMenuTargetId(null);
    if (isNativeAndroidBrowser && !isHomePage) {
      const steppedNative = await nativeBrowserGoForward(activeNativeKey);
      if (steppedNative) return;
    }
    if (activeInnerTab.historyIndex < activeInnerTab.historyEntries.length - 1) {
      const nextUrl = activeInnerTab.historyEntries[activeInnerTab.historyIndex + 1];
      setPaneState((prev) => stepInnerBrowserTabHistory(prev, activeInnerTab.id, 'forward'));
      if (isNativeAndroidBrowser && nextUrl && isSafeHttpUrl(nextUrl)) {
        void nativeBrowserLoadUrl(activeNativeKey, nextUrl);
      }
    }
  }, [activeInnerTab, activeNativeKey, isHomePage, isNativeAndroidBrowser]);

  const isLoading = isNativeAndroidBrowser && !isHomePage && Boolean(activeNativeMeta?.loading);
  const loadProgress = isNativeAndroidBrowser ? activeNativeMeta?.progress ?? 0 : 0;

  const handleReloadOrStop = useCallback(() => {
    if (isHomePage) return;
    setDrawerPanel('none');
    setStudyMenuOpen(false);
    setTabMenuTargetId(null);
    if (isNativeAndroidBrowser) {
      if (isLoading) {
        nativeBrowserStop(activeNativeKey);
      } else {
        nativeBrowserReload(activeNativeKey);
      }
    } else {
      setIframeFailedMap((prev) => ({ ...prev, [activeInnerTab.id]: false }));
      setReloadNonceMap((prev) => ({
        ...prev,
        [activeInnerTab.id]: (prev[activeInnerTab.id] || 0) + 1,
      }));
    }
  }, [activeInnerTab.id, activeNativeKey, isHomePage, isLoading, isNativeAndroidBrowser]);

  const handleToggleDesktopMode = useCallback(() => {
    const nextDesktop = !activeInnerTab.desktopMode;
    setPaneState((prev) =>
      updateInnerBrowserTabMeta(prev, activeInnerTab.id, { desktopMode: nextDesktop })
    );
    if (isNativeAndroidBrowser && !isHomePage) {
      nativeBrowserSetDesktopMode(activeNativeKey, nextDesktop);
    }
    showToast(nextDesktop ? 'Desktop site view enabled' : 'Mobile site view enabled', 'info');
  }, [
    activeInnerTab.desktopMode,
    activeInnerTab.id,
    activeNativeKey,
    isHomePage,
    isNativeAndroidBrowser,
    showToast,
  ]);

  const handleToggleAdBlock = useCallback(() => {
    const nextEnabled = !adBlockEnabled;
    const nextMode: BrowserShieldMode = nextEnabled
      ? shieldConfig.mode === 'off'
        ? 'standard'
        : shieldConfig.mode
      : 'off';
    const nextShield = applyShieldModePreset(shieldConfig, nextMode);
    setAdBlockEnabled(nextEnabled);
    writeAdBlockEnabled(nextEnabled);
    setShieldConfig(nextShield);
    writeShieldConfig(nextShield);
    if (isNativeAndroidBrowser) {
      nativeBrowserSetAdBlock(nextEnabled);
    }
    showToast(
      nextEnabled
        ? `Ad & Tracker Shield enabled (${SHIELD_MODE_PRESETS[nextMode].label})`
        : 'Ad & Tracker Shield paused',
      'info'
    );
  }, [adBlockEnabled, shieldConfig, isNativeAndroidBrowser, showToast]);

  const handleChangeShieldMode = useCallback(
    (mode: BrowserShieldMode) => {
      const next = applyShieldModePreset(shieldConfig, mode);
      const enabled = mode !== 'off';
      setShieldConfig(next);
      writeShieldConfig(next);
      setAdBlockEnabled(enabled);
      writeAdBlockEnabled(enabled);
      if (isNativeAndroidBrowser) {
        nativeBrowserSetAdBlock(enabled);
      }
      showToast(`Shield mode: ${SHIELD_MODE_PRESETS[mode].label}`, 'info');
    },
    [shieldConfig, isNativeAndroidBrowser, showToast]
  );

  const handleToggleShieldCategory = useCallback(
    (category: keyof BrowserShieldCategories) => {
      const nextCats: BrowserShieldCategories = {
        ...shieldConfig.categories,
        [category]: !shieldConfig.categories[category],
      };
      const anyOn = Object.values(nextCats).some(Boolean);
      const next: BrowserShieldConfig = {
        ...shieldConfig,
        mode: anyOn ? (shieldConfig.mode === 'off' ? 'standard' : shieldConfig.mode) : 'off',
        categories: nextCats,
      };
      setShieldConfig(next);
      writeShieldConfig(next);
      setAdBlockEnabled(anyOn);
      writeAdBlockEnabled(anyOn);
      if (isNativeAndroidBrowser) nativeBrowserSetAdBlock(anyOn);
    },
    [shieldConfig, isNativeAndroidBrowser]
  );

  const handleToggleShieldAllowlistHost = useCallback(
    (hostOrUrl: string) => {
      const next = toggleShieldHostAllowlist(shieldConfig, hostOrUrl);
      setShieldConfig(next);
      writeShieldConfig(next);
      const host = extractDomainHost(hostOrUrl);
      const isNowAllowed = next.allowlistedHosts.includes(host);
      showToast(
        isNowAllowed ? `Shield paused on ${host}` : `Shield active again on ${host}`,
        'info'
      );
    },
    [shieldConfig, showToast]
  );

  const handleAddShieldCustomBlockHost = useCallback(
    (hostOrUrl: string) => {
      const next = addShieldCustomBlockedHost(shieldConfig, hostOrUrl);
      setShieldConfig(next);
      writeShieldConfig(next);
      showToast(`Added ${extractDomainHost(hostOrUrl)} to custom blocklist`, 'success');
    },
    [shieldConfig, showToast]
  );

  const handleRemoveShieldCustomBlockHost = useCallback(
    (host: string) => {
      const next = removeShieldCustomBlockedHost(shieldConfig, host);
      setShieldConfig(next);
      writeShieldConfig(next);
    },
    [shieldConfig]
  );

  const handleChangePrivateDns = useCallback(
    (nextDns: PrivateDnsConfig) => {
      const next = setShieldPrivateDns(shieldConfig, nextDns);
      setShieldConfig(next);
      writeShieldConfig(next);
      setDnsTestResult(null);
      const effective = resolveEffectivePrivateDns(next.privateDns);
      if (isNativeAndroidBrowser) {
        nativeBrowserSetPrivateDns({
          provider: effective.enabled ? effective.provider : 'off',
          dohUrl: effective.dohUrl,
          hostname: effective.hostname,
        });
      }
      showToast(
        effective.enabled ? `Private DNS active: ${effective.label}` : 'Private DNS set to System Default',
        'success'
      );
    },
    [shieldConfig, isNativeAndroidBrowser, showToast]
  );

  const handleTestPrivateDns = useCallback(
    async (dnsCfg: PrivateDnsConfig) => {
      const effective = resolveEffectivePrivateDns(dnsCfg);
      if (!effective.enabled || !effective.dohUrl) {
        showToast('Select AdGuard, Cloudflare, Quad9, or a valid Custom HTTPS DoH URL first.', 'info');
        return;
      }
      setDnsTestLoading(true);
      setDnsTestResult(null);
      try {
        if (isNativeAndroidBrowser) {
          const nativeRes = await nativeBrowserTestPrivateDns({
            provider: effective.provider,
            dohUrl: effective.dohUrl,
            hostname: effective.hostname,
          });
          setDnsTestResult({
            ok: nativeRes.ok,
            provider: effective.provider,
            hostname: effective.hostname,
            dohUrl: effective.dohUrl,
            latencyMs: nativeRes.latencyMs,
            resolvedIp: nativeRes.resolvedIp,
            adTestBlocked: nativeRes.adTestBlocked,
            error: nativeRes.error,
          });
          return;
        }

        const res = await fetch('/api/browser/doh-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: effective.provider,
            dohUrl: effective.dohUrl,
          }),
        });
        if (res.status === 404) {
          // Fallback: attempt direct CORS RFC 8484 DoH POST (e.g. Cloudflare 1.1.1.1) when backend route isn't mounted yet
          const packet = encodeDnsWireQueryPure('example.com', 1);
          const startedAt = Date.now();
          try {
            const directRes = await fetch(effective.dohUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/dns-message',
                Accept: 'application/dns-message',
              },
              body: packet.slice().buffer,
            });
            const latencyMs = Date.now() - startedAt;
            if (directRes.ok) {
              const parsed = parseDnsWireResponsePure(new Uint8Array(await directRes.arrayBuffer()));
              setDnsTestResult({
                ok: true,
                provider: effective.provider,
                hostname: effective.hostname,
                dohUrl: effective.dohUrl,
                latencyMs,
                resolvedIp: parsed.answers[0] || 'Resolved',
                adTestBlocked: false,
              });
              return;
            }
          } catch {
            // Direct cross-origin DoH blocked by upstream CORS policy
          }
          setDnsTestResult({
            ok: false,
            provider: effective.provider,
            hostname: effective.hostname,
            dohUrl: effective.dohUrl,
            latencyMs: 0,
            error: 'Server proxy unavailable until server restart.',
          });
          return;
        }
        const data = (await res.json()) as Partial<PrivateDnsConnectionTestResult>;
        setDnsTestResult({
          ok: Boolean(data.ok),
          provider: effective.provider,
          hostname: data.hostname || effective.hostname,
          dohUrl: data.dohUrl || effective.dohUrl,
          latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : 0,
          resolvedIp: data.resolvedIp,
          adTestBlocked: data.adTestBlocked,
          error: data.error,
        });
      } catch {
        setDnsTestResult({
          ok: false,
          provider: effective.provider,
          hostname: effective.hostname,
          dohUrl: effective.dohUrl,
          latencyMs: 0,
          error: 'Private DNS probe could not reach resolver.',
        });
      } finally {
        setDnsTestLoading(false);
      }
    },
    [isNativeAndroidBrowser, showToast]
  );

  useEffect(() => {
    if (!isNativeAndroidBrowser) return;
    const effective = resolveEffectivePrivateDns(shieldConfig.privateDns);
    nativeBrowserSetPrivateDns({
      provider: effective.enabled ? effective.provider : 'off',
      dohUrl: effective.dohUrl,
      hostname: effective.hostname,
    });
  }, [isNativeAndroidBrowser, shieldConfig.privateDns]);

  const handleAdjustZoom = useCallback(
    (delta: number) => {
      const nextZoom =
        Math.round(Math.max(0.6, Math.min(2.0, activeInnerTab.zoom + delta)) * 10) / 10;
      setPaneState((prev) =>
        updateInnerBrowserTabMeta(prev, activeInnerTab.id, { zoom: nextZoom })
      );
    },
    [activeInnerTab.id, activeInnerTab.zoom]
  );

  // Clean article extraction (Android WebView JS first -> backend /api/browser/extract fallback)
  const extractCurrentPageArticle = useCallback(async (): Promise<ActiveReaderArticle | null> => {
    if (!effectiveUrl || isHomePage || !isSafeHttpUrl(effectiveUrl)) {
      return null;
    }

    if (isNativeAndroidBrowser) {
      const nativeExtracted = await nativeBrowserExtractPage(activeNativeKey);
      if (
        nativeExtracted?.ok &&
        Array.isArray(nativeExtracted.paragraphs) &&
        nativeExtracted.paragraphs.length > 0
      ) {
        return {
          title: formatBrowserTabTitle(nativeExtracted.title || effectiveTitle, effectiveUrl),
          url: nativeExtracted.url || effectiveUrl,
          paragraphs: nativeExtracted.paragraphs,
        };
      }
    }

    const apiEndpoint = resolveApiUrl('/api/browser/extract');
    if (apiEndpoint) {
      try {
        const res = await fetch(apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: effectiveUrl }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          title?: string;
          url?: string;
          paragraphs?: string[];
          error?: string;
        };
        if (res.ok && data.ok && Array.isArray(data.paragraphs) && data.paragraphs.length > 0) {
          return {
            title: formatBrowserTabTitle(data.title || effectiveTitle, effectiveUrl),
            url: data.url || effectiveUrl,
            paragraphs: data.paragraphs,
          };
        }
        throw new Error(data.error || 'Page did not expose readable article text.');
      } catch (err) {
        throw new Error(
          err instanceof Error
            ? err.message
            : 'Unable to extract article text on this network.'
        );
      }
    }

    return {
      title: formatBrowserTabTitle(effectiveTitle, effectiveUrl),
      url: effectiveUrl,
      paragraphs: [
        `Saved reference page from ${effectiveUrl}. Open this page inside the BELIVER Android APK for full on-device Reader extraction.`,
      ],
    };
  }, [activeNativeKey, effectiveTitle, effectiveUrl, isHomePage, isNativeAndroidBrowser]);

  const handleOpenReaderMode = useCallback(async () => {
    setStudyMenuOpen(false);
    setTabMenuTargetId(null);
    if (drawerPanel === 'reader') {
      setDrawerPanel('none');
      return;
    }
    if (!effectiveUrl || isHomePage) {
      showToast('Open a webpage first to use Reader Mode.', 'info');
      return;
    }
    setDrawerPanel('reader');
    setReaderLoading(true);
    setReaderError(null);
    setReaderArticle(null);
    try {
      const article = await extractCurrentPageArticle();
      if (article) {
        setReaderArticle(article);
      } else {
        setReaderError('No readable content found on this page.');
      }
    } catch (err) {
      setReaderError(err instanceof Error ? err.message : 'Failed to extract page text.');
    } finally {
      setReaderLoading(false);
    }
  }, [drawerPanel, effectiveUrl, extractCurrentPageArticle, isHomePage, showToast]);

  const handleSaveArticleOffline = useCallback(
    (article: ActiveReaderArticle) => {
      setOfflineArticles((prev) => {
        const next = saveOfflineArticleList(prev, {
          title: article.title,
          url: article.url,
          paragraphs: article.paragraphs,
        });
        writeOfflineArticles(next);
        return next;
      });
      showToast(`Saved "${article.title}" for Offline Reading`, 'success');
    },
    [showToast]
  );

  const handleTriggerSaveCurrentOffline = useCallback(async () => {
    setStudyMenuOpen(false);
    if (!effectiveUrl || isHomePage) {
      showToast('Open an article webpage first to save it offline.', 'info');
      return;
    }
    showToast('Saving article for offline reading...', 'info');
    try {
      const article = await extractCurrentPageArticle();
      if (article) {
        handleSaveArticleOffline(article);
      }
    } catch {
      handleSaveArticleOffline({
        title: formatBrowserTabTitle(effectiveTitle, effectiveUrl),
        url: effectiveUrl,
        paragraphs: [
          `Reference saved from ${effectiveUrl}. Some dynamic pages require Android on-device Reader extraction.`,
        ],
      });
    }
  }, [
    effectiveTitle,
    effectiveUrl,
    extractCurrentPageArticle,
    handleSaveArticleOffline,
    isHomePage,
    showToast,
  ]);

  const handleSaveArticleToNote = useCallback(
    (article: ActiveReaderArticle) => {
      const safeTitle = escapeHtml(article.title);
      const safeHref = escapeHtml(article.url);
      const bodyParagraphs = article.paragraphs
        .slice(0, 35)
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('');
      const created = createNote({
        title: `Article: ${article.title}`,
        contentHtml: `<h2>${safeTitle}</h2><p><strong>Source:</strong> <a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeHref}</a></p>${bodyParagraphs}`,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
      });
      openInCanvas({
        kind: 'note',
        entityId: created.id,
        title: created.title,
        subjectId: created.subjectId,
        topicId: created.topicId,
        targetPane: 'split',
      });
      setDrawerPanel('none');
      setStudyMenuOpen(false);
      showToast(`Saved article into Smart Note "${created.title}"`, 'success');
    },
    [createNote, openInCanvas, showToast, tab.subjectId, tab.topicId]
  );

  const handleQuickSavePageToNote = useCallback(async () => {
    setStudyMenuOpen(false);
    if (!effectiveUrl || isHomePage) {
      showToast('Open a webpage first to save it to Notes.', 'info');
      return;
    }
    try {
      const article = await extractCurrentPageArticle();
      if (article) {
        handleSaveArticleToNote(article);
        return;
      }
    } catch {
      // fall through
    }
    handleSaveArticleToNote({
      title: formatBrowserTabTitle(effectiveTitle, effectiveUrl),
      url: effectiveUrl,
      paragraphs: [`Reference study page: ${effectiveUrl}`],
    });
  }, [
    effectiveTitle,
    effectiveUrl,
    extractCurrentPageArticle,
    handleSaveArticleToNote,
    isHomePage,
    showToast,
  ]);

  const handleSendArticleToStudio = useCallback(
    (article: ActiveReaderArticle) => {
      const textContent = article.paragraphs.join('\n\n').slice(0, 14000);
      const currentPractice = getSectionMemory().practice;
      const prevStudio = currentPractice.studio || {};
      const nextSources = addStudioSource(prevStudio.sources || [], {
        id: `web-src-${Date.now()}`,
        title: article.title,
        kind: 'url',
        url: article.url,
        content: textContent || `Web Reference: ${article.url}`,
      });
      patchSectionMemory('practice', {
        ...currentPractice,
        studioTab: 'studio',
        studio: {
          ...prevStudio,
          sources: nextSources,
        },
      });
      addResource({
        title: article.title,
        kind: 'web',
        url: article.url,
        extractedText: textContent.slice(0, 6000),
        subjectId: tab.subjectId || '',
        topicId: tab.topicId || '',
        pinned: false,
        tags: ['browser', 'study-studio'],
      });
      setStudyMenuOpen(false);
      showToast(`Sent "${article.title}" to Study Studio & Resource Library`, 'success');
      setActiveSection('practice');
    },
    [addResource, setActiveSection, showToast, tab.subjectId, tab.topicId]
  );

  const handleQuickSendPageToStudio = useCallback(async () => {
    setStudyMenuOpen(false);
    if (!effectiveUrl || isHomePage) {
      showToast('Open a webpage first to send it to Study Studio.', 'info');
      return;
    }
    try {
      const article = await extractCurrentPageArticle();
      if (article) {
        handleSendArticleToStudio(article);
        return;
      }
    } catch {
      // fall through
    }
    handleSendArticleToStudio({
      title: formatBrowserTabTitle(effectiveTitle, effectiveUrl),
      url: effectiveUrl,
      paragraphs: [`Reference study webpage: ${effectiveUrl}`],
    });
  }, [
    effectiveTitle,
    effectiveUrl,
    extractCurrentPageArticle,
    handleSendArticleToStudio,
    isHomePage,
    showToast,
  ]);

  const existingBookmarkForCurrent = useMemo(() => {
    if (!effectiveUrl || isHomePage) return undefined;
    const norm = normalizeUrlKey(effectiveUrl);
    return bookmarks.find((b) => normalizeUrlKey(b.url) === norm);
  }, [bookmarks, effectiveUrl, isHomePage]);

  const isBookmarked = Boolean(existingBookmarkForCurrent);

  const openBookmarkPopoverFor = useCallback(
    (targetUrl: string, targetTitle?: string) => {
      const norm = normalizeUrlKey(targetUrl);
      const existing = bookmarks.find((b) => normalizeUrlKey(b.url) === norm);
      setQuickLoginPopoverOpen(false);
      setStudyMenuOpen(false);
      setTabMenuTargetId(null);
      setBookmarkPopover({
        id: existing?.id,
        title: existing?.title || formatBrowserTabTitle(targetTitle || '', targetUrl),
        url: existing?.url || targetUrl,
        // Default to the last group where a bookmark was actually stored (NOT last group created) (#22)
        groupId: existing ? existing.groupId || '' : defaultBookmarkGroupId,
        notes: existing?.notes || '',
        creatingGroup: false,
        newGroupName: '',
        newGroupColor: 'indigo',
      });
    },
    [bookmarks, defaultBookmarkGroupId]
  );

  const handleToggleBookmark = useCallback(() => {
    if (!effectiveUrl || isHomePage) {
      showToast('Open a webpage first to bookmark it.', 'info');
      return;
    }
    if (bookmarkPopover) {
      setBookmarkPopover(null);
      return;
    }
    openBookmarkPopoverFor(effectiveUrl, effectiveTitle);
  }, [bookmarkPopover, effectiveTitle, effectiveUrl, isHomePage, openBookmarkPopoverFor, showToast]);

  const handleUpsertBookmark = useCallback(
    (entry: { id?: string; url: string; title: string; groupId?: string; notes?: string }) => {
      const storedGroupId = (entry.groupId || '').trim();
      setBookmarks((prev) => {
        const next = upsertBookmarkWithGroup(prev, entry);
        writeBrowserBookmarks(next);
        return next;
      });
      // Record last group where a bookmark was actually stored (#22)
      setLastSavedBookmarkGroupId(storedGroupId);
      writeLastSavedBookmarkGroupId(storedGroupId);
      showToast('Bookmark saved', 'success');
    },
    [showToast]
  );

  const handleCreateBookmarkGroup = useCallback(
    (name: string, color: BookmarkGroupColor): BrowserBookmarkGroup | null => {
      const res = createBookmarkGroup(bookmarkGroups, name, color);
      if (!res.created) return null;
      setBookmarkGroups(res.groups);
      writeBookmarkGroups(res.groups);
      // Intentionally do NOT change lastSavedBookmarkGroupId on group creation (#22)
      showToast(`Created bookmark group "${res.created.name}"`, 'success');
      return res.created;
    },
    [bookmarkGroups, showToast]
  );

  const handleUpdateBookmarkGroup = useCallback(
    (groupId: string, patch: { name?: string; color?: BookmarkGroupColor }) => {
      setBookmarkGroups((prev) => {
        const next = updateBookmarkGroup(prev, groupId, patch);
        writeBookmarkGroups(next);
        return next;
      });
      showToast('Bookmark group updated', 'success');
    },
    [showToast]
  );

  const handleDeleteBookmarkGroup = useCallback(
    (groupId: string, deleteContained: boolean) => {
      const res = deleteBookmarkGroup(bookmarkGroups, bookmarks, groupId, deleteContained);
      setBookmarkGroups(res.groups);
      writeBookmarkGroups(res.groups);
      setBookmarks(res.bookmarks);
      writeBrowserBookmarks(res.bookmarks);
      if (lastSavedBookmarkGroupId === groupId) {
        setLastSavedBookmarkGroupId('');
        writeLastSavedBookmarkGroupId('');
      }
      showToast('Bookmark group removed', 'info');
    },
    [bookmarkGroups, bookmarks, lastSavedBookmarkGroupId, showToast]
  );

  const handleBatchMoveBookmarks = useCallback(
    (bookmarkIds: string[], groupId?: string) => {
      setBookmarks((prev) => {
        const next = batchMoveBookmarksToGroup(prev, bookmarkIds, groupId);
        writeBrowserBookmarks(next);
        return next;
      });
      showToast(`Moved ${bookmarkIds.length} bookmark${bookmarkIds.length === 1 ? '' : 's'}`, 'success');
    },
    [showToast]
  );

  const handleBatchDeleteBookmarks = useCallback(
    (bookmarkIds: string[]) => {
      setBookmarks((prev) => {
        const next = batchDeleteBookmarks(prev, bookmarkIds);
        writeBrowserBookmarks(next);
        return next;
      });
      showToast(`Deleted ${bookmarkIds.length} bookmark${bookmarkIds.length === 1 ? '' : 's'}`, 'info');
    },
    [showToast]
  );

  const handleBatchOpenBookmarksInTabs = useCallback(
    (items: BrowserBookmark[]) => {
      if (items.length === 0) return;
      setDrawerPanel('none');
      setPaneState((prev) => {
        let next = prev;
        for (const bm of items.slice(0, 8)) {
          next = addInnerBrowserTab(next, bm.url, bm.title);
        }
        return next;
      });
      showToast(`Opened ${Math.min(items.length, 8)} bookmarks in tabs`, 'success');
    },
    [showToast]
  );

  const handleBatchOpenBookmarksInSplit = useCallback(
    (items: BrowserBookmark[]) => {
      if (items.length === 0) return;
      setDrawerPanel('none');
      const first = items[0];
      openInCanvas({
        kind: 'web',
        entityId: `browser-bm-split-${Date.now()}`,
        title: first.title,
        url: first.url,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
        targetPane: 'split',
      });
      showToast(`Opened "${first.title}" in Split Window`, 'success');
    },
    [openInCanvas, showToast, tab.subjectId, tab.topicId]
  );

  const handleBatchClipBookmarksToNote = useCallback(
    (items: BrowserBookmark[]) => {
      if (items.length === 0) return;
      const listHtml = `<ul>${items
        .map(
          (b) =>
            `<li><a href="${escapeHtml(b.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
              b.title
            )}</a></li>`
        )
        .join('')}</ul>`;
      const openNoteTab = canvasWorkspace.tabs.find((t) => t.kind === 'note' && t.entityId);
      const targetNote = openNoteTab ? notes.find((n) => n.id === openNoteTab.entityId) : null;
      if (targetNote) {
        updateNote(targetNote.id, {
          contentHtml: `${targetNote.contentHtml || ''}${listHtml}`,
        });
        showToast(`Clipped ${items.length} bookmarks to "${targetNote.title}"`, 'success');
        return;
      }
      const created = createNote({
        title: `Bookmarked Links (${items.length})`,
        contentHtml: `<h2>Saved Bookmarks</h2>${listHtml}`,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
      });
      openInCanvas({
        kind: 'note',
        entityId: created.id,
        title: created.title,
        subjectId: created.subjectId,
        topicId: created.topicId,
        targetPane: 'split',
      });
      showToast(`Created note with ${items.length} bookmarks`, 'success');
    },
    [canvasWorkspace.tabs, createNote, notes, openInCanvas, showToast, tab.subjectId, tab.topicId, updateNote]
  );

  const handleBatchExportBookmarks = useCallback(
    (bookmarkIds: string[]) => {
      const json = exportBookmarksPayload(bookmarks, bookmarkGroups, bookmarkIds);
      try {
        const blob = new Blob([json], { type: 'application/json' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `beliver-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        showToast(`Exported ${bookmarkIds.length} bookmarks to JSON`, 'success');
      } catch {
        showToast('Could not export bookmarks file', 'error');
      }
    },
    [bookmarkGroups, bookmarks, showToast]
  );

  const handleRemoveBookmark = useCallback(
    (url: string) => {
      const res = toggleBrowserBookmarkList(bookmarks, { url, title: '' });
      setBookmarks(res.bookmarks);
      writeBrowserBookmarks(res.bookmarks);
    },
    [bookmarks]
  );

  // Password Manager & Account Manager Handlers
  const persistPasswords = useCallback(
    async (nextEntries: BrowserSavedPassword[], nextStoragePatch?: Partial<PasswordVaultStorageState>) => {
      setUnlockedPasswords(nextEntries);
      const base: PasswordVaultStorageState = {
        ...vaultStorage,
        ...nextStoragePatch,
      };
      if (activePasscodeRef.current && base.encryptedBlob) {
        try {
          const encryptedBlob = await encryptPasswordEntries(nextEntries, activePasscodeRef.current);
          const nextState: PasswordVaultStorageState = {
            ...base,
            locked: true,
            encryptedBlob,
            entries: [],
          };
          setVaultStorage(nextState);
          writePasswordVaultStorage(nextState);
          return;
        } catch {
          // fall back to unlocked storage if subtle crypto unavailable
        }
      }
      const nextState: PasswordVaultStorageState = {
        ...base,
        locked: false,
        entries: nextEntries,
      };
      setVaultStorage(nextState);
      writePasswordVaultStorage(nextState);
    },
    [vaultStorage]
  );

  const handleSavePasswordEntry = useCallback(
    (draft: {
      id?: string;
      siteName: string;
      url: string;
      username: string;
      password: string;
      category: PasswordEntryCategory;
      linkedAccountId?: string;
      notes?: string;
    }) => {
      const next = upsertPasswordEntry(unlockedPasswords, draft);
      void persistPasswords(next);
      showToast(`Saved login for ${draft.siteName || extractDomainHost(draft.url)}`, 'success');
    },
    [persistPasswords, showToast, unlockedPasswords]
  );

  const handleDeletePasswordEntry = useCallback(
    (id: string) => {
      const next = deletePasswordEntry(unlockedPasswords, id);
      void persistPasswords(next);
      showToast('Saved password deleted', 'info');
    },
    [persistPasswords, showToast, unlockedPasswords]
  );

  const handleCopySecret = useCallback(
    (value: string, label: string) => {
      if (!value) return;
      void navigator.clipboard
        ?.writeText(value)
        .then(() => showToast(`${label} copied to clipboard`, 'success'))
        .catch(() => showToast(`Could not copy ${label.toLowerCase()}`, 'error'));
    },
    [showToast]
  );

  const handleQuickLoginPassword = useCallback(
    (entry: BrowserSavedPassword) => {
      const next = markPasswordUsed(unlockedPasswords, entry.id);
      void persistPasswords(next);
      setQuickLoginPopoverOpen(false);
      if (entry.url && isSafeHttpUrl(entry.url) && extractDomainHost(effectiveUrl) !== entry.domain) {
        navigateActiveTabToInput(entry.url);
      } else {
        setDrawerPanel('none');
      }
      void navigator.clipboard
        ?.writeText(entry.password)
        .then(() => {
          showToast(
            `Quick Login ready for ${entry.siteName} — password copied (user: ${entry.username})`,
            'success'
          );
        })
        .catch(() => {
          showToast(`Quick Login opened ${entry.siteName} (${entry.username})`, 'info');
        });
    },
    [effectiveUrl, navigateActiveTabToInput, persistPasswords, showToast, unlockedPasswords]
  );

  const handleSetVaultPasscode = useCallback(
    async (passcode: string): Promise<boolean> => {
      try {
        const encryptedBlob = await encryptPasswordEntries(unlockedPasswords, passcode);
        activePasscodeRef.current = passcode;
        const nextState: PasswordVaultStorageState = {
          ...vaultStorage,
          locked: true,
          encryptedBlob,
          entries: [],
        };
        setVaultStorage(nextState);
        writePasswordVaultStorage(nextState);
        showToast('Master Passcode enabled (AES-GCM encrypted)', 'success');
        return true;
      } catch {
        return false;
      }
    },
    [showToast, unlockedPasswords, vaultStorage]
  );

  const handleLockPasswordVault = useCallback(async () => {
    if (activePasscodeRef.current) {
      try {
        const encryptedBlob = await encryptPasswordEntries(
          unlockedPasswords,
          activePasscodeRef.current
        );
        const nextState: PasswordVaultStorageState = {
          ...vaultStorage,
          locked: true,
          encryptedBlob,
          entries: [],
        };
        setVaultStorage(nextState);
        writePasswordVaultStorage(nextState);
      } catch {
        // keep previous encrypted blob
      }
    }
    activePasscodeRef.current = null;
    setUnlockedPasswords([]);
    showToast('Password Vault locked', 'info');
  }, [showToast, unlockedPasswords, vaultStorage]);

  const handleUnlockPasswordVault = useCallback(
    async (passcode: string): Promise<boolean> => {
      if (!vaultStorage.encryptedBlob) return false;
      try {
        const entries = await decryptPasswordEntries(vaultStorage.encryptedBlob, passcode);
        activePasscodeRef.current = passcode;
        setUnlockedPasswords(entries);
        showToast('Password Vault unlocked', 'success');
        return true;
      } catch {
        return false;
      }
    },
    [showToast, vaultStorage.encryptedBlob]
  );

  const handleRemoveVaultPasscode = useCallback(() => {
    activePasscodeRef.current = null;
    const nextState: PasswordVaultStorageState = {
      ...vaultStorage,
      locked: false,
      encryptedBlob: undefined,
      entries: unlockedPasswords,
    };
    setVaultStorage(nextState);
    writePasswordVaultStorage(nextState);
    showToast('Master Passcode removed', 'info');
  }, [showToast, unlockedPasswords, vaultStorage]);

  const handleToggleAskToSavePasswords = useCallback(() => {
    void persistPasswords(unlockedPasswords, { askToSave: !vaultStorage.askToSave });
  }, [persistPasswords, unlockedPasswords, vaultStorage.askToSave]);

  const handleRemoveNeverSaveDomain = useCallback(
    (domain: string) => {
      void persistPasswords(unlockedPasswords, {
        neverSaveDomains: vaultStorage.neverSaveDomains.filter((d) => d !== domain),
      });
    },
    [persistPasswords, unlockedPasswords, vaultStorage.neverSaveDomains]
  );

  const handleSaveAccountRecord = useCallback(
    (draft: {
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
    }) => {
      setAccounts((prev) => {
        const next = upsertAccountRecord(prev, draft);
        writeAccountRecords(next);
        return next;
      });
      showToast(`Saved account "${draft.displayName}"`, 'success');
    },
    [showToast]
  );

  const handleDeleteAccountRecord = useCallback(
    (id: string) => {
      setAccounts((prev) => {
        const next = deleteAccountRecord(prev, id);
        writeAccountRecords(next);
        return next;
      });
      showToast('Account removed', 'info');
    },
    [showToast]
  );

  const handleToggleAccountStatus = useCallback((id: string) => {
    setAccounts((prev) => {
      const next = prev.map((a) =>
        a.id === id
          ? {
              ...a,
              status: (a.status === 'active' ? 'signed-out' : 'active') as AccountStatus,
              updatedAt: Date.now(),
            }
          : a
      );
      writeAccountRecords(next);
      return next;
    });
  }, []);

  const handleAddConnectedSite = useCallback(
    (accountId: string, site: { siteName?: string; url: string; authMethod: AccountAuthMethod }) => {
      setAccounts((prev) => {
        const next = addConnectedSiteToAccount(prev, accountId, site);
        writeAccountRecords(next);
        return next;
      });
      showToast('Connected website added to account', 'success');
    },
    [showToast]
  );

  const handleRemoveConnectedSite = useCallback((accountId: string, siteId: string) => {
    setAccounts((prev) => {
      const next = removeConnectedSiteFromAccount(prev, accountId, siteId);
      writeAccountRecords(next);
      return next;
    });
  }, []);

  const isVaultCurrentlyLocked = Boolean(
    vaultStorage.locked && vaultStorage.encryptedBlob && !activePasscodeRef.current
  );
  const hasVaultPasscode = Boolean(vaultStorage.encryptedBlob);

  const matchingPasswordsForSite = useMemo(() => {
    if (isHomePage || !effectiveUrl || isVaultCurrentlyLocked) return [];
    return matchPasswordsForUrl(unlockedPasswords, effectiveUrl);
  }, [effectiveUrl, isHomePage, isVaultCurrentlyLocked, unlockedPasswords]);

  const matchingAccountsForSite = useMemo(() => {
    if (isHomePage || !effectiveUrl) return [];
    return matchAccountsForUrl(accounts, effectiveUrl);
  }, [accounts, effectiveUrl, isHomePage]);

  const shieldEffectiveForCurrentSite = useMemo(
    () => isShieldEffectiveForSite(shieldConfig, isHomePage ? '' : effectiveUrl),
    [shieldConfig, isHomePage, effectiveUrl]
  );

  const handleDeleteHistoryItem = useCallback((id: string) => {
    setHistoryItems((prev) => {
      const next = removeBrowserHistoryEntry(prev, id);
      writeBrowserHistory(next);
      return next;
    });
  }, []);

  const handleClearAllHistory = useCallback(() => {
    setHistoryItems([]);
    writeBrowserHistory([]);
    if (isNativeAndroidBrowser) {
      nativeBrowserClearHistory();
    }
    showToast('Browsing history deleted', 'info');
  }, [isNativeAndroidBrowser, showToast]);

  const handleClearCookiesAndData = useCallback(async () => {
    if (isNativeAndroidBrowser) {
      await nativeBrowserClearCookiesAndData();
      showToast('Site logins, cookies & browser cache cleared', 'info');
    } else {
      showToast('Site cookies & logins are cleared inside the BELIVER Android app', 'info');
    }
  }, [isNativeAndroidBrowser, showToast]);

  const handleCopyUrl = useCallback(async (overrideUrl?: string) => {
    const urlToCopy = overrideUrl || effectiveUrl;
    if (!urlToCopy || isBrowserHomeUrl(urlToCopy)) return;
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedUrl(true);
      showToast('Link copied to clipboard', 'success');
      window.setTimeout(() => setCopiedUrl(false), 1600);
    } catch {
      showToast('Could not copy link on this device', 'error');
    }
  }, [effectiveUrl, showToast]);

  const handleOpenExternalUrl = useCallback(
    (url: string) => {
      if (!url || !isSafeHttpUrl(url)) return;
      if (isNativeAndroidBrowser) {
        void openInExternalAndroidBrowser(url);
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    },
    [isNativeAndroidBrowser]
  );

  const handleClipToNote = useCallback(() => {
    setStudyMenuOpen(false);
    if (!effectiveUrl || isHomePage) {
      showToast('Open a webpage first to clip its link to a note.', 'info');
      return;
    }
    const cleanTitle = formatBrowserTabTitle(effectiveTitle, effectiveUrl);
    const safeHref = escapeHtml(effectiveUrl);
    const safeLabel = escapeHtml(cleanTitle);
    const clipHtml = `<p><a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeLabel}</a></p>`;
    const openNoteTab =
      canvasSettings.browserClipConnectionPolicy === 'auto-append-companion-note'
        ? canvasWorkspace.tabs.find((t) => t.kind === 'note' && t.entityId)
        : undefined;
    const targetNote = openNoteTab ? notes.find((n) => n.id === openNoteTab.entityId) : null;
    if (targetNote) {
      updateNote(targetNote.id, {
        contentHtml: `${targetNote.contentHtml || ''}${clipHtml}`,
      });
      showToast(`Saved link to "${targetNote.title}"`, 'success');
      return;
    }
    const created = createNote({
      title: `Web Research: ${cleanTitle}`,
      contentHtml: `<h2>${safeLabel}</h2><p>Source: <a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeHref}</a></p><h3>Key Notes</h3><p></p>`,
      subjectId: tab.subjectId,
      topicId: tab.topicId,
    });
    openInCanvas({
      kind: 'note',
      entityId: created.id,
      title: created.title,
      subjectId: created.subjectId,
      topicId: created.topicId,
      targetPane: resolveTargetPaneFromBrowserPolicy(),
    });
    showToast('Clipped link to a new Canvas Note', 'success');
  }, [
    canvasSettings.browserClipConnectionPolicy,
    createNote,
    canvasWorkspace.tabs,
    effectiveTitle,
    effectiveUrl,
    isHomePage,
    notes,
    openInCanvas,
    resolveTargetPaneFromBrowserPolicy,
    showToast,
    tab.subjectId,
    tab.topicId,
    updateNote,
  ]);

  const handleOpenDownloadInCanvas = useCallback(
    (rec: BrowserDownloadRecord) => {
      setDrawerPanel('none');
      openInCanvas({
        kind: 'web',
        entityId: `download-${rec.id}`,
        title: rec.filename,
        url: rec.url,
        targetPane: resolveTargetPaneFromBrowserPolicy(),
      });
      showToast(`Opened ${rec.filename} in Canvas Study`, 'success');
    },
    [openInCanvas, resolveTargetPaneFromBrowserPolicy, showToast]
  );

  const handleSendDownloadToLibrary = useCallback(
    (rec: BrowserDownloadRecord) => {
      if (rec.savedToLibrary) {
        showToast(`"${rec.filename}" is already in Application Library`, 'info');
        return;
      }
      const info = classifyBrowserDownload(rec);
      const created = addResource({
        title: rec.filename,
        kind: info.libraryKind,
        url: rec.url,
        mimeType: rec.mimeType || undefined,
        fileSizeBytes: rec.sizeBytes,
        subjectId: tab.subjectId || '',
        topicId: tab.topicId || '',
        tags: ['browser-download', info.extension],
        pinned: false,
      });
      setDownloads((prev) => {
        const next = prev.map((d) =>
          d.id === rec.id ? { ...d, savedToLibrary: true, libraryResourceId: created.id } : d
        );
        writeBrowserDownloads(next);
        return next;
      });
      showToast(`Sent "${rec.filename}" to Application Library`, 'success');
    },
    [addResource, showToast, tab.subjectId, tab.topicId]
  );

  const handleSendAllDownloadsToLibrary = useCallback(() => {
    const unsaved = downloads.filter((d) => !d.savedToLibrary);
    if (unsaved.length === 0) return;
    const idMap = new Map<string, string>();
    for (const rec of unsaved) {
      const info = classifyBrowserDownload(rec);
      const created = addResource({
        title: rec.filename,
        kind: info.libraryKind,
        url: rec.url,
        mimeType: rec.mimeType || undefined,
        fileSizeBytes: rec.sizeBytes,
        subjectId: tab.subjectId || '',
        topicId: tab.topicId || '',
        tags: ['browser-download', info.extension],
        pinned: false,
      });
      idMap.set(rec.id, created.id);
    }
    setDownloads((prev) => {
      const next = prev.map((d) =>
        idMap.has(d.id) ? { ...d, savedToLibrary: true, libraryResourceId: idMap.get(d.id) } : d
      );
      writeBrowserDownloads(next);
      return next;
    });
    showToast(`Sent ${unsaved.length} files to Application Library`, 'success');
  }, [addResource, downloads, showToast, tab.subjectId, tab.topicId]);

  const handleSaveDownloadToDevice = useCallback(
    async (rec: BrowserDownloadRecord) => {
      if (!rec.url || !isSafeHttpUrl(rec.url)) return;
      const info = classifyBrowserDownload(rec);
      const targetLabel = info.deviceTarget === 'gallery' ? 'Gallery' : 'Files app';
      if (isNativeAndroidBrowser) {
        void openInExternalAndroidBrowser(rec.url);
      } else {
        try {
          const a = document.createElement('a');
          a.href = rec.url;
          a.download = rec.filename || `download.${info.extension}`;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          document.body.appendChild(a);
          a.click();
          a.remove();
        } catch {
          // fallback ignored
        }
      }
      setDownloads((prev) => {
        const next = prev.map((d) =>
          d.id === rec.id
            ? { ...d, deviceSavedTarget: info.deviceTarget, deviceSavedAt: Date.now() }
            : d
        );
        writeBrowserDownloads(next);
        return next;
      });
      showToast(`Saving "${rec.filename}" to device ${targetLabel}`, 'success');
    },
    [isNativeAndroidBrowser, showToast]
  );

  const handleOpenBackgroundInnerTab = useCallback(
    (rawUrl: string, title?: string) => {
      if (!rawUrl || !isSafeHttpUrl(rawUrl)) return;
      setPaneState((prev) => {
        const prevActive = prev.activeTabId;
        const added = addInnerBrowserTab(prev, rawUrl, title);
        return { ...added, activeTabId: prevActive };
      });
      recordHistoryVisit(rawUrl, title);
      showToast('Opened link in background tab', 'info');
    },
    [recordHistoryVisit, showToast]
  );

  const handleClipSpecificLinkToNote = useCallback(
    (url: string, title?: string) => {
      if (!url || !isSafeHttpUrl(url)) return;
      const cleanTitle = formatBrowserTabTitle(title || '', url);
      const clipHtml = `<p><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
        cleanTitle
      )}</a></p>`;
      const openNoteTab = canvasWorkspace.tabs.find((t) => t.kind === 'note' && t.entityId);
      const targetNote = openNoteTab ? notes.find((n) => n.id === openNoteTab.entityId) : null;
      if (targetNote) {
        updateNote(targetNote.id, {
          contentHtml: `${targetNote.contentHtml || ''}${clipHtml}`,
        });
        showToast(`Clipped link to "${targetNote.title}"`, 'success');
        return;
      }
      const created = createNote({
        title: `Web Clip: ${cleanTitle}`,
        contentHtml: `<h2>${escapeHtml(cleanTitle)}</h2>${clipHtml}`,
        subjectId: tab.subjectId,
        topicId: tab.topicId,
      });
      openInCanvas({
        kind: 'note',
        entityId: created.id,
        title: created.title,
        subjectId: created.subjectId,
        topicId: created.topicId,
        targetPane: 'split',
      });
      showToast('Clipped link to new note', 'success');
    },
    [canvasWorkspace.tabs, createNote, notes, openInCanvas, showToast, tab.subjectId, tab.topicId, updateNote]
  );

  const handleSaveCurrentTabGroup = useCallback(
    (name: string) => {
      const next = saveBrowserTabGroupList(tabGroups, name, paneState.tabs);
      if (next.length === tabGroups.length) {
        showToast('Open at least one website tab first to save a Tab Group.', 'info');
        return;
      }
      setTabGroups(next);
      writeBrowserTabGroups(next);
      showToast(`Saved Study Tab Group "${next[0].name}"`, 'success');
    },
    [paneState.tabs, showToast, tabGroups]
  );

  const handleRestoreTabGroup = useCallback(
    (group: BrowserTabGroup) => {
      if (isNativeAndroidBrowser) {
        for (const existing of paneState.tabs) {
          nativeBrowserCloseTab(getStableNativeBrowserKey(existing.id));
        }
      }
      const nextState = restoreTabGroupToPaneState(group);
      setPaneState(nextState);
      setDrawerPanel('none');
      showToast(`Opened "${group.name}" (${nextState.tabs.length} tabs)`, 'success');
    },
    [isNativeAndroidBrowser, paneState.tabs, showToast]
  );

  const handleToggleFind = useCallback(() => {
    if (isHomePage) return;
    setDrawerPanel('none');
    setStudyMenuOpen(false);
    setTabMenuTargetId(null);
    setFindOpen((prev) => {
      const next = !prev;
      if (!next && isNativeAndroidBrowser) {
        nativeBrowserFindInPage(activeNativeKey, '');
      }
      return next;
    });
  }, [activeNativeKey, isHomePage, isNativeAndroidBrowser]);

  const handleFindChange = useCallback(
    (val: string) => {
      setFindQuery(val);
      if (isNativeAndroidBrowser) {
        nativeBrowserFindInPage(activeNativeKey, val);
      }
    },
    [activeNativeKey, isNativeAndroidBrowser]
  );

  const [authBannerDismissedUrl, setAuthBannerDismissedUrl] = useState<string>('');
  const [authRetryPending, setAuthRetryPending] = useState(false);

  const googleAuthStatus = useMemo(
    () => isGoogleSignInBlockedState(effectiveUrl, effectiveTitle),
    [effectiveUrl, effectiveTitle]
  );

  const showGoogleAuthBar =
    !isHomePage &&
    googleAuthStatus.isGoogleAuth &&
    (googleAuthStatus.isBlocked || authBannerDismissedUrl !== effectiveUrl);

  const handleRetryGoogleSignIn = useCallback(async () => {
    if (!effectiveUrl || !isSafeHttpUrl(effectiveUrl)) return;
    if (isNativeAndroidBrowser) {
      setAuthRetryPending(true);
      const profile = await nativeBrowserRetryGoogleSignIn(activeNativeKey, effectiveUrl);
      setAuthRetryPending(false);
      const label =
        profile === 1
          ? 'Mobile Chrome compatibility profile'
          : profile === 2
            ? 'Clean Firefox compatibility profile'
            : 'Clean Chrome compatibility profile';
      showToast(`Retrying Google Sign-In with ${label}`, 'info');
    } else {
      handleReloadOrStop();
    }
  }, [activeNativeKey, effectiveUrl, handleReloadOrStop, isNativeAndroidBrowser, showToast]);

  const handleOpenGoogleSignInCustomTab = useCallback(() => {
    if (!effectiveUrl || !isSafeHttpUrl(effectiveUrl)) return;
    if (isNativeAndroidBrowser) {
      void openInAndroidCustomTab(effectiveUrl);
      showToast('Opening Google Sign-In in Chrome Custom Tab', 'info');
    } else {
      handleOpenExternalUrl(effectiveUrl);
    }
  }, [effectiveUrl, handleOpenExternalUrl, isNativeAndroidBrowser, showToast]);

  const iframeBlockedOnWeb =
    !isNativeAndroidBrowser &&
    !isHomePage &&
    (Boolean(iframeFailedMap[activeInnerTab.id]) || isGoogleAuthUrl(effectiveUrl));

  // Hide native Android WebView whenever a drawer, popover, Study strip, Tab Action Menu, or Touch-and-Hold menu is open
  // so overlays never hide behind the native Android WebView layer.
  const shouldHideWebViewport =
    drawerPanel !== 'none' ||
    studyMenuOpen ||
    Boolean(tabMenuTargetId) ||
    (isNativeAndroidBrowser &&
      (Boolean(bookmarkPopover) || quickLoginPopoverOpen || Boolean(contextTarget))) ||
    isHomePage ||
    !effectiveUrl ||
    iframeBlockedOnWeb;

  // Register slot with PersistentWebDriveLayer (keyed by stable innerTab.id for zero-reload window moves!)
  useEffect(() => {
    const el = slotElRef.current;
    if (!el || shouldHideWebViewport) {
      registerWebDriveSlot(tab.id, null);
      return;
    }

    const safeUrl = sanitizeExternalUrl(effectiveUrl);
    if (!safeUrl) {
      registerWebDriveSlot(tab.id, null);
      return;
    }

    registerWebDriveSlot(tab.id, {
      el,
      zIndex: slotZIndex,
      opacity: slotOpacity,
      embedSrc: safeUrl,
      title: effectiveTitle || 'Web Browser',
      zoom: activeInnerTab.zoom,
      reloadNonce: reloadNonceMap[activeInnerTab.id] || 0,
      showFallback: false,
      interactive: true,
      useNativeWebView: isNativeAndroidBrowser,
      nativeTabKey: activeNativeKey,
      desktopMode: activeInnerTab.desktopMode,
      onLoad: () => {
        setIframeFailedMap((prev) => ({ ...prev, [activeInnerTab.id]: false }));
      },
      onError: () => {
        setIframeFailedMap((prev) => ({ ...prev, [activeInnerTab.id]: true }));
      },
    });
    notifyWebDriveSlotsLayoutMoved();

    return () => {
      registerWebDriveSlot(tab.id, null);
    };
  }, [
    tab.id,
    activeInnerTab.id,
    activeInnerTab.zoom,
    activeInnerTab.desktopMode,
    activeNativeKey,
    effectiveUrl,
    effectiveTitle,
    shouldHideWebViewport,
    slotZIndex,
    slotOpacity,
    isNativeAndroidBrowser,
    reloadNonceMap,
    findOpen,
    showGoogleAuthBar,
  ]);

  useEffect(() => {
    notifyWebDriveSlotsLayoutMoved();
  }, [
    findOpen,
    paneState.tabs.length,
    contextTarget,
    bookmarkPopover,
    quickLoginPopoverOpen,
    studyMenuOpen,
    tabMenuTargetId,
    showGoogleAuthBar,
  ]);

  const isSecureUrl = !isHomePage && effectiveUrl.startsWith('https://');
  const zoomPercent = Math.round(activeInnerTab.zoom * 100);
  const blockedCount = activeNativeMeta?.blockedCount ?? 0;
  const savableTabsCount = paneState.tabs.filter(
    (t) => !isBrowserHomeUrl(t.url) && isSafeHttpUrl(t.url)
  ).length;
  const tabMenuTarget = tabMenuTargetId
    ? paneState.tabs.find((t) => t.id === tabMenuTargetId) || null
    : null;

  return (
    <div
      data-testid={`canvas-dedicated-browser-${tab.id}`}
      className="h-full w-full flex flex-col bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] overflow-hidden relative"
    >
      {/* Row 1: Browser Multi-Tab Strip (Favicons + Tap/Long-Press/Right-Click Action Menu) */}
      <div
        data-testid={`browser-tab-strip-${tab.id}`}
        className="flex items-center gap-1 px-2 pt-1.5 pb-1 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/85 overflow-x-auto no-scrollbar shrink-0"
      >
        {paneState.tabs.map((innerTab, idx) => {
          const isSelected = innerTab.id === activeInnerTab.id;
          const tabKey = getStableNativeBrowserKey(innerTab.id);
          const tabLoading = Boolean(nativeMetaMap[tabKey]?.loading);
          const tabIsHome = isBrowserHomeUrl(innerTab.url);
          const tabTier = innerLifecyclePlan.tierByInnerTabId[innerTab.id] || (isSelected ? 'active' : 'deep-sleep');
          const isSleepingTab = !isSelected && !tabIsHome && tabTier === 'deep-sleep';
          const isLockedTab = Boolean(innerTab.locked);
          const label = tabIsHome
            ? 'New Tab'
            : formatBrowserTabTitle(nativeMetaMap[tabKey]?.title || innerTab.title, innerTab.url);

          return (
            <div
              key={innerTab.id}
              data-testid={`browser-inner-tab-${idx}`}
              data-active={isSelected ? 'true' : 'false'}
              data-lifecycle={tabTier}
              data-locked={isLockedTab ? 'true' : 'false'}
              onContextMenu={(e) => {
                e.preventDefault();
                setStudyMenuOpen(false);
                setTabMenuTargetId(innerTab.id);
              }}
              onPointerDown={(e) => {
                if (e.pointerType !== 'touch') return;
                if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = window.setTimeout(() => {
                  setStudyMenuOpen(false);
                  setTabMenuTargetId(innerTab.id);
                }, 480);
              }}
              onPointerUp={() => {
                if (longPressTimerRef.current) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
              }}
              onPointerCancel={() => {
                if (longPressTimerRef.current) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
              }}
              className={`group flex items-center gap-1 pl-2 pr-1 py-1 rounded-t-lg rounded-b-md border text-[11px] max-w-[195px] min-w-[96px] shrink-0 transition-colors ${
                isSelected
                  ? 'bg-[var(--theme-bg-surface)] border-[var(--theme-border-strong)] text-[var(--theme-text-primary)] font-semibold shadow-2xs'
                  : isSleepingTab
                    ? 'bg-transparent border-transparent text-[var(--theme-text-muted)] opacity-75 hover:opacity-100 hover:bg-[var(--theme-bg-surface)]/55 hover:text-[var(--theme-text-primary)]'
                    : 'bg-transparent border-transparent text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)]/55 hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <button
                type="button"
                onClick={() => handleSelectInnerTab(innerTab.id)}
                className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                title={
                  isSelected
                    ? `${label} — click for tab menu`
                    : isLockedTab
                      ? `${label} (Locked Awake)`
                      : isSleepingTab
                        ? `${label} (Sleeping — 0% power, tap to wake)`
                        : `${label} (Frozen in RAM — instant return)`
                }
              >
                <BrowserSiteFavicon url={innerTab.url} isHome={tabIsHome} loading={tabLoading} />
                <span className="truncate">{label}</span>
                {isLockedTab && (
                  <Lock className="w-2.5 h-2.5 text-amber-500 shrink-0" aria-label="Locked awake" />
                )}
                {!isLockedTab && isSleepingTab && (
                  <Moon className="w-2.5 h-2.5 text-slate-400 shrink-0" aria-label="Sleeping tab" />
                )}
              </button>
              <button
                type="button"
                aria-label={`Tab actions for ${label}`}
                data-testid={`browser-inner-tab-menu-btn-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setStudyMenuOpen(false);
                  setTabMenuTargetId((prev) => (prev === innerTab.id ? null : innerTab.id));
                }}
                title="Tab actions, Lock Awake & Move to Window"
                className={`p-0.5 rounded hover:bg-[var(--theme-bg-elevated)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer shrink-0 ${
                  isSelected || tabMenuTargetId === innerTab.id
                    ? 'opacity-100'
                    : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                <MoreVertical className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label={`Close browser tab ${label}`}
                data-testid={`browser-inner-tab-close-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseInnerTab(innerTab.id);
                }}
                className="p-0.5 rounded hover:bg-rose-500/15 hover:text-rose-500 text-[var(--theme-text-muted)] cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => openUrlInNewInnerTab()}
          data-testid={`browser-new-tab-btn-${tab.id}`}
          title="Open new browser tab"
          aria-label="Open new browser tab"
          className="inline-flex items-center justify-center w-6 h-6 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)] cursor-pointer shrink-0 ml-0.5"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Tab Press / Long-Press / Right-Click Action Menu (Reload, Duplicate, Move to Window, Close) */}
      {tabMenuTarget && (
        <div
          data-testid={`browser-tab-action-menu-${tab.id}`}
          className="px-2.5 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] shadow-md z-30 shrink-0"
        >
          <div className="max-w-lg flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--theme-border)]">
              <div className="flex items-center gap-1.5 min-w-0">
                <BrowserSiteFavicon
                  url={tabMenuTarget.url}
                  isHome={isBrowserHomeUrl(tabMenuTarget.url)}
                  loading={false}
                />
                <span className="text-[11px] font-bold truncate">
                  {isBrowserHomeUrl(tabMenuTarget.url) ? 'New Tab' : tabMenuTarget.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTabMenuTargetId(null)}
                aria-label="Close tab action menu"
                className="p-0.5 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {!isBrowserHomeUrl(tabMenuTarget.url) && (
                <button
                  type="button"
                  data-testid={`browser-tab-lock-${tab.id}`}
                  onClick={() => handleToggleInnerTabLock(tabMenuTarget.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    tabMenuTarget.locked
                      ? 'border-amber-500/40 bg-amber-500/12 text-amber-600 dark:text-amber-400'
                      : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-amber-500/40'
                  }`}
                >
                  {tabMenuTarget.locked ? (
                    <>
                      <Unlock className="w-3 h-3" /> Unlock Tab
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" /> Lock Awake
                    </>
                  )}
                </button>
              )}
              {!isBrowserHomeUrl(tabMenuTarget.url) && (
                <button
                  type="button"
                  onClick={() => handleReloadInnerTab(tabMenuTarget.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Reload
                </button>
              )}
              <button
                type="button"
                data-testid={`browser-tab-duplicate-${tab.id}`}
                onClick={() => handleDuplicateInnerTab(tabMenuTarget.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Duplicate
              </button>
              {paneState.tabs.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleCloseOtherInnerTabs(tabMenuTarget.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-rose-500/40 hover:text-rose-500 text-[11px] font-semibold cursor-pointer"
                >
                  Close Others
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCloseInnerTab(tabMenuTarget.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-500/30 bg-rose-500/5 hover:bg-rose-500/15 text-rose-500 text-[11px] font-semibold cursor-pointer"
              >
                <X className="w-3 h-3" /> Close Tab
              </button>
            </div>

            {/* Smart Multi-Window Move Controls (0, 1, or 2+ Other Open Browser Windows) */}
            <div className="pt-1 border-t border-[var(--theme-border)] flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)] mr-1">
                Move to Window:
              </span>
              {otherBrowserWindows.map((win) => (
                <button
                  key={win.id}
                  type="button"
                  data-testid={`browser-move-to-window-${win.id}`}
                  onClick={() =>
                    handleMoveTabToExistingWindow(
                      tabMenuTarget.id,
                      win.id,
                      `Browser #${win.windowNumber}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/40 text-[var(--theme-accent)] hover:bg-[var(--theme-accent)] hover:text-white text-[11px] font-semibold cursor-pointer max-w-[220px]"
                >
                  <ArrowRightLeft className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    Browser #{win.windowNumber} · {win.title}
                  </span>
                </button>
              ))}
              <button
                type="button"
                data-testid={`browser-move-to-new-split-${tab.id}`}
                onClick={() => handleMoveTabToNewSplitWindow(tabMenuTarget.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white hover:opacity-95 text-[11px] font-semibold cursor-pointer"
              >
                <Columns2 className="w-3 h-3 shrink-0" />
                <span>
                  {otherBrowserWindows.length === 0
                    ? 'Move to New Split Browser Window'
                    : 'New Split Window'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Row 2: Sleek Minimal Pro Browser Bar (Back/Fwd/Reload + Wide Omni-Bar + Study & Menu) */}
      <div
        data-testid={`browser-toolbar-${tab.id}`}
        className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shrink-0"
      >
        {/* Essential Navigation Controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleGoBack()}
            disabled={!canGoBack}
            title="Back"
            aria-label="Browser back"
            className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleGoForward()}
            disabled={!canGoForward}
            title="Forward"
            aria-label="Browser forward"
            className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReloadOrStop}
            disabled={isHomePage}
            title={isLoading ? 'Stop loading' : 'Reload page'}
            aria-label={isLoading ? 'Stop loading' : 'Reload page'}
            className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            {isLoading ? <X className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Wide Unified Omni-Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateActiveTabToInput(omniValue);
          }}
          onContextMenu={(e) => {
            if (isHomePage || !effectiveUrl) return;
            e.preventDefault();
            setContextTarget({ url: effectiveUrl, title: effectiveTitle, source: 'page' });
          }}
          className="flex-1 min-w-0 flex items-center gap-1 px-2 py-1 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] focus-within:border-[var(--theme-accent)] transition-colors"
        >
          {/* Shield Quick Status Button */}
          <button
            type="button"
            data-testid={`browser-omni-shield-btn-${tab.id}`}
            onClick={() => {
              setBookmarkPopover(null);
              setQuickLoginPopoverOpen(false);
              setDrawerPanel((prev) => (prev === 'shield' ? 'none' : 'shield'));
            }}
            title={`Ad & Tracker Shield: ${
              shieldEffectiveForCurrentSite
                ? SHIELD_MODE_PRESETS[shieldConfig.mode].label
                : 'Paused'
            }`}
            aria-label="Open Ad and Tracker Shield"
            className={`p-1 rounded-md cursor-pointer shrink-0 ${
              shieldEffectiveForCurrentSite
                ? 'text-emerald-500 hover:bg-emerald-500/10'
                : 'text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)]'
            }`}
          >
            {shieldEffectiveForCurrentSite ? (
              <Shield className="w-3.5 h-3.5" />
            ) : (
              <ShieldOff className="w-3.5 h-3.5" />
            )}
          </button>

          {isSecureUrl ? (
            <Lock className="w-3 h-3 text-emerald-500 shrink-0" aria-label="HTTPS secure" />
          ) : (
            <Search className="w-3 h-3 text-[var(--theme-text-muted)] shrink-0" />
          )}

          <input
            ref={omniInputRef}
            type="text"
            data-testid={`browser-omni-input-${tab.id}`}
            aria-label="Search or enter website URL"
            value={omniValue}
            onFocus={(e) => {
              omniFocusedRef.current = true;
              e.currentTarget.select();
            }}
            onBlur={() => {
              omniFocusedRef.current = false;
            }}
            onChange={(e) => setOmniValue(e.target.value)}
            placeholder="Search or enter website URL..."
            className="flex-1 min-w-0 bg-transparent text-xs text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none"
          />

          {omniValue && (
            <button
              type="button"
              aria-label="Clear address bar"
              onClick={() => {
                setOmniValue('');
                omniInputRef.current?.focus();
              }}
              className="p-0.5 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}

          {/* Quick Login & Password Key Trigger */}
          {!isHomePage && (
            <button
              type="button"
              data-testid={`browser-quick-login-btn-${tab.id}`}
              onClick={() => {
                setBookmarkPopover(null);
                setStudyMenuOpen(false);
                setQuickLoginPopoverOpen((v) => !v);
              }}
              title={
                matchingPasswordsForSite.length > 0
                  ? `${matchingPasswordsForSite.length} saved login(s) ready for Quick Login`
                  : 'Quick Login & Save Password'
              }
              aria-label="Quick Login and Password Manager"
              className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded-md cursor-pointer shrink-0 ${
                matchingPasswordsForSite.length > 0 || quickLoginPopoverOpen
                  ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                  : 'text-[var(--theme-text-muted)] hover:text-indigo-500'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              {matchingPasswordsForSite.length > 0 && (
                <span className="text-[10px] font-mono font-bold">
                  {matchingPasswordsForSite.length}
                </span>
              )}
            </button>
          )}

          {!isHomePage && (
            <button
              type="button"
              onClick={() => void handleOpenReaderMode()}
              data-testid={`browser-reader-btn-${tab.id}`}
              title="Distraction-Free Reader Mode"
              aria-label="Toggle reader mode"
              className={`p-1 rounded-md cursor-pointer shrink-0 ${
                drawerPanel === 'reader'
                  ? 'bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                  : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleBookmark}
            disabled={isHomePage}
            title={isBookmarked ? 'Edit bookmark & group' : 'Bookmark page to group'}
            aria-label={isBookmarked ? 'Edit bookmark and group' : 'Bookmark page to group'}
            data-testid={`browser-bookmark-star-${tab.id}`}
            className={`p-1 rounded-md cursor-pointer disabled:opacity-35 shrink-0 ${
              isBookmarked || bookmarkPopover
                ? 'text-amber-500 bg-amber-500/10'
                : 'text-[var(--theme-text-muted)] hover:text-amber-500'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
          </button>
        </form>

        {/* Right-Side Action Buttons: YouTube Player Share / Open in Canvas Drive / Study / Menu */}
        <div className="flex items-center gap-1 shrink-0">
          {isYoutubePageOrInput && (
            <button
              type="button"
              onClick={() => handleSendYoutubeToPlayer()}
              data-testid="browser-send-to-youtube-player-btn"
              title="Send YouTube video link from Browser directly to Canvas YouTube Player"
              aria-label="Send YouTube link to YouTube Player"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500 text-rose-500 hover:text-white text-[11px] font-bold cursor-pointer transition-colors"
            >
              <Youtube className="w-3.5 h-3.5 shrink-0" />
              <Share2 className="w-3 h-3 shrink-0" />
              <span className="hidden md:inline">To Player</span>
            </button>
          )}

          {isDrivePageOrInput && (
            <button
              type="button"
              onClick={() => handleOpenInCanvasDrive()}
              data-testid="browser-open-in-canvas-drive-btn"
              title="Open this Google Drive / Docs file in Dedicated Canvas Drive Viewer"
              aria-label="Open in Canvas Drive"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-600 text-sky-600 dark:text-sky-300 hover:text-white text-[11px] font-bold cursor-pointer transition-colors"
            >
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Canvas Drive</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setTabMenuTargetId(null);
              setBookmarkPopover(null);
              setQuickLoginPopoverOpen(false);
              if (drawerPanel !== 'none') setDrawerPanel('none');
              setStudyMenuOpen((v) => !v);
            }}
            data-testid={`browser-study-menu-btn-${tab.id}`}
            title="Study Tools (YouTube Player Share, Canvas Drive, Reader, Offline, Notes)"
            aria-label="Browser study tools"
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
              studyMenuOpen
                ? 'bg-[var(--theme-accent)] text-white'
                : 'bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] hover:bg-[var(--theme-accent)]/20'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Study</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStudyMenuOpen(false);
              setTabMenuTargetId(null);
              setBookmarkPopover(null);
              setQuickLoginPopoverOpen(false);
              setDrawerPanel((prev) => (prev === 'menu' ? 'none' : 'menu'));
            }}
            data-testid={`browser-menu-btn-${tab.id}`}
            title="Browser Menu & Settings"
            aria-label="Browser menu and settings"
            className={`p-1.5 rounded-lg cursor-pointer transition-colors relative ${
              drawerPanel !== 'none' && drawerPanel !== 'reader'
                ? 'bg-[var(--theme-accent)] text-white'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Save / Edit Bookmark & Create Group Inline Popover */}
      {bookmarkPopover && (
        <div
          data-testid={`browser-bookmark-popover-${tab.id}`}
          className="px-3 py-3 border-b border-amber-500/35 bg-[var(--theme-bg-elevated)] shadow-md z-30 shrink-0"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              let chosenGroupId = bookmarkPopover.groupId;
              if (bookmarkPopover.creatingGroup && bookmarkPopover.newGroupName.trim()) {
                const created = handleCreateBookmarkGroup(
                  bookmarkPopover.newGroupName.trim(),
                  bookmarkPopover.newGroupColor
                );
                if (created) chosenGroupId = created.id;
              }
              handleUpsertBookmark({
                id: bookmarkPopover.id,
                title: bookmarkPopover.title.trim() || extractDomainHost(bookmarkPopover.url),
                url: bookmarkPopover.url.trim(),
                groupId: chosenGroupId || undefined,
                notes: bookmarkPopover.notes,
              });
              setBookmarkPopover(null);
            }}
            className="max-w-xl mx-auto space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                <Star className="w-3.5 h-3.5 fill-current" />
                {bookmarkPopover.id ? 'Edit Bookmark & Group' : 'Save Bookmark to Group'}
              </span>
              <button
                type="button"
                onClick={() => setBookmarkPopover(null)}
                aria-label="Close bookmark editor"
                className="p-1 text-[var(--theme-text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                data-testid={`bm-popover-title-${tab.id}`}
                value={bookmarkPopover.title}
                onChange={(e) =>
                  setBookmarkPopover((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                }
                placeholder="Bookmark title"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-amber-500"
              />
              <div className="flex items-center gap-1.5">
                <select
                  data-testid={`bm-popover-group-select-${tab.id}`}
                  value={bookmarkPopover.groupId}
                  onChange={(e) =>
                    setBookmarkPopover((prev) =>
                      prev ? { ...prev, groupId: e.target.value } : prev
                    )
                  }
                  aria-label="Choose bookmark group"
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none"
                >
                  <option value="">Ungrouped</option>
                  {bookmarkGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      Group: {g.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid={`bm-popover-new-group-btn-${tab.id}`}
                  onClick={() =>
                    setBookmarkPopover((prev) =>
                      prev ? { ...prev, creatingGroup: !prev.creatingGroup } : prev
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-[11px] font-bold cursor-pointer shrink-0"
                  title="Create a new group right here"
                >
                  <FolderPlus className="w-3.5 h-3.5" /> New
                </button>
              </div>
            </div>

            {bookmarkPopover.creatingGroup && (
              <div
                data-testid={`bm-popover-inline-group-${tab.id}`}
                className="p-2.5 rounded-lg border border-amber-500/35 bg-[var(--theme-bg-surface)] space-y-2"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    data-testid={`bm-popover-new-group-name-${tab.id}`}
                    value={bookmarkPopover.newGroupName}
                    onChange={(e) =>
                      setBookmarkPopover((prev) =>
                        prev ? { ...prev, newGroupName: e.target.value } : prev
                      )
                    }
                    placeholder="New group name (e.g. CA Final Notes)"
                    className="flex-1 px-2.5 py-1 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    data-testid={`bm-popover-create-group-apply-${tab.id}`}
                    onClick={() => {
                      if (!bookmarkPopover.newGroupName.trim()) return;
                      const created = handleCreateBookmarkGroup(
                        bookmarkPopover.newGroupName.trim(),
                        bookmarkPopover.newGroupColor
                      );
                      if (created) {
                        setBookmarkPopover((prev) =>
                          prev
                            ? {
                                ...prev,
                                groupId: created.id,
                                creatingGroup: false,
                                newGroupName: '',
                              }
                            : prev
                        );
                      }
                    }}
                    className="px-2.5 py-1 rounded-md bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Create
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  {BOOKMARK_GROUP_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setBookmarkPopover((prev) =>
                          prev ? { ...prev, newGroupColor: c.id } : prev
                        )
                      }
                      aria-label={c.label}
                      className={`w-4 h-4 rounded-full ${c.swatchClass} cursor-pointer ${
                        bookmarkPopover.newGroupColor === c.id
                          ? 'ring-2 ring-offset-1 ring-[var(--theme-accent)]'
                          : 'opacity-70'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {bookmarkPopover.id && (
                  <button
                    type="button"
                    onClick={() => {
                      handleRemoveBookmark(bookmarkPopover.url);
                      setBookmarkPopover(null);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-rose-500/35 text-rose-500 text-xs font-semibold hover:bg-rose-500/10 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBookmarkPopover(null);
                    setDrawerPanel('bookmarks');
                  }}
                  className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                >
                  Manage All Bookmarks
                </button>
              </div>
              <button
                type="submit"
                data-testid={`bm-popover-save-btn-${tab.id}`}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> Save Bookmark
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Login & Save Password Popover */}
      {quickLoginPopoverOpen && !isHomePage && (
        <div
          data-testid={`browser-quick-login-popover-${tab.id}`}
          className="px-3 py-3 border-b border-indigo-500/35 bg-[var(--theme-bg-elevated)] shadow-md z-30 shrink-0"
        >
          <div className="max-w-xl mx-auto space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-300">
                <KeyRound className="w-3.5 h-3.5" />
                Quick Login · {extractDomainHost(effectiveUrl)}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setQuickLoginPopoverOpen(false);
                    setDrawerPanel('passwords');
                  }}
                  className="px-2 py-0.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-semibold cursor-pointer"
                >
                  Open Vault
                </button>
                <button
                  type="button"
                  onClick={() => setQuickLoginPopoverOpen(false)}
                  aria-label="Close Quick Login"
                  className="p-1 text-[var(--theme-text-muted)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isVaultCurrentlyLocked ? (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs">
                <span className="text-[var(--theme-text-muted)]">
                  Password Vault is locked. Unlock to use Quick Login.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQuickLoginPopoverOpen(false);
                    setDrawerPanel('passwords');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Unlock
                </button>
              </div>
            ) : (
              <>
                {matchingPasswordsForSite.length > 0 && (
                  <div className="space-y-1.5">
                    {matchingPasswordsForSite.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)]"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{entry.siteName}</div>
                          <div className="text-[11px] font-mono text-[var(--theme-text-muted)] truncate">
                            {entry.username}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleQuickLoginPassword(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <LogIn className="w-3 h-3" /> Quick Login
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopySecret(entry.username, 'Username')}
                            className="px-2 py-1 rounded-lg border border-[var(--theme-border)] text-[11px] font-medium cursor-pointer"
                          >
                            User
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {matchingAccountsForSite.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[var(--theme-text-muted)] font-semibold">Connected Accounts:</span>
                    {matchingAccountsForSite.map((acc) => (
                      <span
                        key={acc.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300 font-semibold"
                      >
                        <UserCheck className="w-3 h-3" /> {acc.displayName} ({acc.emailOrHandle})
                      </span>
                    ))}
                  </div>
                )}

                {!quickSaveDraft.open ? (
                  <button
                    type="button"
                    data-testid={`quick-login-save-site-btn-${tab.id}`}
                    onClick={() => setQuickSaveDraft({ open: true, username: '', password: '' })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-500/35 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Save Login for {extractDomainHost(effectiveUrl)}
                  </button>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!quickSaveDraft.username.trim() || !quickSaveDraft.password) return;
                      handleSavePasswordEntry({
                        siteName: formatBrowserTabTitle(effectiveTitle, effectiveUrl),
                        url: effectiveUrl,
                        username: quickSaveDraft.username.trim(),
                        password: quickSaveDraft.password,
                        category: 'study',
                      });
                      setQuickSaveDraft({ open: false, username: '', password: '' });
                    }}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={quickSaveDraft.username}
                      onChange={(e) =>
                        setQuickSaveDraft((prev) => ({ ...prev, username: e.target.value }))
                      }
                      placeholder="Username / Email"
                      className="flex-1 min-w-[120px] px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                    />
                    <input
                      type="password"
                      value={quickSaveDraft.password}
                      onChange={(e) =>
                        setQuickSaveDraft((prev) => ({ ...prev, password: e.target.value }))
                      }
                      placeholder="Password"
                      className="flex-1 min-w-[120px] px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Quick Study Actions Strip (Revealed on Study Button Tap) */}
      {studyMenuOpen && (
        <div
          data-testid={`browser-study-menu-panel-${tab.id}`}
          className="px-3 py-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between gap-2 shrink-0 z-20"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isHomePage}
              onClick={() => void handleOpenReaderMode()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
              Reader Mode
            </button>
            <button
              type="button"
              disabled={isHomePage}
              onClick={() => void handleTriggerSaveCurrentOffline()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-emerald-500 disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              <CloudOff className="w-3.5 h-3.5 text-emerald-500" />
              Save Offline
            </button>
            <button
              type="button"
              disabled={isHomePage}
              onClick={() => void handleQuickSavePageToNote()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-sky-500" />
              Save to Note
            </button>
            <button
              type="button"
              disabled={isHomePage}
              onClick={handleClipToNote}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-amber-500" />
              Clip Link
            </button>
            <button
              type="button"
              disabled={isHomePage || !effectiveUrl}
              data-testid={`browser-pin-shortcut-btn-${tab.id}`}
              onClick={() => {
                const res = pinSiteToBrowserShortcuts(readBrowserShortcuts(), {
                  title: effectiveTitle,
                  url: effectiveUrl,
                });
                if (res.status === 'added') {
                  writeBrowserShortcuts(res.shortcuts);
                  showToast('Pinned website to Browser Home shortcuts', 'success');
                } else if (res.status === 'exists') {
                  showToast('Website is already pinned on Browser Home', 'info');
                } else {
                  showToast('Open a valid webpage first to pin it', 'info');
                }
                setStudyMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] disabled:opacity-40 text-xs font-semibold cursor-pointer"
              title="Pin this website with its icon to Browser Home shortcuts"
            >
              <Pin className="w-3.5 h-3.5 text-violet-500" />
              Pin Shortcut
            </button>
            {isDrivePageOrInput && (
              <button
                type="button"
                data-testid="browser-study-open-canvas-drive-btn"
                onClick={() => handleOpenInCanvasDrive()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/12 hover:bg-sky-600 text-sky-600 dark:text-sky-300 hover:text-white text-xs font-semibold cursor-pointer transition-colors"
                title="Open Google Drive link in Dedicated Canvas Drive Viewer"
              >
                <HardDrive className="w-3.5 h-3.5" />
                Open in Canvas Drive
              </button>
            )}
            <button
              type="button"
              data-testid="browser-study-send-to-youtube-player-btn"
              onClick={() => handleSendYoutubeToPlayer()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 hover:bg-rose-500 text-rose-500 hover:text-white text-xs font-semibold cursor-pointer transition-colors"
              title="Send current YouTube link from Browser directly to Canvas YouTube Player"
            >
              <Youtube className="w-3.5 h-3.5" />
              <Share2 className="w-3 h-3" />
              Send to YouTube Player
            </button>
            {!isHomePage && effectiveUrl && (
              <button
                type="button"
                data-testid={`browser-page-context-trigger-${tab.id}`}
                onClick={() => {
                  setStudyMenuOpen(false);
                  setContextTarget({
                    url: effectiveUrl,
                    title: effectiveTitle,
                    source: 'page',
                  });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-xs font-semibold cursor-pointer"
              >
                <MoreVertical className="w-3.5 h-3.5" />
                Page Actions
              </button>
            )}
            <button
              type="button"
              disabled={isHomePage}
              onClick={() => void handleQuickSendPageToStudio()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Send to Study Studio
            </button>
          </div>
          <button
            type="button"
            onClick={() => setStudyMenuOpen(false)}
            aria-label="Close study tools"
            className="p-1 rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Optional Find-in-Page Bar */}
      {findOpen && !isHomePage && (
        <div
          data-testid={`browser-find-bar-${tab.id}`}
          className="flex items-center gap-1.5 px-2.5 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] shrink-0"
        >
          <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
          <input
            type="text"
            autoFocus
            value={findQuery}
            onChange={(e) => handleFindChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isNativeAndroidBrowser) {
                nativeBrowserFindNext(activeNativeKey, !e.shiftKey);
              } else if (e.key === 'Escape') {
                handleToggleFind();
              }
            }}
            placeholder={
              isNativeAndroidBrowser
                ? 'Find text on this page...'
                : 'Find in page (full highlight active in Android APK)'
            }
            className="flex-1 min-w-0 bg-transparent text-xs text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none"
          />
          {isNativeAndroidBrowser && (
            <>
              <button
                type="button"
                onClick={() => nativeBrowserFindNext(activeNativeKey, false)}
                title="Previous match"
                className="p-1 rounded hover:bg-[var(--theme-bg-surface)] cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nativeBrowserFindNext(activeNativeKey, true)}
                title="Next match"
                className="p-1 rounded hover:bg-[var(--theme-bg-surface)] cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleToggleFind}
            aria-label="Close find bar"
            className="p-1 rounded hover:bg-[var(--theme-bg-surface)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Chrome-Style Touch & Hold / Right-Click Context Action Sheet */}
      {contextTarget && (
        <CanvasBrowserContextMenu
          tabId={tab.id}
          target={contextTarget}
          onClose={() => setContextTarget(null)}
          onOpenNewTab={(url, title) => openUrlInNewInnerTab(url, title)}
          onOpenBackgroundTab={(url, title) => handleOpenBackgroundInnerTab(url, title)}
          onOpenSplitCanvas={(url, title) => {
            openInCanvas({
              kind: 'web',
              entityId: `browser-ctx-split-${Date.now()}`,
              title: title || formatBrowserTabTitle('', url),
              url,
              subjectId: tab.subjectId,
              topicId: tab.topicId,
              targetPane: 'split',
            });
          }}
          onOpenFloatingCanvas={(url, title) => {
            openInCanvas({
              kind: 'web',
              entityId: `browser-ctx-float-${Date.now()}`,
              title: title || formatBrowserTabTitle('', url),
              url,
              subjectId: tab.subjectId,
              topicId: tab.topicId,
              targetPane: 'floating',
            });
          }}
          onSendToYoutubePlayer={(url, title) => handleSendYoutubeToPlayer(url, title)}
          onOpenInCanvasDrive={(url, title) => handleOpenInCanvasDrive(url, title)}
          onBookmarkLink={(url, title) => openBookmarkPopoverFor(url, title)}
          onDownloadLink={(url, title) => {
            setDownloads((prev) => {
              const next = recordBrowserDownloadList(prev, { url, filename: title });
              writeBrowserDownloads(next);
              return next;
            });
            setDrawerPanel('downloads');
            showToast('Added link to Downloads Vault — send to Library or Device', 'success');
          }}
          onCopyLink={(url) => void handleCopyUrl(url)}
          onClipToNote={(url, title) => handleClipSpecificLinkToNote(url, title)}
          onOpenExternal={(url) => handleOpenExternalUrl(url)}
        />
      )}

      {/* Google Sign-In Assist Bar (Always sits inside browser chrome above WebView so it is never occluded) */}
      {showGoogleAuthBar && drawerPanel === 'none' && (
        <div
          data-testid={`browser-google-auth-bar-${tab.id}`}
          className={`px-2.5 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs ${
            googleAuthStatus.isBlocked
              ? 'border-amber-500/40 bg-amber-500/12 text-amber-950 dark:text-amber-100'
              : 'border-indigo-500/30 bg-indigo-500/10 text-[var(--theme-text-primary)]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Shield className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="text-[11px] font-medium leading-snug">
              {googleAuthStatus.isBlocked
                ? 'Google blocked embedded sign-in on this profile. Switch compatibility engine or sign in with Chrome Custom Tab.'
                : 'Signing in with Google? If Google asks for a trusted browser, switch profile or continue in Chrome Custom Tab.'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isNativeAndroidBrowser && (
              <button
                type="button"
                disabled={authRetryPending}
                data-testid={`browser-google-auth-retry-${tab.id}`}
                onClick={() => void handleRetryGoogleSignIn()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] hover:border-[var(--theme-accent)] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${authRetryPending ? 'animate-spin' : ''}`} />
                Switch Engine &amp; Retry
              </button>
            )}
            <button
              type="button"
              data-testid={`browser-google-auth-chrome-${tab.id}`}
              onClick={handleOpenGoogleSignInCustomTab}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white hover:opacity-95 text-[11px] font-bold cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              {isNativeAndroidBrowser ? 'Sign In via Chrome Tab' : 'Open Sign-In Tab'}
            </button>
            {!googleAuthStatus.isBlocked && (
              <button
                type="button"
                aria-label="Dismiss Google sign-in helper"
                onClick={() => setAuthBannerDismissedUrl(effectiveUrl)}
                className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Subtle loading progress bar */}
      <div className="h-[2px] w-full bg-transparent overflow-hidden shrink-0">
        {isLoading && (
          <div
            style={{ width: `${Math.max(12, Math.min(100, loadProgress))}%` }}
            className="h-full bg-[var(--theme-accent)] transition-all duration-150"
          />
        )}
      </div>

      {/* Main Content Area: Browser Menu/Drawers / Reader / Clean Home / Live Web Viewport */}
      {drawerPanel !== 'none' ? (
        <CanvasBrowserDrawers
          tabId={tab.id}
          drawerPanel={drawerPanel}
          onSelectPanel={setDrawerPanel}
          onClose={() => setDrawerPanel('none')}
          isHomePage={isHomePage}
          effectiveUrl={effectiveUrl}
          currentTitle={effectiveTitle}
          desktopMode={activeInnerTab.desktopMode}
          onToggleDesktopMode={handleToggleDesktopMode}
          adBlockEnabled={adBlockEnabled}
          blockedCount={blockedCount}
          onToggleAdBlock={handleToggleAdBlock}
          shieldConfig={shieldConfig}
          onChangeShieldMode={handleChangeShieldMode}
          onToggleShieldCategory={handleToggleShieldCategory}
          onToggleShieldAllowlistHost={handleToggleShieldAllowlistHost}
          onAddShieldCustomBlockHost={handleAddShieldCustomBlockHost}
          onRemoveShieldCustomBlockHost={handleRemoveShieldCustomBlockHost}
          onChangePrivateDns={handleChangePrivateDns}
          dnsTestLoading={dnsTestLoading}
          dnsTestResult={dnsTestResult}
          onTestPrivateDns={(cfg) => void handleTestPrivateDns(cfg)}
          zoomPercent={zoomPercent}
          canZoomOut={activeInnerTab.zoom > 0.6}
          canZoomIn={activeInnerTab.zoom < 2.0}
          onAdjustZoom={handleAdjustZoom}
          searchEngine={searchEngine}
          onChangeSearchEngine={(eng) => {
            setSearchEngine(eng);
            writePreferredSearchEngine(eng);
          }}
          copiedUrl={copiedUrl}
          onCopyUrl={() => void handleCopyUrl()}
          onToggleFind={handleToggleFind}
          onGoHome={handleGoHome}
          onOpenExternalCurrent={() => handleOpenExternalUrl(effectiveUrl)}
          onClearCookiesAndData={() => void handleClearCookiesAndData()}
          bookmarks={bookmarks}
          bookmarkGroups={bookmarkGroups}
          defaultBookmarkGroupId={defaultBookmarkGroupId}
          onNavigateUrl={navigateActiveTabToInput}
          onOpenNewTab={openUrlInNewInnerTab}
          onRemoveBookmark={handleRemoveBookmark}
          onUpsertBookmark={handleUpsertBookmark}
          onCreateBookmarkGroup={handleCreateBookmarkGroup}
          onUpdateBookmarkGroup={handleUpdateBookmarkGroup}
          onDeleteBookmarkGroup={handleDeleteBookmarkGroup}
          onBatchMoveBookmarks={handleBatchMoveBookmarks}
          onBatchDeleteBookmarks={handleBatchDeleteBookmarks}
          onBatchOpenBookmarksInTabs={handleBatchOpenBookmarksInTabs}
          onBatchOpenBookmarksInSplit={handleBatchOpenBookmarksInSplit}
          onBatchClipBookmarksToNote={handleBatchClipBookmarksToNote}
          onBatchExportBookmarks={handleBatchExportBookmarks}
          onOpenContextMenu={(target) => setContextTarget(target)}
          historyItems={historyItems}
          onDeleteHistoryItem={handleDeleteHistoryItem}
          onClearAllHistory={handleClearAllHistory}
          readerLoading={readerLoading}
          readerArticle={readerArticle}
          readerError={readerError}
          onRetryReader={() => {
            setDrawerPanel('none');
            window.setTimeout(() => void handleOpenReaderMode(), 30);
          }}
          onSaveArticleOffline={handleSaveArticleOffline}
          onSaveArticleToNote={handleSaveArticleToNote}
          onSendArticleToStudio={handleSendArticleToStudio}
          offlineArticles={offlineArticles}
          canSaveCurrentPageOffline={!isHomePage && Boolean(effectiveUrl)}
          onTriggerSaveCurrentOffline={() => void handleTriggerSaveCurrentOffline()}
          onOpenOfflineArticle={(article) => {
            setReaderError(null);
            setReaderLoading(false);
            setReaderArticle({
              title: article.title,
              url: article.url,
              paragraphs: article.paragraphs,
              isSavedOffline: true,
            });
            setDrawerPanel('reader');
          }}
          onDeleteOfflineArticle={(id) => {
            setOfflineArticles((prev) => {
              const next = deleteOfflineArticleList(prev, id);
              writeOfflineArticles(next);
              return next;
            });
          }}
          downloads={downloads}
          onOpenDownloadInCanvas={handleOpenDownloadInCanvas}
          onOpenDownloadExternal={handleOpenExternalUrl}
          onSendDownloadToLibrary={handleSendDownloadToLibrary}
          onSaveDownloadToDevice={(rec) => void handleSaveDownloadToDevice(rec)}
          onSendAllDownloadsToLibrary={handleSendAllDownloadsToLibrary}
          onRemoveDownload={(id) => {
            setDownloads((prev) => {
              const next = removeBrowserDownloadList(prev, id);
              writeBrowserDownloads(next);
              return next;
            });
          }}
          onClearAllDownloads={() => {
            setDownloads([]);
            writeBrowserDownloads([]);
            showToast('Downloads Vault cleared', 'info');
          }}
          onSaveManualDownloadLink={(url, filename) => {
            setDownloads((prev) => {
              const next = recordBrowserDownloadList(prev, { url, filename });
              writeBrowserDownloads(next);
              return next;
            });
            showToast('Added file to Downloads Vault', 'success');
          }}
          tabGroups={tabGroups}
          savableTabsCount={savableTabsCount}
          onSaveCurrentTabGroup={handleSaveCurrentTabGroup}
          onRestoreTabGroup={handleRestoreTabGroup}
          onDeleteTabGroup={(id) => {
            setTabGroups((prev) => {
              const next = deleteBrowserTabGroupList(prev, id);
              writeBrowserTabGroups(next);
              return next;
            });
          }}
          passwords={unlockedPasswords}
          askToSavePasswords={vaultStorage.askToSave}
          neverSaveDomains={vaultStorage.neverSaveDomains}
          isPasswordVaultLocked={isVaultCurrentlyLocked}
          hasPasswordVaultPasscode={hasVaultPasscode}
          onToggleAskToSavePasswords={handleToggleAskToSavePasswords}
          onRemoveNeverSaveDomain={handleRemoveNeverSaveDomain}
          onSavePasswordEntry={handleSavePasswordEntry}
          onDeletePasswordEntry={handleDeletePasswordEntry}
          onQuickLoginPassword={handleQuickLoginPassword}
          onCopySecret={handleCopySecret}
          onSetVaultPasscode={handleSetVaultPasscode}
          onLockPasswordVault={handleLockPasswordVault}
          onUnlockPasswordVault={handleUnlockPasswordVault}
          onRemoveVaultPasscode={handleRemoveVaultPasscode}
          accounts={accounts}
          onSaveAccountRecord={handleSaveAccountRecord}
          onDeleteAccountRecord={handleDeleteAccountRecord}
          onToggleAccountStatus={handleToggleAccountStatus}
          onAddConnectedSite={handleAddConnectedSite}
          onRemoveConnectedSite={handleRemoveConnectedSite}
        />
      ) : isHomePage ? (
        <CanvasBrowserHome
          tabId={tab.id}
          searchEngine={searchEngine}
          onChangeSearchEngine={(eng) => {
            setSearchEngine(eng);
            writePreferredSearchEngine(eng);
          }}
          bookmarks={bookmarks}
          onNavigateInput={navigateActiveTabToInput}
          onRemoveBookmark={handleRemoveBookmark}
          isNativeAndroidBrowser={isNativeAndroidBrowser}
          onOpenPanel={(panel) => setDrawerPanel(panel)}
          onOpenContextMenu={(target) => setContextTarget(target)}
          passwordCount={isVaultCurrentlyLocked ? 0 : unlockedPasswords.length}
          accountCount={accounts.length}
          downloadCount={downloads.length}
          shieldActive={shieldConfig.mode !== 'off'}
          shieldModeLabel={SHIELD_MODE_PRESETS[shieldConfig.mode].label}
        />
      ) : iframeBlockedOnWeb ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 bg-[var(--theme-bg-surface)]">
          <div className="w-11 h-11 rounded-2xl bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/25 flex items-center justify-center">
            <Globe className="w-5 h-5 text-[var(--theme-accent)]" />
          </div>
          <div className="max-w-sm space-y-1">
            <h3 className="text-sm font-bold">This site blocks web browser frames</h3>
            <p className="text-xs text-[var(--theme-text-muted)] leading-relaxed">
              In the BELIVER Android APK this website opens directly inside Canvas Study. On Web Preview, try Reader Mode or open it in a browser tab.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void handleOpenReaderMode()}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Open in Reader Mode
            </button>
            <button
              type="button"
              onClick={() => handleOpenExternalUrl(effectiveUrl)}
              className="px-3.5 py-2 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Website
            </button>
            <button
              type="button"
              onClick={handleGoHome}
              className="px-3.5 py-2 rounded-xl border border-[var(--theme-border)] text-xs font-semibold cursor-pointer"
            >
              Browser Home
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={slotElRef}
          data-testid={`browser-viewport-slot-${tab.id}`}
          className="flex-1 relative min-h-0 w-full overflow-hidden bg-[var(--theme-bg-surface)]"
        >
          {/* Crisp frame-locked session surface shown smoothly while native WebView pauses during drag, resize, or menus */}
          <div
            aria-hidden="true"
            className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center select-none pointer-events-none"
          >
            <div className="w-11 h-11 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-center justify-center shadow-xs mb-2.5 overflow-hidden">
              {getFaviconUrlForSite(effectiveUrl) ? (
                <img
                  src={getFaviconUrlForSite(effectiveUrl) || ''}
                  alt=""
                  className="w-6 h-6 object-contain"
                  loading="lazy"
                />
              ) : (
                <Globe className="w-5 h-5 text-[var(--theme-accent)]" />
              )}
            </div>
            <div className="text-xs font-semibold text-[var(--theme-text-primary)] truncate max-w-[240px]">
              {effectiveTitle || extractDomainHost(effectiveUrl) || 'Web Page'}
            </div>
            <div className="text-[10.5px] font-mono text-[var(--theme-text-muted)] truncate max-w-[240px] mt-0.5">
              {extractDomainHost(effectiveUrl)}
            </div>
          </div>

          {isNativeAndroidBrowser && activeNativeMeta?.error && (
            <div className="absolute inset-x-3 top-3 z-20 rounded-xl border border-rose-500/30 bg-[var(--theme-bg-elevated)] px-3 py-2 text-xs flex items-center justify-between gap-2 shadow-sm">
              <span className="truncate text-rose-400">{activeNativeMeta.error}</span>
              <button
                type="button"
                onClick={handleReloadOrStop}
                className="px-2 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
