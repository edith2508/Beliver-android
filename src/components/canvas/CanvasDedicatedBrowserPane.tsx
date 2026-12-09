import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  Globe,
  History,
  Home,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldOff,
  Smartphone,
  Sparkles,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import type { CanvasTab } from '../../types/study';
import { resolveApiUrl } from '../../lib/apiConfig';
import { getSectionMemory, patchSectionMemory } from '../../lib/sectionMemory';
import { addStudioSource } from '../../lib/studyStudioEngine';
import { sanitizeExternalUrl } from '../../lib/urlHelpers';
import {
  addInnerBrowserTab,
  BROWSER_HOME_SENTINEL,
  BROWSER_SEARCH_ENGINES,
  closeInnerBrowserTab,
  deleteBrowserTabGroupList,
  deleteOfflineArticleList,
  formatBrowserTabTitle,
  isBrowserHomeUrl,
  isGoogleAuthUrl,
  isSafeHttpUrl,
  makeNativeBrowserTabKey,
  makeNativeBrowserTabPrefix,
  navigateInnerBrowserTab,
  readAdBlockEnabled,
  readBrowserBookmarks,
  readBrowserDownloads,
  readBrowserHistory,
  readBrowserPaneTabs,
  readBrowserTabGroups,
  readOfflineArticles,
  readPreferredSearchEngine,
  recordBrowserDownloadList,
  recordBrowserHistoryList,
  removeBrowserDownloadList,
  removeBrowserHistoryEntry,
  resolveBrowserInputToUrl,
  restoreTabGroupToPaneState,
  saveBrowserTabGroupList,
  saveOfflineArticleList,
  selectInnerBrowserTab,
  stepInnerBrowserTabHistory,
  toggleBrowserBookmarkList,
  updateInnerBrowserTabMeta,
  writeAdBlockEnabled,
  writeBrowserBookmarks,
  writeBrowserDownloads,
  writeBrowserHistory,
  writeBrowserPaneTabs,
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
  isNativeBrowserAvailable,
  nativeBrowserClearHistory,
  nativeBrowserCloseByPrefix,
  nativeBrowserCloseTab,
  nativeBrowserExtractPage,
  nativeBrowserFindInPage,
  nativeBrowserFindNext,
  nativeBrowserGoBack,
  nativeBrowserGoForward,
  nativeBrowserHideTab,
  nativeBrowserLoadUrl,
  nativeBrowserReload,
  nativeBrowserSetAdBlock,
  nativeBrowserSetDesktopMode,
  nativeBrowserStop,
  openInExternalAndroidBrowser,
  subscribeNativeBrowserDownload,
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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
    updateCanvasTabMeta,
    setActiveSection,
    showToast,
  } = useStudy();

  const isNativeAndroidBrowser = isNativeBrowserAvailable();

  const [paneState, setPaneState] = useState<InnerBrowserPaneState>(() =>
    readBrowserPaneTabs(tab.id, tab.url, tab.title)
  );
  const [searchEngine, setSearchEngine] = useState<BrowserSearchEngineId>(() =>
    readPreferredSearchEngine()
  );
  const [adBlockEnabled, setAdBlockEnabled] = useState<boolean>(() => readAdBlockEnabled());
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(() => readBrowserBookmarks());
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

  const [drawerPanel, setDrawerPanel] = useState<BrowserDrawerPanel>('none');
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerArticle, setReaderArticle] = useState<ActiveReaderArticle | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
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

  // Sync optional Ad Blocker preference to native Android engine on mount/change
  useEffect(() => {
    if (isNativeAndroidBrowser) {
      nativeBrowserSetAdBlock(adBlockEnabled);
    }
  }, [adBlockEnabled, isNativeAndroidBrowser]);

  // Persist inner tabs cleanly per Canvas browser pane
  useEffect(() => {
    writeBrowserPaneTabs(tab.id, paneState);
  }, [tab.id, paneState]);

  const activeInnerTab = useMemo(() => {
    return (
      paneState.tabs.find((t) => t.id === paneState.activeTabId) || paneState.tabs[0]
    );
  }, [paneState]);

  const activeNativeKey = makeNativeBrowserTabKey(tab.id, activeInnerTab.id);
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

  // Subscribe to native Android WebView state & download events for this pane
  useEffect(() => {
    if (!isNativeAndroidBrowser) return;
    const prefix = makeNativeBrowserTabPrefix(tab.id);
    const unsubState = subscribeNativeBrowserState((ev: NativeBrowserStateEvent) => {
      if (!ev.tabId.startsWith(prefix)) return;
      const innerTabId = ev.tabId.slice(prefix.length);
      setNativeMetaMap((prev) => ({
        ...prev,
        [ev.tabId]: {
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
      if (!ev.tabId.startsWith(prefix)) return;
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

    return () => {
      unsubState();
      unsubDownload();
    };
  }, [isNativeAndroidBrowser, tab.id, showToast]);

  const recordHistoryVisit = useCallback((url: string, title?: string) => {
    if (isBrowserHomeUrl(url)) return;
    setHistoryItems((prev) => {
      const next = recordBrowserHistoryList(prev, { url, title });
      writeBrowserHistory(next);
      return next;
    });
  }, []);

  const navigateActiveTabToInput = useCallback(
    (rawInput: string) => {
      const resolved = resolveBrowserInputToUrl(rawInput, searchEngine);
      if (!resolved) {
        showToast('Enter a valid search query or http(s) website address.', 'error');
        return;
      }
      setDrawerPanel('none');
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
      isNativeAndroidBrowser,
      recordHistoryVisit,
      searchEngine,
      showToast,
    ]
  );

  const openUrlInNewInnerTab = useCallback(
    (rawUrl?: string, title?: string) => {
      setDrawerPanel('none');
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
      if (targetInnerId === activeInnerTab.id) {
        setDrawerPanel('none');
        return;
      }
      setDrawerPanel('none');
      setFindOpen(false);
      setFindQuery('');
      if (isNativeAndroidBrowser) {
        nativeBrowserHideTab(activeNativeKey);
      }
      setPaneState((prev) => selectInnerBrowserTab(prev, targetInnerId));
    },
    [activeInnerTab.id, activeNativeKey, isNativeAndroidBrowser]
  );

  const handleCloseInnerTab = useCallback(
    (targetInnerId: string) => {
      const nativeKey = makeNativeBrowserTabKey(tab.id, targetInnerId);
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
    [isNativeAndroidBrowser, tab.id]
  );

  const handleGoHome = useCallback(() => {
    setDrawerPanel('none');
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
    const next = !adBlockEnabled;
    setAdBlockEnabled(next);
    writeAdBlockEnabled(next);
    if (isNativeAndroidBrowser) {
      nativeBrowserSetAdBlock(next);
    }
    showToast(
      next ? 'Ad & tracker blocker enabled' : 'Ad & tracker blocker paused (optional)',
      'info'
    );
  }, [adBlockEnabled, isNativeAndroidBrowser, showToast]);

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

    // Offline / standalone fallback summary
    return {
      title: formatBrowserTabTitle(effectiveTitle, effectiveUrl),
      url: effectiveUrl,
      paragraphs: [
        `Saved reference page from ${effectiveUrl}. Open this page inside the BELIVER Android APK for full on-device Reader extraction.`,
      ],
    };
  }, [activeNativeKey, effectiveTitle, effectiveUrl, isHomePage, isNativeAndroidBrowser]);

  const handleOpenReaderMode = useCallback(async () => {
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
      // Fallback: save bookmark reference even if extraction blocked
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
      showToast(`Saved article into Smart Note "${created.title}"`, 'success');
    },
    [createNote, openInCanvas, showToast, tab.subjectId, tab.topicId]
  );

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
      showToast(`Sent "${article.title}" to Study Studio & Resource Library`, 'success');
      setActiveSection('practice');
    },
    [addResource, setActiveSection, showToast, tab.subjectId, tab.topicId]
  );

  const handleQuickSendPageToStudio = useCallback(async () => {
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
      // fall through to URL-only source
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

  const isBookmarked = useMemo(() => {
    if (!effectiveUrl || isHomePage) return false;
    const norm = effectiveUrl.replace(/\/+$/, '');
    return bookmarks.some((b) => b.url.replace(/\/+$/, '') === norm);
  }, [bookmarks, effectiveUrl, isHomePage]);

  const handleToggleBookmark = useCallback(() => {
    if (!effectiveUrl || isHomePage) {
      showToast('Open a webpage first to bookmark it.', 'info');
      return;
    }
    const res = toggleBrowserBookmarkList(bookmarks, {
      url: effectiveUrl,
      title: effectiveTitle,
    });
    setBookmarks(res.bookmarks);
    writeBrowserBookmarks(res.bookmarks);
    showToast(res.added ? 'Page bookmarked' : 'Bookmark removed', 'success');
  }, [bookmarks, effectiveTitle, effectiveUrl, isHomePage, showToast]);

  const handleRemoveBookmark = useCallback(
    (url: string) => {
      const res = toggleBrowserBookmarkList(bookmarks, { url, title: '' });
      setBookmarks(res.bookmarks);
      writeBrowserBookmarks(res.bookmarks);
    },
    [bookmarks]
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

  const handleCopyUrl = useCallback(async () => {
    if (!effectiveUrl || isHomePage) return;
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopiedUrl(true);
      showToast('Link copied to clipboard', 'success');
      window.setTimeout(() => setCopiedUrl(false), 1600);
    } catch {
      showToast('Could not copy link on this device', 'error');
    }
  }, [effectiveUrl, isHomePage, showToast]);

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
    if (!effectiveUrl || isHomePage) {
      showToast('Open a webpage first to clip its link to a note.', 'info');
      return;
    }
    const cleanTitle = formatBrowserTabTitle(effectiveTitle, effectiveUrl);
    const safeHref = escapeHtml(effectiveUrl);
    const safeLabel = escapeHtml(cleanTitle);
    const clipHtml = `<p><a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeLabel}</a></p>`;
    const openNoteTab = canvasWorkspace.tabs.find((t) => t.kind === 'note' && t.entityId);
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
      targetPane: 'split',
    });
    showToast('Clipped link to a new Canvas Note', 'success');
  }, [
    createNote,
    canvasWorkspace.tabs,
    effectiveTitle,
    effectiveUrl,
    isHomePage,
    notes,
    openInCanvas,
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
        targetPane: 'split',
      });
      showToast(`Opened ${rec.filename} in Canvas Study`, 'success');
    },
    [openInCanvas, showToast]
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
        nativeBrowserCloseByPrefix(makeNativeBrowserTabPrefix(tab.id));
      }
      const nextState = restoreTabGroupToPaneState(group);
      setPaneState(nextState);
      setDrawerPanel('none');
      showToast(`Opened "${group.name}" (${nextState.tabs.length} tabs)`, 'success');
    },
    [isNativeAndroidBrowser, showToast, tab.id]
  );

  const handleToggleFind = useCallback(() => {
    if (isHomePage) return;
    setDrawerPanel('none');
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

  const iframeBlockedOnWeb =
    !isNativeAndroidBrowser &&
    !isHomePage &&
    (Boolean(iframeFailedMap[activeInnerTab.id]) || isGoogleAuthUrl(effectiveUrl));

  const shouldHideWebViewport =
    drawerPanel !== 'none' || isHomePage || !effectiveUrl || iframeBlockedOnWeb;

  // Register slot with PersistentWebDriveLayer (isolated per Canvas pane + active inner tab key!)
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
  ]);

  useEffect(() => {
    notifyWebDriveSlotsLayoutMoved();
  }, [findOpen, paneState.tabs.length]);

  const isSecureUrl = !isHomePage && effectiveUrl.startsWith('https://');
  const zoomPercent = Math.round(activeInnerTab.zoom * 100);
  const blockedCount = activeNativeMeta?.blockedCount ?? 0;
  const savableTabsCount = paneState.tabs.filter(
    (t) => !isBrowserHomeUrl(t.url) && isSafeHttpUrl(t.url)
  ).length;

  return (
    <div
      data-testid={`canvas-dedicated-browser-${tab.id}`}
      className="h-full w-full flex flex-col bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] overflow-hidden"
    >
      {/* Row 1: Browser Multi-Tab Strip (completely isolated per browser pane) */}
      <div
        data-testid={`browser-tab-strip-${tab.id}`}
        className="flex items-center gap-1 px-2 pt-1.5 pb-1 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/85 overflow-x-auto no-scrollbar shrink-0"
      >
        {paneState.tabs.map((innerTab, idx) => {
          const isSelected = innerTab.id === activeInnerTab.id;
          const tabKey = makeNativeBrowserTabKey(tab.id, innerTab.id);
          const tabLoading = Boolean(nativeMetaMap[tabKey]?.loading);
          const tabIsHome = isBrowserHomeUrl(innerTab.url);
          const label = tabIsHome
            ? 'New Tab'
            : formatBrowserTabTitle(nativeMetaMap[tabKey]?.title || innerTab.title, innerTab.url);

          return (
            <div
              key={innerTab.id}
              data-testid={`browser-inner-tab-${idx}`}
              data-active={isSelected ? 'true' : 'false'}
              className={`group flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-t-lg rounded-b-md border text-[11px] max-w-[170px] min-w-[92px] shrink-0 transition-colors ${
                isSelected
                  ? 'bg-[var(--theme-bg-surface)] border-[var(--theme-border-strong)] text-[var(--theme-text-primary)] font-semibold shadow-2xs'
                  : 'bg-transparent border-transparent text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)]/55 hover:text-[var(--theme-text-primary)]'
              }`}
            >
              <button
                type="button"
                onClick={() => handleSelectInnerTab(innerTab.id)}
                className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                title={label}
              >
                {tabLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin text-[var(--theme-accent)] shrink-0" />
                ) : tabIsHome ? (
                  <Home className="w-3 h-3 text-[var(--theme-accent)] shrink-0" />
                ) : (
                  <Globe className="w-3 h-3 text-[var(--theme-text-muted)] shrink-0" />
                )}
                <span className="truncate">{label}</span>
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

      {/* Row 2: Dedicated Browser Navigation, Omni-Bar & Smart Study Browser Tools */}
      <div
        data-testid={`browser-toolbar-${tab.id}`}
        className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-surface)] shrink-0"
      >
        {/* Navigation controls */}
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
          <button
            type="button"
            onClick={handleGoHome}
            title="Browser Start Page"
            aria-label="Browser home"
            className={`p-1.5 rounded-lg cursor-pointer ${
              isHomePage && drawerPanel === 'none'
                ? 'bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Unified Omni-Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateActiveTabToInput(omniValue);
          }}
          className="flex-1 min-w-[120px] max-w-full flex items-center gap-1 px-2 py-1 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] focus-within:border-[var(--theme-accent)]"
        >
          <select
            aria-label="Search engine"
            value={searchEngine}
            onChange={(e) => {
              const next = e.target.value as BrowserSearchEngineId;
              setSearchEngine(next);
              writePreferredSearchEngine(next);
            }}
            className="bg-transparent text-[10px] font-bold text-[var(--theme-accent)] focus:outline-none cursor-pointer shrink-0 pr-0.5"
          >
            {BROWSER_SEARCH_ENGINES.map((eng) => (
              <option key={eng.id} value={eng.id} className="bg-slate-900 text-white">
                {eng.shortLabel}
              </option>
            ))}
          </select>

          <span className="h-3.5 w-px bg-[var(--theme-border)] shrink-0" />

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

          <button
            type="button"
            onClick={handleToggleBookmark}
            disabled={isHomePage}
            title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            data-testid={`browser-bookmark-star-${tab.id}`}
            className={`p-1 rounded-md cursor-pointer disabled:opacity-35 shrink-0 ${
              isBookmarked
                ? 'text-amber-500'
                : 'text-[var(--theme-text-muted)] hover:text-amber-500'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
          </button>
        </form>

        {/* Browser-native & Smart Study Tools */}
        <div className="flex items-center gap-0.5 max-w-full overflow-x-auto no-scrollbar shrink-0">
          {/* Optional Ad & Tracker Blocker */}
          <button
            type="button"
            onClick={handleToggleAdBlock}
            data-testid={`browser-adblock-toggle-${tab.id}`}
            data-enabled={adBlockEnabled ? 'true' : 'false'}
            title={
              adBlockEnabled
                ? `Ad Blocker ON${blockedCount > 0 ? ` (${blockedCount} blocked)` : ''} — tap to disable`
                : 'Ad Blocker OFF — tap to enable'
            }
            aria-label="Toggle optional ad blocker"
            className={`inline-flex items-center gap-0.5 px-1.5 py-1.5 rounded-lg cursor-pointer text-[10px] font-bold ${
              adBlockEnabled
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            {adBlockEnabled ? (
              <Shield className="w-3.5 h-3.5" />
            ) : (
              <ShieldOff className="w-3.5 h-3.5" />
            )}
            {adBlockEnabled && blockedCount > 0 && (
              <span className="font-mono leading-none">{blockedCount}</span>
            )}
          </button>

          {/* Distraction-Free Reader Mode */}
          <button
            type="button"
            onClick={() => void handleOpenReaderMode()}
            disabled={isHomePage}
            data-testid={`browser-reader-btn-${tab.id}`}
            title="Reader Mode (clean text + save offline)"
            aria-label="Toggle reader mode"
            className={`p-1.5 rounded-lg cursor-pointer disabled:opacity-35 ${
              drawerPanel === 'reader'
                ? 'bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>

          {/* Offline Web Articles Vault */}
          <button
            type="button"
            onClick={() => setDrawerPanel((prev) => (prev === 'offline' ? 'none' : 'offline'))}
            data-testid={`browser-offline-btn-${tab.id}`}
            title={`Offline Web Articles (${offlineArticles.length})`}
            aria-label="Offline saved articles"
            className={`inline-flex items-center gap-0.5 px-1.5 py-1.5 rounded-lg cursor-pointer text-[10px] font-mono ${
              drawerPanel === 'offline'
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <CloudOff className="w-3.5 h-3.5" />
            {offlineArticles.length > 0 && <span>{offlineArticles.length}</span>}
          </button>

          {/* Desktop / Mobile Site Mode (Desktop Default) */}
          <button
            type="button"
            onClick={handleToggleDesktopMode}
            title={
              activeInnerTab.desktopMode
                ? 'Desktop Site ON (default) — tap for Mobile Site'
                : 'Mobile Site ON — tap for Desktop Site'
            }
            aria-label="Toggle desktop site"
            data-testid={`browser-desktop-toggle-${tab.id}`}
            data-desktop={activeInnerTab.desktopMode ? 'true' : 'false'}
            className={`p-1.5 rounded-lg cursor-pointer ${
              activeInnerTab.desktopMode
                ? 'bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            {activeInnerTab.desktopMode ? (
              <Monitor className="w-3.5 h-3.5" />
            ) : (
              <Smartphone className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Saved Tab Groups (Reusable Study Sessions) */}
          <button
            type="button"
            onClick={() =>
              setDrawerPanel((prev) => (prev === 'tabgroups' ? 'none' : 'tabgroups'))
            }
            data-testid={`browser-tabgroups-btn-${tab.id}`}
            title={`Saved Study Tab Groups (${tabGroups.length})`}
            aria-label="Saved browser tab groups"
            className={`inline-flex items-center gap-0.5 px-1.5 py-1.5 rounded-lg cursor-pointer text-[10px] font-mono ${
              drawerPanel === 'tabgroups'
                ? 'bg-violet-500/15 text-violet-500'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {tabGroups.length > 0 && <span>{tabGroups.length}</span>}
          </button>

          {/* Downloads Vault */}
          <button
            type="button"
            onClick={() =>
              setDrawerPanel((prev) => (prev === 'downloads' ? 'none' : 'downloads'))
            }
            data-testid={`browser-downloads-btn-${tab.id}`}
            title={`Downloads Vault (${downloads.length})`}
            aria-label="Browser downloads vault"
            className={`inline-flex items-center gap-0.5 px-1.5 py-1.5 rounded-lg cursor-pointer text-[10px] font-mono ${
              drawerPanel === 'downloads'
                ? 'bg-sky-500/15 text-sky-500'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            {downloads.length > 0 && <span>{downloads.length}</span>}
          </button>

          {/* Find in Page */}
          <button
            type="button"
            onClick={handleToggleFind}
            disabled={isHomePage}
            title="Find in page"
            aria-label="Find in page"
            data-testid={`browser-find-btn-${tab.id}`}
            className={`p-1.5 rounded-lg cursor-pointer disabled:opacity-35 ${
              findOpen
                ? 'bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {/* Compact Text Zoom Controls */}
          <div className="hidden lg:inline-flex items-center rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/70">
            <button
              type="button"
              onClick={() => handleAdjustZoom(-0.1)}
              disabled={isHomePage || activeInnerTab.zoom <= 0.6}
              title="Zoom out"
              aria-label="Browser zoom out"
              className="p-1 text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] disabled:opacity-35 cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="text-[10px] font-mono px-1 text-[var(--theme-text-muted)]">
              {zoomPercent}%
            </span>
            <button
              type="button"
              onClick={() => handleAdjustZoom(0.1)}
              disabled={isHomePage || activeInnerTab.zoom >= 2.0}
              title="Zoom in"
              aria-label="Browser zoom in"
              className="p-1 text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] disabled:opacity-35 cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            disabled={isHomePage}
            title="Copy page link"
            aria-label="Copy page link"
            data-testid={`browser-copy-url-${tab.id}`}
            className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 cursor-pointer"
          >
            {copiedUrl ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              setDrawerPanel((prev) => (prev === 'bookmarks' ? 'none' : 'bookmarks'))
            }
            title="Bookmarks"
            aria-label="Browser bookmarks"
            data-testid={`browser-bookmarks-btn-${tab.id}`}
            className={`p-1.5 rounded-lg cursor-pointer ${
              drawerPanel === 'bookmarks'
                ? 'bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDrawerPanel((prev) => (prev === 'history' ? 'none' : 'history'))}
            title="Browsing History (deletable)"
            aria-label="Browsing history"
            data-testid={`browser-history-btn-${tab.id}`}
            className={`p-1.5 rounded-lg cursor-pointer ${
              drawerPanel === 'history'
                ? 'bg-[var(--theme-accent)]/15 text-[var(--theme-accent)]'
                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClipToNote}
            disabled={isHomePage}
            title="Save page link to Canvas Note"
            aria-label="Clip link to note"
            className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleQuickSendPageToStudio()}
            disabled={isHomePage}
            title="Send page to Study Studio (Quiz / Flashcards / Mind Map)"
            aria-label="Send page to Study Studio"
            className="p-1.5 rounded-lg text-indigo-500 hover:bg-indigo-500/10 disabled:opacity-35 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => handleOpenExternalUrl(effectiveUrl)}
            disabled={isHomePage}
            title="Open in External Browser"
            aria-label="Open in external browser"
            className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-elevated)] disabled:opacity-35 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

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

      {/* Subtle loading progress bar */}
      <div className="h-[2px] w-full bg-transparent overflow-hidden shrink-0">
        {isLoading && (
          <div
            style={{ width: `${Math.max(12, Math.min(100, loadProgress))}%` }}
            className="h-full bg-[var(--theme-accent)] transition-all duration-150"
          />
        )}
      </div>

      {/* Main Content Area: Smart Drawers / Reader / Speed Dial Home / Live Web Viewport */}
      {drawerPanel !== 'none' ? (
        <CanvasBrowserDrawers
          tabId={tab.id}
          drawerPanel={drawerPanel}
          onClose={() => setDrawerPanel('none')}
          bookmarks={bookmarks}
          onNavigateUrl={navigateActiveTabToInput}
          onOpenNewTab={openUrlInNewInnerTab}
          onRemoveBookmark={handleRemoveBookmark}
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
            showToast('Pinned file to Downloads Vault', 'success');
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
