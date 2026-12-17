/**
 * BELIVER Browser — YouTube Website Compatibility & Miniplayer Helper (#20, #21).
 *
 * STRICT SEPARATION:
 * This module applies ONLY to the YouTube website (`www.youtube.com` / `m.youtube.com`)
 * loaded inside BELIVER's Dedicated Browser — NOT BELIVER's Built-in App YouTube Player (#19).
 */

export const YOUTUBE_WEBSITE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const YOUTUBE_ESSENTIAL_SUBRESOURCE_SUFFIXES = [
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'googlevideo.com',
  'ytimg.com',
  'ggpht.com',
  'jnn-pa.googleapis.com',
  'youtubei.googleapis.com',
  'gstatic.com',
  'accounts.google.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

const YOUTUBE_PLAYBACK_HANDSHAKE_HOSTS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'google-analytics.com',
  'googletagmanager.com',
  'play.google.com',
];

function extractCleanHost(rawUrl?: string | null): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProto).hostname.toLowerCase();
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .split('?')[0];
  }
}

function hostMatchesAnySuffix(host: string, suffixes: string[]): boolean {
  if (!host) return false;
  return suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/**
 * Returns true if the URL belongs to the YouTube Website inside BELIVER Browser.
 */
export function isYoutubeWebsiteUrl(rawUrl?: string | null): boolean {
  const host = extractCleanHost(rawUrl);
  if (!host) return false;
  return YOUTUBE_WEBSITE_HOSTS.has(host) || host.endsWith('.youtube.com');
}

/**
 * Protects YouTube Website playback, integrity/BotGuard handshakes, mid-roll checks,
 * media streams, and watchtime/stats endpoints from synthetic HTTP 204 ad-blocker
 * interception that causes YouTube's `"Something went wrong, refresh the page or try again later"`
 * error after playing video for a few minutes (#20).
 *
 * Non-YouTube websites remain 100% protected by Ad & Tracker Shield & Private DNS.
 */
export function isProtectedYoutubePlaybackRequest(
  requestUrl: string,
  pageUrl?: string | null
): boolean {
  const reqHost = extractCleanHost(requestUrl);
  if (!reqHost) return false;

  // Core YouTube playback, CDN, and integrity hosts are ALWAYS protected
  if (hostMatchesAnySuffix(reqHost, YOUTUBE_ESSENTIAL_SUBRESOURCE_SUFFIXES)) {
    return true;
  }

  // While actively browsing YouTube website, exempt ALL subresource requests from
  // synthetic HTTP 204 blocking (including /pagead/ads, /gampad/, /pcs/activeview,
  // doubleclick/googlesyndication mid-roll & BotGuard telemetry checks). Returning
  // synthetic 204 responses mid-stream is the #1 trigger of YouTube's anti-tamper
  // "Something went wrong" popup after 1–4 minutes of video playback.
  if (isYoutubeWebsiteUrl(pageUrl)) {
    return true;
  }

  // Also protect explicit YouTube playback handshake hosts if pageUrl was omitted
  if (hostMatchesAnySuffix(reqHost, YOUTUBE_PLAYBACK_HANDSHAKE_HOSTS)) {
    const lowerUrl = (requestUrl || '').toLowerCase();
    if (lowerUrl.includes('youtube') || lowerUrl.includes('ytimg')) {
      return true;
    }
  }

  return false;
}

/**
 * Builds the idempotent JS/CSS snippet injected into YouTube Website pages inside
 * BELIVER Browser to:
 *  1. Keep YouTube's built-in Minimize / Miniplayer button (`.ytp-miniplayer-button`)
 *     visible on watch pages even at compact split-pane / tablet widths (#21).
 *  2. Provide a native-styled Miniplayer button in `.ytp-right-controls` (or mobile
 *     player bar) whenever YouTube hides or omits it on touch layouts, triggering
 *     YouTube's own built-in miniplayer cleanly so users can browse YouTube freely
 *     while the video keeps playing in a small floating corner player (#21).
 *  3. Throttle DOM mutation checks safely (180ms + rAF) so long lectures stay silky smooth.
 */
export function buildYoutubeWebsiteMiniplayerScript(): string {
  return `(function(){
  try {
    var host = (location.hostname || '').toLowerCase();
    if (host !== 'www.youtube.com' && host !== 'm.youtube.com' && host !== 'youtube.com') return;

    var STYLE_ID = 'beliver-yt-miniplayer-style';
    if (!document.getElementById(STYLE_ID)) {
      var style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = [
        '/* Keep native YouTube Miniplayer button visible on watch pages (not fullscreen/miniplayer) */',
        'ytd-watch-flexy:not([fullscreen]) .ytp-miniplayer-button,',
        'ytd-watch-grid:not([fullscreen]) .ytp-miniplayer-button,',
        '#movie_player:not(.ytp-fullscreen):not(.ytp-miniplayer) .ytp-miniplayer-button {',
        '  display: inline-flex !important;',
        '  align-items: center !important;',
        '  justify-content: center !important;',
        '  visibility: visible !important;',
        '  opacity: 1 !important;',
        '  width: 40px !important;',
        '  min-width: 36px !important;',
        '}',
        '.beliver-yt-miniplayer-btn {',
        '  display: inline-flex !important;',
        '  align-items: center !important;',
        '  justify-content: center !important;',
        '  width: 40px !important;',
        '  height: 100% !important;',
        '  padding: 0 !important;',
        '  border: 0 !important;',
        '  background: transparent !important;',
        '  color: #fff !important;',
        '  cursor: pointer !important;',
        '  opacity: 0.92 !important;',
        '}',
        '.beliver-yt-miniplayer-btn:hover { opacity: 1 !important; }',
        '.beliver-yt-miniplayer-mobile-btn {',
        '  position: absolute !important;',
        '  top: 10px !important;',
        '  left: 10px !important;',
        '  z-index: 60 !important;',
        '  display: inline-flex !important;',
        '  align-items: center !important;',
        '  gap: 5px !important;',
        '  padding: 6px 10px !important;',
        '  border-radius: 999px !important;',
        '  border: 1px solid rgba(255,255,255,0.28) !important;',
        '  background: rgba(15,23,42,0.72) !important;',
        '  color: #fff !important;',
        '  font: 600 11px/1 system-ui, sans-serif !important;',
        '  backdrop-filter: blur(6px) !important;',
        '  cursor: pointer !important;',
        '}'
      ].join('\\n');
      (document.head || document.documentElement).appendChild(style);
    }

    var MINIPLAYER_SVG = '<svg height="24" width="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 3H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14zm-10-7h9v6h-9z"/></svg>';

    function triggerYoutubeMiniplayer() {
      var nativeBtn = document.querySelector('#movie_player .ytp-miniplayer-button');
      if (nativeBtn && typeof nativeBtn.click === 'function' && !nativeBtn.classList.contains('beliver-yt-miniplayer-btn')) {
        nativeBtn.click();
        return;
      }
      var app = document.querySelector('ytd-app');
      if (app && typeof app.fire === 'function') {
        try {
          app.fire('yt-activate-miniplayer');
        } catch (_) {}
      }
      try {
        var target = document.getElementById('movie_player') || document.body || document;
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', code: 'KeyI', keyCode: 73, which: 73, bubbles: true, cancelable: true }));
      } catch (_) {}
      setTimeout(function() {
        try {
          if ((location.pathname || '').indexOf('/watch') === 0) {
            var miniEl = document.querySelector('ytd-miniplayer[active]');
            if (!miniEl) {
              var homeLink = document.querySelector('ytd-mini-guide-entry-renderer a[href="/"], ytd-guide-entry-renderer a[href="/"], a#logo, a[aria-label="YouTube Home"]');
              if (homeLink && typeof homeLink.click === 'function') {
                homeLink.click();
              }
            }
          }
        } catch (_) {}
      }, 180);
    }

    function ensureMiniplayerButton() {
      var isWatch = (location.pathname || '').indexOf('/watch') === 0;
      var existingFallback = document.querySelector('.beliver-yt-miniplayer-btn');
      var existingMobile = document.querySelector('.beliver-yt-miniplayer-mobile-btn');

      if (!isWatch) {
        if (existingFallback) existingFallback.remove();
        if (existingMobile) existingMobile.remove();
        return;
      }

      var player = document.getElementById('movie_player');
      if (player) {
        var isFullscreen = player.classList.contains('ytp-fullscreen');
        var isMini = player.classList.contains('ytp-miniplayer');
        var nativeBtn = player.querySelector('.ytp-miniplayer-button');
        var nativeVisible = nativeBtn && nativeBtn.offsetWidth > 8 && nativeBtn.offsetHeight > 8;

        if (isFullscreen || isMini || nativeVisible) {
          if (existingFallback) existingFallback.remove();
          return;
        }

        var rightControls = player.querySelector('.ytp-right-controls');
        if (rightControls && !existingFallback) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ytp-button beliver-yt-miniplayer-btn';
          btn.title = 'Miniplayer (i)';
          btn.setAttribute('aria-label', 'Miniplayer');
          btn.innerHTML = MINIPLAYER_SVG;
          btn.addEventListener('click', function(ev) {
            ev.preventDefault();
            ev.stopPropagation();
            triggerYoutubeMiniplayer();
          });
          var sizeBtn = rightControls.querySelector('.ytp-size-button, .ytp-fullscreen-button');
          if (sizeBtn && sizeBtn.parentNode === rightControls) {
            rightControls.insertBefore(btn, sizeBtn);
          } else {
            rightControls.appendChild(btn);
          }
        }
        return;
      }

      var mobileContainer = document.querySelector('.player-container, #player-container-id');
      if (mobileContainer && !existingMobile) {
        var mBtn = document.createElement('button');
        mBtn.type = 'button';
        mBtn.className = 'beliver-yt-miniplayer-mobile-btn';
        mBtn.setAttribute('aria-label', 'Minimize player');
        mBtn.innerHTML = MINIPLAYER_SVG + '<span>Miniplayer</span>';
        mBtn.addEventListener('click', function(ev) {
          ev.preventDefault();
          ev.stopPropagation();
          triggerYoutubeMiniplayer();
        });
        mobileContainer.appendChild(mBtn);
      }
    }

    var scheduledTimer = null;
    function scheduleEnsureMiniplayer() {
      if (scheduledTimer !== null) return;
      scheduledTimer = setTimeout(function() {
        scheduledTimer = null;
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(ensureMiniplayerButton);
        } else {
          ensureMiniplayerButton();
        }
      }, 180);
    }

    ensureMiniplayerButton();
    if (!window.__beliverYtMiniplayerHooked) {
      window.__beliverYtMiniplayerHooked = true;
      window.addEventListener('yt-navigate-finish', function() { setTimeout(ensureMiniplayerButton, 250); });
      window.addEventListener('popstate', function() { setTimeout(ensureMiniplayerButton, 250); });
      var rootTarget = document.querySelector('ytd-app') || document.body || document.documentElement;
      if (rootTarget) {
        var obs = new MutationObserver(function() { scheduleEnsureMiniplayer(); });
        obs.observe(rootTarget, { childList: true, subtree: true });
      }
    }
  } catch (_) {}
})();`;
}
