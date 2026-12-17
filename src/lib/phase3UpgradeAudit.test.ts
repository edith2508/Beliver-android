import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDnsAnswerBlockedPure,
  encodeDnsWireQueryPure,
  parseDnsWireResponsePure,
  resolveEffectivePrivateDns,
  validatePrivateDnsCustomUrl,
} from './browserVaultEngine';
import {
  buildYoutubeWebsiteMiniplayerScript,
  isProtectedYoutubePlaybackRequest,
} from './browserYoutubeCompat';

test('encodeDnsWireQueryPure produces valid RFC 1035 / RFC 8484 binary query packet', () => {
  const pkt = encodeDnsWireQueryPure('example.com', 1);
  // 12-byte header + (1+7) "example" + (1+3) "com" + 1 null + 4 qtype/qclass = 29 bytes
  assert.equal(pkt.length, 29);
  assert.equal(pkt[2], 0x01); // RD bit set
  assert.equal(pkt[5], 0x01); // QDCOUNT = 1
  assert.equal(pkt[12], 7); // "example"
  assert.equal(pkt[20], 3); // "com"
  assert.equal(pkt[24], 0); // null terminator
  assert.equal(pkt[25], 0);
  assert.equal(pkt[26], 1); // QTYPE A
  assert.equal(pkt[28], 1); // QCLASS IN
  assert.throws(() => encodeDnsWireQueryPure(''), /Invalid domain/);
});

function buildSampleDnsResponse(options: {
  rcode: number;
  answerType?: 1 | 28;
  rdata?: number[];
}): Uint8Array {
  const q = encodeDnsWireQueryPure('example.com', 1);
  const hasAnswer = Boolean(options.rdata && options.rdata.length > 0);
  const ansLen = hasAnswer ? 12 + options.rdata!.length : 0;
  const out = new Uint8Array(q.length + ansLen);
  out.set(q, 0);
  out[2] = 0x81; // QR=1, RD=1
  out[3] = 0x80 | (options.rcode & 0x0f);
  out[6] = 0x00;
  out[7] = hasAnswer ? 0x01 : 0x00;
  if (hasAnswer) {
    let p = q.length;
    out[p++] = 0xc0; // compressed pointer to offset 12
    out[p++] = 0x0c;
    const rrType = options.answerType ?? 1;
    out[p++] = (rrType >> 8) & 0xff;
    out[p++] = rrType & 0xff;
    out[p++] = 0x00;
    out[p++] = 0x01; // IN
    out[p++] = 0x00;
    out[p++] = 0x00;
    out[p++] = 0x01;
    out[p++] = 0x2c; // TTL 300
    out[p++] = (options.rdata!.length >> 8) & 0xff;
    out[p++] = options.rdata!.length & 0xff;
    for (const byte of options.rdata!) {
      out[p++] = byte;
    }
  }
  return out;
}

test('parseDnsWireResponsePure extracts IPs and detects AdGuard/Quad9 sinkholes & NXDOMAIN', () => {
  const cleanRes = parseDnsWireResponsePure(
    buildSampleDnsResponse({ rcode: 0, answerType: 1, rdata: [93, 184, 216, 34] })
  );
  assert.equal(cleanRes.rcode, 0);
  assert.deepEqual(cleanRes.answers, ['93.184.216.34']);
  assert.equal(cleanRes.blocked, false);

  const zeroSinkhole = parseDnsWireResponsePure(
    buildSampleDnsResponse({ rcode: 0, answerType: 1, rdata: [0, 0, 0, 0] })
  );
  assert.equal(zeroSinkhole.blocked, true);

  const loopbackSinkhole = parseDnsWireResponsePure(
    buildSampleDnsResponse({ rcode: 0, answerType: 1, rdata: [127, 0, 0, 1] })
  );
  assert.equal(loopbackSinkhole.blocked, true);

  const v6Sinkhole = parseDnsWireResponsePure(
    buildSampleDnsResponse({ rcode: 0, answerType: 28, rdata: new Array(16).fill(0) })
  );
  assert.deepEqual(v6Sinkhole.answers, ['::']);
  assert.equal(v6Sinkhole.blocked, true);

  const nxdomain = parseDnsWireResponsePure(buildSampleDnsResponse({ rcode: 3 }));
  assert.equal(nxdomain.rcode, 3);
  assert.equal(nxdomain.blocked, true);

  const truncated = parseDnsWireResponsePure(new Uint8Array([0, 1, 2]));
  assert.equal(truncated.rcode, -1);
  assert.equal(truncated.blocked, false);

  assert.equal(classifyDnsAnswerBlockedPure(0, ['1.1.1.1']), false);
  assert.equal(classifyDnsAnswerBlockedPure(3, []), true);
});

test('validatePrivateDnsCustomUrl blocks private/local SSRF targets and normalizes valid HTTPS resolvers', () => {
  const rejectedTargets = [
    'http://dns.adguard-dns.com/dns-query',
    'https://localhost/dns-query',
    'https://127.0.0.1/dns-query',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/dns-query',
    'https://172.16.0.1/dns-query',
    'https://192.168.1.1/dns-query',
    'https://router.local/dns-query',
    'https://corp.internal/dns-query',
  ];
  for (const url of rejectedTargets) {
    assert.equal(validatePrivateDnsCustomUrl(url).valid, false, `Expected rejection for ${url}`);
  }

  const nextDns = validatePrivateDnsCustomUrl('https://dns.nextdns.io/abc123');
  assert.equal(nextDns.valid, true);
  assert.equal(nextDns.hostname, 'dns.nextdns.io');

  const bareHost = validatePrivateDnsCustomUrl('dns.mullvad.net');
  assert.equal(bareHost.valid, true);
  assert.equal(bareHost.normalized, 'https://dns.mullvad.net/dns-query');

  const resolvedCustom = resolveEffectivePrivateDns({
    provider: 'custom',
    customUrl: 'https://dns.nextdns.io/abc123',
  });
  assert.equal(resolvedCustom.enabled, true);
  assert.equal(resolvedCustom.dohUrl, 'https://dns.nextdns.io/abc123');
});

test('YouTube playback exemption protects all YouTube page subrequests while keeping non-YouTube ad blocking active', () => {
  const ytPage = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  const newsPage = 'https://news.example.com/article';

  assert.equal(
    isProtectedYoutubePlaybackRequest('https://googleads.g.doubleclick.net/pagead/id', ytPage),
    true
  );
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://www.youtube.com/api/stats/watchtime?v=1', ytPage),
    true
  );
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://rr1---sn.googlevideo.com/videoplayback', ytPage),
    true
  );
  // Mid-roll / integrity checks on YouTube pages must NOT receive synthetic HTTP 204 responses
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://googleads.g.doubleclick.net/pagead/ads?client=ca-pub', ytPage),
    true
  );
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://securepubads.g.doubleclick.net/gampad/ads', ytPage),
    true
  );
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', ytPage),
    true
  );

  // Non-YouTube websites remain strictly unexempted so Shield + Private DNS block ads normally
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://googleads.g.doubleclick.net/pagead/ads?client=ca-pub', newsPage),
    false
  );
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://securepubads.g.doubleclick.net/gampad/ads', newsPage),
    false
  );
  assert.equal(
    isProtectedYoutubePlaybackRequest('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', newsPage),
    false
  );
});

test('buildYoutubeWebsiteMiniplayerScript throttles MutationObserver with 180ms + requestAnimationFrame', () => {
  const script = buildYoutubeWebsiteMiniplayerScript();
  assert.equal(script.includes('requestAnimationFrame'), true);
  assert.equal(script.includes('180'), true);
  assert.equal(script.includes("document.querySelector('ytd-app')"), true);
});
