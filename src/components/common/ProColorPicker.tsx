import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pipette, Plus } from 'lucide-react';
import {
  DEFAULT_QUICK_COLORS,
  formatCssColor,
  getContrastColor,
  GRID_COLOR_ROWS,
  hsvToRgb,
  parseCssColor,
  pushRecentColor,
  RECENT_COLORS_STORAGE_KEY,
  rgbToHsv,
} from '../../lib/colorEngine';

const RECENT_EVENT = 'beliver-recent-colors-updated';

function readStoredRecentColors(): string[] {
  if (typeof window === 'undefined') return [...DEFAULT_QUICK_COLORS];
  try {
    const raw = window.localStorage.getItem(RECENT_COLORS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_QUICK_COLORS];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter((c): c is string => typeof c === 'string').slice(0, 9);
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_QUICK_COLORS];
}

export function saveRecentColorGlobal(color: string): string[] {
  const next = pushRecentColor(readStoredRecentColors(), color, 9);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_COLORS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(RECENT_EVENT, { detail: next }));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function useRecentColors() {
  const [recentColors, setRecentColors] = useState<string[]>(() => readStoredRecentColors());

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent<string[]>).detail;
      if (Array.isArray(detail)) {
        setRecentColors(detail);
      } else {
        setRecentColors(readStoredRecentColors());
      }
    };
    window.addEventListener(RECENT_EVENT, onUpdate);
    return () => window.removeEventListener(RECENT_EVENT, onUpdate);
  }, []);

  const addRecentColor = (color: string) => {
    const next = saveRecentColorGlobal(color);
    setRecentColors(next);
  };

  return { recentColors, addRecentColor };
}

export interface RainbowColorButtonProps {
  color: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
  ariaLabel?: string;
  testId?: string;
  active?: boolean;
  size?: 'sm' | 'md';
  onMouseDown?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function RainbowColorButton({
  color,
  onClick,
  title = 'Open Color Picker (Grid & Ring)',
  ariaLabel = 'Open color picker',
  testId,
  active = false,
  size = 'md',
  onMouseDown,
}: RainbowColorButtonProps) {
  const dim = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      title={title}
      onMouseDown={onMouseDown}
      onClick={onClick}
      className={`${dim} rounded-full p-[2px] cursor-pointer transition-transform hover:scale-110 shrink-0 ${
        active ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
      }`}
      style={{
        background:
          'conic-gradient(from 0deg, #ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
      }}
    >
      <span
        className="w-full h-full rounded-full block border border-slate-900/50"
        style={{ backgroundColor: color || '#4f46e5' }}
      />
    </button>
  );
}

export interface ProColorPickerProps {
  value: string;
  onChange: (nextColor: string) => void;
  onCommitEnd?: () => void;
  allowAlpha?: boolean;
  preserveSelection?: boolean;
  extraFooter?: React.ReactNode;
  className?: string;
  testId?: string;
}

const CHECKER_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
  backgroundSize: '10px 10px',
  backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
  backgroundColor: '#f8fafc',
};

export function ProColorPicker({
  value,
  onChange,
  onCommitEnd,
  allowAlpha = true,
  preserveSelection = false,
  extraFooter,
  className = '',
  testId = 'pro-color-picker',
}: ProColorPickerProps) {
  const parsed = useMemo(() => parseCssColor(value), [value]);
  const initialHsv = useMemo(() => rgbToHsv(parsed.r, parsed.g, parsed.b), [parsed.r, parsed.g, parsed.b]);

  const [mode, setMode] = useState<'grid' | 'ring'>('grid');
  const [hsv, setHsv] = useState<{ h: number; s: number; v: number }>(initialHsv);
  const [alpha, setAlpha] = useState<number>(parsed.a);
  const [hexDraft, setHexDraft] = useState<string>(parsed.hex);

  const { recentColors, addRecentColor } = useRecentColors();
  const hexInputRef = useRef<HTMLInputElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const svBoxRef = useRef<HTMLDivElement | null>(null);
  const alphaTrackRef = useRef<HTMLDivElement | null>(null);
  const scrubbingGridRef = useRef(false);
  const isDraggingRef = useRef(false);
  const hsvRef = useRef(initialHsv);
  const alphaRef = useRef(parsed.a);
  const lastSwatchPointerTsRef = useRef(0);
  const onCommitEndRef = useRef(onCommitEnd);
  onCommitEndRef.current = onCommitEnd;

  useEffect(() => {
    if (isDraggingRef.current) return;
    const p = parseCssColor(value);
    const nextAlpha = allowAlpha ? p.a : 1;
    alphaRef.current = nextAlpha;
    setAlpha(nextAlpha);
    setHexDraft(p.hex);
    const nextHsv = rgbToHsv(p.r, p.g, p.b);
    setHsv((prev) => {
      const merged = {
        h: nextHsv.s === 0 ? prev.h : nextHsv.h,
        s: nextHsv.v === 0 ? prev.s : nextHsv.s,
        v: nextHsv.v,
      };
      hsvRef.current = merged;
      return merged;
    });
  }, [value, allowAlpha]);

  useEffect(() => {
    const stopScrub = () => {
      if (scrubbingGridRef.current) {
        scrubbingGridRef.current = false;
        onCommitEndRef.current?.();
      }
    };
    window.addEventListener('pointerup', stopScrub);
    return () => window.removeEventListener('pointerup', stopScrub);
  }, []);

  const preventFocusLoss = (e: React.MouseEvent | React.PointerEvent) => {
    if (preserveSelection) e.preventDefault();
  };

  const emitColor = (nextHsv: { h: number; s: number; v: number }, nextAlpha: number, commitRecent = false) => {
    const { r, g, b } = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v);
    const css = formatCssColor(r, g, b, allowAlpha ? nextAlpha : 1);
    setHexDraft(parseCssColor(css).hex);
    onChange(css);
    if (commitRecent) {
      addRecentColor(css);
      onCommitEndRef.current?.();
    }
  };

  const handleSelectSwatch = (swatchCss: string, recordRecent = true) => {
    const p = parseCssColor(swatchCss);
    const nextA = allowAlpha ? p.a : 1;
    const nextHsv = rgbToHsv(p.r, p.g, p.b);
    alphaRef.current = nextA;
    setHsv((prev) => {
      const merged = {
        h: nextHsv.s === 0 ? prev.h : nextHsv.h,
        s: nextHsv.s,
        v: nextHsv.v,
      };
      hsvRef.current = merged;
      return merged;
    });
    setAlpha(nextA);
    setHexDraft(p.hex);
    const formatted = formatCssColor(p.r, p.g, p.b, nextA);
    onChange(formatted);
    if (recordRecent) {
      addRecentColor(formatted);
      onCommitEndRef.current?.();
    }
  };

  const handleEyeDropper = async () => {
    const win = window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } };
    if (win.EyeDropper) {
      try {
        const dropper = new win.EyeDropper();
        const res = await dropper.open();
        if (res?.sRGBHex) {
          handleSelectSwatch(res.sRGBHex, true);
          return;
        }
      } catch {
        // user cancelled eyedropper
      }
    }
    hexInputRef.current?.focus();
    hexInputRef.current?.select();
  };

  // Ring hue pointer interaction
  const updateHueFromPointer = (clientX: number, clientY: number) => {
    const el = ringRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let deg = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const nextHsv = { ...hsvRef.current, h: Math.round(deg) % 360 };
    hsvRef.current = nextHsv;
    setHsv(nextHsv);
    emitColor(nextHsv, alphaRef.current, false);
  };

  const startRingDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-sv-box="true"]')) return;
    preventFocusLoss(e);
    e.stopPropagation();
    isDraggingRef.current = true;
    updateHueFromPointer(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => updateHueFromPointer(ev.clientX, ev.clientY);
    const onUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onCommitEndRef.current?.();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Inner Saturation / Value box drag
  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const el = svBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 100)));
    const v = Math.max(0, Math.min(100, Math.round((1 - (clientY - rect.top) / rect.height) * 100)));
    const nextHsv = { ...hsvRef.current, s, v };
    hsvRef.current = nextHsv;
    setHsv(nextHsv);
    emitColor(nextHsv, alphaRef.current, false);
  };

  const startSvDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    preventFocusLoss(e);
    e.stopPropagation();
    isDraggingRef.current = true;
    updateSvFromPointer(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => updateSvFromPointer(ev.clientX, ev.clientY);
    const onUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onCommitEndRef.current?.();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Alpha / Opacity slider drag
  const updateAlphaFromPointer = (clientX: number) => {
    const el = alphaTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0.08, Math.min(1, (clientX - rect.left) / rect.width));
    const rounded = Math.round(ratio * 100) / 100;
    alphaRef.current = rounded;
    setAlpha(rounded);
    emitColor(hsvRef.current, rounded, false);
  };

  const startAlphaDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    preventFocusLoss(e);
    e.stopPropagation();
    isDraggingRef.current = true;
    updateAlphaFromPointer(e.clientX);
    const onMove = (ev: PointerEvent) => updateAlphaFromPointer(ev.clientX);
    const onUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onCommitEndRef.current?.();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const liveRgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const liveCss = formatCssColor(liveRgb.r, liveRgb.g, liveRgb.b, allowAlpha ? alpha : 1);
  const solidHueCss = `hsl(${hsv.h}, 100%, 50%)`;
  const hueRad = ((hsv.h - 90) * Math.PI) / 180;
  const ringHandleRadius = 74;
  const ringHandleX = 88 + Math.cos(hueRad) * ringHandleRadius;
  const ringHandleY = 88 + Math.sin(hueRad) * ringHandleRadius;

  return (
    <div
      data-testid={testId}
      onMouseDown={(e) => {
        if (preserveSelection && (e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
      className={`w-[272px] rounded-2xl border border-slate-700/80 bg-[#25262b] text-slate-100 shadow-2xl p-3 space-y-3 select-none ${className}`}
    >
      {/* Top Bar: Eyedropper + Grid/Ring Switcher + Hex Input */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Pick color from screen or hex"
          onMouseDown={preventFocusLoss}
          onClick={() => void handleEyeDropper()}
          className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
          title="Eyedropper / Hex"
        >
          <Pipette className="w-3.5 h-3.5" />
        </button>

        <div className="inline-flex items-center p-0.5 rounded-full bg-black/35 border border-white/10">
          <button
            type="button"
            data-testid={`${testId}-tab-grid`}
            onMouseDown={preventFocusLoss}
            onClick={() => setMode('grid')}
            style={
              mode === 'grid'
                ? { backgroundColor: '#f1f5f9', color: '#0f172a' }
                : { color: '#cbd5e1' }
            }
            className="px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors"
          >
            Grid
          </button>
          <button
            type="button"
            data-testid={`${testId}-tab-ring`}
            onMouseDown={preventFocusLoss}
            onClick={() => setMode('ring')}
            style={
              mode === 'ring'
                ? { backgroundColor: '#f1f5f9', color: '#0f172a' }
                : { color: '#cbd5e1' }
            }
            className="px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors"
          >
            Ring
          </button>
        </div>

        <input
          ref={hexInputRef}
          type="text"
          data-transparent-input="true"
          aria-label="Hex color code"
          value={hexDraft}
          onChange={(e) => {
            const v = e.target.value;
            setHexDraft(v);
            const clean = v.trim();
            if (/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(clean)) {
              const normalizedHex = clean.startsWith('#') ? clean : `#${clean}`;
              handleSelectSwatch(normalizedHex, false);
            }
          }}
          onBlur={() => {
            setHexDraft(parsed.hex);
            onCommitEndRef.current?.();
          }}
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.35)', color: '#f1f5f9' }}
          className="w-[68px] px-1.5 py-1 rounded-lg border border-white/15 text-[10px] font-mono text-center focus:outline-none focus:border-indigo-400"
          maxLength={7}
        />
      </div>

      {/* Mode 1: 12x10 Reference Swatch Grid */}
      {mode === 'grid' && (
        <div
          data-testid={`${testId}-grid`}
          className="rounded-xl overflow-hidden border border-white/10 shadow-inner touch-none"
        >
          {GRID_COLOR_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-12">
              {row.map((hex) => {
                const isSelected = parsed.hex.toLowerCase() === hex.toLowerCase();
                const outlineColor = getContrastColor(hex);
                return (
                  <button
                    key={`${rIdx}-${hex}`}
                    type="button"
                    aria-label={`Color swatch ${hex}`}
                    data-color-hex={hex}
                    onMouseDown={preventFocusLoss}
                    onPointerDown={(e) => {
                      preventFocusLoss(e);
                      lastSwatchPointerTsRef.current = Date.now();
                      scrubbingGridRef.current = true;
                      handleSelectSwatch(hex, true);
                    }}
                    onClick={() => {
                      if (Date.now() - lastSwatchPointerTsRef.current < 350) return;
                      handleSelectSwatch(hex, true);
                    }}
                    onPointerEnter={() => {
                      if (scrubbingGridRef.current) {
                        handleSelectSwatch(hex, false);
                      }
                    }}
                    className="h-[19px] w-full cursor-pointer relative focus:outline-none"
                    style={{
                      backgroundColor: hex,
                      boxShadow: isSelected ? `inset 0 0 0 2px ${outlineColor}` : undefined,
                      zIndex: isSelected ? 2 : undefined,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Mode 2: Interactive Hue Ring + Inner SV Square */}
      {mode === 'ring' && (
        <div className="flex items-center justify-center py-1">
          <div
            ref={ringRef}
            data-testid={`${testId}-ring`}
            onPointerDown={startRingDrag}
            className="relative w-[176px] h-[176px] rounded-full cursor-crosshair flex items-center justify-center touch-none"
            style={{
              background:
                'conic-gradient(from 0deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
            }}
          >
            {/* Inner Dark Cutout Hole */}
            <div className="w-[126px] h-[126px] rounded-full bg-[#25262b] flex items-center justify-center shadow-inner">
              {/* Interactive Saturation / Value Square */}
              <div
                ref={svBoxRef}
                data-sv-box="true"
                onPointerDown={startSvDrag}
                className="relative w-[84px] h-[84px] rounded-lg overflow-hidden border border-white/20 cursor-crosshair touch-none"
                style={{ backgroundColor: solidHueCss }}
              >
                <div
                  className="absolute inset-0"
                  style={{ background: 'linear-gradient(to right, #ffffff, transparent)' }}
                />
                <div
                  className="absolute inset-0"
                  style={{ background: 'linear-gradient(to top, #000000, transparent)' }}
                />
                <span
                  className="absolute w-3 h-3 rounded-full border-2 border-white shadow-md -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                  style={{
                    left: `${hsv.s}%`,
                    top: `${100 - hsv.v}%`,
                    backgroundColor: parsed.hex,
                  }}
                />
              </div>
            </div>

            {/* Hue Ring Thumb */}
            <span
              className="absolute w-3.5 h-3.5 rounded-full border-2 border-white shadow-md -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{
                left: `${ringHandleX}px`,
                top: `${ringHandleY}px`,
                backgroundColor: solidHueCss,
              }}
            />
          </div>
        </div>
      )}

      {/* Transparency / Opacity Checkerboard Drag Bar */}
      {allowAlpha && (
        <div className="flex items-center gap-2">
          <div
            ref={alphaTrackRef}
            data-testid={`${testId}-alpha-slider`}
            onPointerDown={startAlphaDrag}
            className="relative flex-1 h-4 rounded-full overflow-hidden border border-white/15 cursor-ew-resize touch-none"
            style={CHECKER_STYLE}
            title="Drag to adjust color opacity"
          >
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(to right, rgba(${liveRgb.r}, ${liveRgb.g}, ${liveRgb.b}, 0), rgb(${liveRgb.r}, ${liveRgb.g}, ${liveRgb.b}))`,
              }}
            />
            <span
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border border-slate-900/50 shadow pointer-events-none"
              style={{ left: `${Math.max(5, Math.min(95, alpha * 100))}%`, backgroundColor: '#ffffff' }}
            />
          </div>
          <span className="text-[10px] font-mono tabular-nums text-slate-300 w-8 text-right">
            {Math.round(alpha * 100)}%
          </span>
        </div>
      )}

      {/* Bottom Preview Square + 2 Rows of Quick & Recently Used Circular Swatches + Pin Button */}
      <div className="pt-2.5 border-t border-white/10 flex items-center gap-3">
        <div
          className="w-11 h-11 rounded-xl border border-white/20 overflow-hidden shrink-0 shadow-inner"
          style={CHECKER_STYLE}
          title={`Selected: ${liveCss}`}
        >
          <div className="w-full h-full" style={{ backgroundColor: liveCss }} />
        </div>

        <div className="grid grid-cols-5 gap-1.5 flex-1">
          {recentColors.slice(0, 9).map((swatch, idx) => {
            const isActive = swatch.toLowerCase() === liveCss.toLowerCase();
            return (
              <button
                key={`${idx}-${swatch}`}
                type="button"
                aria-label={`Recent color ${swatch}`}
                onMouseDown={preventFocusLoss}
                onClick={() => handleSelectSwatch(swatch, true)}
                className={`w-6 h-6 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                  isActive
                    ? 'ring-2 ring-white border-slate-900 scale-105'
                    : 'border-white/25'
                }`}
                style={{ backgroundColor: swatch }}
                title={`Quick / Recent: ${swatch}`}
              />
            );
          })}
          <button
            type="button"
            aria-label="Pin current color to quick swatches"
            data-testid={`${testId}-pin-btn`}
            onMouseDown={preventFocusLoss}
            onClick={() => addRecentColor(liveCss)}
            style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
            className="w-6 h-6 rounded-full hover:opacity-90 flex items-center justify-center cursor-pointer shadow-xs transition-transform hover:scale-110"
            title="Save current color to recent quick swatches"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {extraFooter && <div className="pt-1 border-t border-white/10">{extraFooter}</div>}
    </div>
  );
}
