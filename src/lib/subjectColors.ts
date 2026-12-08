import type { Subject, SubjectColorKey } from '../types/study';

export interface SubjectColorThemeStyle {
  key: SubjectColorKey;
  label: string;
  hex: string;
  badgeCls: string;
  tabActiveCls: string;
  softBgCls: string;
  borderCls: string;
  topAccentCls: string;
  barCls: string;
  dotCls: string;
  textCls: string;
}

export const SUBJECT_COLOR_ORDER: SubjectColorKey[] = [
  'indigo',
  'emerald',
  'amber',
  'rose',
  'cyan',
  'purple',
  'blue',
  'fuchsia',
];

export const SUBJECT_COLOR_THEMES: Record<SubjectColorKey, SubjectColorThemeStyle> = {
  indigo: {
    key: 'indigo',
    label: 'Indigo',
    hex: '#4f46e5',
    badgeCls: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
    tabActiveCls: 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/25',
    softBgCls: 'bg-indigo-50/70 dark:bg-indigo-950/25',
    borderCls: 'border-indigo-200 dark:border-indigo-800/70',
    topAccentCls: 'border-t-indigo-500',
    barCls: 'bg-indigo-600',
    dotCls: 'bg-indigo-500',
    textCls: 'text-indigo-600 dark:text-indigo-300',
  },
  emerald: {
    key: 'emerald',
    label: 'Emerald',
    hex: '#059669',
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    tabActiveCls: 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/25',
    softBgCls: 'bg-emerald-50/70 dark:bg-emerald-950/25',
    borderCls: 'border-emerald-200 dark:border-emerald-800/70',
    topAccentCls: 'border-t-emerald-500',
    barCls: 'bg-emerald-600',
    dotCls: 'bg-emerald-500',
    textCls: 'text-emerald-600 dark:text-emerald-300',
  },
  amber: {
    key: 'amber',
    label: 'Amber',
    hex: '#d97706',
    badgeCls: 'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    tabActiveCls: 'bg-amber-600 text-white border-amber-600 shadow-sm shadow-amber-600/25',
    softBgCls: 'bg-amber-50/70 dark:bg-amber-950/25',
    borderCls: 'border-amber-200 dark:border-amber-800/70',
    topAccentCls: 'border-t-amber-500',
    barCls: 'bg-amber-500',
    dotCls: 'bg-amber-500',
    textCls: 'text-amber-700 dark:text-amber-300',
  },
  rose: {
    key: 'rose',
    label: 'Rose',
    hex: '#e11d48',
    badgeCls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
    tabActiveCls: 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-600/25',
    softBgCls: 'bg-rose-50/70 dark:bg-rose-950/25',
    borderCls: 'border-rose-200 dark:border-rose-800/70',
    topAccentCls: 'border-t-rose-500',
    barCls: 'bg-rose-600',
    dotCls: 'bg-rose-500',
    textCls: 'text-rose-600 dark:text-rose-300',
  },
  cyan: {
    key: 'cyan',
    label: 'Cyan',
    hex: '#0891b2',
    badgeCls: 'bg-cyan-100 text-cyan-900 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-800',
    tabActiveCls: 'bg-cyan-600 text-white border-cyan-600 shadow-sm shadow-cyan-600/25',
    softBgCls: 'bg-cyan-50/70 dark:bg-cyan-950/25',
    borderCls: 'border-cyan-200 dark:border-cyan-800/70',
    topAccentCls: 'border-t-cyan-500',
    barCls: 'bg-cyan-600',
    dotCls: 'bg-cyan-500',
    textCls: 'text-cyan-700 dark:text-cyan-300',
  },
  purple: {
    key: 'purple',
    label: 'Purple',
    hex: '#9333ea',
    badgeCls: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800',
    tabActiveCls: 'bg-purple-600 text-white border-purple-600 shadow-sm shadow-purple-600/25',
    softBgCls: 'bg-purple-50/70 dark:bg-purple-950/25',
    borderCls: 'border-purple-200 dark:border-purple-800/70',
    topAccentCls: 'border-t-purple-500',
    barCls: 'bg-purple-600',
    dotCls: 'bg-purple-500',
    textCls: 'text-purple-600 dark:text-purple-300',
  },
  blue: {
    key: 'blue',
    label: 'Blue',
    hex: '#2563eb',
    badgeCls: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800',
    tabActiveCls: 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-600/25',
    softBgCls: 'bg-blue-50/70 dark:bg-blue-950/25',
    borderCls: 'border-blue-200 dark:border-blue-800/70',
    topAccentCls: 'border-t-blue-500',
    barCls: 'bg-blue-600',
    dotCls: 'bg-blue-500',
    textCls: 'text-blue-600 dark:text-blue-300',
  },
  fuchsia: {
    key: 'fuchsia',
    label: 'Fuchsia',
    hex: '#c026d3',
    badgeCls: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-200 dark:border-fuchsia-800',
    tabActiveCls: 'bg-fuchsia-600 text-white border-fuchsia-600 shadow-sm shadow-fuchsia-600/25',
    softBgCls: 'bg-fuchsia-50/70 dark:bg-fuchsia-950/25',
    borderCls: 'border-fuchsia-200 dark:border-fuchsia-800/70',
    topAccentCls: 'border-t-fuchsia-500',
    barCls: 'bg-fuchsia-600',
    dotCls: 'bg-fuchsia-500',
    textCls: 'text-fuchsia-600 dark:text-fuchsia-300',
  },
};

export function getSubjectColorTheme(
  subject?: Pick<Subject, 'colorTheme'>,
  fallbackIndex = 0
): SubjectColorThemeStyle {
  const key = subject?.colorTheme && SUBJECT_COLOR_THEMES[subject.colorTheme]
    ? subject.colorTheme
    : SUBJECT_COLOR_ORDER[Math.abs(fallbackIndex) % SUBJECT_COLOR_ORDER.length];
  return SUBJECT_COLOR_THEMES[key];
}

export function getNextSubjectColor(current?: SubjectColorKey, fallbackIndex = 0): SubjectColorKey {
  const curKey = current && SUBJECT_COLOR_THEMES[current]
    ? current
    : SUBJECT_COLOR_ORDER[Math.abs(fallbackIndex) % SUBJECT_COLOR_ORDER.length];
  const idx = SUBJECT_COLOR_ORDER.indexOf(curKey);
  return SUBJECT_COLOR_ORDER[(idx + 1) % SUBJECT_COLOR_ORDER.length];
}
