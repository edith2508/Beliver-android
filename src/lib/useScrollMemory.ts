import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { getScrollMemory, setScrollMemory } from './sectionMemory';

export interface UseScrollMemoryOptions {
  /** Only restores/records when true (useful for keep-alive sections like Canvas). Defaults to true. */
  active?: boolean;
  /** Re-apply saved scroll when an internal sub-view or entity changes (e.g. noteId, tab). */
  restoreKey?: string | number | null;
}

/**
 * Passive, zero-re-render scroll position recorder + synchronous restore hook.
 * Consumes near-zero CPU/battery by using rAF throttling and writing directly to
 * the synchronous SectionMemory cache without triggering React state updates.
 */
export function useScrollMemory(
  ref: RefObject<HTMLElement | null>,
  memoryKey: string,
  options: UseScrollMemoryOptions = {}
): void {
  const { active = true, restoreKey = '' } = options;
  const userScrolledAfterMountRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const keyRef = useRef(memoryKey);
  keyRef.current = memoryKey;

  // Restore saved scroll coordinates before paint & after one async layout tick
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !active || !memoryKey) return;

    userScrolledAfterMountRef.current = false;
    const saved = getScrollMemory(memoryKey);
    if (saved.top === 0 && saved.left === 0) return;

    const applySaved = () => {
      if (userScrolledAfterMountRef.current || el.getClientRects().length === 0) return;
      if (saved.top > 0) el.scrollTop = saved.top;
      if (saved.left > 0) el.scrollLeft = saved.left;
    };

    applySaved();

    let innerRaf: number | null = null;
    const outerRaf = window.requestAnimationFrame(() => {
      applySaved();
      innerRaf = window.requestAnimationFrame(applySaved);
    });

    return () => {
      window.cancelAnimationFrame(outerRaf);
      if (innerRaf !== null) window.cancelAnimationFrame(innerRaf);
    };
  }, [ref, memoryKey, active, restoreKey]);

  // Passive scroll listener (rAF-throttled) + guaranteed save on unmount/key-switch
  useEffect(() => {
    const el = ref.current;
    if (!el || !active || !memoryKey) return;

    const flush = () => {
      rafRef.current = null;
      if (el.getClientRects().length === 0) return;
      setScrollMemory(keyRef.current, el.scrollTop, el.scrollLeft);
    };

    const onScroll = () => {
      if (el.getClientRects().length === 0) return;
      userScrolledAfterMountRef.current = true;
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(flush);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (
        el.getClientRects().length > 0 &&
        (el.scrollTop > 0 || el.scrollLeft > 0 || userScrolledAfterMountRef.current)
      ) {
        setScrollMemory(memoryKey, el.scrollTop, el.scrollLeft);
      }
    };
  }, [ref, memoryKey, active, restoreKey]);
}
