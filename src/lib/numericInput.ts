export interface NumericDraftConstraints {
  min: number;
  max: number;
  allowDecimal?: boolean;
  fallback: number;
}

/**
 * Cleans user keystrokes for a numeric draft string while allowing an empty
 * string or in-progress decimal (e.g. "", "0.", "8.") so the user can always
 * clear the last digit cleanly without it snapping back.
 */
export function sanitizeNumericDraftPure(raw: string, allowDecimal = false): string {
  const trimmed = raw.replace(/\s+/g, '');
  if (!trimmed) return '';
  if (!allowDecimal) {
    return trimmed.replace(/[^0-9]/g, '');
  }
  let seenDot = false;
  let out = '';
  for (const ch of trimmed) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !seenDot) {
      seenDot = true;
      out += ch;
    }
  }
  return out;
}

/**
 * Parses an in-progress numeric draft only when it represents a complete,
 * finite number strictly within [min, max]. Returns null for empty drafts,
 * trailing decimal points ("8."), or out-of-range intermediate values (e.g. "1"
 * while typing "100" when min=15) so live typing is never interrupted.
 */
export function parseInRangeNumericDraftPure(
  draft: string,
  constraints: Pick<NumericDraftConstraints, 'min' | 'max' | 'allowDecimal'>
): number | null {
  const cleaned = draft.trim();
  if (!cleaned || cleaned === '.' || cleaned.endsWith('.')) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  const normalized = constraints.allowDecimal ? parsed : Math.round(parsed);
  if (normalized < constraints.min || normalized > constraints.max) return null;
  return normalized;
}

/**
 * Finalizes a numeric draft on blur or Enter, clamping to [min, max] or
 * returning the safe clamped fallback if the field was left empty or invalid.
 */
export function commitNumericDraftPure(
  draft: string,
  constraints: NumericDraftConstraints
): number {
  const cleaned = draft.trim();
  const safeFallback = Math.min(
    constraints.max,
    Math.max(
      constraints.min,
      constraints.allowDecimal ? constraints.fallback : Math.round(constraints.fallback)
    )
  );
  if (!cleaned || cleaned === '.') return safeFallback;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return safeFallback;
  const normalized = constraints.allowDecimal ? parsed : Math.round(parsed);
  return Math.min(constraints.max, Math.max(constraints.min, normalized));
}
