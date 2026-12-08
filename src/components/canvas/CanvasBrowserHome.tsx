import React, { useState } from 'react';
import {
  Bookmark,
  Compass,
  ExternalLink,
  Globe,
  Search,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  BROWSER_QUICK_SITES,
  BROWSER_SEARCH_ENGINES,
  type BrowserBookmark,
  type BrowserSearchEngineId,
} from '../../lib/canvasBrowserEngine';

interface CanvasBrowserHomeProps {
  tabId: string;
  searchEngine: BrowserSearchEngineId;
  onChangeSearchEngine: (engine: BrowserSearchEngineId) => void;
  bookmarks: BrowserBookmark[];
  onNavigateInput: (rawInput: string) => void;
  onRemoveBookmark: (url: string) => void;
  isNativeAndroidBrowser: boolean;
}

export function CanvasBrowserHome({
  tabId,
  searchEngine,
  onChangeSearchEngine,
  bookmarks,
  onNavigateInput,
  onRemoveBookmark,
  isNativeAndroidBrowser,
}: CanvasBrowserHomeProps) {
  const [homeQuery, setHomeQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = homeQuery.trim();
    if (!cleaned) return;
    onNavigateInput(cleaned);
  };

  return (
    <div
      data-testid={`canvas-browser-home-${tabId}`}
      className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)]"
    >
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Compact Header & Omni Search */}
        <div className="space-y-3 text-center pt-1">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-[var(--theme-accent)]/12 border border-[var(--theme-accent)]/25 mx-auto">
            <Compass className="w-5 h-5 text-[var(--theme-accent)]" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold tracking-tight">
              BELIVER Study Browser
            </h2>
            <p className="text-xs text-[var(--theme-text-muted)]">
              Search the web or open any website side-by-side with your notes, PDFs, and flashcards.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-2.5 pt-1">
            <div className="flex items-center gap-2 p-1.5 rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] shadow-xs focus-within:border-[var(--theme-accent)]">
              <Search className="w-4 h-4 text-[var(--theme-text-muted)] ml-2 shrink-0" />
              <input
                type="text"
                aria-label="Search the web or enter website URL"
                data-testid={`browser-home-search-${tabId}`}
                value={homeQuery}
                onChange={(e) => setHomeQuery(e.target.value)}
                placeholder="Search anything or type a website (e.g. wikipedia.org, ncert.nic.in)..."
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none py-1.5"
              />
              <button
                type="submit"
                data-testid={`browser-home-go-${tabId}`}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer shrink-0 hover:opacity-95"
              >
                Search / Go
              </button>
            </div>

            {/* Search Engine Switcher */}
            <div
              role="group"
              aria-label="Choose default search engine"
              className="flex flex-wrap items-center justify-center gap-1.5"
            >
              {BROWSER_SEARCH_ENGINES.map((engine) => (
                <button
                  key={engine.id}
                  type="button"
                  onClick={() => onChangeSearchEngine(engine.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    searchEngine === engine.id
                      ? 'bg-[var(--theme-accent)] text-white border-[var(--theme-accent)]'
                      : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)] hover:border-[var(--theme-accent)]'
                  }`}
                >
                  {engine.label}
                </button>
              ))}
            </div>
          </form>
        </div>

        {/* Saved User Bookmarks */}
        {bookmarks.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-amber-500" />
                Saved Bookmarks ({bookmarks.length})
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="group flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onNavigateInput(bm.url)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 text-[var(--theme-accent)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{bm.title}</div>
                      <div className="text-[10px] font-mono text-[var(--theme-text-muted)] truncate">
                        {bm.url.replace(/^https?:\/\//, '')}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove bookmark ${bm.title}`}
                    onClick={() => onRemoveBookmark(bm.url)}
                    className="p-1 rounded-md text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Quick Launch Speed Dial */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
            Quick Study &amp; Web Shortcuts
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {BROWSER_QUICK_SITES.map((site) => (
              <button
                key={site.id}
                type="button"
                data-testid={`browser-quick-${site.id}`}
                onClick={() => onNavigateInput(site.url)}
                className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] hover:border-[var(--theme-accent)] hover:bg-[var(--theme-bg-subtle)]/40 transition-colors cursor-pointer text-center"
              >
                <span
                  style={{ backgroundColor: site.accent }}
                  className="w-8 h-8 rounded-xl text-white font-display font-bold text-xs flex items-center justify-center shadow-xs"
                >
                  {site.badge}
                </span>
                <span className="text-[11px] font-semibold text-[var(--theme-text-primary)] truncate w-full">
                  {site.title}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Runtime Capability Clarity Note */}
        <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]/70 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-[var(--theme-text-muted)] leading-relaxed">
          {isNativeAndroidBrowser ? (
            <>
              <Smartphone className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                <strong className="text-[var(--theme-text-primary)]">Native Android Browser Active:</strong>{' '}
                Full unrestricted browsing, desktop/mobile view toggle, find-in-page, downloads, and back/forward navigation work directly inside Canvas Studies.
              </span>
            </>
          ) : (
            <>
              <ExternalLink className="w-4 h-4 text-[var(--theme-accent)] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[var(--theme-text-primary)]">Web Preview Mode:</strong>{' '}
                Embed-friendly sites (like Wikipedia, arXiv, and Google Drive) open inline here. Sites that block browser frames offer 1-tap external launch on web, and open natively without frame blocks inside the BELIVER Android APK.
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
