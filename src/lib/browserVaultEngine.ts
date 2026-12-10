/**
 * BELIVER Browser Vault, Shield, Bookmark Groups, Password Manager & Account Manager Engine
 *
 * Designed as a modular, versioned, scalable pure-logic layer for:
 *  1. Bookmark Groups & Batch Operations (inline group creation, move, edit, batch export/delete)
 *  2. Expanded Ad & Tracker Shield (protection modes, category filters, per-site allowlist, custom blocklist)
 *  3. Password Manager (user-choice save, Web Crypto PBKDF2 + AES-GCM optional passcode lock,
 *     cryptographic password generator, strength & reuse audit, Quick Login domain matcher)
 *  4. Account Manager (unified provider & website login hub across Google, Microsoft, GitHub,
 *     Apple, University/LMS, Exam Portals, Coaching & Custom accounts, linked to passwords)
 *  5. Download Destination Classifier (Application Library ResourceKind + Device Gallery vs Files target)
 */

import { isSafeHttpUrl, type BrowserBookmark, type BrowserDownloadRecord } from './canvasBrowserEngine';
import type { ResourceKind } from '../types/study';

// ---------------------------------------------------------------------------
// Storage Keys (Versioned for forward migration)
// ---------------------------------------------------------------------------
export const BOOKMARK_GROUPS_STORAGE_KEY = 'beliver:browser-bookmark-groups-v1';
export const SHIELD_CONFIG_STORAGE_KEY = 'beliver:browser-shield-config-v2';
export const PASSWORD_VAULT_STORAGE_KEY = 'beliver:browser-password-vault-v1';
export const ACCOUNT_MANAGER_STORAGE_KEY = 'beliver:browser-account-manager-v1';

// ---------------------------------------------------------------------------
// 1. Bookmark Groups & Batch Operations
// ---------------------------------------------------------------------------

export type BookmarkGroupColor =
  | 'indigo'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'slate';

export const BOOKMARK_GROUP_COLORS: Array<{
  id: BookmarkGroupColor;
  label: string;
  swatchClass: string;
  badgeClass: string;
}> = [
  { id: 'indigo', label: 'Indigo', swatchClass: 'bg-indigo-500', badgeClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border-indigo-500/30' },
  { id: 'sky', label: 'Sky', swatchClass: 'bg-sky-500', badgeClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/30' },
  { id: 'emerald', label: 'Emerald', swatchClass: 'bg-emerald-500', badgeClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/30' },
  { id: 'amber', label: 'Amber', swatchClass: 'bg-amber-500', badgeClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  { id: 'rose', label: 'Rose', swatchClass: 'bg-rose-500', badgeClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/30' },
  { id: 'violet', label: 'Violet', swatchClass: 'bg-violet-500', badgeClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-300 border-violet-500/30' },
  { id: 'slate', label: 'Slate', swatchClass: 'bg-slate-500', badgeClass: 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/30' },
];

export interface BrowserBookmarkGroup {
  id: string;
  name: string;
  color: BookmarkGroupColor;
  createdAt: number;
  updatedAt: number;
}

export function normalizeUrlKey(rawUrl: string): string {
  return (rawUrl || '').trim().replace(/\/+$/, '').toLowerCase();
}

export function extractDomainHost(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .split('?')[0];
  }
}

export function readBookmarkGroups(): BrowserBookmarkGroup[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BOOKMARK_GROUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g): g is BrowserBookmarkGroup =>
        Boolean(g && typeof g.id === 'string' && typeof g.name === 'string' && g.name.trim())
    );
  } catch {
    return [];
  }
}

export function writeBookmarkGroups(groups: BrowserBookmarkGroup[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOOKMARK_GROUPS_STORAGE_KEY, JSON.stringify(groups.slice(0, 60)));
  } catch {
    // ignore storage quota errors
  }
}

export function createBookmarkGroup(
  list: BrowserBookmarkGroup[],
  name: string,
  color: BookmarkGroupColor = 'indigo'
): { groups: BrowserBookmarkGroup[]; created: BrowserBookmarkGroup | null } {
  const cleanName = (name || '').trim().slice(0, 48);
  if (!cleanName) return { groups: list, created: null };
  const existing = list.find((g) => g.name.toLowerCase() === cleanName.toLowerCase());
  if (existing) return { groups: list, created: existing };
  const now = Date.now();
  const created: BrowserBookmarkGroup = {
    id: `bmg-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    color,
    createdAt: now,
    updatedAt: now,
  };
  return { groups: [...list, created].slice(0, 60), created };
}

export function updateBookmarkGroup(
  list: BrowserBookmarkGroup[],
  groupId: string,
  patch: { name?: string; color?: BookmarkGroupColor }
): BrowserBookmarkGroup[] {
  return list.map((g) => {
    if (g.id !== groupId) return g;
    const nextName = patch.name !== undefined ? patch.name.trim().slice(0, 48) || g.name : g.name;
    return {
      ...g,
      name: nextName,
      color: patch.color ?? g.color,
      updatedAt: Date.now(),
    };
  });
}

export function deleteBookmarkGroup(
  groups: BrowserBookmarkGroup[],
  bookmarks: BrowserBookmark[],
  groupId: string,
  deleteContainedBookmarks = false
): { groups: BrowserBookmarkGroup[]; bookmarks: BrowserBookmark[] } {
  const nextGroups = groups.filter((g) => g.id !== groupId);
  const nextBookmarks = deleteContainedBookmarks
    ? bookmarks.filter((b) => b.groupId !== groupId)
    : bookmarks.map((b) => (b.groupId === groupId ? { ...b, groupId: undefined } : b));
  return { groups: nextGroups, bookmarks: nextBookmarks };
}

export function upsertBookmarkWithGroup(
  list: BrowserBookmark[],
  entry: {
    id?: string;
    url: string;
    title?: string;
    groupId?: string;
    notes?: string;
  }
): BrowserBookmark[] {
  const trimmedUrl = (entry.url || '').trim();
  const safe = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
  if (!isSafeHttpUrl(safe)) return list;

  const targetKey = normalizeUrlKey(safe);
  const cleanTitle = (entry.title || '').trim() || extractDomainHost(safe) || safe;
  const cleanGroupId = entry.groupId && entry.groupId.trim() ? entry.groupId.trim() : undefined;
  const cleanNotes = entry.notes !== undefined ? entry.notes.trim().slice(0, 240) : undefined;

  const existingIdx = list.findIndex(
    (b) => (entry.id && b.id === entry.id) || normalizeUrlKey(b.url) === targetKey
  );

  if (existingIdx >= 0) {
    const existing = list[existingIdx];
    const updated: BrowserBookmark = {
      ...existing,
      url: safe,
      title: cleanTitle,
      groupId: cleanGroupId,
      notes: cleanNotes !== undefined ? cleanNotes : existing.notes,
      updatedAt: Date.now(),
    };
    const next = [...list];
    next[existingIdx] = updated;
    return next;
  }

  const created: BrowserBookmark = {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    url: safe,
    title: cleanTitle,
    groupId: cleanGroupId,
    notes: cleanNotes,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  return [created, ...list].slice(0, 250);
}

export function batchMoveBookmarksToGroup(
  list: BrowserBookmark[],
  bookmarkIds: string[],
  groupId?: string
): BrowserBookmark[] {
  const idSet = new Set(bookmarkIds);
  if (idSet.size === 0) return list;
  const cleanGroup = groupId && groupId.trim() ? groupId.trim() : undefined;
  const now = Date.now();
  return list.map((b) => (idSet.has(b.id) ? { ...b, groupId: cleanGroup, updatedAt: now } : b));
}

export function batchDeleteBookmarks(
  list: BrowserBookmark[],
  bookmarkIds: string[]
): BrowserBookmark[] {
  const idSet = new Set(bookmarkIds);
  if (idSet.size === 0) return list;
  return list.filter((b) => !idSet.has(b.id));
}

export function exportBookmarksPayload(
  bookmarks: BrowserBookmark[],
  groups: BrowserBookmarkGroup[],
  selectedIds?: string[]
): string {
  const idSet = selectedIds && selectedIds.length > 0 ? new Set(selectedIds) : null;
  const items = idSet ? bookmarks.filter((b) => idSet.has(b.id)) : bookmarks;
  const groupMap = new Map(groups.map((g) => [g.id, g.name]));
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      groups: groups.map((g) => ({ id: g.id, name: g.name, color: g.color })),
      bookmarks: items.map((b) => ({
        title: b.title,
        url: b.url,
        group: b.groupId ? groupMap.get(b.groupId) || null : null,
        notes: b.notes || '',
        createdAt: b.createdAt,
      })),
    },
    null,
    2
  );
}

// ---------------------------------------------------------------------------
// 2. Expanded Ad & Tracker Shield Engine
// ---------------------------------------------------------------------------

export type BrowserShieldMode = 'off' | 'standard' | 'strict' | 'study-focus';

export interface BrowserShieldCategories {
  ads: boolean;
  trackers: boolean;
  popups: boolean;
  cookieBanners: boolean;
  distractions: boolean;
}

export interface BrowserShieldConfig {
  mode: BrowserShieldMode;
  categories: BrowserShieldCategories;
  allowlistedHosts: string[];
  customBlockedHosts: string[];
  totalBlockedLifetime: number;
}

export const SHIELD_MODE_PRESETS: Record<
  BrowserShieldMode,
  {
    label: string;
    shortDesc: string;
    categories: BrowserShieldCategories;
  }
> = {
  off: {
    label: 'Off',
    shortDesc: 'Shield paused on all websites',
    categories: {
      ads: false,
      trackers: false,
      popups: false,
      cookieBanners: false,
      distractions: false,
    },
  },
  standard: {
    label: 'Standard',
    shortDesc: 'Blocks intrusive ads & pop-up redirects without breaking logins',
    categories: {
      ads: true,
      trackers: false,
      popups: true,
      cookieBanners: false,
      distractions: false,
    },
  },
  strict: {
    label: 'Strict',
    shortDesc: 'Blocks ads, cross-site trackers, pop-ups & cookie walls',
    categories: {
      ads: true,
      trackers: true,
      popups: true,
      cookieBanners: true,
      distractions: false,
    },
  },
  'study-focus': {
    label: 'Study Focus',
    shortDesc: 'Maximum shield + blocks social/recommendation distractions',
    categories: {
      ads: true,
      trackers: true,
      popups: true,
      cookieBanners: true,
      distractions: true,
    },
  },
};

export const DEFAULT_SHIELD_CONFIG: BrowserShieldConfig = {
  mode: 'standard',
  categories: { ...SHIELD_MODE_PRESETS.standard.categories },
  allowlistedHosts: [],
  customBlockedHosts: [],
  totalBlockedLifetime: 0,
};

const SHIELD_AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'adnxs.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'pubmatic.com',
  'rubiconproject.com',
  'amazon-adsystem.com',
  'media.net',
  'mgid.com',
  'propellerads.com',
  'popads.net',
  'popcash.net',
  'adsterra.com',
  'revcontent.com',
];

const SHIELD_TRACKER_DOMAINS = [
  'google-analytics.com',
  'googletagmanager.com',
  'connect.facebook.net',
  'pixel.facebook.com',
  'analytics.tiktok.com',
  'hotjar.com',
  'mixpanel.com',
  'segment.io',
  'amplitude.com',
  'scorecardresearch.com',
  'quantserve.com',
  'clarity.ms',
  'fullstory.com',
  'newrelic.com',
  'sentry.io',
];

const SHIELD_DISTRACTION_DOMAINS = [
  'instagram.com',
  'tiktok.com',
  'facebook.com',
  'snapchat.com',
  'pinterest.com',
  '9gag.com',
  'twitch.tv',
];

export function readShieldConfig(): BrowserShieldConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_SHIELD_CONFIG, categories: { ...DEFAULT_SHIELD_CONFIG.categories } };
  try {
    const raw = window.localStorage.getItem(SHIELD_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHIELD_CONFIG, categories: { ...DEFAULT_SHIELD_CONFIG.categories } };
    const parsed = JSON.parse(raw) as Partial<BrowserShieldConfig>;
    const mode: BrowserShieldMode =
      parsed.mode && parsed.mode in SHIELD_MODE_PRESETS ? parsed.mode : 'standard';
    return {
      mode,
      categories: {
        ...SHIELD_MODE_PRESETS[mode].categories,
        ...(parsed.categories || {}),
      },
      allowlistedHosts: Array.isArray(parsed.allowlistedHosts)
        ? parsed.allowlistedHosts.filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
        : [],
      customBlockedHosts: Array.isArray(parsed.customBlockedHosts)
        ? parsed.customBlockedHosts.filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
        : [],
      totalBlockedLifetime:
        typeof parsed.totalBlockedLifetime === 'number' && Number.isFinite(parsed.totalBlockedLifetime)
          ? Math.max(0, Math.floor(parsed.totalBlockedLifetime))
          : 0,
    };
  } catch {
    return { ...DEFAULT_SHIELD_CONFIG, categories: { ...DEFAULT_SHIELD_CONFIG.categories } };
  }
}

export function writeShieldConfig(config: BrowserShieldConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHIELD_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function applyShieldModePreset(
  config: BrowserShieldConfig,
  mode: BrowserShieldMode
): BrowserShieldConfig {
  return {
    ...config,
    mode,
    categories: { ...SHIELD_MODE_PRESETS[mode].categories },
  };
}

export function toggleShieldHostAllowlist(
  config: BrowserShieldConfig,
  rawHostOrUrl: string
): BrowserShieldConfig {
  const host = extractDomainHost(rawHostOrUrl);
  if (!host) return config;
  const exists = config.allowlistedHosts.includes(host);
  return {
    ...config,
    allowlistedHosts: exists
      ? config.allowlistedHosts.filter((h) => h !== host)
      : [host, ...config.allowlistedHosts].slice(0, 100),
  };
}

export function addShieldCustomBlockedHost(
  config: BrowserShieldConfig,
  rawHostOrUrl: string
): BrowserShieldConfig {
  const host = extractDomainHost(rawHostOrUrl);
  if (!host || !host.includes('.')) return config;
  if (config.customBlockedHosts.includes(host)) return config;
  return {
    ...config,
    customBlockedHosts: [host, ...config.customBlockedHosts].slice(0, 150),
  };
}

export function removeShieldCustomBlockedHost(
  config: BrowserShieldConfig,
  host: string
): BrowserShieldConfig {
  return {
    ...config,
    customBlockedHosts: config.customBlockedHosts.filter((h) => h !== host),
  };
}

function hostMatchesDomainList(host: string, domains: string[]): boolean {
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

export function isHostAllowlisted(config: BrowserShieldConfig, rawHostOrUrl: string): boolean {
  const host = extractDomainHost(rawHostOrUrl);
  if (!host) return false;
  return hostMatchesDomainList(host, config.allowlistedHosts);
}

export function evaluateShieldUrl(
  config: BrowserShieldConfig,
  targetUrl: string,
  pageHostUrl?: string
): {
  blocked: boolean;
  reason: 'allowlisted' | 'off' | 'custom-block' | 'ad' | 'tracker' | 'distraction' | 'allowed';
} {
  if (config.mode === 'off') return { blocked: false, reason: 'off' };
  const pageHost = pageHostUrl ? extractDomainHost(pageHostUrl) : '';
  const targetHost = extractDomainHost(targetUrl);
  if (!targetHost) return { blocked: false, reason: 'allowed' };

  if (pageHost && hostMatchesDomainList(pageHost, config.allowlistedHosts)) {
    return { blocked: false, reason: 'allowlisted' };
  }
  if (hostMatchesDomainList(targetHost, config.allowlistedHosts)) {
    return { blocked: false, reason: 'allowlisted' };
  }
  if (hostMatchesDomainList(targetHost, config.customBlockedHosts)) {
    return { blocked: true, reason: 'custom-block' };
  }
  if (config.categories.ads && hostMatchesDomainList(targetHost, SHIELD_AD_DOMAINS)) {
    return { blocked: true, reason: 'ad' };
  }
  if (config.categories.trackers && hostMatchesDomainList(targetHost, SHIELD_TRACKER_DOMAINS)) {
    return { blocked: true, reason: 'tracker' };
  }
  if (config.categories.distractions && hostMatchesDomainList(targetHost, SHIELD_DISTRACTION_DOMAINS)) {
    return { blocked: true, reason: 'distraction' };
  }
  return { blocked: false, reason: 'allowed' };
}

export function isShieldEffectiveForSite(
  config: BrowserShieldConfig,
  currentSiteUrl: string
): boolean {
  if (config.mode === 'off') return false;
  if (currentSiteUrl && isHostAllowlisted(config, currentSiteUrl)) return false;
  return (
    config.categories.ads ||
    config.categories.trackers ||
    config.categories.popups ||
    config.categories.cookieBanners ||
    config.categories.distractions ||
    config.customBlockedHosts.length > 0
  );
}

// ---------------------------------------------------------------------------
// 3. Scalable Password Manager Engine (User-Choice + Optional Web Crypto AES-GCM Lock)
// ---------------------------------------------------------------------------

export type PasswordEntryCategory =
  | 'study'
  | 'personal'
  | 'work'
  | 'finance'
  | 'social'
  | 'other';

export interface BrowserSavedPassword {
  id: string;
  siteName: string;
  url: string;
  domain: string;
  username: string;
  password: string;
  category: PasswordEntryCategory;
  linkedAccountId?: string;
  notes?: string;
  tags: string[];
  favorite: boolean;
  lastUsedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface EncryptedVaultEnvelope {
  cipher: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export interface PasswordVaultStorageState {
  version: 1;
  askToSave: boolean;
  neverSaveDomains: string[];
  locked: boolean;
  encryptedBlob?: EncryptedVaultEnvelope;
  entries?: BrowserSavedPassword[];
}

export const DEFAULT_PASSWORD_VAULT_STATE: PasswordVaultStorageState = {
  version: 1,
  askToSave: true,
  neverSaveDomains: [],
  locked: false,
  entries: [],
};

export interface PasswordGeneratorOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

export function generateSecurePassword(options: PasswordGeneratorOptions): string {
  const length = Math.max(8, Math.min(48, Math.floor(options.length || 16)));
  const pools: string[] = [];
  if (options.uppercase) pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
  if (options.lowercase) pools.push('abcdefghijkmnopqrstuvwxyz');
  if (options.numbers) pools.push('23456789');
  if (options.symbols) pools.push('!@#$%^&*-_+=');
  if (pools.length === 0) pools.push('abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789');

  const combined = pools.join('');
  const getRandIndex = (max: number): number => {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const arr = new Uint32Array(1);
      globalThis.crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars: string[] = [];
  // Guarantee at least 1 character from each selected pool
  for (const pool of pools) {
    if (chars.length < length) {
      chars.push(pool[getRandIndex(pool.length)]);
    }
  }
  while (chars.length < length) {
    chars.push(combined[getRandIndex(combined.length)]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getRandIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  colorClass: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const pw = password || '';
  if (!pw) return { score: 0, label: 'Weak', colorClass: 'bg-rose-500' };
  let pts = 0;
  if (pw.length >= 8) pts++;
  if (pw.length >= 12) pts++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) pts++;
  if (/\d/.test(pw)) pts++;
  if (/[^a-zA-Z0-9]/.test(pw)) pts++;

  if (pts <= 1 || pw.length < 8) return { score: 1, label: 'Weak', colorClass: 'bg-rose-500' };
  if (pts === 2 || pts === 3) return { score: 2, label: 'Fair', colorClass: 'bg-amber-500' };
  if (pts === 4) return { score: 3, label: 'Good', colorClass: 'bg-sky-500' };
  return { score: 4, label: 'Strong', colorClass: 'bg-emerald-500' };
}

export interface PasswordHealthAudit {
  total: number;
  weakCount: number;
  reusedCount: number;
  strongCount: number;
  reusedIds: string[];
  weakIds: string[];
}

export function auditPasswordVault(entries: BrowserSavedPassword[]): PasswordHealthAudit {
  const pwCounts = new Map<string, string[]>();
  const weakIds: string[] = [];
  let strongCount = 0;

  for (const item of entries) {
    const strength = evaluatePasswordStrength(item.password);
    if (strength.score <= 1) weakIds.push(item.id);
    if (strength.score >= 3) strongCount++;
    const key = item.password;
    if (key) {
      const list = pwCounts.get(key) || [];
      list.push(item.id);
      pwCounts.set(key, list);
    }
  }

  const reusedIds: string[] = [];
  for (const ids of pwCounts.values()) {
    if (ids.length > 1) reusedIds.push(...ids);
  }

  return {
    total: entries.length,
    weakCount: weakIds.length,
    reusedCount: reusedIds.length,
    strongCount,
    reusedIds,
    weakIds,
  };
}

export function matchPasswordsForUrl(
  entries: BrowserSavedPassword[],
  currentUrl: string
): BrowserSavedPassword[] {
  const host = extractDomainHost(currentUrl);
  if (!host) return [];
  const parts = host.split('.');
  const rootDomain = parts.length >= 2 ? parts.slice(-2).join('.') : host;

  return entries
    .filter((entry) => {
      const entryHost = entry.domain || extractDomainHost(entry.url);
      if (!entryHost) return false;
      if (entryHost === host) return true;
      if (host.endsWith(`.${entryHost}`) || entryHost.endsWith(`.${host}`)) return true;
      const eParts = entryHost.split('.');
      const eRoot = eParts.length >= 2 ? eParts.slice(-2).join('.') : entryHost;
      return rootDomain.length >= 4 && eRoot === rootDomain;
    })
    .sort((a, b) => (b.lastUsedAt || b.updatedAt) - (a.lastUsedAt || a.updatedAt));
}

export function upsertPasswordEntry(
  entries: BrowserSavedPassword[],
  draft: {
    id?: string;
    siteName: string;
    url: string;
    username: string;
    password: string;
    category?: PasswordEntryCategory;
    linkedAccountId?: string;
    notes?: string;
    tags?: string[];
    favorite?: boolean;
  }
): BrowserSavedPassword[] {
  const cleanUser = (draft.username || '').trim();
  const cleanPw = draft.password || '';
  if (!cleanUser || !cleanPw) return entries;

  const rawUrl = (draft.url || '').trim();
  const normalizedUrl = rawUrl
    ? /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`
    : '';
  const safeUrl = normalizedUrl && isSafeHttpUrl(normalizedUrl) ? normalizedUrl : '';
  const domain = extractDomainHost(safeUrl || draft.siteName);
  const siteName = (draft.siteName || '').trim() || domain || 'Saved Login';
  const now = Date.now();

  const existingIdx = draft.id
    ? entries.findIndex((e) => e.id === draft.id)
    : entries.findIndex(
        (e) =>
          e.domain === domain &&
          e.username.toLowerCase() === cleanUser.toLowerCase()
      );

  if (existingIdx >= 0) {
    const prev = entries[existingIdx];
    const updated: BrowserSavedPassword = {
      ...prev,
      siteName,
      url: safeUrl || prev.url,
      domain: domain || prev.domain,
      username: cleanUser,
      password: cleanPw,
      category: draft.category ?? prev.category,
      linkedAccountId: draft.linkedAccountId !== undefined ? draft.linkedAccountId || undefined : prev.linkedAccountId,
      notes: draft.notes !== undefined ? draft.notes.trim().slice(0, 300) : prev.notes,
      tags: draft.tags ?? prev.tags,
      favorite: draft.favorite ?? prev.favorite,
      updatedAt: now,
    };
    const next = [...entries];
    next[existingIdx] = updated;
    return next;
  }

  const created: BrowserSavedPassword = {
    id: `pw-${now}-${Math.random().toString(36).slice(2, 6)}`,
    siteName,
    url: safeUrl,
    domain,
    username: cleanUser,
    password: cleanPw,
    category: draft.category ?? 'study',
    linkedAccountId: draft.linkedAccountId || undefined,
    notes: draft.notes ? draft.notes.trim().slice(0, 300) : '',
    tags: draft.tags || [],
    favorite: Boolean(draft.favorite),
    createdAt: now,
    updatedAt: now,
  };
  return [created, ...entries].slice(0, 500);
}

export function deletePasswordEntry(
  entries: BrowserSavedPassword[],
  id: string
): BrowserSavedPassword[] {
  return entries.filter((e) => e.id !== id);
}

export function markPasswordUsed(
  entries: BrowserSavedPassword[],
  id: string
): BrowserSavedPassword[] {
  const now = Date.now();
  return entries.map((e) => (e.id === id ? { ...e, lastUsedAt: now } : e));
}

// Web Crypto AES-GCM helpers for optional Master Passcode Vault Lock
function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(passcode: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey('raw', enc.encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptPasswordEntries(
  entries: BrowserSavedPassword[],
  passcode: string
): Promise<EncryptedVaultEnvelope> {
  if (!passcode || passcode.length < 4) {
    throw new Error('Passcode must be at least 4 characters');
  }
  const iterations = 100000;
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);
  const key = await deriveAesKey(passcode, salt, iterations);
  const encoded = new TextEncoder().encode(JSON.stringify(entries));
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    encoded
  );
  return {
    cipher: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptPasswordEntries(
  envelope: EncryptedVaultEnvelope,
  passcode: string
): Promise<BrowserSavedPassword[]> {
  const salt = base64ToBytes(envelope.saltB64);
  const iv = base64ToBytes(envelope.ivB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);
  const key = await deriveAesKey(passcode, salt, envelope.iterations || 100000);
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    ciphertext as unknown as BufferSource
  );
  const parsed = JSON.parse(new TextDecoder().decode(plainBuf));
  if (!Array.isArray(parsed)) throw new Error('Corrupt vault data');
  return parsed as BrowserSavedPassword[];
}

export function readPasswordVaultStorage(): PasswordVaultStorageState {
  if (typeof window === 'undefined') return { ...DEFAULT_PASSWORD_VAULT_STATE };
  try {
    const raw = window.localStorage.getItem(PASSWORD_VAULT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PASSWORD_VAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<PasswordVaultStorageState>;
    return {
      version: 1,
      askToSave: parsed.askToSave !== false,
      neverSaveDomains: Array.isArray(parsed.neverSaveDomains) ? parsed.neverSaveDomains : [],
      locked: Boolean(parsed.locked && parsed.encryptedBlob),
      encryptedBlob: parsed.encryptedBlob,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { ...DEFAULT_PASSWORD_VAULT_STATE };
  }
}

export function writePasswordVaultStorage(state: PasswordVaultStorageState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PASSWORD_VAULT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

// ---------------------------------------------------------------------------
// 4. Unified Account Manager Engine (Scalable Identity & Connected Websites Hub)
// ---------------------------------------------------------------------------

export type AccountProviderId =
  | 'google'
  | 'microsoft'
  | 'github'
  | 'apple'
  | 'university'
  | 'exam-portal'
  | 'coaching'
  | 'custom';

export interface AccountProviderMeta {
  id: AccountProviderId;
  label: string;
  shortCode: string;
  portalUrl: string;
  accentClass: string;
}

export const ACCOUNT_PROVIDERS: AccountProviderMeta[] = [
  { id: 'google', label: 'Google', shortCode: 'G', portalUrl: 'https://myaccount.google.com', accentClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/30' },
  { id: 'microsoft', label: 'Microsoft', shortCode: 'MS', portalUrl: 'https://account.microsoft.com', accentClass: 'bg-blue-500/12 text-blue-600 dark:text-blue-300 border-blue-500/30' },
  { id: 'github', label: 'GitHub', shortCode: 'GH', portalUrl: 'https://github.com/settings/profile', accentClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/30' },
  { id: 'apple', label: 'Apple ID', shortCode: 'AP', portalUrl: 'https://appleid.apple.com', accentClass: 'bg-neutral-500/12 text-neutral-700 dark:text-neutral-300 border-neutral-500/30' },
  { id: 'university', label: 'University / LMS', shortCode: 'EDU', portalUrl: '', accentClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/30' },
  { id: 'exam-portal', label: 'Exam Portal', shortCode: 'EXM', portalUrl: '', accentClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  { id: 'coaching', label: 'Coaching / Prep', shortCode: 'PRP', portalUrl: '', accentClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-300 border-violet-500/30' },
  { id: 'custom', label: 'Other Provider', shortCode: 'ID', portalUrl: '', accentClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border-indigo-500/30' },
];

export type AccountAuthMethod = 'sso' | 'password' | 'passkey' | 'otp';
export type AccountStatus = 'active' | 'signed-out' | 'needs-review';

export interface AccountConnectedSite {
  id: string;
  siteName: string;
  domain: string;
  url: string;
  authMethod: AccountAuthMethod;
  lastSignedInAt: number;
}

export interface BrowserAccountRecord {
  id: string;
  provider: AccountProviderId;
  customProviderName?: string;
  displayName: string;
  emailOrHandle: string;
  roleLabel?: string;
  status: AccountStatus;
  twoFactorEnabled: boolean;
  portalUrl?: string;
  recoveryHint?: string;
  connectedSites: AccountConnectedSite[];
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export function readAccountRecords(): BrowserAccountRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ACCOUNT_MANAGER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a): a is BrowserAccountRecord =>
        Boolean(a && typeof a.id === 'string' && typeof a.emailOrHandle === 'string')
    );
  } catch {
    return [];
  }
}

export function writeAccountRecords(records: BrowserAccountRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACCOUNT_MANAGER_STORAGE_KEY, JSON.stringify(records.slice(0, 120)));
  } catch {
    // ignore quota errors
  }
}

export function upsertAccountRecord(
  records: BrowserAccountRecord[],
  draft: {
    id?: string;
    provider: AccountProviderId;
    customProviderName?: string;
    displayName: string;
    emailOrHandle: string;
    roleLabel?: string;
    status?: AccountStatus;
    twoFactorEnabled?: boolean;
    portalUrl?: string;
    recoveryHint?: string;
    notes?: string;
  }
): BrowserAccountRecord[] {
  const emailOrHandle = (draft.emailOrHandle || '').trim();
  if (!emailOrHandle) return records;
  const displayName = (draft.displayName || '').trim() || emailOrHandle;
  const rawPortal = (draft.portalUrl || '').trim();
  const normalizedPortal = rawPortal
    ? /^https?:\/\//i.test(rawPortal)
      ? rawPortal
      : `https://${rawPortal}`
    : '';
  const safePortal = normalizedPortal && isSafeHttpUrl(normalizedPortal) ? normalizedPortal : undefined;
  const now = Date.now();

  if (draft.id) {
    return records.map((acc) =>
      acc.id === draft.id
        ? {
            ...acc,
            provider: draft.provider,
            customProviderName:
              draft.provider === 'custom' ? draft.customProviderName?.trim() || 'Custom' : undefined,
            displayName,
            emailOrHandle,
            roleLabel: draft.roleLabel?.trim() || undefined,
            status: draft.status ?? acc.status,
            twoFactorEnabled: draft.twoFactorEnabled ?? acc.twoFactorEnabled,
            portalUrl: safePortal,
            recoveryHint: draft.recoveryHint?.trim().slice(0, 120) || undefined,
            notes: draft.notes?.trim().slice(0, 300) || undefined,
            updatedAt: now,
          }
        : acc
    );
  }

  const created: BrowserAccountRecord = {
    id: `acc-${now}-${Math.random().toString(36).slice(2, 6)}`,
    provider: draft.provider,
    customProviderName:
      draft.provider === 'custom' ? draft.customProviderName?.trim() || 'Custom' : undefined,
    displayName,
    emailOrHandle,
    roleLabel: draft.roleLabel?.trim() || undefined,
    status: draft.status ?? 'active',
    twoFactorEnabled: Boolean(draft.twoFactorEnabled),
    portalUrl: safePortal,
    recoveryHint: draft.recoveryHint?.trim().slice(0, 120) || undefined,
    connectedSites: [],
    notes: draft.notes?.trim().slice(0, 300) || undefined,
    createdAt: now,
    updatedAt: now,
  };
  return [created, ...records].slice(0, 120);
}

export function deleteAccountRecord(
  records: BrowserAccountRecord[],
  accountId: string
): BrowserAccountRecord[] {
  return records.filter((a) => a.id !== accountId);
}

export function addConnectedSiteToAccount(
  records: BrowserAccountRecord[],
  accountId: string,
  site: { siteName?: string; url: string; authMethod?: AccountAuthMethod }
): BrowserAccountRecord[] {
  const raw = (site.url || '').trim();
  const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (!isSafeHttpUrl(normalized)) return records;
  const domain = extractDomainHost(normalized);
  const siteName = (site.siteName || '').trim() || domain;
  const now = Date.now();

  return records.map((acc) => {
    if (acc.id !== accountId) return acc;
    const exists = acc.connectedSites.some((s) => s.domain === domain);
    const nextSites = exists
      ? acc.connectedSites.map((s) =>
          s.domain === domain
            ? {
                ...s,
                siteName,
                url: normalized,
                authMethod: site.authMethod ?? s.authMethod,
                lastSignedInAt: now,
              }
            : s
        )
      : [
          {
            id: `site-${now}-${Math.random().toString(36).slice(2, 5)}`,
            siteName,
            domain,
            url: normalized,
            authMethod: site.authMethod ?? 'sso',
            lastSignedInAt: now,
          },
          ...acc.connectedSites,
        ].slice(0, 80);

    return {
      ...acc,
      connectedSites: nextSites,
      updatedAt: now,
    };
  });
}

export function removeConnectedSiteFromAccount(
  records: BrowserAccountRecord[],
  accountId: string,
  siteId: string
): BrowserAccountRecord[] {
  return records.map((acc) =>
    acc.id === accountId
      ? {
          ...acc,
          connectedSites: acc.connectedSites.filter((s) => s.id !== siteId),
          updatedAt: Date.now(),
        }
      : acc
  );
}

export function matchAccountsForUrl(
  records: BrowserAccountRecord[],
  currentUrl: string
): BrowserAccountRecord[] {
  const host = extractDomainHost(currentUrl);
  if (!host) return [];
  return records.filter((acc) => {
    if (acc.portalUrl && extractDomainHost(acc.portalUrl) === host) return true;
    return acc.connectedSites.some(
      (s) => s.domain === host || host.endsWith(`.${s.domain}`) || s.domain.endsWith(`.${host}`)
    );
  });
}

// ---------------------------------------------------------------------------
// 5. Download Destination Classifier (Application Library + Device Gallery/Files)
// ---------------------------------------------------------------------------

export interface DownloadClassification {
  deviceTarget: 'gallery' | 'files';
  deviceLabel: string;
  libraryKind: ResourceKind;
  extension: string;
}

export function classifyBrowserDownload(record: Pick<BrowserDownloadRecord, 'filename' | 'url' | 'mimeType'>): DownloadClassification {
  const name = (record.filename || record.url || '').toLowerCase();
  const mime = (record.mimeType || '').toLowerCase();
  const extMatch = name.match(/\.([a-z0-9]{2,5})(?:[?#].*)?$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';

  const isImage =
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'svg'].includes(ext);
  const isVideo =
    mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'm4v'].includes(ext);
  const isPdf = mime.includes('pdf') || ext === 'pdf';
  const isDoc =
    mime.includes('word') ||
    mime.includes('text/') ||
    mime.includes('officedocument') ||
    ['doc', 'docx', 'txt', 'md', 'rtf', 'ppt', 'pptx', 'xls', 'xlsx', 'csv'].includes(ext);

  if (isImage) {
    return {
      deviceTarget: 'gallery',
      deviceLabel: 'Save to Gallery',
      libraryKind: 'image',
      extension: ext || 'png',
    };
  }
  if (isVideo) {
    return {
      deviceTarget: 'gallery',
      deviceLabel: 'Save to Gallery',
      libraryKind: 'web',
      extension: ext || 'mp4',
    };
  }
  if (isPdf) {
    return {
      deviceTarget: 'files',
      deviceLabel: 'Save to Files',
      libraryKind: 'pdf',
      extension: 'pdf',
    };
  }
  if (isDoc) {
    return {
      deviceTarget: 'files',
      deviceLabel: 'Save to Files',
      libraryKind: 'doc',
      extension: ext || 'doc',
    };
  }
  return {
    deviceTarget: 'files',
    deviceLabel: 'Save to Files',
    libraryKind: 'web',
    extension: ext || 'file',
  };
}
