import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { RecycleBinItem } from '../../types/study';
import { setNativeWebViewOverlayLock } from '../canvas/webDriveSessionRegistry';
import {
  findExpiredRecycleBinItems,
  getRecycleAgeStatus,
} from '../../lib/recycleBinEngine';

type BinFilterKind = 'all' | 'resource' | 'note' | 'flashcard' | 'mcq' | 'spatial';

function itemKey(entityKind: RecycleBinItem['entityKind'], id: string): string {
  return `${entityKind}::${id}`;
}

function parseItemKey(key: string): { entityKind: RecycleBinItem['entityKind']; id: string } {
  const idx = key.indexOf('::');
  const entityKind = key.slice(0, idx) as RecycleBinItem['entityKind'];
  const id = key.slice(idx + 2);
  return { entityKind, id };
}

interface SettingsRecycleBinWindowProps {
  open: boolean;
  onClose: () => void;
  items: RecycleBinItem[];
  onRestore: (entityKind: RecycleBinItem['entityKind'], id: string) => void;
  onDeletePermanently: (entityKind: RecycleBinItem['entityKind'], id: string) => void;
  onRestoreMany?: (items: Array<{ entityKind: RecycleBinItem['entityKind']; id: string }>) => void;
  onDeleteMany?: (items: Array<{ entityKind: RecycleBinItem['entityKind']; id: string }>) => void;
  onPurgeExpired?: (days?: number) => void;
  onEmptyBin: () => void;
}

export function SettingsRecycleBinWindow({
  open,
  onClose,
  items,
  onRestore,
  onDeletePermanently,
  onRestoreMany,
  onDeleteMany,
  onPurgeExpired,
  onEmptyBin,
}: SettingsRecycleBinWindowProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<BinFilterKind>('all');
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setNativeWebViewOverlayLock('recycle-bin-window', open);
    if (!open) {
      setConfirmEmpty(false);
      setSelectedKeys(new Set());
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => {
      setNativeWebViewOverlayLock('recycle-bin-window', false);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [open, onClose]);

  useEffect(() => {
    const valid = new Set(items.map((item) => itemKey(item.entityKind, item.id)));
    setSelectedKeys((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (valid.has(k)) {
          next.add(k);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter === 'spatial') {
        if (item.entityKind !== 'board' && item.entityKind !== 'quest') return false;
      } else if (kindFilter !== 'all' && item.entityKind !== kindFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        (item.subjectCode || '').toLowerCase().includes(q) ||
        item.subKind.toLowerCase().includes(q)
      );
    });
  }, [items, kindFilter, searchQuery]);

  const counts = useMemo(() => {
    const map = { all: items.length, resource: 0, note: 0, flashcard: 0, mcq: 0, spatial: 0 };
    for (const item of items) {
      if (item.entityKind === 'board' || item.entityKind === 'quest') {
        map.spatial += 1;
      } else if (item.entityKind in map) {
        map[item.entityKind] += 1;
      }
    }
    return map;
  }, [items]);

  const expiredItems = useMemo(() => findExpiredRecycleBinItems(items), [items]);

  const allFilteredSelected =
    filteredItems.length > 0 &&
    filteredItems.every((item) => selectedKeys.has(itemKey(item.entityKind, item.id)));

  const handleToggleSelect = (item: RecycleBinItem) => {
    const key = itemKey(item.entityKind, item.id);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const item of filteredItems) {
          next.delete(itemKey(item.entityKind, item.id));
        }
        return next;
      });
      return;
    }
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const item of filteredItems) {
        next.add(itemKey(item.entityKind, item.id));
      }
      return next;
    });
  };

  const handleBulkRestore = () => {
    const targets = Array.from(selectedKeys).map(parseItemKey);
    if (targets.length === 0) return;
    if (onRestoreMany) {
      onRestoreMany(targets);
    } else {
      for (const t of targets) onRestore(t.entityKind, t.id);
    }
    setSelectedKeys(new Set());
  };

  const handleBulkDelete = () => {
    const targets = Array.from(selectedKeys).map(parseItemKey);
    if (targets.length === 0) return;
    if (onDeleteMany) {
      onDeleteMany(targets);
    } else {
      for (const t of targets) onDeletePermanently(t.entityKind, t.id);
    }
    setSelectedKeys(new Set());
  };

  const handlePurgeExpired = () => {
    if (expiredItems.length === 0) return;
    if (onPurgeExpired) {
      onPurgeExpired(30);
    } else if (onDeleteMany) {
      onDeleteMany(expiredItems.map((item) => ({ entityKind: item.entityKind, id: item.id })));
    } else {
      for (const item of expiredItems) onDeletePermanently(item.entityKind, item.id);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recycle Bin Window"
      data-testid="settings-recycle-bin-window"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[216] bg-slate-900/30 dark:bg-slate-950/45 backdrop-blur-[6px] flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        {/* Window Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              data-testid="settings-recycle-bin-back-btn"
              onClick={onClose}
              aria-label="Back to Settings"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-500 shrink-0" />
                <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  Recycle Bin ({items.length})
                </h3>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                30-day safe retention across resources, notes, decks, spatial desks &amp; quests.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {expiredItems.length > 0 && (
              <button
                type="button"
                data-testid="global-settings-purge-expired-btn"
                onClick={handlePurgeExpired}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 text-[11px] font-bold cursor-pointer"
              >
                <Clock className="w-3 h-3" /> Purge &gt;30d ({expiredItems.length})
              </button>
            )}
            {items.length > 0 && !confirmEmpty && (
              <button
                type="button"
                data-testid="global-settings-empty-bin-btn"
                onClick={() => setConfirmEmpty(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-bold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Empty Bin
              </button>
            )}
            {items.length > 0 && confirmEmpty && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="global-settings-confirm-empty-bin-btn"
                  onClick={() => {
                    onEmptyBin();
                    setConfirmEmpty(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  Confirm Empty ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
            <button
              type="button"
              data-testid="settings-recycle-bin-close-btn"
              aria-label="Close Recycle Bin Window"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        {items.length > 0 && (
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'all', label: `All (${counts.all})` },
                    { key: 'resource', label: `Resources (${counts.resource})` },
                    { key: 'note', label: `Notes (${counts.note})` },
                    { key: 'flashcard', label: `Flashcards (${counts.flashcard})` },
                    { key: 'mcq', label: `Practice (${counts.mcq})` },
                    { key: 'spatial', label: `Desks & Quests (${counts.spatial})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setKindFilter(tab.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      kindFilter === tab.key
                        ? 'bg-slate-900 dark:bg-indigo-600 text-white border-transparent'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <label className="relative flex-1 min-w-[170px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search Recycle Bin items"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search deleted items..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                />
              </label>
            </div>

            {/* Bulk Selection Controls */}
            {filteredItems.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={handleToggleSelectAll}
                  />
                  <span>Select all ({filteredItems.length})</span>
                </label>
                {selectedKeys.size > 0 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400 font-mono">
                      {selectedKeys.size} selected
                    </span>
                    <button
                      type="button"
                      data-testid="global-settings-bin-bulk-restore-btn"
                      onClick={handleBulkRestore}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Restore Selected
                    </button>
                    <button
                      type="button"
                      data-testid="global-settings-bin-bulk-delete-btn"
                      onClick={handleBulkDelete}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Delete Selected
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Item List */}
        <div
          data-testid="global-settings-recycle-bin"
          className="p-5 overflow-y-auto flex-1 space-y-2"
        >
          {items.length === 0 ? (
            <div
              data-testid="global-settings-bin-empty"
              className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-4 py-10 text-center space-y-1.5"
            >
              <Trash2 className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Recycle Bin is empty
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Items deleted from Launchpad, Resource Library, Smart Notes, Spatial Desks, or Study Studio are kept safely here for 30 days before permanent removal.
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center text-xs text-slate-500">
              No deleted items match your current filter or search.
            </div>
          ) : (
            filteredItems.map((item) => {
              const key = itemKey(item.entityKind, item.id);
              const checked = selectedKeys.has(key);
              const age = getRecycleAgeStatus(item.trashedAt);
              return (
                <div
                  key={`${item.entityKind}-${item.id}`}
                  data-testid={`global-settings-bin-item-${item.entityKind}-${item.id}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${item.title}`}
                    checked={checked}
                    onChange={() => handleToggleSelect(item)}
                    className="shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 shrink-0">
                        {item.subKind}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>
                        {item.subjectCode ? `${item.subjectCode} · ` : ''}
                        {item.subtitle}
                      </span>
                      <span>·</span>
                      <span
                        className={`font-mono text-[10px] ${
                          age.expired
                            ? 'text-rose-600 dark:text-rose-400 font-bold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {age.label}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`global-settings-bin-restore-${item.entityKind}-${item.id}`}
                      onClick={() => onRestore(item.entityKind, item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                      title="Restore item"
                    >
                      <RotateCcw className="w-3 h-3" /> Restore
                    </button>
                    <button
                      type="button"
                      data-testid={`global-settings-bin-delete-perm-${item.entityKind}-${item.id}`}
                      onClick={() => onDeletePermanently(item.entityKind, item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-semibold cursor-pointer"
                      title="Delete permanently"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
