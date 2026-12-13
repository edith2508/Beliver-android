import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeSlotCropRect,
  extractBalancedJsonObject,
  parseYoutubeStoryboardCandidates,
  resolveYoutubeCapturePipeline,
} from './youtubeFrameCapture.ts';
import {
  buildYoutubeWebsiteMiniplayerScript,
  isProtectedYoutubePlaybackRequest,
  isYoutubeWebsiteUrl,
} from './browserYoutubeCompat.ts';
import {
  createBookmarkGroup,
  DEFAULT_SHIELD_CONFIG,
  deleteBookmarkGroup,
  evaluateShieldUrl,
  PRIVATE_DNS_PRESETS,
  resolveDefaultBookmarkGroupId,
  resolveEffectivePrivateDns,
  setShieldPrivateDns,
  validatePrivateDnsCustomUrl,
} from './browserVaultEngine.ts';

describe('Phase 6 — Item #19: App YouTube Player Live Frame Capture', () => {
  it('computes clamped DPR-scaled crop geometry for the on-screen player slot', () => {
    const crop = computeSlotCropRect(
      { left: 100, top: 80, width: 640, height: 360 },
      1440,
      900,
      2880,
      1800,
      860
    );
    assert.ok(crop);
    assert.equal(crop.sx, 200);
    assert.equal(crop.sy, 160);
    assert.equal(crop.sw, 1280);
    assert.equal(crop.sh, 720);
    assert.equal(crop.targetW, 860);
    assert.equal(crop.targetH, 484);
  });

  it('prioritizes native PixelCopy on Android APK before Web display capture and server frame fallback', () => {
    const androidOrder = resolveYoutubeCapturePipeline({
      isNativeAndroid: true,
      hasDisplayMedia: false,
      hasServerApi: false,
    });
    assert.deepEqual(androidOrder, ['native_pixelcopy', 'thumbnail_fallback']);

    const webOrder = resolveYoutubeCapturePipeline({
      isNativeAndroid: false,
      hasDisplayMedia: true,
      hasServerApi: true,
    });
    assert.deepEqual(webOrder, [
      'live_tab_display',
      'server_timestamp_frame',
      'thumbnail_fallback',
    ]);
  });

  it('extracts balanced ytInitialPlayerResponse JSON even with nested braces/semicolons in strings', () => {
    const html =
      'var ytInitialPlayerResponse = {"videoDetails":{"title":"Test }; lecture {1}","lengthSeconds":"300"},"nested":{"a":1}}; var next = 2;';
    const extracted = extractBalancedJsonObject(html, 'ytInitialPlayerResponse');
    assert.ok(extracted);
    const parsed = JSON.parse(extracted) as { videoDetails: { title: string; lengthSeconds: string } };
    assert.equal(parsed.videoDetails.title, 'Test }; lecture {1}');
    assert.equal(parsed.videoDetails.lengthSeconds, '300');
  });

  it('parses YouTube storyboard specs from highest resolution tier down to lowest for exact timestamp', () => {
    const spec =
      'https://i.ytimg.com/sb/dQw4w9WgXcQ/storyboard3_L$L/$N.jpg?sqp=-oaymwEN|48#27#100#10#10#0#default#rsA|80#45#100#10#10#2000#M$M#rsB|160#90#100#5#5#2000#M$M#rsC';
    const candidates = parseYoutubeStoryboardCandidates(spec, 200, 62);
    assert.equal(candidates.length, 3);
    // Highest tier first (160x90)
    assert.equal(candidates[0].tileWidth, 160);
    assert.equal(candidates[0].tileHeight, 90);
    assert.equal(candidates[0].frameIndex, 31);
    // 31 / 25 = sheet 1, idxInSheet = 6 -> row 1, col 1
    assert.equal(candidates[0].cropX, 160);
    assert.equal(candidates[0].cropY, 90);
    assert.ok(candidates[0].sheetUrl.includes('storyboard3_L2/M1.jpg'));
    assert.ok(candidates[0].sheetUrl.includes('sigh=rsC'));
  });
});

describe('Phase 6 — Items #20 & #21: Browser YouTube Website Playback & Miniplayer', () => {
  it('identifies YouTube website URLs cleanly', () => {
    assert.equal(isYoutubeWebsiteUrl('https://www.youtube.com/watch?v=abc12345678'), true);
    assert.equal(isYoutubeWebsiteUrl('https://m.youtube.com/watch?v=abc12345678'), true);
    assert.equal(isYoutubeWebsiteUrl('https://en.wikipedia.org/wiki/YouTube'), false);
  });

  it('protects essential YouTube playback/BotGuard/stats requests while still blocking ads on other websites', () => {
    const ytPage = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    assert.equal(isProtectedYoutubePlaybackRequest('https://rr3---sn-abc.googlevideo.com/videoplayback', ytPage), true);
    assert.equal(isProtectedYoutubePlaybackRequest('https://www.youtube.com/api/stats/watchtime', ytPage), true);
    assert.equal(isProtectedYoutubePlaybackRequest('https://jnn-pa.googleapis.com/$rpc/google.internal.waa', ytPage), true);
    assert.equal(isProtectedYoutubePlaybackRequest('https://googleads.g.doubleclick.net/pagead/id', ytPage), true);

    // Shield evaluation on YouTube page must NOT break YouTube playback handshakes
    const ytEval = evaluateShieldUrl(
      DEFAULT_SHIELD_CONFIG,
      'https://googleads.g.doubleclick.net/pagead/id',
      ytPage
    );
    assert.equal(ytEval.blocked, false);

    // Shield evaluation on non-YouTube pages MUST still block ad networks normally
    const newsEval = evaluateShieldUrl(
      DEFAULT_SHIELD_CONFIG,
      'https://googleads.g.doubleclick.net/pagead/ads',
      'https://news.example.com/article'
    );
    assert.equal(newsEval.blocked, true);
    assert.equal(newsEval.reason, 'ad');
  });

  it('injects YouTube Website Miniplayer button helper that keeps .ytp-miniplayer-button visible', () => {
    const script = buildYoutubeWebsiteMiniplayerScript();
    assert.ok(script.includes('.ytp-miniplayer-button'));
    assert.ok(script.includes('display: inline-flex !important'));
    assert.ok(script.includes('beliver-yt-miniplayer-btn'));
    assert.ok(script.includes('yt-activate-miniplayer'));
    assert.ok(script.includes('yt-navigate-finish'));
  });
});

describe('Phase 6 — Item #22: Browser Bookmarks Default to Last Stored Group', () => {
  it('defaults to the last group where a bookmark was stored, NOT the last group created', () => {
    const r1 = createBookmarkGroup([], 'Physics', 'indigo');
    const r2 = createBookmarkGroup(r1.groups, 'Chemistry', 'emerald');
    assert.ok(r1.created && r2.created);

    // User stores a bookmark in Physics -> lastSavedGroupId = Physics.id
    const lastSavedGroupId = r1.created.id;

    // User later creates a brand new group "Maths" WITHOUT saving any bookmark into it
    const r3 = createBookmarkGroup(r2.groups, 'Maths', 'amber');
    assert.ok(r3.created);

    // Default selected group MUST still be Physics (last stored), NOT Maths (last created)
    assert.equal(resolveDefaultBookmarkGroupId(r3.groups, lastSavedGroupId), r1.created.id);
    assert.notEqual(resolveDefaultBookmarkGroupId(r3.groups, lastSavedGroupId), r3.created.id);

    // If Physics is deleted, cleanly falls back to '' (Ungrouped) instead of picking Maths
    const deleted = deleteBookmarkGroup(r3.groups, [], r1.created.id, false);
    assert.equal(resolveDefaultBookmarkGroupId(deleted.groups, lastSavedGroupId), '');
  });
});

describe('Phase 6 — Item #23: Browser Ad Blocker Shield Private DNS', () => {
  it('provides built-in AdGuard, Cloudflare, and Quad9 encrypted DoH presets', () => {
    assert.equal(PRIVATE_DNS_PRESETS.adguard.dohUrl, 'https://dns.adguard-dns.com/dns-query');
    assert.equal(PRIVATE_DNS_PRESETS.cloudflare.dohUrl, 'https://cloudflare-dns.com/dns-query');
    assert.equal(PRIVATE_DNS_PRESETS.quad9.dohUrl, 'https://dns.quad9.net/dns-query');

    const adguard = resolveEffectivePrivateDns({ provider: 'adguard', customUrl: '' });
    assert.equal(adguard.enabled, true);
    assert.equal(adguard.hostname, 'dns.adguard-dns.com');

    const off = resolveEffectivePrivateDns({ provider: 'off', customUrl: '' });
    assert.equal(off.enabled, false);
  });

  it('validates custom Private DNS DoH URLs strictly and normalizes bare DNS hostnames', () => {
    const validFull = validatePrivateDnsCustomUrl('https://dns.nextdns.io/abc123');
    assert.equal(validFull.valid, true);
    assert.equal(validFull.normalized, 'https://dns.nextdns.io/abc123');
    assert.equal(validFull.hostname, 'dns.nextdns.io');

    const bareHost = validatePrivateDnsCustomUrl('dns.mullvad.net');
    assert.equal(bareHost.valid, true);
    assert.equal(bareHost.normalized, 'https://dns.mullvad.net/dns-query');

    assert.equal(validatePrivateDnsCustomUrl('http://insecure.dns.com/dns-query').valid, false);
    assert.equal(validatePrivateDnsCustomUrl('javascript:alert(1)').valid, false);
    assert.equal(validatePrivateDnsCustomUrl('localhost').valid, false);
    assert.equal(validatePrivateDnsCustomUrl('').valid, false);

    const updated = setShieldPrivateDns(DEFAULT_SHIELD_CONFIG, {
      provider: 'custom',
      customUrl: 'https://dns.nextdns.io/abc123',
    });
    const eff = resolveEffectivePrivateDns(updated.privateDns);
    assert.equal(eff.enabled, true);
    assert.equal(eff.dohUrl, 'https://dns.nextdns.io/abc123');
  });
});
