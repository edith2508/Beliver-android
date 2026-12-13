import React, { useEffect, useState } from 'react';
import {
  commitNumericDraftPure,
  parseInRangeNumericDraftPure,
  sanitizeNumericDraftPure,
} from '../../lib/numericInput';

export interface NumericDraftInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'min' | 'max' | 'step'
  > {
  value: number;
  min: number;
  max: number;
  step?: number;
  allowDecimal?: boolean;
  fallback?: number;
  onValueChange: (next: number) => void;
}

/**
 * Controlled numeric input with local string draft state while focused.
 * Solves the classic controlled <input type="number"> bug where clearing the
 * last digit snaps back to a fallback or "0", or prematurely clamps partial
 * multi-digit entries while typing.
 */
export function NumericDraftInput({
  value,
  min,
  max,
  step = 1,
  allowDecimal,
  fallback,
  onValueChange,
  onFocus,
  onBlur,
  onKeyDown,
  className = '',
  ...rest
}: NumericDraftInputProps) {
  const decimalEnabled = allowDecimal ?? !Number.isInteger(step);
  const safeFallback = fallback ?? value;

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() => (Number.isFinite(value) ? String(value) : ''));

  useEffect(() => {
    if (!focused) {
      setDraft(Number.isFinite(value) ? String(value) : '');
    }
  }, [value, focused]);

  const commitDraft = (rawDraft: string) => {
    const committed = commitNumericDraftPure(rawDraft, {
      min,
      max,
      allowDecimal: decimalEnabled,
      fallback: safeFallback,
    });
    if (committed !== value) {
      onValueChange(committed);
    }
    setDraft(String(committed));
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={decimalEnabled ? 'decimal' : 'numeric'}
      value={focused ? draft : Number.isFinite(value) ? String(value) : ''}
      onFocus={(e) => {
        setFocused(true);
        setDraft(Number.isFinite(value) ? String(value) : '');
        onFocus?.(e);
      }}
      onChange={(e) => {
        const sanitized = sanitizeNumericDraftPure(e.target.value, decimalEnabled);
        setDraft(sanitized);
        const liveValid = parseInRangeNumericDraftPure(sanitized, {
          min,
          max,
          allowDecimal: decimalEnabled,
        });
        if (liveValid !== null && liveValid !== value) {
          onValueChange(liveValid);
        }
      }}
      onBlur={(e) => {
        setFocused(false);
        commitDraft(draft);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft(draft);
        } else if (e.key === 'Escape') {
          setDraft(Number.isFinite(value) ? String(value) : '');
          setFocused(false);
          e.currentTarget.blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const base = commitNumericDraftPure(draft, {
            min,
            max,
            allowDecimal: decimalEnabled,
            fallback: safeFallback,
          });
          const delta = e.key === 'ArrowUp' ? step : -step;
          const next = Number(
            Math.min(max, Math.max(min, base + delta)).toFixed(decimalEnabled ? 2 : 0)
          );
          setDraft(String(next));
          if (next !== value) onValueChange(next);
        }
        onKeyDown?.(e);
      }}
      className={`tabular-nums ${className}`.trim()}
    />
  );
}
