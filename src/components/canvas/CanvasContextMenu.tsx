import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';
import { computeClampedPopoverPosition } from '../../lib/richTextTools';
import { setNativeWebViewOverlayLock } from './webDriveSessionRegistry';

export type CanvasContextMenuItem =
  | {
      type: 'separator';
      id: string;
    }
  | {
      type: 'label';
      id: string;
      label: string;
    }
  | {
      type: 'custom';
      id: string;
      render: () => React.ReactNode;
    }
  | {
      type?: 'item';
      id: string;
      label: string;
      icon?: React.ReactNode;
      shortcut?: string;
      checked?: boolean;
      danger?: boolean;
      disabled?: boolean;
      confirmLabel?: string;
      onSelect?: () => void;
      children?: CanvasContextMenuItem[];
      keepOpen?: boolean;
    };

interface CanvasContextMenuProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  anchorPoint?: { x: number; y: number } | null;
  onClose: () => void;
  items: CanvasContextMenuItem[];
  width?: number;
  testId?: string;
  ariaLabel?: string;
}

export function CanvasContextMenu({
  open,
  anchorEl,
  anchorPoint,
  onClose,
  items,
  width = 248,
  testId,
  ariaLabel = 'Context menu',
}: CanvasContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const reactId = useId();
  const overlayLockId = `canvas-context-menu-${reactId}`;
  const [armedConfirmId, setArmedConfirmId] = useState<string | null>(null);
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number }>({
    left: 16,
    top: 16,
    width,
    maxHeight: 420,
  });

  // Hide native Android WebViews immediately before paint whenever any CanvasContextMenu opens
  // so pane ••• menus, divider menus, floating menus, and dock menus are never clipped under Browser windows.
  useLayoutEffect(() => {
    setNativeWebViewOverlayLock(overlayLockId, open);
    return () => {
      setNativeWebViewOverlayLock(overlayLockId, false);
    };
  }, [open, overlayLockId]);

  useEffect(() => {
    if (!open) {
      setArmedConfirmId(null);
      setExpandedSubId(null);
      return;
    }
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) return;
      if (anchorEl && target && anchorEl.contains(target)) return;
      onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (!menuRef.current) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const focusables = Array.from(
          menuRef.current.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)')
        );
        if (focusables.length === 0) return;
        e.preventDefault();
        const curIdx = focusables.findIndex((el) => el === document.activeElement);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (curIdx + 1) % focusables.length
            : (curIdx - 1 + focusables.length) % focusables.length;
        focusables[nextIdx]?.focus();
      }
    };
    window.addEventListener('pointerdown', handleOutside, true);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutside, true);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [open, anchorEl, onClose]);

  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const rawRect = anchorPoint
      ? {
          left: anchorPoint.x,
          right: anchorPoint.x + 4,
          top: anchorPoint.y,
          bottom: anchorPoint.y + 4,
        }
      : anchorEl?.getBoundingClientRect() || {
          left: 24,
          right: 64,
          top: 56,
          bottom: 84,
        };

    const measuredH = menuRef.current?.offsetHeight || 360;
    const clamped = computeClampedPopoverPosition({
      anchorRect: rawRect,
      popoverWidth: width,
      popoverHeight: Math.min(measuredH, 460),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      margin: 10,
      gap: 6,
    });
    setPos({
      left: clamped.left,
      top: clamped.top,
      width: clamped.width,
      maxHeight: clamped.maxHeight,
    });
  }, [open, anchorEl, anchorPoint, width, expandedSubId, items.length]);

  if (!open || typeof document === 'undefined') return null;

  const renderMenuItems = (list: CanvasContextMenuItem[], depth = 0): React.ReactNode =>
    list.map((entry) => {
      if (entry.type === 'separator') {
        return <div key={entry.id} className="my-1 border-t border-[var(--theme-border)]" />;
      }
      if (entry.type === 'label') {
        return (
          <div
            key={entry.id}
            className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)] select-none"
          >
            {entry.label}
          </div>
        );
      }
      if (entry.type === 'custom') {
        return (
          <div key={entry.id} className="px-2 py-1">
            {entry.render()}
          </div>
        );
      }

      const hasChildren = Boolean(entry.children && entry.children.length > 0);
      const isExpanded = expandedSubId === entry.id;
      const isArmed = armedConfirmId === entry.id;

      return (
        <div key={entry.id} className={depth > 0 ? 'pl-2' : ''}>
          <button
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            onClick={(e) => {
              e.stopPropagation();
              if (entry.disabled) return;
              if (hasChildren) {
                setExpandedSubId(isExpanded ? null : entry.id);
                return;
              }
              if (entry.confirmLabel && !isArmed) {
                setArmedConfirmId(entry.id);
                return;
              }
              entry.onSelect?.();
              if (!entry.keepOpen) {
                onClose();
              }
            }}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-medium transition-colors ${
              entry.disabled
                ? 'opacity-45 cursor-not-allowed'
                : isArmed || entry.danger
                  ? isArmed
                    ? 'bg-rose-600 text-white cursor-pointer'
                    : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer'
                  : 'text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0 flex-1">
              {entry.icon && <span className="shrink-0">{entry.icon}</span>}
              <span className="truncate">{isArmed ? entry.confirmLabel : entry.label}</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              {entry.shortcut && (
                <span className="text-[10px] text-[var(--theme-text-muted)] font-mono">
                  {entry.shortcut}
                </span>
              )}
              {entry.checked !== undefined && (
                <span
                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                    entry.checked
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-[var(--theme-border-strong)]'
                  }`}
                >
                  {entry.checked && <Check className="w-2.5 h-2.5" />}
                </span>
              )}
              {hasChildren && (
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[var(--theme-text-muted)] transition-transform ${
                    isExpanded ? 'rotate-90' : ''
                  }`}
                />
              )}
            </span>
          </button>
          {hasChildren && isExpanded && entry.children && (
            <div className="mt-0.5 mb-1 ml-2 pl-1.5 border-l border-[var(--theme-border)] space-y-0.5">
              {renderMenuItems(entry.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        width: `${pos.width}px`,
        maxHeight: `${pos.maxHeight}px`,
        zIndex: 240,
      }}
      className="rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-surface)] shadow-2xl p-1.5 overflow-y-auto space-y-0.5"
    >
      {renderMenuItems(items)}
    </div>,
    document.body
  );
}
