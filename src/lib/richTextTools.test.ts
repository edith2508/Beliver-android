import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNOTATION_BOX_PRESETS,
  buildTableHtml,
  buildToggleColorStyle,
  buildUniversalAnnotationBoxHtml,
  clampNoteSplitPct,
  computeClampedPopoverPosition,
  computeNoteWordStats,
  findAndReplaceInHtml,
  htmlToMarkdown,
  normalizeNoteFontSizePx,
} from './richTextTools';

test('computeNoteWordStats counts words, characters, and reading minutes cleanly', () => {
  const empty = computeNoteWordStats('<p><br></p>');
  assert.deepEqual(empty, { words: 0, chars: 0, readingMins: 0 });

  const stats = computeNoteWordStats('<h2>AS 21 Consolidation</h2><p>Minority interest &amp; goodwill check.</p>');
  assert.equal(stats.words, 8);
  assert.ok(stats.chars > 30);
  assert.equal(stats.readingMins, 1);

  const longWords = Array.from({ length: 420 }, () => 'audit').join(' ');
  const multiMin = computeNoteWordStats(`<p>${longWords}</p>`);
  assert.equal(multiMin.words, 420);
  assert.equal(multiMin.readingMins, 3);
});

test('findAndReplaceInHtml replaces text safely without corrupting HTML tags or mermaid blocks', () => {
  const sample =
    '<p class="highlight">Check <strong>section</strong> 139.</p>' +
    '<div data-mermaid-src="graph TD; section-->B">section</div>' +
    '<p>Another section line.</p>';

  const single = findAndReplaceInHtml(sample, 'section', 'clause', { replaceAll: false });
  assert.equal(single.matchCount, 2); // skips mermaid div text
  assert.equal(single.replacedCount, 1);
  assert.ok(single.nextHtml.includes('<strong>clause</strong>'));
  assert.ok(single.nextHtml.includes('Another section line.'));
  assert.ok(single.nextHtml.includes('data-mermaid-src="graph TD; section-->B"'));

  const all = findAndReplaceInHtml(sample, 'section', 'clause', { replaceAll: true });
  assert.equal(all.matchCount, 2);
  assert.equal(all.replacedCount, 2);
  assert.ok(all.nextHtml.includes('Another clause line.'));
  assert.ok(all.nextHtml.includes('data-mermaid-src="graph TD; section-->B"'));
});

test('buildTableHtml generates valid thead/tbody tables clamped safely', () => {
  const tbl = buildTableHtml(3, 4);
  assert.ok(tbl.includes('<thead><tr><th>Header 1</th>'));
  assert.equal((tbl.match(/<th>/g) || []).length, 4);
  assert.equal((tbl.match(/<tr>/g) || []).length, 3);
  assert.equal((tbl.match(/<td>/g) || []).length, 8);
});

test('htmlToMarkdown converts headings, emphasis, lists, code, and blockquotes cleanly', () => {
  const md = htmlToMarkdown(
    '<h1>Title</h1><blockquote><p>Rule 1</p></blockquote><p>Use <strong>bold</strong> and <code>AS-21</code>.</p><ul><li>Item A</li></ul>'
  );
  assert.ok(md.includes('# Title'));
  assert.ok(md.includes('> Rule 1'));
  assert.ok(md.includes('**bold**'));
  assert.ok(md.includes('`AS-21`'));
  assert.ok(md.includes('- Item A'));
});

test('buildUniversalAnnotationBoxHtml creates structured header/body callouts with custom names and colors', () => {
  assert.ok(ANNOTATION_BOX_PRESETS.some((p) => p.label === 'Formula'));
  assert.ok(ANNOTATION_BOX_PRESETS.some((p) => p.label === 'Exam Trap'));
  assert.ok(ANNOTATION_BOX_PRESETS.some((p) => p.label === 'Code & Rule'));
  const html = buildUniversalAnnotationBoxHtml({
    title: 'Case <Ratio>',
    color: 'rgba(225, 29, 72, 0.8)',
    bodyHtml: 'Section 139(1) exception applies.',
  });
  assert.ok(html.includes('data-callout-title="Case &lt;Ratio&gt;"'));
  assert.ok(html.includes('contenteditable="false"'));
  assert.ok(html.includes('<div class="callout-body"><p>Section 139(1) exception applies.</p></div>'));
  assert.ok(html.includes('border-left-color: rgba(225, 29, 72, 0.8)'));
  assert.ok(
    html.indexOf('border-color:') !== -1 &&
      html.indexOf('border-color:') < html.indexOf('border-left-color:'),
    'border-color shorthand must precede border-left-color so left accent is never overwritten'
  );
});

test('normalizeNoteFontSizePx maps legacy presets and clamps slider values cleanly', () => {
  assert.equal(normalizeNoteFontSizePx('sm'), 13);
  assert.equal(normalizeNoteFontSizePx('base'), 15);
  assert.equal(normalizeNoteFontSizePx('lg'), 18);
  assert.equal(normalizeNoteFontSizePx(undefined), 15);
  assert.equal(normalizeNoteFontSizePx(8), 12);
  assert.equal(normalizeNoteFontSizePx(26), 26);
  assert.equal(normalizeNoteFontSizePx(48), 36);
});

test('computeClampedPopoverPosition keeps tall popovers strictly inside desktop, narrow, and bottom-edge viewports', () => {
  // Right-edge overflow case on split pane / desktop
  const rightEdge = computeClampedPopoverPosition({
    anchorRect: { left: 1320, top: 140, right: 1420, bottom: 170 },
    popoverWidth: 312,
    popoverHeight: 460,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.ok(rightEdge.left + rightEdge.width <= 1440 - 8);
  assert.ok(rightEdge.left >= 8);
  assert.ok(rightEdge.top + 460 <= 900 - 8);

  // Near bottom on mobile 390x844 -> flips/clamps cleanly inside viewport
  const bottomMobile = computeClampedPopoverPosition({
    anchorRect: { left: 260, top: 690, right: 370, bottom: 724 },
    popoverWidth: 312,
    popoverHeight: 500,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.equal(bottomMobile.placement, 'top');
  assert.ok(bottomMobile.left >= 8 && bottomMobile.left + bottomMobile.width <= 390 - 8);
  assert.ok(bottomMobile.top >= 8);
  assert.ok(bottomMobile.top + bottomMobile.maxHeight <= 844 - 8);
});

test('clampNoteSplitPct allows free 20%-80% continuous dragging', () => {
  assert.equal(clampNoteSplitPct(5), 20);
  assert.equal(clampNoteSplitPct(43), 43);
  assert.equal(clampNoteSplitPct(95), 80);
  assert.equal(clampNoteSplitPct(Number.NaN), 50);
});

test('buildToggleColorStyle builds hairline tinted toggle styling and resets cleanly on default', () => {
  const def = buildToggleColorStyle('default');
  assert.deepEqual(def, { safeColor: '', detailsStyle: '', summaryStyle: '' });

  const emerald = buildToggleColorStyle('#10b981');
  assert.equal(emerald.safeColor, '#10b981');
  assert.ok(emerald.detailsStyle.includes('border-color: rgba(16, 185, 129'));
  assert.ok(emerald.detailsStyle.includes('background-color: rgba(16, 185, 129'));
  assert.equal(emerald.summaryStyle, 'color: #10b981;');
});

test('transformTextCase and extractNoteOutlineHeadings support Notes productivity tools', async () => {
  const { extractNoteOutlineHeadings, transformTextCase } = await import('./richTextTools');

  assert.equal(transformTextCase('consolidated balance sheet of india', 'title'), 'Consolidated Balance Sheet of India');
  assert.equal(transformTextCase('section 139(1)', 'upper'), 'SECTION 139(1)');
  assert.equal(transformTextCase('AUDIT RISK', 'lower'), 'audit risk');
  assert.equal(transformTextCase('first clause. second clause!', 'sentence'), 'First clause. Second clause!');

  const outline = extractNoteOutlineHeadings(
    '<h1>Chapter 1</h1><p>Intro</p><h2>Rule of Law</h2><div class="callout-block" data-callout-title="Exam Trap">Body</div>'
  );
  assert.equal(outline.length, 3);
  assert.deepEqual(
    outline.map((i) => ({ kind: i.kind, text: i.text })),
    [
      { kind: 'h1', text: 'Chapter 1' },
      { kind: 'h2', text: 'Rule of Law' },
      { kind: 'callout', text: 'Exam Trap' },
    ]
  );
});

