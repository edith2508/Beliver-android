import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  buildPdfMarksExportHtml,
  buildSmoothSvgPathFromPctPoints,
  extractTextInsideBoxPct,
  filterDocAnnotationsByScope,
  filterOutClearablePageMarks,
  findDocAnnotationsHitByEraserPct,
  hasClearablePageMarks,
  resolveDriveMarkupStorageKey,
} from './pdfAnnotatorEngine';
import {
  buildDriveProxyTargetUrl,
  extractFilenameFromContentDisposition,
  runFfmpegPipeAsync,
} from './serverMediaHelpers';
import {
  analyzeFramePixelsForBlankPure,
  computeThumbLetterboxCropRect,
} from './youtubeFrameCapture';
import type { PdfHighlightAnnotation } from '../types/study';

function makeSolidRgba(w: number, h: number, r: number, g: number, b: number, a = 255): Uint8Array {
  const buf = new Uint8Array(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

test('BlankFrameAnalysis: rejects empty, transparent, solid black DRM, and solid white frames', () => {
  assert.equal(analyzeFramePixelsForBlankPure(new Uint8Array(10), 10, 10).reason, 'empty');
  assert.equal(analyzeFramePixelsForBlankPure(makeSolidRgba(64, 48, 0, 0, 0, 0), 64, 48).reason, 'empty');
  assert.equal(analyzeFramePixelsForBlankPure(makeSolidRgba(64, 48, 0, 0, 0, 255), 64, 48).reason, 'solid_black');
  assert.equal(analyzeFramePixelsForBlankPure(makeSolidRgba(64, 48, 255, 255, 255, 255), 64, 48).reason, 'solid_uniform');
});

test('BlankFrameAnalysis: accepts dark-mode lecture slides with bright readable formulas/text', () => {
  const w = 120;
  const h = 80;
  const rgba = makeSolidRgba(w, h, 18, 22, 32, 255);
  // Draw high-contrast white/cyan diagram block in the center
  for (let y = 20; y < 56; y += 1) {
    for (let x = 25; x < 95; x += 1) {
      const idx = (y * w + x) * 4;
      rgba[idx] = 230;
      rgba[idx + 1] = 240;
      rgba[idx + 2] = 255;
      rgba[idx + 3] = 255;
    }
  }
  const res = analyzeFramePixelsForBlankPure(rgba, w, h);
  assert.equal(res.isBlank, false);
  assert.equal(res.reason, null);
  assert.ok(res.dynamicRange > 150);
});

test('computeThumbLetterboxCropRect: trims 4:3 letterbox bars to centered 16:9 crop', () => {
  const crop43 = computeThumbLetterboxCropRect(480, 360);
  assert.deepEqual(crop43, { sx: 0, sy: 45, sw: 480, sh: 270 });

  const wide169 = computeThumbLetterboxCropRect(1280, 720);
  assert.deepEqual(wide169, { sx: 0, sy: 0, sw: 1280, sh: 720 });
});

test('runFfmpegPipeAsync: crops synthetic PPM image asynchronously into valid JPEG when /usr/bin/ffmpeg exists', async () => {
  if (!fs.existsSync('/usr/bin/ffmpeg')) return;

  const w = 120;
  const h = 90;
  const header = Buffer.from(`P6\n${w} ${h}\n255\n`, 'ascii');
  const pixels = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const off = (y * w + x) * 3;
      pixels[off] = (x * 2) % 256;
      pixels[off + 1] = (y * 2) % 256;
      pixels[off + 2] = 180;
    }
  }
  const ppm = Buffer.concat([header, pixels]);

  const out = await runFfmpegPipeAsync(
    '/usr/bin/ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-vcodec',
      'ppm',
      '-i',
      'pipe:0',
      '-vf',
      'crop=80:60:20:15',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-q:v',
      '3',
      'pipe:1',
    ],
    ppm,
    { timeoutMs: 4000, maxOutputBytes: 1024 * 1024 }
  );

  // JPEG SOI marker 0xFF 0xD8
  assert.ok(out.length > 200);
  assert.equal(out[0], 0xff);
  assert.equal(out[1], 0xd8);

  await assert.rejects(
    runFfmpegPipeAsync('/nonexistent/ffmpeg-binary', ['-version'], undefined, { timeoutMs: 1000 })
  );
});

test('Server Drive proxy helpers parse RFC 5987 filenames, strip traversal, and map Drive URLs', () => {
  assert.equal(
    extractFilenameFromContentDisposition(`inline; filename*=UTF-8''AS%2021%20Consolidation.pdf`),
    'AS 21 Consolidation.pdf'
  );
  assert.equal(
    extractFilenameFromContentDisposition(`attachment; filename="../../evil/secret*report.pdf"`),
    'secret_report.pdf'
  );
  assert.equal(
    buildDriveProxyTargetUrl('https://docs.google.com/document/d/abc123_XYZ/edit'),
    'https://docs.google.com/document/d/abc123_XYZ/export?format=pdf'
  );
  assert.equal(
    buildDriveProxyTargetUrl('https://docs.google.com/spreadsheets/d/sheet999/edit#gid=0'),
    'https://docs.google.com/spreadsheets/d/sheet999/export/pdf'
  );
  assert.equal(
    buildDriveProxyTargetUrl('https://drive.google.com/file/d/file_777/view?usp=sharing'),
    'https://drive.google.com/uc?export=download&id=file_777'
  );
});

test('PDF Annotator v2: extractTextInsideBoxPct reads spans in reading order + underline vertical tolerance', () => {
  const spans = [
    { str: 'AS 14 Amalgamation', left: 50, top: 100, width: 180, fontSize: 14 },
    { str: 'Purchase Consideration', left: 50, top: 125, width: 200, fontSize: 14 },
    { str: 'Unrelated Footer', left: 50, top: 700, width: 120, fontSize: 12 },
  ];
  const extracted = extractTextInsideBoxPct(
    spans,
    { xPct: 5, yPct: 11, wPct: 45, hPct: 8 },
    600,
    800
  );
  assert.equal(extracted, 'AS 14 Amalgamation\nPurchase Consideration');

  // Underline bar drawn directly underneath top row (sy2 = 116.1, gap before row 2 at 125)
  const underlined = extractTextInsideBoxPct(
    spans,
    { xPct: 5, yPct: 14.6, wPct: 40, hPct: 0.5 },
    600,
    800
  );
  assert.equal(underlined, 'AS 14 Amalgamation');
});

test('PDF Annotator v2: buildSmoothSvgPathFromPctPoints produces quadratic Bezier curves', () => {
  assert.equal(buildSmoothSvgPathFromPctPoints([]), '');
  assert.match(buildSmoothSvgPathFromPctPoints([{ x: 10, y: 20 }]), /^M 10\.00 20\.00 l 0\.01 0\.01$/);
  const path = buildSmoothSvgPathFromPctPoints([
    { x: 10, y: 10 },
    { x: 20, y: 25 },
    { x: 35, y: 18 },
    { x: 50, y: 30 },
  ]);
  assert.ok(path.includes('Q 20.00 25.00'));
  assert.ok(path.endsWith('L 50.00 30.00'));
});

test('PDF Annotator v2: findDocAnnotationsHitByEraserPct scopes to page, hits ink/box/pin, and preserves bookmarks', () => {
  const anns: PdfHighlightAnnotation[] = [
    {
      id: 'bm-doc-1',
      page: 1,
      kind: 'sticky',
      xPct: 92,
      yPct: 4,
      wPct: 4,
      hPct: 4,
      color: '#f59e0b',
      noteText: '[Bookmark] Page 1',
    },
    {
      id: 'ink-p1',
      page: 1,
      kind: 'ink',
      xPct: 10,
      yPct: 10,
      wPct: 30,
      hPct: 10,
      pointsPct: [
        { x: 10, y: 10 },
        { x: 40, y: 20 },
      ],
      color: '#ef4444',
    },
    {
      id: 'hl-p2',
      page: 2,
      kind: 'highlight',
      xPct: 10,
      yPct: 10,
      wPct: 30,
      hPct: 10,
      color: '#fde047',
    },
    {
      id: 'sticky-p1',
      page: 1,
      kind: 'sticky',
      xPct: 60,
      yPct: 50,
      wPct: 4,
      hPct: 4,
      color: '#fde047',
      noteText: 'Key note',
    },
  ];

  // Segment midpoint (25, 15) on Page 1 hits ink-p1 ONLY, not Page 2 hl-p2
  const hitsInk = findDocAnnotationsHitByEraserPct(anns, 1, 25, 15, 2.5);
  assert.deepEqual(Array.from(hitsInk), ['ink-p1']);

  // Bookmark on Page 1 at (92,4) must NEVER be erased
  const hitsBm = findDocAnnotationsHitByEraserPct(anns, 1, 92, 4, 4);
  assert.equal(hitsBm.size, 0);

  // Sticky pin on Page 1 at (60,50) hits cleanly
  const hitsPin = findDocAnnotationsHitByEraserPct(anns, 1, 61, 51, 2.5);
  assert.deepEqual(Array.from(hitsPin), ['sticky-p1']);

  assert.equal(filterDocAnnotationsByScope(anns, 'current-page', 2).length, 1);
  assert.equal(filterDocAnnotationsByScope(anns, 'ink', 1).length, 1);
  assert.equal(filterDocAnnotationsByScope(anns, 'notes', 1).length, 2);

  const html = buildPdfMarksExportHtml({
    title: 'AS 14 Sheet',
    resourceUrl: 'https://example.com/as14.pdf',
    annotations: anns,
  });
  assert.ok(html.includes('AS 14 Sheet'));
  assert.ok(html.includes('Key note'));
  assert.ok(!html.includes('[Bookmark]'));

  assert.equal(
    resolveDriveMarkupStorageKey('https://drive.google.com/file/d/F123/view', 'tab-1', 'F123'),
    'id-F123'
  );

  // Clear P1 removes page 1 ink/sticky marks while preserving Page 1 bookmark and Page 2 marks
  assert.equal(hasClearablePageMarks(anns, 1), true);
  assert.equal(hasClearablePageMarks([anns[0]], 1), false);
  const afterClearP1 = filterOutClearablePageMarks(anns, 1);
  assert.deepEqual(
    afterClearP1.map((a) => a.id),
    ['bm-doc-1', 'hl-p2']
  );
});
