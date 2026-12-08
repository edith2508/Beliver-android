import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCanvasSupportedUrl,
  parseStudyUrl,
  sanitizeExternalUrl,
} from './urlHelpers';

test('parseCanvasSupportedUrl parses YouTube watch, short, and timestamped links', () => {
  const watch = parseCanvasSupportedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s');
  assert.ok(watch);
  assert.equal(watch.kind, 'youtube');
  assert.equal(watch.youtubeVideoId, 'dQw4w9WgXcQ');
  assert.match(watch.embedUrl || '', /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  assert.match(watch.embedUrl || '', /start=90/);

  const short = parseCanvasSupportedUrl('youtu.be/abc123XYZ');
  assert.ok(short);
  assert.equal(short.kind, 'youtube');
  assert.equal(short.youtubeVideoId, 'abc123XYZ');
});

test('parseCanvasSupportedUrl normalizes Google Drive file, open, uc, folder, and Docs links', () => {
  const file = parseCanvasSupportedUrl('https://drive.google.com/file/d/1AbCDefGhIJkLmNoPqRsTuVwXyZ/view?usp=sharing');
  assert.ok(file);
  assert.equal(file.kind, 'drive');
  assert.equal(file.embedUrl, 'https://drive.google.com/file/d/1AbCDefGhIJkLmNoPqRsTuVwXyZ/preview');

  const openLink = parseCanvasSupportedUrl('https://drive.google.com/open?id=99XyZFileId');
  assert.ok(openLink);
  assert.equal(openLink.kind, 'drive');
  assert.equal(openLink.embedUrl, 'https://drive.google.com/file/d/99XyZFileId/preview');

  const ucLink = parseCanvasSupportedUrl('https://drive.google.com/uc?export=download&id=55DownloadId');
  assert.ok(ucLink);
  assert.equal(ucLink.kind, 'drive');
  assert.equal(ucLink.embedUrl, 'https://drive.google.com/file/d/55DownloadId/preview');

  const folder = parseCanvasSupportedUrl('https://drive.google.com/drive/u/0/folders/FolderABC123?usp=sharing');
  assert.ok(folder);
  assert.equal(folder.kind, 'drive');
  assert.equal(folder.embedUrl, 'https://drive.google.com/embeddedfolderview?id=FolderABC123#list');

  const docs = parseCanvasSupportedUrl('https://docs.google.com/document/d/DocID777/edit?usp=sharing');
  assert.ok(docs);
  assert.equal(docs.kind, 'drive');
  assert.equal(docs.embedUrl, 'https://docs.google.com/document/d/DocID777/preview');
});

test('parseCanvasSupportedUrl rejects generic websites like Wikipedia and unsafe schemes', () => {
  assert.equal(parseCanvasSupportedUrl('https://en.wikipedia.org/wiki/Main_Page'), null);
  assert.equal(parseCanvasSupportedUrl('https://example.com/article'), null);
  assert.equal(parseCanvasSupportedUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,hi'), null);

  // Generic web parsing still works for non-Canvas library references if needed
  const libWeb = parseStudyUrl('https://en.wikipedia.org/wiki/Main_Page');
  assert.ok(libWeb);
  assert.equal(libWeb.kind, 'web');
});
