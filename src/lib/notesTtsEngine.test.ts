import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateRemainingTtsSeconds,
  extractNoteTtsSegments,
  extractPlainTextTtsSegments,
  formatTtsDuration,
  pickBestOsVoiceForProfile,
  prepareSpeechTextForVoice,
  splitTextIntoSpeechChunks,
  TTS_VOICE_PROFILES,
} from './notesTtsEngine';

test('extractNoteTtsSegments splits structured note HTML, skips code/tables when configured, and detects headings', () => {
  const html =
    '<h1>Consolidated Balance Sheet</h1>' +
    '<p>Minority interest is presented separately inside equity.</p>' +
    '<pre>const skipMe = true;</pre>' +
    '<table><thead><tr><th>Asset</th></tr></thead><tbody><tr><td>Goodwill</td></tr></tbody></table>' +
    '<blockquote><p>Examine control date carefully.</p></blockquote>';

  const filtered = extractNoteTtsSegments(html, { skipCodeAndTables: true, pauseAfterHeadings: true });
  assert.equal(filtered.length, 3);
  assert.equal(filtered[0].isHeading, true);
  assert.equal(filtered[0].text, 'Consolidated Balance Sheet');
  assert.equal(filtered[1].text, 'Minority interest is presented separately inside equity.');
  assert.equal(filtered[2].text, 'Examine control date carefully.');

  const withCode = extractNoteTtsSegments(html, { skipCodeAndTables: false });
  assert.ok(withCode.some((s) => s.text.includes('skipMe')));
  assert.ok(withCode.some((s) => s.text.includes('Goodwill')));
});

test('extractNoteTtsSegments supports selection scope and fromHeading offset', () => {
  const sel = extractNoteTtsSegments('<p>Ignored body</p>', {
    scope: 'selection',
    selectedText: 'Section 139(1) audit appointment',
  });
  assert.equal(sel.length, 1);
  assert.equal(sel[0].tagName, 'selection');
  assert.equal(sel[0].text, 'Section 139(1) audit appointment');

  const fromBlock = extractNoteTtsSegments('<h2>Part A</h2><p>Line 1</p><p>Line 2</p>', {
    scope: 'fromHeading',
    startIndex: 1,
  });
  assert.equal(fromBlock.length, 2);
  assert.equal(fromBlock[0].text, 'Line 1');
});

test('TTS 5-voice profiles, pronunciation expander, clause splitter, and plain-text page extractor work accurately', () => {
  assert.equal(TTS_VOICE_PROFILES.length, 5);
  assert.deepEqual(
    TTS_VOICE_PROFILES.map((p) => p.id),
    ['us', 'uk', 'in_en', 'in_hi', 'all_rounder']
  );

  const spoken = prepareSpeechTextForVoice(
    'Provision u/s 139(1) applies w.e.f. A.Y. 2026 on ₹250 Cr. in Schedule IV with margin >= 18% [12].',
    {
      profileId: 'in_en',
      skipCitations: true,
      expandAbbreviations: true,
      pauseStyle: 'balanced',
      customDictionary: [{ from: '139(1)', to: 'one thirty nine sub section one' }],
    }
  );
  assert.ok(spoken.includes('under section'));
  assert.ok(spoken.includes('with effect from'));
  assert.ok(spoken.includes('Assessment Year'));
  assert.ok(spoken.includes('250 Crore Rupees'));
  assert.ok(spoken.includes('Schedule 4'));
  assert.ok(spoken.includes('is greater than or equal to'));
  assert.ok(spoken.includes('18 percent'));
  assert.ok(spoken.includes('one thirty nine sub section one'));
  assert.ok(!spoken.includes('[12]'));

  const chunks = splitTextIntoSpeechChunks(
    'First clear sentence ends here. Second moderately long sentence with detailed legal reasoning continues cleanly without cutoff, and adds another balanced clause.',
    95
  );
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.length <= 95));

  const mockVoices = [
    { name: 'Microsoft Aria Online (Natural)', lang: 'en-US', voiceURI: 'us-nat', default: false, localService: false },
    { name: 'Google UK English Female', lang: 'en-GB', voiceURI: 'uk-g', default: false, localService: false },
    { name: 'Microsoft Neerja Online (Natural)', lang: 'en-IN', voiceURI: 'in-en-nat', default: false, localService: false },
    { name: 'Microsoft Swara Online (Natural)', lang: 'hi-IN', voiceURI: 'hi-nat', default: false, localService: false },
  ] as unknown as SpeechSynthesisVoice[];

  assert.equal(pickBestOsVoiceForProfile(mockVoices, 'us').voice?.voiceURI, 'us-nat');
  assert.equal(pickBestOsVoiceForProfile(mockVoices, 'uk').voice?.voiceURI, 'uk-g');
  assert.equal(pickBestOsVoiceForProfile(mockVoices, 'in_en').voice?.voiceURI, 'in-en-nat');
  assert.equal(pickBestOsVoiceForProfile(mockVoices, 'in_hi', 'धारा 143').voice?.voiceURI, 'hi-nat');
  assert.equal(pickBestOsVoiceForProfile(mockVoices, 'all_rounder', 'हिंदी नोट्स').voice?.voiceURI, 'hi-nat');
  assert.equal(pickBestOsVoiceForProfile(mockVoices, 'all_rounder', 'English text').voice?.voiceURI, 'in-en-nat');

  const docSegs = extractPlainTextTtsSegments(
    ['Page one heading\n\nParagraph one content.', 'Page two start. Second sentence here.', 'Page three tail.'],
    { scope: 'fromHeading', activePage: 2 }
  );
  assert.ok(docSegs.length >= 2);
  assert.equal(docSegs[0].pageNumber, 2);

  const pageOnly = extractPlainTextTtsSegments(
    ['Page one text.', 'Page two line A. Page two line B.', 'Page three text.'],
    { scope: 'currentPage', activePage: 2 }
  );
  assert.ok(pageOnly.every((s) => s.pageNumber === 2));

  const emptySelDoc = extractPlainTextTtsSegments(['Page one text.'], {
    scope: 'selection',
    selectedText: '   ',
  });
  assert.equal(emptySelDoc.length, 0);

  const emptySelNote = extractNoteTtsSegments('<p>Note body</p>', {
    scope: 'selection',
    selectedText: '',
  });
  assert.equal(emptySelNote.length, 0);
});

test('estimateRemainingTtsSeconds & formatTtsDuration adjust accurately for speech rate', () => {
  const segments = [
    { id: '0', index: 0, tagName: 'h1', text: 'Intro', isHeading: true, isAnnotationBox: false, estimatedSeconds: 20 },
    { id: '1', index: 1, tagName: 'p', text: 'Body', isHeading: false, isAnnotationBox: false, estimatedSeconds: 40 },
    { id: '2', index: 2, tagName: 'p', text: 'Tail', isHeading: false, isAnnotationBox: false, estimatedSeconds: 30 },
  ];
  assert.equal(estimateRemainingTtsSeconds(segments, 0, 1), 90);
  assert.equal(estimateRemainingTtsSeconds(segments, 0, 2), 45);
  assert.equal(estimateRemainingTtsSeconds(segments, 1, 1), 70);
  assert.equal(formatTtsDuration(65), '1:05');
  assert.equal(formatTtsDuration(0), '0:00');
});

test('findNextPlayableSegmentIndex cleanly skips skipped/already-read lines in both directions', async () => {
  const { findNextPlayableSegmentIndex } = await import('./notesTtsEngine');
  const segs = [
    { id: 'a', index: 0, tagName: 'p', text: 'One', isHeading: false, isAnnotationBox: false, estimatedSeconds: 3 },
    { id: 'b', index: 1, tagName: 'p', text: 'Two', isHeading: false, isAnnotationBox: false, estimatedSeconds: 3 },
    { id: 'c', index: 2, tagName: 'p', text: 'Three', isHeading: false, isAnnotationBox: false, estimatedSeconds: 3 },
    { id: 'd', index: 3, tagName: 'p', text: 'Four', isHeading: false, isAnnotationBox: false, estimatedSeconds: 3 },
  ];
  const skipped = new Set(['b', 'c']);
  assert.equal(findNextPlayableSegmentIndex(segs, skipped, 0, 1), 0);
  assert.equal(findNextPlayableSegmentIndex(segs, skipped, 1, 1), 3);
  assert.equal(findNextPlayableSegmentIndex(segs, skipped, 2, -1), 0);
  assert.equal(findNextPlayableSegmentIndex(segs, new Set(['a', 'b', 'c', 'd']), 0, 1), -1);
});
