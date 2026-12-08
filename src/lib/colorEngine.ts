import type { SubjectColorKey } from '../types/study';

export interface ParsedCssColor {
  r: number;
  g: number;
  b: number;
  a: number;
  hex: string;
}

export const RECENT_COLORS_STORAGE_KEY = 'beliver_recent_colors_v1';

export const DEFAULT_QUICK_COLORS: string[] = [
  '#ef4444', // Red
  '#f97316', // Orange
  '#eab308', // Yellow
  '#22c55e', // Green
  '#3b82f6', // Blue
  '#8b5cf6', // Violet
  '#000000', // Black
  '#52525b', // Slate Gray
  '#ffffff', // White
];

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clampAlpha(a: number): number {
  if (!Number.isFinite(a)) return 1;
  return Math.max(0.05, Math.min(1, Math.round(a * 100) / 100));
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return rgbToHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const val = Math.max(0, Math.min(100, v)) / 100;

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: clampByte((r1 + m) * 255),
    g: clampByte((g1 + m) * 255),
    b: clampByte((b1 + m) * 255),
  };
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = clampByte(r) / 255;
  const gn = clampByte(g) / 255;
  const bn = clampByte(b) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;

  return {
    h: Math.round(h),
    s: Math.round(s),
    v: Math.round(v),
  };
}

export function parseCssColor(input?: string): ParsedCssColor {
  const raw = (input || '').trim();
  if (!raw) return { r: 79, g: 70, b: 229, a: 1, hex: '#4f46e5' };

  const hexMatch = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      const r = parseInt(h[0] + h[0], 16);
      const g = parseInt(h[1] + h[1], 16);
      const b = parseInt(h[2] + h[2], 16);
      return { r, g, b, a: 1, hex: rgbToHex(r, g, b) };
    }
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? clampAlpha(parseInt(h.slice(6, 8), 16) / 255) : 1;
    return { r, g, b, a, hex: rgbToHex(r, g, b) };
  }

  const rgbMatch = raw.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/i
  );
  if (rgbMatch) {
    const r = clampByte(Number(rgbMatch[1]));
    const g = clampByte(Number(rgbMatch[2]));
    const b = clampByte(Number(rgbMatch[3]));
    const a = rgbMatch[4] !== undefined ? clampAlpha(Number(rgbMatch[4])) : 1;
    return { r, g, b, a, hex: rgbToHex(r, g, b) };
  }

  return { r: 79, g: 70, b: 229, a: 1, hex: '#4f46e5' };
}

export function formatCssColor(r: number, g: number, b: number, a = 1): string {
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  const ca = clampAlpha(a);
  if (ca >= 0.99) return rgbToHex(cr, cg, cb);
  return `rgba(${cr}, ${cg}, ${cb}, ${ca})`;
}

export function colorWithAlpha(cssColor: string, alpha: number): string {
  const parsed = parseCssColor(cssColor);
  return formatCssColor(parsed.r, parsed.g, parsed.b, alpha);
}

export function rgbaTint(cssColor: string, tintAlpha: number): string {
  const parsed = parseCssColor(cssColor);
  const combined = Math.max(0.03, Math.min(1, Math.round(parsed.a * tintAlpha * 1000) / 1000));
  return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${combined})`;
}

export function getContrastColor(cssColor: string): '#0f172a' | '#ffffff' {
  const { r, g, b, a } = parseCssColor(cssColor);
  if (a < 0.45) return '#0f172a';
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#0f172a' : '#ffffff';
}

// Reference 12x10 Swatch Grid (Row 0 = 12 grayscale steps; Rows 1..9 = 12 chromatic hues from deep to pastel)
const GRID_COLUMN_HUES = [196, 218, 252, 278, 312, 344, 14, 34, 48, 58, 76, 108];
const GRID_ROW_LIGHTNESS = [16, 23, 31, 40, 49, 58, 68, 78, 88];

export const GRID_COLOR_ROWS: string[][] = [
  // Row 0: White to Black in 12 calibrated grayscale steps
  Array.from({ length: 12 }, (_, col) => {
    const pct = Math.round(((11 - col) / 11) * 100);
    return hslToHex(0, 0, pct);
  }),
  // Rows 1..9: Deep dark hues down to airy pastel tints
  ...GRID_ROW_LIGHTNESS.map((lightness, rowIdx) =>
    GRID_COLUMN_HUES.map((hue) => {
      const sat = rowIdx >= 7 ? 78 : rowIdx <= 1 ? 82 : 88;
      return hslToHex(hue, sat, lightness);
    })
  ),
];

export function pushRecentColor(recentList: string[], color: string, maxItems = 9): string[] {
  const parsed = parseCssColor(color);
  const normalized = formatCssColor(parsed.r, parsed.g, parsed.b, parsed.a);
  const filtered = recentList.filter((item) => item.toLowerCase() !== normalized.toLowerCase());
  return [normalized, ...filtered].slice(0, maxItems);
}

const SUBJECT_THEME_RGB: Array<{ key: SubjectColorKey; r: number; g: number; b: number }> = [
  { key: 'indigo', r: 79, g: 70, b: 229 },
  { key: 'emerald', r: 5, g: 150, b: 105 },
  { key: 'amber', r: 217, g: 119, b: 6 },
  { key: 'rose', r: 225, g: 29, b: 72 },
  { key: 'cyan', r: 8, g: 145, b: 178 },
  { key: 'purple', r: 147, g: 51, b: 234 },
  { key: 'blue', r: 37, g: 99, b: 235 },
  { key: 'fuchsia', r: 192, g: 38, b: 211 },
];

export function nearestSubjectColorKey(cssColor: string): SubjectColorKey {
  const { r, g, b } = parseCssColor(cssColor);
  let bestKey: SubjectColorKey = 'indigo';
  let bestDist = Infinity;
  for (const cand of SUBJECT_THEME_RGB) {
    const dist = (cand.r - r) ** 2 + (cand.g - g) ** 2 + (cand.b - b) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      bestKey = cand.key;
    }
  }
  return bestKey;
}
