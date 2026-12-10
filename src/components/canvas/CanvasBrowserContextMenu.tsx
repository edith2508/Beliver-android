import React, { useEffect, useId, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  BookmarkPlus,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  Globe,
  HardDrive,
  Layers,
  PictureInPicture2,
  Plus,
  X,
  Youtube,
} from 'lucide-react';
import { extractYouTubeVideoId } from '../../lib/urlHelpers';
import { isGoogleDriveUrl } from '../../lib/canvasBrowserEngine';
import { extractDomainHost } from '../../lib/browserVaultEngine';
import { setNativeWebViewOverlayLock } from './webDriveSessionRegistry';

export interface BrowserContextTarget {
  url: string;
  title?: string;
  source?: 'link' | 'shortcut' | 'bookmark' | 'history' | 'page';
}

interface CanvasBrowserContextMenuProps {
  tabId: string;
  target: BrowserContextTarget;
  onClose: () => void;
  onOpenNewTab: (url: string, title?: string) => void;
  onOpenBackgroundTab: (url: string, title?: string) => void;
  onOpenSplitCanvas: (url: string, title?: string) => void;
  onOpenFloatingCanvas: (url: string, title?: string) => void;
  onSendToYoutubePlayer?: (url: string, title?: string) => void;
  onOpenInCanvasDrive?: (url: string, title?: string) => void;
  onBookmarkLink: (url: string, title?: string) => void;
  onDownloadLink: (url: string, title?: string) => void;
  onCopyLink: (url: string) => void;
  onClipToNote: (url: string, title?: string) => void;
  onOpenExternal: (url: string) => void;
}

export function CanvasBrowserContextMenu({
  tabId,
  target,
  onClose,
  onOpenNewTab,
  onOpenBackgroundTab,
  onOpenSplitCanvas,
  onOpenFloatingCanvas,
  onSendToYoutubePlayer,
  onOpenInCanvasDrive,
  onBookmarkLink,
  onDownloadLink,
  onCopyLink,
  onClipToNote,
  onOpenExternal,
}: CanvasBrowserContextMenuProps) {
  const isYoutube = Boolean(extractYouTubeVideoId(target.url));
  const isDrive = isGoogleDriveUrl(target.url);
  const host = extractDomainHost(target.url) || target.url;
  const displayTitle = (target.title || '').trim() || host;
  const lockId = `browser-touch-context-${useId()}`;

  useLayoutEffect(() => {
    setNativeWebViewOverlayLock(lockId, true);
    return () => {
      setNativeWebViewOverlayLock(lockId, false);
    };
  }, [lockId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const runAndClose = (fn: () => void) => {
    onClose();
    fn();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid={`browser-context-menu-backdrop-${tabId}`}
      onClick={onClose}
      className="fixed inset-0 z-[230] bg-slate-950/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 animate-in fade-in duration-150"
    >
      <div
        role="menu"
        aria-label="Browser touch and hold actions"
        data-testid={`browser-context-menu-${tabId}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)] shadow-2xl overflow-hidden"
      >
        {/* Preview Header */}
        <div className="px-3.5 py-3 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] flex items-center justify-center shrink-0 mt-0.5">
              {isYoutube ? (
                <Youtube className="w-4 h-4 text-rose-500" />
              ) : isDrive ? (
                <HardDrive className="w-4 h-4 text-sky-500" />
              ) : (
                <Globe className="w-4 h-4 text-[var(--theme-accent)]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold truncate">{displayTitle}</div>
              <div className="text-[11px] font-mono text-[var(--theme-text-muted)] truncate mt-0.5">
                {target.url}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => runAndClose(() => onCopyLink(target.url))}
              title="Copy link"
              aria-label="Copy link"
              className="p-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-accent)] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close context menu"
              className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Context-Aware Canvas Study Priority Actions (YouTube / Drive) */}
        {(isYoutube && onSendToYoutubePlayer) || (isDrive && onOpenInCanvasDrive) ? (
          <div className="p-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/40 space-y-1">
            {isYoutube && onSendToYoutubePlayer && (
              <button
                type="button"
                role="menuitem"
                data-testid={`context-open-youtube-player-${tabId}`}
                onClick={() => runAndClose(() => onSendToYoutubePlayer(target.url, displayTitle))}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500 text-rose-600 dark:text-rose-300 hover:text-white border border-rose-500/30 text-xs font-bold text-left transition-colors cursor-pointer"
              >
                <Youtube className="w-4 h-4 shrink-0" />
                <span>Open in Canvas YouTube Player</span>
              </button>
            )}
            {isDrive && onOpenInCanvasDrive && (
              <button
                type="button"
                role="menuitem"
                data-testid={`context-open-canvas-drive-${tabId}`}
                onClick={() => runAndClose(() => onOpenInCanvasDrive(target.url, displayTitle))}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-sky-500/12 hover:bg-sky-600 text-sky-600 dark:text-sky-300 hover:text-white border border-sky-500/30 text-xs font-bold text-left transition-colors cursor-pointer"
              >
                <HardDrive className="w-4 h-4 shrink-0" />
                <span>Open in Canvas Drive Viewer</span>
              </button>
            )}
          </div>
        ) : null}

        {/* Chrome & Advanced Browser Actions */}
        <div className="p-1.5 divide-y divide-[var(--theme-border)]/60 max-h-[60vh] overflow-y-auto">
          <div className="pb-1 space-y-0.5">
            <button
              type="button"
              role="menuitem"
              data-testid={`context-open-new-tab-${tabId}`}
              onClick={() => runAndClose(() => onOpenNewTab(target.url, displayTitle))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
              <span>Open in New Tab</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`context-open-bg-tab-${tabId}`}
              onClick={() => runAndClose(() => onOpenBackgroundTab(target.url, displayTitle))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[var(--theme-text-secondary)] shrink-0" />
              <span>Open in Background Tab</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`context-open-split-${tabId}`}
              onClick={() => runAndClose(() => onOpenSplitCanvas(target.url, displayTitle))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span>Open in Split Window</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`context-open-floating-${tabId}`}
              onClick={() => runAndClose(() => onOpenFloatingCanvas(target.url, displayTitle))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <PictureInPicture2 className="w-3.5 h-3.5 text-violet-500 shrink-0" />
              <span>Open in Floating Window</span>
            </button>
          </div>

          <div className="pt-1 space-y-0.5">
            <button
              type="button"
              role="menuitem"
              data-testid={`context-bookmark-group-${tabId}`}
              onClick={() => runAndClose(() => onBookmarkLink(target.url, displayTitle))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Bookmark to Group...</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`context-download-link-${tabId}`}
              onClick={() => runAndClose(() => onDownloadLink(target.url, displayTitle))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Download / Save to Vault</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`context-clip-note-${tabId}`}
              onClick={() => runAndClose(() => onClipToNote(target.url, displayTitle))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span>Clip Link to Active Note</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`context-copy-link-${tabId}`}
              onClick={() => runAndClose(() => onCopyLink(target.url))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
              <span>Copy Link Address</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid={`context-open-external-${tabId}`}
              onClick={() => runAndClose(() => onOpenExternal(target.url))}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-elevated)] text-xs font-medium text-left cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
              <span>Open Externally</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
