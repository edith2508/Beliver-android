import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, RotateCcw, X } from 'lucide-react';
import { ProColorPicker, RainbowColorButton, useRecentColors } from '../common/ProColorPicker';

interface InlineSketchPadProps {
  onSaveSketch: (dataUrl: string) => void;
  onCancel: () => void;
}

const QUICK_COLORS = ['#ef4444', '#4f46e5', '#10b981', '#f59e0b', '#0f172a', '#ffffff'];

export function InlineSketchPad({ onSaveSketch, onCancel }: InlineSketchPadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [penColor, setPenColor] = useState('#ef4444');
  const [pickerOpen, setPickerOpen] = useState(false);
  const { recentColors, addRecentColor } = useRecentColors();
  const [penWidth, setPenWidth] = useState(3);
  const [eraserMode, setEraserMode] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(400, Math.round(rect.width * dpr));
    canvas.height = Math.round(192 * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, rect.width || 600, 192);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.strokeStyle = eraserMode ? '#ffffff' : penColor;
    ctx.lineWidth = eraserMode ? Math.max(10, penWidth * 3) : penWidth;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width || canvas.width, rect.height || canvas.height);
  };

  const saveAndInsert = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    onSaveSketch(dataUrl);
  };

  return (
    <div
      data-testid="inline-sketch-pad"
      className="no-print mx-3 mt-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 shadow-lg overflow-hidden shrink-0"
    >
      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 font-bold text-rose-600 dark:text-rose-400">
            <PenTool className="w-3.5 h-3.5" /> Quick Freehand Sketch
          </span>
          <div className="flex items-center gap-1">
            {QUICK_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Sketch pen color ${hex}`}
                onClick={() => {
                  setEraserMode(false);
                  setPenColor(hex);
                }}
                className={`w-4 h-4 rounded-full border cursor-pointer ${
                  !eraserMode && penColor === hex
                    ? 'ring-2 ring-indigo-500 border-white scale-110'
                    : 'border-slate-300'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            {recentColors
              .filter((rc) => !QUICK_COLORS.includes(rc.toLowerCase()))
              .slice(0, 2)
              .map((rc) => (
                <button
                  key={rc}
                  type="button"
                  aria-label={`Recent sketch color ${rc}`}
                  onClick={() => {
                    setEraserMode(false);
                    setPenColor(rc);
                  }}
                  className={`w-4 h-4 rounded-full border cursor-pointer ${
                    !eraserMode && penColor === rc
                      ? 'ring-2 ring-indigo-500 border-white scale-110'
                      : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: rc }}
                />
              ))}
            <div className="relative flex items-center">
              <RainbowColorButton
                size="sm"
                testId="sketch-pro-color-trigger"
                ariaLabel="Custom sketch pen color"
                color={penColor}
                active={pickerOpen}
                onClick={() => {
                  setEraserMode(false);
                  setPickerOpen((v) => !v);
                }}
              />
              {pickerOpen && (
                <>
                  <div
                    aria-hidden="true"
                    onClick={() => {
                      addRecentColor(penColor);
                      setPickerOpen(false);
                    }}
                    className="fixed inset-0 z-40"
                  />
                  <div className="fixed left-1/2 -translate-x-1/2 top-24 sm:absolute sm:left-0 sm:translate-x-0 sm:top-full sm:mt-2 z-50">
                    <ProColorPicker
                      testId="sketch-pro-color-picker"
                      value={penColor}
                      onChange={(nextCss) => {
                        setEraserMode(false);
                        setPenColor(nextCss);
                      }}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {[2, 4, 7].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPenWidth(w)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                  penWidth === w
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {w}px
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setEraserMode((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
              eraserMode
                ? 'bg-amber-100 text-amber-800 border-amber-300'
                : 'border-slate-200 dark:border-slate-700'
            }`}
          >
            <Eraser className="w-3 h-3" /> Eraser
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={clearCanvas}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Clear
          </button>
          <button
            type="button"
            onClick={saveAndInsert}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 cursor-pointer"
          >
            <Check className="w-3 h-3" /> Insert Sketch
          </button>
          <button
            type="button"
            aria-label="Close quick sketch pad"
            onClick={onCancel}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full h-48 block touch-none cursor-crosshair bg-white"
      />
    </div>
  );
}
