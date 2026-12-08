import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colorWithAlpha,
  DEFAULT_QUICK_COLORS,
  formatCssColor,
  GRID_COLOR_ROWS,
  hsvToRgb,
  nearestSubjectColorKey,
  parseCssColor,
  pushRecentColor,
  rgbToHsv,
} from './colorEngine';

test('GRID_COLOR_ROWS provides exact 10x12 palette with white-to-black top row', () => {
  assert.equal(GRID_COLOR_ROWS.length, 10);
  GRID_COLOR_ROWS.forEach((row) => assert.equal(row.length, 12));
  assert.equal(GRID_COLOR_ROWS[0][0], '#ffffff');
  assert.equal(GRID_COLOR_ROWS[0][11], '#000000');
});

test('HSV and RGB conversions round-trip reliably', () => {
  const samples = [
    { h: 0, s: 100, v: 100 },
    { h: 210, s: 80, v: 90 },
    { h: 145, s: 65, v: 70 },
  ];
  for (const s of samples) {
    const rgb = hsvToRgb(s.h, s.s, s.v);
    const back = rgbToHsv(rgb.r, rgb.g, rgb.b);
    assert.ok(Math.abs(back.h - s.h) <= 3);
    assert.ok(Math.abs(back.s - s.s) <= 3);
    assert.ok(Math.abs(back.v - s.v) <= 3);
  }
});

test('parseCssColor, formatCssColor, and colorWithAlpha handle hex and rgba alpha cleanly', () => {
  const solid = parseCssColor('#4f46e5');
  assert.deepEqual(solid, { r: 79, g: 70, b: 229, a: 1, hex: '#4f46e5' });

  const translucent = colorWithAlpha('#4f46e5', 0.45);
  assert.equal(translucent, 'rgba(79, 70, 229, 0.45)');

  const parsedAlpha = parseCssColor(translucent);
  assert.equal(parsedAlpha.hex, '#4f46e5');
  assert.equal(parsedAlpha.a, 0.45);

  assert.equal(formatCssColor(255, 0, 128, 1), '#ff0080');
});

test('pushRecentColor deduplicates and preserves LRU order', () => {
  const list1 = pushRecentColor(DEFAULT_QUICK_COLORS, '#10b981', 9);
  assert.equal(list1.length, 9);
  assert.equal(list1[0], '#10b981');

  const list2 = pushRecentColor(list1, '#3b82f6', 9);
  assert.equal(list2[0], '#3b82f6');
  assert.equal(list2.filter((c) => c === '#3b82f6').length, 1);
});

test('nearestSubjectColorKey maps arbitrary hex accents to closest subject theme', () => {
  assert.equal(nearestSubjectColorKey('#059669'), 'emerald');
  assert.equal(nearestSubjectColorKey('#e11d48'), 'rose');
  assert.equal(nearestSubjectColorKey('#f59e0b'), 'amber');
});
