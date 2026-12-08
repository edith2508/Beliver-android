import type { ThemeCatalogId } from '../types/study';

export interface ThemeCatalogMeta {
  id: ThemeCatalogId;
  name: string;
  polarity: 'light' | 'dark';
  appHex: string;
  surfaceHex: string;
  accentHex: string;
  textHex: string;
}

export const THEME_CATALOG: ThemeCatalogMeta[] = [
  {
    id: 'light',
    name: 'Daylight Indigo',
    polarity: 'light',
    appHex: '#f1f5f9',
    surfaceHex: '#ffffff',
    accentHex: '#4f46e5',
    textHex: '#0f172a',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Slate',
    polarity: 'dark',
    appHex: '#0b0f19',
    surfaceHex: '#111827',
    accentHex: '#6366f1',
    textHex: '#f8fafc',
  },
  {
    id: 'midnight',
    name: 'Midnight Cyan',
    polarity: 'dark',
    appHex: '#050814',
    surfaceHex: '#0b1124',
    accentHex: '#06b6d4',
    textHex: '#f0f9ff',
  },
  {
    id: 'forest',
    name: 'Emerald Forest',
    polarity: 'dark',
    appHex: '#06120e',
    surfaceHex: '#0b1f18',
    accentHex: '#10b981',
    textHex: '#ecfdf5',
  },
  {
    id: 'nord',
    name: 'Nord Arctic',
    polarity: 'dark',
    appHex: '#1d222d',
    surfaceHex: '#242936',
    accentHex: '#5e81ac',
    textHex: '#eceff4',
  },
  {
    id: 'sepia',
    name: 'Warm Sepia',
    polarity: 'light',
    appHex: '#efe9dc',
    surfaceHex: '#faf6ee',
    accentHex: '#b45309',
    textHex: '#1c1917',
  },
  {
    id: 'amethyst',
    name: 'Amethyst Royal',
    polarity: 'dark',
    appHex: '#0e0718',
    surfaceHex: '#170d28',
    accentHex: '#9333ea',
    textHex: '#faf5ff',
  },
  {
    id: 'crimson',
    name: 'Crimson Focus',
    polarity: 'dark',
    appHex: '#11080b',
    surfaceHex: '#1c0d13',
    accentHex: '#e11d48',
    textHex: '#fff1f2',
  },
];

export function isThemeDark(themeId: ThemeCatalogId): boolean {
  const found = THEME_CATALOG.find((t) => t.id === themeId);
  return found ? found.polarity === 'dark' : false;
}
