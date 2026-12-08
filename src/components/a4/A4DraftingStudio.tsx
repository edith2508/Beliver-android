import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { blobToBase64, isNativeAndroid, saveOrShareFileNative } from '../../lib/androidBridge';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Axis3d,
  Braces,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Compass,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  FilePlus2,
  Grid3x3,
  Hand,
  Hash,
  Highlighter,
  Lasso,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Minus,
  MousePointer2,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  ScrollText,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Square,
  Stamp,
  Star,
  StickyNote,
  Trash2,
  Triangle,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  A4_SHAPE_AND_SYMBOL_TOOLS,
  A4_TINT_HEX,
  applyHandleTransformToStroke,
  computeAngleDegrees,
  computeRealPaperPreviewMetrics,
  detectAutoShapeFromStroke,
  drawPaperTemplateGuides,
  eraseStrokesBySegment,
  findElementsInsideLasso,
  findHitStroke,
  getCurveControlPoint,
  getHandlePositionsForStroke,
  getNextStepBadgeNumber,
  getStrokeBox,
  getTemplateForPage,
  hitTestSelectionHandle,
  isConnectorTool,
  isShapeOrSymbolTool,
  rotatePointAround,
  snapPointToGrid,
  type A4ResizeHandle,
} from '../../lib/a4CanvasEngine';
import { exportA4PagesToPdf } from '../../lib/pdfExport';
import { computeClampedPopoverPosition, type ClampedPopoverPosition } from '../../lib/richTextTools';
import { getA4StudioMemory, patchA4StudioMemory } from '../../lib/sectionMemory';
import { useScrollMemory } from '../../lib/useScrollMemory';
import { ProColorPicker, RainbowColorButton, useRecentColors } from '../common/ProColorPicker';
import type {
  A4Page,
  A4PaperTint,
  A4Stroke,
  A4StrokeTool,
  A4TemplateId,
  A4TextItem,
} from '../../types/study';

export interface A4DraftingStudioProps {
  noteId: string;
  mode?: 'fullscreen' | 'split' | 'canvas';
  onToggleMode?: () => void;
  onInsertImageToNote?: (dataUrl: string) => void;
  onInsertAllPagesToNote?: (dataUrls: string[]) => void;
  onClose?: () => void;
}

type ActiveTool = A4StrokeTool | 'text' | 'sticky' | 'formula' | 'step';

interface SelectedA4Object {
  type: 'stroke' | 'text';
  id: string;
}

interface SelectedA4Group {
  strokeIds: string[];
  textIds: string[];
}

const NIB_PRESETS: Array<{ id: string; label: string; width: number }> = [
  { id: 'fine', label: 'Fine', width: 1.5 },
  { id: 'med', label: 'Med', width: 2.5 },
  { id: 'bold', label: 'Bold', width: 5 },
  { id: 'brush', label: 'Brush', width: 12 },
];

const PEN_COLORS = [
  '#0f172a',
  '#4f46e5',
  '#dc2626',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0284c7',
  '#ec4899',
];

const PAPER_TINTS: Array<{ id: A4PaperTint; label: string; hex: string }> = [
  { id: 'white', label: 'Pure White', hex: A4_TINT_HEX.white },
  { id: 'cream', label: 'Warm Cream', hex: A4_TINT_HEX.cream },
  { id: 'ice', label: 'Cool Ice', hex: A4_TINT_HEX.ice },
  { id: 'mint', label: 'Soft Mint', hex: A4_TINT_HEX.mint },
];

const PAPER_TEMPLATES: Array<{ id: A4TemplateId; label: string }> = [
  { id: 'ruled', label: 'Ruled' },
  { id: 'grid', label: 'Grid' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'blank', label: 'Blank' },
  { id: 'cornell', label: 'Cornell' },
  { id: 'legal', label: 'Legal' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'ledger', label: 'Ledger' },
];

const SYMBOL_SWAP_OPTIONS: Array<{ id: A4StrokeTool; label: string }> = [
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'darrow', label: '2-Way Arrow' },
  { id: 'curve', label: 'Arc Curve' },
  { id: 'angle', label: 'Angle Measure' },
  { id: 'rect', label: 'Rectangle' },
  { id: 'rrect', label: 'Rounded Box' },
  { id: 'circle', label: 'Circle / Oval' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'star', label: 'Star' },
  { id: 'check', label: 'Checkmark' },
  { id: 'cross', label: 'Cross Mark' },
  { id: 'brace', label: 'Curly Brace' },
  { id: 'callout', label: 'Callout Bubble' },
  { id: 'axes', label: 'XY Axes' },
];

function getLegacyBgFromTemplate(tpl: A4TemplateId): A4Page['background'] {
  if (tpl === 'ruled' || tpl === 'cornell' || tpl === 'legal') return 'lined';
  if (tpl === 'dotted') return 'dots';
  if (tpl === 'blank') return 'blank';
  return 'grid';
}

function getTextItemBounds(item: A4TextItem): { x: number; y: number; w: number; h: number } {
  const lines = item.text.split('\n');
  if (item.kind === 'step') {
    return { x: item.x - 16, y: item.y - 16, w: 32, h: 32 };
  }
  if (item.kind === 'sticky') {
    const headerExtra = item.header ? 22 : 0;
    const estCharW = Math.max(7.2, item.fontSize * 0.62);
    const w = Math.max(
      175,
      Math.min(340, Math.max(...lines.map((l) => l.length * estCharW), (item.header?.length || 0) * 8.2) + 32)
    );
    const h = Math.max(68, lines.length * (item.fontSize + 5) + 26 + headerExtra);
    return { x: item.x, y: item.y, w, h };
  }
  if (item.kind === 'formula') {
    const maxLen = Math.max(...lines.map((l) => l.length), item.header?.length || 0);
    const w = Math.max(130, maxLen * (item.fontSize * 0.62) + 28);
    const headerExtra = item.header ? 18 : 0;
    const h = lines.length * (item.fontSize + 5) + 18 + headerExtra;
    return { x: item.x, y: item.y - item.fontSize, w, h };
  }
  if (item.kind === 'stamp') {
    const w = Math.max(90, item.text.length * 8.5 + 24);
    return { x: item.x, y: item.y - 18, w, h: 28 };
  }
  const maxLen = Math.max(...lines.map((l) => l.length), 4);
  const w = Math.max(60, maxLen * (item.fontSize * 0.56) + 12);
  const h = lines.length * (item.fontSize + 5) + 8;
  return { x: item.x - 4, y: item.y - item.fontSize, w, h };
}

function renderFreehandCurve(
  targetCtx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number; p?: number }>,
  baseWidth: number,
  mode: 'smooth' | 'fountain' | 'pencil'
) {
  if (points.length === 0) return;
  if (points.length === 1) {
    targetCtx.beginPath();
    targetCtx.arc(points[0].x, points[0].y, Math.max(0.75, baseWidth * 0.5), 0, Math.PI * 2);
    targetCtx.fillStyle = targetCtx.strokeStyle;
    targetCtx.fill();
    return;
  }

  if (mode === 'fountain') {
    for (let i = 1; i < points.length; i += 1) {
      const p0 = points[i - 1];
      const p1 = points[i];
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const speedFactor = Math.max(0.55, Math.min(1.42, 1.32 - dist * 0.02));
      const pressure = p1.p !== undefined ? 0.5 + p1.p * 0.9 : 1;
      const midX = (p0.x + p1.x) * 0.5;
      const midY = (p0.y + p1.y) * 0.5;
      const prevMidX = i === 1 ? p0.x : (points[i - 2].x + p0.x) * 0.5;
      const prevMidY = i === 1 ? p0.y : (points[i - 2].y + p0.y) * 0.5;
      targetCtx.beginPath();
      targetCtx.lineWidth = Math.max(1.1, baseWidth * 1.15 * speedFactor * pressure);
      targetCtx.moveTo(prevMidX, prevMidY);
      targetCtx.quadraticCurveTo(p0.x, p0.y, midX, midY);
      targetCtx.stroke();
    }
    return;
  }

  if (mode === 'pencil') {
    targetCtx.save();
    targetCtx.globalAlpha = 0.78;
    targetCtx.lineWidth = Math.max(0.9, baseWidth * 0.92);
    targetCtx.beginPath();
    targetCtx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i += 1) {
      const mx = (points[i].x + points[i + 1].x) * 0.5;
      const my = (points[i].y + points[i + 1].y) * 0.5;
      targetCtx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
    }
    const last = points[points.length - 1];
    targetCtx.lineTo(last.x, last.y);
    targetCtx.stroke();

    // Subtle graphite tooth pass
    targetCtx.globalAlpha = 0.24;
    targetCtx.setLineDash([1.6, 2.4]);
    targetCtx.lineWidth = Math.max(1.2, baseWidth * 1.18);
    targetCtx.stroke();
    targetCtx.restore();
    return;
  }

  targetCtx.beginPath();
  targetCtx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i += 1) {
    const mx = (points[i].x + points[i + 1].x) * 0.5;
    const my = (points[i].y + points[i + 1].y) * 0.5;
    targetCtx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
  }
  const tail = points[points.length - 1];
  targetCtx.lineTo(tail.x, tail.y);
  targetCtx.stroke();
}

function renderStrokeToContext(targetCtx: CanvasRenderingContext2D, s: A4Stroke) {
  if (!s.points || s.points.length === 0) return;
  targetCtx.save();
  targetCtx.lineCap = 'round';
  targetCtx.lineJoin = 'round';

  if (s.dash === 'dashed') targetCtx.setLineDash([10, 7]);
  else if (s.dash === 'dotted') targetCtx.setLineDash([3, 6]);

  if (s.tool === 'eraser') {
    targetCtx.globalCompositeOperation = 'destination-out';
    targetCtx.strokeStyle = 'rgba(0,0,0,1)';
    targetCtx.lineWidth = Math.max(12, s.width * 4.5);
  } else if (s.tool === 'highlighter') {
    targetCtx.globalAlpha = 0.28;
    targetCtx.strokeStyle = s.color;
    targetCtx.lineWidth = Math.max(14, s.width * 4);
  } else if (s.tool === 'marker') {
    targetCtx.globalAlpha = 0.86;
    targetCtx.strokeStyle = s.color;
    targetCtx.lineWidth = Math.max(5, s.width * 1.8);
  } else if (s.tool === 'fountain') {
    targetCtx.strokeStyle = s.color;
    targetCtx.lineWidth = Math.max(1.5, s.width * 1.15);
  } else {
    targetCtx.strokeStyle = s.color;
    targetCtx.lineWidth = s.width;
  }

  if (s.opacity !== undefined && s.tool !== 'eraser') {
    targetCtx.globalAlpha *= Math.max(0.1, Math.min(1, s.opacity));
  }

  const a = s.points[0];
  const b = s.points[s.points.length - 1];

  // Apply rotation for area symbols/shapes
  if (s.rotation && !isConnectorTool(s.tool) && isShapeOrSymbolTool(s.tool)) {
    const box = getStrokeBox(s);
    if (box) {
      targetCtx.translate(box.cx, box.cy);
      targetCtx.rotate((s.rotation * Math.PI) / 180);
      targetCtx.translate(-box.cx, -box.cy);
    }
  }

  const drawArrowHead = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const headLen = Math.max(10, s.width * 3.4);
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    targetCtx.beginPath();
    targetCtx.moveTo(to.x, to.y);
    targetCtx.lineTo(
      to.x - headLen * Math.cos(angle - Math.PI / 6),
      to.y - headLen * Math.sin(angle - Math.PI / 6)
    );
    targetCtx.moveTo(to.x, to.y);
    targetCtx.lineTo(
      to.x - headLen * Math.cos(angle + Math.PI / 6),
      to.y - headLen * Math.sin(angle + Math.PI / 6)
    );
    targetCtx.stroke();
  };

  const applyOptionalFill = () => {
    if (!s.filled) return;
    targetCtx.save();
    targetCtx.globalAlpha = 0.16;
    targetCtx.fillStyle = s.color;
    targetCtx.fill();
    targetCtx.restore();
  };

  const rx = Math.min(a.x, b.x);
  const ry = Math.min(a.y, b.y);
  const rw = Math.max(4, Math.abs(b.x - a.x));
  const rh = Math.max(4, Math.abs(b.y - a.y));
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;

  if (s.tool === 'line' && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(a.x, a.y);
    targetCtx.lineTo(b.x, b.y);
    targetCtx.stroke();
  } else if ((s.tool === 'arrow' || s.tool === 'darrow') && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(a.x, a.y);
    targetCtx.lineTo(b.x, b.y);
    targetCtx.stroke();
    targetCtx.setLineDash([]);
    drawArrowHead(a, b);
    if (s.tool === 'darrow') drawArrowHead(b, a);
  } else if (s.tool === 'curve' && s.points.length >= 2) {
    const cp = getCurveControlPoint(a, b);
    targetCtx.beginPath();
    targetCtx.moveTo(a.x, a.y);
    targetCtx.quadraticCurveTo(cp.x, cp.y, b.x, b.y);
    targetCtx.stroke();
    targetCtx.setLineDash([]);
    drawArrowHead(cp, b);
  } else if (s.tool === 'angle' && s.points.length >= 2) {
    const rayLen = Math.max(24, Math.hypot(b.x - a.x, b.y - a.y));
    const arcR = Math.min(48, Math.max(18, rayLen * 0.42));
    const angleInfo = computeAngleDegrees(a, b);
    // Horizontal reference leg
    targetCtx.save();
    targetCtx.setLineDash([4, 4]);
    targetCtx.globalAlpha *= 0.6;
    targetCtx.beginPath();
    targetCtx.moveTo(a.x, a.y);
    targetCtx.lineTo(a.x + Math.max(38, rayLen * 0.65), a.y);
    targetCtx.stroke();
    targetCtx.restore();
    // Main ray
    targetCtx.beginPath();
    targetCtx.moveTo(a.x, a.y);
    targetCtx.lineTo(b.x, b.y);
    targetCtx.stroke();
    // Protractor arc
    const rayRad = Math.atan2(b.y - a.y, b.x - a.x);
    targetCtx.beginPath();
    targetCtx.arc(a.x, a.y, arcR, 0, rayRad, rayRad < 0);
    targetCtx.stroke();
    // Degree badge readout
    targetCtx.save();
    targetCtx.setLineDash([]);
    targetCtx.font = '800 12px "JetBrains Mono", monospace';
    targetCtx.textAlign = 'left';
    targetCtx.textBaseline = 'middle';
    const badgeX = a.x + arcR + 8;
    const badgeY = a.y - 12;
    const lblW = targetCtx.measureText(angleInfo.label).width;
    targetCtx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    targetCtx.strokeStyle = s.color;
    targetCtx.lineWidth = 1.2;
    targetCtx.beginPath();
    targetCtx.roundRect(badgeX - 5, badgeY - 10, lblW + 10, 20, 5);
    targetCtx.fill();
    targetCtx.stroke();
    targetCtx.fillStyle = s.color;
    targetCtx.fillText(angleInfo.label, badgeX, badgeY);
    targetCtx.restore();
  } else if (s.tool === 'rect' && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.rect(rx, ry, rw, rh);
    applyOptionalFill();
    targetCtx.stroke();
  } else if (s.tool === 'rrect' && s.points.length >= 2) {
    const rad = Math.min(16, rw / 4, rh / 4);
    targetCtx.beginPath();
    targetCtx.roundRect(rx, ry, rw, rh, rad);
    applyOptionalFill();
    targetCtx.stroke();
  } else if (s.tool === 'circle' && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.ellipse(cx, cy, Math.max(2, rw / 2), Math.max(2, rh / 2), 0, 0, Math.PI * 2);
    applyOptionalFill();
    targetCtx.stroke();
  } else if (s.tool === 'triangle' && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(cx, ry);
    targetCtx.lineTo(rx + rw, ry + rh);
    targetCtx.lineTo(rx, ry + rh);
    targetCtx.closePath();
    applyOptionalFill();
    targetCtx.stroke();
  } else if (s.tool === 'diamond' && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(cx, ry);
    targetCtx.lineTo(rx + rw, cy);
    targetCtx.lineTo(cx, ry + rh);
    targetCtx.lineTo(rx, cy);
    targetCtx.closePath();
    applyOptionalFill();
    targetCtx.stroke();
  } else if (s.tool === 'star' && s.points.length >= 2) {
    const outerR = Math.min(rw, rh) * 0.5;
    const innerR = outerR * 0.42;
    targetCtx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = cx + r * Math.cos(angle);
      const py = cy + r * Math.sin(angle);
      if (i === 0) targetCtx.moveTo(px, py);
      else targetCtx.lineTo(px, py);
    }
    targetCtx.closePath();
    applyOptionalFill();
    targetCtx.stroke();
  } else if (s.tool === 'check' && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(rx + rw * 0.14, ry + rh * 0.54);
    targetCtx.lineTo(rx + rw * 0.42, ry + rh * 0.84);
    targetCtx.lineTo(rx + rw * 0.88, ry + rh * 0.18);
    targetCtx.stroke();
  } else if (s.tool === 'cross' && s.points.length >= 2) {
    targetCtx.beginPath();
    targetCtx.moveTo(rx + rw * 0.16, ry + rh * 0.16);
    targetCtx.lineTo(rx + rw * 0.84, ry + rh * 0.84);
    targetCtx.moveTo(rx + rw * 0.84, ry + rh * 0.16);
    targetCtx.lineTo(rx + rw * 0.16, ry + rh * 0.84);
    targetCtx.stroke();
  } else if (s.tool === 'brace' && s.points.length >= 2) {
    const xLeft = rx + rw * 0.25;
    const xMid = rx + rw * 0.55;
    const xRight = rx + rw * 0.85;
    targetCtx.beginPath();
    targetCtx.moveTo(xRight, ry);
    targetCtx.quadraticCurveTo(xMid, ry, xMid, ry + rh * 0.25);
    targetCtx.lineTo(xMid, cy - rh * 0.08);
    targetCtx.quadraticCurveTo(xMid, cy, xLeft, cy);
    targetCtx.quadraticCurveTo(xMid, cy, xMid, cy + rh * 0.08);
    targetCtx.lineTo(xMid, ry + rh * 0.75);
    targetCtx.quadraticCurveTo(xMid, ry + rh, xRight, ry + rh);
    targetCtx.stroke();
  } else if (s.tool === 'callout' && s.points.length >= 2) {
    const bodyH = Math.max(16, rh * 0.76);
    const tailY = ry + rh;
    const rad = Math.min(12, rw * 0.18, bodyH * 0.3);
    targetCtx.beginPath();
    targetCtx.moveTo(rx + rad, ry);
    targetCtx.lineTo(rx + rw - rad, ry);
    targetCtx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
    targetCtx.lineTo(rx + rw, ry + bodyH - rad);
    targetCtx.quadraticCurveTo(rx + rw, ry + bodyH, rx + rw - rad, ry + bodyH);
    targetCtx.lineTo(rx + rw * 0.36, ry + bodyH);
    targetCtx.lineTo(rx + rw * 0.18, tailY);
    targetCtx.lineTo(rx + rw * 0.2, ry + bodyH);
    targetCtx.lineTo(rx + rad, ry + bodyH);
    targetCtx.quadraticCurveTo(rx, ry + bodyH, rx, ry + bodyH - rad);
    targetCtx.lineTo(rx, ry + rad);
    targetCtx.quadraticCurveTo(rx, ry, rx + rad, ry);
    targetCtx.closePath();
    applyOptionalFill();
    targetCtx.stroke();
  } else if (s.tool === 'axes' && s.points.length >= 2) {
    const originX = rx + rw * 0.14;
    const originY = ry + rh * 0.86;
    targetCtx.beginPath();
    targetCtx.moveTo(originX, ry + rh);
    targetCtx.lineTo(originX, ry);
    targetCtx.moveTo(rx, originY);
    targetCtx.lineTo(rx + rw, originY);
    targetCtx.stroke();
    targetCtx.setLineDash([]);
    drawArrowHead({ x: originX, y: originY }, { x: originX, y: ry });
    drawArrowHead({ x: originX, y: originY }, { x: rx + rw, y: originY });
    // Axis tick marks
    targetCtx.lineWidth = Math.max(1, s.width * 0.75);
    const xStep = Math.max(18, rw / 5);
    for (let tx = originX + xStep; tx < rx + rw - 14; tx += xStep) {
      targetCtx.beginPath();
      targetCtx.moveTo(tx, originY - 4);
      targetCtx.lineTo(tx, originY + 4);
      targetCtx.stroke();
    }
    const yStep = Math.max(18, rh / 5);
    for (let ty = originY - yStep; ty > ry + 14; ty -= yStep) {
      targetCtx.beginPath();
      targetCtx.moveTo(originX - 4, ty);
      targetCtx.lineTo(originX + 4, ty);
      targetCtx.stroke();
    }
  } else if (s.tool === 'fountain') {
    renderFreehandCurve(targetCtx, s.points, s.width, 'fountain');
  } else if (s.tool === 'pencil') {
    renderFreehandCurve(targetCtx, s.points, s.width, 'pencil');
  } else {
    renderFreehandCurve(targetCtx, s.points, s.width, 'smooth');
  }

  // Render optional custom label inside / beside symbol or shape
  if (s.label && isShapeOrSymbolTool(s.tool)) {
    targetCtx.setLineDash([]);
    targetCtx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'middle';
    const labelX = isConnectorTool(s.tool) ? (a.x + b.x) / 2 : cx;
    const labelY =
      s.tool === 'callout'
        ? ry + Math.max(16, rh * 0.76) * 0.5
        : isConnectorTool(s.tool)
          ? (a.y + b.y) / 2 - 12
          : cy;
    const textW = targetCtx.measureText(s.label).width;
    targetCtx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    targetCtx.beginPath();
    targetCtx.roundRect(labelX - textW / 2 - 6, labelY - 10, textW + 12, 20, 5);
    targetCtx.fill();
    targetCtx.fillStyle = s.color;
    targetCtx.fillText(s.label, labelX, labelY);
  }

  targetCtx.restore();
}

function drawTextItemsLayer(ctx: CanvasRenderingContext2D, page: A4Page) {
  for (const item of page.textItems || []) {
    ctx.save();
    ctx.font =
      item.kind === 'formula'
        ? `600 ${item.fontSize}px ui-monospace, SFMono-Regular, monospace`
        : item.kind === 'stamp'
          ? '800 13px Plus Jakarta Sans, sans-serif'
          : `600 ${item.fontSize}px Plus Jakarta Sans, sans-serif`;

    if (item.kind === 'sticky') {
      const bounds = getTextItemBounds(item);
      const lines = item.text.split('\n');
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bounds.x, bounds.y, bounds.w, bounds.h, 8);
      ctx.fill();
      ctx.stroke();
      let startY = item.y + 22;
      if (item.header) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.roundRect(bounds.x, bounds.y, bounds.w, 22, [8, 8, 0, 0]);
        ctx.fill();
        ctx.fillStyle = '#854d0e';
        ctx.font = '800 11px Plus Jakarta Sans, sans-serif';
        ctx.fillText(item.header.toUpperCase(), item.x + 12, item.y + 15);
        ctx.font = `600 ${item.fontSize}px Plus Jakarta Sans, sans-serif`;
        startY += 20;
      }
      ctx.fillStyle = '#713f12';
      const maxTextW = Math.max(60, bounds.w - 24);
      lines.forEach((line, i) => ctx.fillText(line, item.x + 12, startY + i * (item.fontSize + 5), maxTextW));
    } else if (item.kind === 'formula') {
      const lines = item.text.split('\n');
      const padX = 12;
      const metrics = lines.map((l) => ctx.measureText(l).width);
      const headerWidth = item.header ? ctx.measureText(item.header).width : 0;
      const bw = Math.max(120, Math.max(...metrics, headerWidth) + padX * 2);
      const headerExtra = item.header ? 18 : 0;
      const bh = lines.length * (item.fontSize + 5) + 14 + headerExtra;
      ctx.fillStyle = '#eef2ff';
      ctx.strokeStyle = item.color && item.color !== '#0f172a' ? item.color : '#6366f1';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(item.x, item.y - item.fontSize, bw, bh, 7);
      ctx.fill();
      ctx.stroke();
      let offsetY = item.y + 2;
      if (item.header) {
        ctx.fillStyle = '#4338ca';
        ctx.font = '800 10px Plus Jakarta Sans, sans-serif';
        ctx.fillText(item.header.toUpperCase(), item.x + padX, item.y - item.fontSize + 13);
        ctx.font = `600 ${item.fontSize}px ui-monospace, SFMono-Regular, monospace`;
        offsetY += 16;
      }
      ctx.fillStyle = '#1e1b4b';
      lines.forEach((line, i) => ctx.fillText(line, item.x + padX, offsetY + i * (item.fontSize + 5)));
    } else if (item.kind === 'step') {
      ctx.fillStyle = item.color || '#4f46e5';
      ctx.beginPath();
      ctx.arc(item.x, item.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.text, item.x, item.y + 0.5);
    } else if (item.kind === 'stamp') {
      const wStamp = ctx.measureText(item.text).width + 22;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(item.x, item.y - 18, wStamp, 26, 6);
      ctx.stroke();
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x + 11, item.y);
    } else {
      ctx.fillStyle = item.color;
      item.text.split('\n').forEach((line, i) => {
        ctx.fillText(line, item.x, item.y + i * (item.fontSize + 5));
      });
    }
    ctx.restore();
  }
}

function getGroupBoundingBox(
  strokes: A4Stroke[],
  textItems: A4TextItem[],
  group: SelectedA4Group | null | undefined
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!group || (group.strokeIds.length === 0 && group.textIds.length === 0)) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const strokeSet = new Set(group.strokeIds);
  const textSet = new Set(group.textIds);

  for (const s of strokes) {
    if (!strokeSet.has(s.id)) continue;
    const box = getStrokeBox(s);
    if (!box) continue;
    minX = Math.min(minX, box.minX - box.pad);
    minY = Math.min(minY, box.minY - box.pad);
    maxX = Math.max(maxX, box.maxX + box.pad);
    maxY = Math.max(maxY, box.maxY + box.pad);
  }
  for (const t of textItems) {
    if (!textSet.has(t.id)) continue;
    const b = getTextItemBounds(t);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

function drawSelectionAndEraseOverlays(
  ctx: CanvasRenderingContext2D,
  strokes: A4Stroke[],
  textItems: A4TextItem[],
  selectedObject?: SelectedA4Object | null,
  hoveredEraseStrokeId?: string | null,
  laserPoints?: Array<{ x: number; y: number }> | null,
  lassoPoints?: Array<{ x: number; y: number }> | null,
  selectedGroupIds?: SelectedA4Group | null
) {
  if (hoveredEraseStrokeId) {
    const target = strokes.find((s) => s.id === hoveredEraseStrokeId);
    const box = target ? getStrokeBox(target) : null;
    if (target && box) {
      ctx.save();
      if (target.rotation && !isConnectorTool(target.tool)) {
        ctx.translate(box.cx, box.cy);
        ctx.rotate((target.rotation * Math.PI) / 180);
        ctx.translate(-box.cx, -box.cy);
      }
      ctx.strokeStyle = '#f43f5e';
      ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(box.minX - box.pad, box.minY - box.pad, box.w + box.pad * 2, box.h + box.pad * 2);
      ctx.strokeRect(box.minX - box.pad, box.minY - box.pad, box.w + box.pad * 2, box.h + box.pad * 2);
      ctx.restore();
    }
  }

  const groupBox = getGroupBoundingBox(strokes, textItems, selectedGroupIds);
  if (groupBox) {
    ctx.save();
    ctx.strokeStyle = '#06b6d4';
    ctx.fillStyle = 'rgba(6, 182, 212, 0.07)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4]);
    const pad = 8;
    ctx.fillRect(
      groupBox.minX - pad,
      groupBox.minY - pad,
      groupBox.maxX - groupBox.minX + pad * 2,
      groupBox.maxY - groupBox.minY + pad * 2
    );
    ctx.strokeRect(
      groupBox.minX - pad,
      groupBox.minY - pad,
      groupBox.maxX - groupBox.minX + pad * 2,
      groupBox.maxY - groupBox.minY + pad * 2
    );
    ctx.restore();
  }

  if (lassoPoints && lassoPoints.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#06b6d4';
    ctx.fillStyle = 'rgba(6, 182, 212, 0.1)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
    for (let i = 1; i < lassoPoints.length; i += 1) {
      ctx.lineTo(lassoPoints[i].x, lassoPoints[i].y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (selectedObject) {
    if (selectedObject.type === 'stroke') {
      const s = strokes.find((st) => st.id === selectedObject.id);
      const box = s ? getStrokeBox(s) : null;
      if (s && box) {
        ctx.save();
        if (!isConnectorTool(s.tool)) {
          ctx.save();
          if (s.rotation) {
            ctx.translate(box.cx, box.cy);
            ctx.rotate((s.rotation * Math.PI) / 180);
            ctx.translate(-box.cx, -box.cy);
          }
          ctx.strokeStyle = '#4f46e5';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          ctx.strokeRect(box.minX - box.pad, box.minY - box.pad, box.w + box.pad * 2, box.h + box.pad * 2);
          ctx.setLineDash([]);
          const rotHandleTop = rotatePointAround({ x: box.cx, y: box.minY - box.pad }, { x: box.cx, y: box.cy }, 0);
          ctx.beginPath();
          ctx.moveTo(rotHandleTop.x, rotHandleTop.y);
          ctx.lineTo(rotHandleTop.x, rotHandleTop.y - 24);
          ctx.stroke();
          ctx.restore();
        }
        const handles = getHandlePositionsForStroke(s);
        for (const h of handles) {
          ctx.beginPath();
          if (h.handle === 'rotate') {
            ctx.arc(h.x, h.y, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = '#4f46e5';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          } else {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#4f46e5';
            ctx.lineWidth = 1.8;
            ctx.fillRect(h.x - 4.5, h.y - 4.5, 9, 9);
            ctx.strokeRect(h.x - 4.5, h.y - 4.5, 9, 9);
          }
        }
        ctx.restore();
      }
    } else {
      const t = textItems.find((it) => it.id === selectedObject.id);
      if (t) {
        const box = getTextItemBounds(t);
        ctx.save();
        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(box.x, box.y, box.w, box.h);
        ctx.setLineDash([]);
        [
          [box.x, box.y],
          [box.x + box.w, box.y],
          [box.x, box.y + box.h],
          [box.x + box.w, box.y + box.h],
        ].forEach(([cx, cy]) => {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#4f46e5';
          ctx.lineWidth = 1.5;
          ctx.fillRect(cx - 4, cy - 4, 8, 8);
          ctx.strokeRect(cx - 4, cy - 4, 8, 8);
        });
        ctx.restore();
      }
    }
  }

  if (laserPoints && laserPoints.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#f43f5e';
    ctx.shadowColor = '#fb7185';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(laserPoints[0].x, laserPoints[0].y);
    for (let i = 1; i < laserPoints.length; i += 1) {
      ctx.lineTo(laserPoints[i].x, laserPoints[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawCanvasScene(
  ctx: CanvasRenderingContext2D,
  page: A4Page,
  w: number,
  h: number,
  previewStroke?: A4Stroke | null,
  laserPoints?: Array<{ x: number; y: number }> | null,
  selectedObject?: SelectedA4Object | null,
  scratchInkCanvas?: HTMLCanvasElement | null,
  strokeOverride?: A4Stroke[] | null,
  textOverride?: A4TextItem[] | null,
  hoveredEraseStrokeId?: string | null,
  lassoPoints?: Array<{ x: number; y: number }> | null,
  selectedGroupIds?: SelectedA4Group | null
) {
  const tint: A4PaperTint = page.paperTint || 'white';
  const tpl = getTemplateForPage(page);
  const strokes = strokeOverride || page.strokes;
  const textItems = textOverride || page.textItems || [];

  // Layer 1: Immutable Paper Template Guides (protected from area eraser)
  drawPaperTemplateGuides(ctx, tpl, tint, w, h);

  // Layer 2: Isolated Ink Layer
  if (strokes.length > 0 || previewStroke) {
    const inkCanvas = scratchInkCanvas || document.createElement('canvas');
    if (inkCanvas.width !== w) inkCanvas.width = w;
    if (inkCanvas.height !== h) inkCanvas.height = h;
    const inkCtx = inkCanvas.getContext('2d');
    if (inkCtx) {
      inkCtx.clearRect(0, 0, w, h);
      for (const s of strokes) {
        renderStrokeToContext(inkCtx, s);
      }
      if (previewStroke) {
        renderStrokeToContext(inkCtx, previewStroke);
      }
      ctx.drawImage(inkCanvas, 0, 0);
    }
  }

  // Layer 3: Text, Sticky Notes, Formula Boxes & Stamps
  drawTextItemsLayer(ctx, { ...page, textItems });

  // Layer 4 & 5: Selection handles, Lasso loop, Erase hover halo, Laser
  drawSelectionAndEraseOverlays(
    ctx,
    strokes,
    textItems,
    selectedObject,
    hoveredEraseStrokeId,
    laserPoints,
    lassoPoints,
    selectedGroupIds
  );
}

function RealPaperStrokePreviewCanvas({
  tool,
  width,
  color,
  dash,
  tint,
  template,
  scale,
  boxW,
  boxH,
}: {
  tool: ActiveTool;
  width: number;
  color: string;
  dash: 'solid' | 'dashed' | 'dotted';
  tint: A4PaperTint;
  template: A4TemplateId;
  scale: number;
  boxW: number;
  boxH: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const metrics = useMemo(
    () =>
      computeRealPaperPreviewMetrics({
        tool,
        width,
        canvasRenderedWidth: 560 * scale,
        logicalWidth: 560,
      }),
    [tool, width, scale]
  );

  useEffect(() => {
    const cvs = ref.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, boxW, boxH);
    drawPaperTemplateGuides(ctx, template, tint, boxW, boxH);

    if (tool === 'eraser') {
      const r = Math.max(3, Math.min(boxH * 0.42, metrics.realScreenWidthPx * 0.5));
      ctx.save();
      ctx.strokeStyle = '#e11d48';
      ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.arc(boxW / 2, boxH / 2, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (tool === 'text' || tool === 'sticky' || tool === 'formula' || tool === 'step') {
      ctx.save();
      ctx.fillStyle = color;
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        tool === 'formula' ? 'f(x)' : tool === 'sticky' ? 'Note' : tool === 'step' ? '#1' : 'Aa',
        boxW / 2,
        boxH / 2
      );
      ctx.restore();
      return;
    }

    const effW = Math.min(boxH - 4, metrics.realScreenWidthPx);
    const padX = Math.max(8, effW * 0.6);
    const yMid = boxH / 2;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = effW;
    if (tool === 'highlighter') ctx.globalAlpha = 0.34;
    else if (tool === 'marker') ctx.globalAlpha = 0.86;
    else if (tool === 'pencil') ctx.globalAlpha = 0.78;
    if (dash === 'dashed') ctx.setLineDash([6, 4]);
    else if (dash === 'dotted') ctx.setLineDash([2, 4]);

    ctx.beginPath();
    ctx.moveTo(padX, yMid + 2);
    ctx.quadraticCurveTo(boxW * 0.42, yMid - 5, boxW - padX, yMid + 1);
    ctx.stroke();
    ctx.restore();
  }, [boxW, boxH, template, tint, tool, color, dash, metrics.realScreenWidthPx]);

  return <canvas ref={ref} width={boxW} height={boxH} className="block rounded-[4px]" />;
}

const PageThumbnailCanvas = React.memo(function PageThumbnailCanvas({ page }: { page: A4Page }) {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);
  const isLand = page.orientation === 'landscape';
  const lw = isLand ? 960 : 680;
  const lh = isLand ? 680 : 960;

  useEffect(() => {
    const cvs = thumbRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
    ctx.save();
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    const scale = Math.min(cvs.width / lw, cvs.height / lh);
    ctx.scale(scale, scale);
    drawCanvasScene(ctx, page, lw, lh, null, null, null, scratchRef.current);
    ctx.restore();
  }, [page, lw, lh]);

  useEffect(() => {
    return () => {
      if (scratchRef.current) {
        scratchRef.current.width = 0;
        scratchRef.current.height = 0;
        scratchRef.current = null;
      }
      if (thumbRef.current) {
        thumbRef.current.width = 0;
        thumbRef.current.height = 0;
      }
    };
  }, []);

  return (
    <canvas
      ref={thumbRef}
      width={isLand ? 112 : 84}
      height={isLand ? 80 : 118}
      className="rounded border border-slate-700/70 bg-white block mx-auto shadow-xs"
    />
  );
});

interface UnlimitedPageCanvasProps {
  page: A4Page;
  pageIdx: number;
  isActivePage: boolean;
  zoom: number;
  tool: ActiveTool;
  selectedObject: SelectedA4Object | null;
  selectedGroupIds: SelectedA4Group | null;
  previewStrokeRef: React.MutableRefObject<{ pageIdx: number; stroke: A4Stroke } | null>;
  laserTrailRef: React.MutableRefObject<{ pageIdx: number; points: Array<{ x: number; y: number }> } | null>;
  lassoPointsRef: React.MutableRefObject<{ pageIdx: number; points: Array<{ x: number; y: number }> } | null>;
  drawTick: number;
  onPointerDown: (idx: number, e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (idx: number, e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: () => void;
  onDoubleClick: (idx: number, e: React.MouseEvent<HTMLCanvasElement>) => void;
  onActivatePage: (idx: number) => void;
}

const UnlimitedPageCanvas = React.memo(
  function UnlimitedPageCanvas({
    page,
    pageIdx,
    isActivePage,
    zoom,
    tool,
    selectedObject,
    selectedGroupIds,
    previewStrokeRef,
    laserTrailRef,
    lassoPointsRef,
    drawTick,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onDoubleClick,
    onActivatePage,
  }: UnlimitedPageCanvasProps) {
    const cvsRef = useRef<HTMLCanvasElement | null>(null);
    const scratchRef = useRef<HTMLCanvasElement | null>(null);
    const isLand = page.orientation === 'landscape';
    const lw = isLand ? 960 : 680;
    const lh = isLand ? 680 : 960;

    useEffect(() => {
      const cvs = cvsRef.current;
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;
      if (!scratchRef.current) scratchRef.current = document.createElement('canvas');
      const preview =
        previewStrokeRef.current && previewStrokeRef.current.pageIdx === pageIdx
          ? previewStrokeRef.current.stroke
          : null;
      const laser =
        laserTrailRef.current && laserTrailRef.current.pageIdx === pageIdx
          ? laserTrailRef.current.points
          : null;
      const lasso =
        lassoPointsRef.current && lassoPointsRef.current.pageIdx === pageIdx
          ? lassoPointsRef.current.points
          : null;
      drawCanvasScene(
        ctx,
        page,
        lw,
        lh,
        preview,
        laser,
        isActivePage ? selectedObject : null,
        scratchRef.current,
        null,
        null,
        null,
        lasso,
        isActivePage ? selectedGroupIds : null
      );
    }, [page, pageIdx, isActivePage, lw, lh, selectedObject, selectedGroupIds, drawTick, previewStrokeRef, laserTrailRef, lassoPointsRef]);

    useEffect(() => {
      return () => {
        if (scratchRef.current) {
          scratchRef.current.width = 0;
          scratchRef.current.height = 0;
          scratchRef.current = null;
        }
        if (cvsRef.current) {
          cvsRef.current.width = 0;
          cvsRef.current.height = 0;
        }
      };
    }, []);

    return (
      <div
        className="shrink-0 space-y-1.5"
        style={{
          width: zoom > 1 ? `${Math.round((isLand ? 780 : 560) * zoom)}px` : '100%',
          maxWidth: `${Math.round((isLand ? 780 : 560) * zoom)}px`,
        }}
      >
        <div className="flex items-center justify-between px-1 text-[11px] font-mono text-slate-400">
          <button
            type="button"
            onClick={() => onActivatePage(pageIdx)}
            className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
              isActivePage ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            A4 Page {pageIdx + 1}
          </button>
          <span className="tabular-nums">{page.strokes.length + (page.textItems?.length || 0)} elements</span>
        </div>
        <div
          className={`shadow-2xl rounded-md overflow-hidden border transition-colors ${
            isActivePage ? 'border-indigo-500' : 'border-slate-700/80'
          }`}
        >
          <canvas
            ref={cvsRef}
            width={lw}
            height={lh}
            data-a4-page-index={pageIdx}
            onPointerDown={(e) => onPointerDown(pageIdx, e)}
            onPointerMove={(e) => onPointerMove(pageIdx, e)}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={(e) => onDoubleClick(pageIdx, e)}
            className={`w-full h-auto block touch-none ${
              tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : tool === 'select' ? 'cursor-move' : 'cursor-crosshair'
            }`}
          />
        </div>
      </div>
    );
  },
  (prev, next) => {
    if (
      prev.page !== next.page ||
      prev.pageIdx !== next.pageIdx ||
      prev.isActivePage !== next.isActivePage ||
      prev.zoom !== next.zoom ||
      prev.tool !== next.tool
    ) {
      return false;
    }
    if (!next.isActivePage) {
      return true;
    }
    return (
      prev.drawTick === next.drawTick &&
      prev.selectedObject === next.selectedObject &&
      prev.selectedGroupIds === next.selectedGroupIds
    );
  }
);

export function A4DraftingStudio({
  noteId,
  mode = 'split',
  onToggleMode,
  onInsertImageToNote,
  onInsertAllPagesToNote,
  onClose,
}: A4DraftingStudioProps) {
  const { notes, getNoteA4Pages, saveNoteA4Pages, showToast } = useStudy();
  const pages = getNoteA4Pages(noteId);
  const companionNote = notes.find((n) => n.id === noteId);

  const isFullscreen = mode === 'fullscreen';
  const isSplit = mode === 'split';
  const initialA4Mem = useRef(getA4StudioMemory(noteId)).current;
  const loadedA4NoteIdRef = useRef(noteId);

  const [pageIndex, setPageIndex] = useState(initialA4Mem.pageIndex ?? 0);
  const [pageViewMode, setPageViewMode] = useState<'single' | 'unlimited'>(
    initialA4Mem.pageViewMode || 'single'
  );
  const [tool, setTool] = useState<ActiveTool>(initialA4Mem.tool || 'pen');
  const [eraserMode, setEraserMode] = useState<'area' | 'stroke'>(initialA4Mem.eraserMode || 'stroke');
  const [color, setColor] = useState(initialA4Mem.color || '#0f172a');
  const [colorPopoverOpen, setColorPopoverOpen] = useState(false);
  const { recentColors, addRecentColor } = useRecentColors();
  useEffect(() => {
    if (!colorPopoverOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        addRecentColor(color);
        setColorPopoverOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [colorPopoverOpen, color, addRecentColor]);

  const [width, setWidth] = useState(initialA4Mem.width ?? 2.5);
  const [strokeOpacity, setStrokeOpacity] = useState(initialA4Mem.strokeOpacity ?? 1);
  const [sizeLoupeActive, setSizeLoupeActive] = useState(false);
  const [dash, setDash] = useState<'solid' | 'dashed' | 'dotted'>(initialA4Mem.dash || 'solid');
  const [filled, setFilled] = useState(Boolean(initialA4Mem.filled));
  const [toolsExpanded, setToolsExpanded] = useState(initialA4Mem.toolsExpanded ?? true);
  const [zenFocus, setZenFocus] = useState(Boolean(initialA4Mem.zenFocus));
  const [snapGrid, setSnapGrid] = useState(Boolean(initialA4Mem.snapGrid));
  const [autoShapeSnap, setAutoShapeSnap] = useState(Boolean(initialA4Mem.autoShapeSnap));
  const [pagesDeckOpen, setPagesDeckOpen] = useState(initialA4Mem.pagesDeckOpen ?? isFullscreen);
  const [zoom, setZoom] = useState(initialA4Mem.zoom ?? 1);
  const [canvasRenderedWidth, setCanvasRenderedWidth] = useState(560);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [lastShapeTool, setLastShapeTool] = useState<A4StrokeTool>('rect');

  useEffect(() => {
    if (loadedA4NoteIdRef.current === noteId) return;
    loadedA4NoteIdRef.current = noteId;
    const saved = getA4StudioMemory(noteId);
    setPageIndex(saved.pageIndex ?? 0);
    setPageViewMode(saved.pageViewMode || 'single');
    setTool(saved.tool || 'pen');
    setEraserMode(saved.eraserMode || 'stroke');
    setColor(saved.color || '#0f172a');
    setWidth(saved.width ?? 2.5);
    setStrokeOpacity(saved.strokeOpacity ?? 1);
    setDash(saved.dash || 'solid');
    setFilled(Boolean(saved.filled));
    setToolsExpanded(saved.toolsExpanded ?? true);
    setZenFocus(Boolean(saved.zenFocus));
    setSnapGrid(Boolean(saved.snapGrid));
    setAutoShapeSnap(Boolean(saved.autoShapeSnap));
    setPagesDeckOpen(saved.pagesDeckOpen ?? isFullscreen);
    setZoom(saved.zoom ?? 1);
  }, [noteId, isFullscreen]);

  useEffect(() => {
    if (loadedA4NoteIdRef.current !== noteId) return;
    patchA4StudioMemory(noteId, {
      pageIndex,
      pageViewMode,
      tool,
      eraserMode,
      color,
      width,
      strokeOpacity,
      dash,
      filled,
      toolsExpanded,
      zenFocus,
      snapGrid,
      autoShapeSnap,
      pagesDeckOpen,
      zoom,
    });
  }, [
    noteId,
    pageIndex,
    pageViewMode,
    tool,
    eraserMode,
    color,
    width,
    strokeOpacity,
    dash,
    filled,
    toolsExpanded,
    zenFocus,
    snapGrid,
    autoShapeSnap,
    pagesDeckOpen,
    zoom,
  ]);

  const [studioPopover, setStudioPopover] = useState<'paperStudio' | 'shapes' | 'stamps' | null>(null);
  const [studioPopoverPos, setStudioPopoverPos] = useState<ClampedPopoverPosition | null>(null);
  const studioPopoverTriggerRef = useRef<HTMLElement | null>(null);
  const studioPopoverDimsRef = useRef<{ w: number; h: number }>({ w: 280, h: 320 });
  const studioPopoverPanelRef = useRef<HTMLDivElement | null>(null);
  const studioPopoverKindRef = useRef<'paperStudio' | 'shapes' | 'stamps' | null>(null);

  const computeStudioPopoverRect = (
    kind: 'paperStudio' | 'shapes' | 'stamps',
    anchorRect: DOMRect,
    dims: { w: number; h: number }
  ): ClampedPopoverPosition => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    if (kind === 'shapes') {
      const safeW = Math.min(dims.w, Math.max(220, vw - 76));
      const left = Math.max(8, Math.min(anchorRect.right + 10, vw - safeW - 8));
      const maxHeight = Math.min(dims.h, Math.max(180, vh - 16));
      const top = Math.max(8, Math.min(anchorRect.top - 96, vh - maxHeight - 8));
      return { left, top, width: safeW, maxHeight, placement: 'bottom' };
    }
    return computeClampedPopoverPosition({
      anchorRect,
      popoverWidth: dims.w,
      popoverHeight: dims.h,
      viewportWidth: vw,
      viewportHeight: vh,
    });
  };

  const openStudioPopover = (
    kind: 'paperStudio' | 'shapes' | 'stamps',
    anchorEl: HTMLElement | null,
    dims: { w: number; h: number }
  ) => {
    if (studioPopover === kind) {
      setStudioPopover(null);
      setStudioPopoverPos(null);
      studioPopoverKindRef.current = null;
      return;
    }
    studioPopoverTriggerRef.current = anchorEl;
    studioPopoverDimsRef.current = dims;
    studioPopoverKindRef.current = kind;
    if (anchorEl && typeof window !== 'undefined') {
      setStudioPopoverPos(computeStudioPopoverRect(kind, anchorEl.getBoundingClientRect(), dims));
    }
    setStudioPopover(kind);
  };

  useEffect(() => {
    if (!studioPopover) return;
    const syncPos = () => {
      const el = studioPopoverTriggerRef.current;
      const kind = studioPopoverKindRef.current || studioPopover;
      if (!el || !el.isConnected || typeof window === 'undefined') return;
      setStudioPopoverPos(computeStudioPopoverRect(kind, el.getBoundingClientRect(), studioPopoverDimsRef.current));
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !studioPopoverPanelRef.current?.contains(target) &&
        !studioPopoverTriggerRef.current?.contains(target)
      ) {
        setStudioPopover(null);
        setStudioPopoverPos(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStudioPopover(null);
        setStudioPopoverPos(null);
      }
    };
    syncPos();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', syncPos);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', syncPos);
    };
  }, [studioPopover]);

  // Magnetic rotatable straight-edge ruler
  const [rulerVisible, setRulerVisible] = useState(false);
  const [rulerX, setRulerX] = useState(340);
  const [rulerY, setRulerY] = useState(280);
  const [rulerAngle, setRulerAngle] = useState(0);

  // Selected single element or lasso group state
  const [selectedObject, setSelectedObject] = useState<SelectedA4Object | null>(null);
  const [selectedGroupIds, setSelectedGroupIds] = useState<SelectedA4Group | null>(null);

  // Text / Sticky / Formula modal
  const [textDraft, setTextDraft] = useState<{
    editingItemId?: string;
    pageIdx: number;
    kind: 'text' | 'sticky' | 'formula';
    x: number;
    y: number;
    header: string;
    value: string;
    fontSize: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchInkRef = useRef<HTMLCanvasElement | null>(null);
  const baseCacheRef = useRef<{ canvas: HTMLCanvasElement; key: string } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  useScrollMemory(viewportRef, `a4:stage:${noteId}`, { restoreKey: `${pageViewMode}:${pageIndex}` });
  const activeStrokeRef = useRef<{ pageIdx: number; stroke: A4Stroke } | null>(null);
  const laserTrailRef = useRef<{ pageIdx: number; points: Array<{ x: number; y: number }> } | null>(null);
  const lassoPointsRef = useRef<{ pageIdx: number; points: Array<{ x: number; y: number }> } | null>(null);
  const hoveredEraseIdRef = useRef<string | null>(null);
  const strokeEraseWorkingRef = useRef<{
    pageIdx: number;
    strokes: A4Stroke[];
    lastPt: { x: number; y: number };
    removedCount: number;
  } | null>(null);

  const panStateRef = useRef<{
    startClientX: number;
    startClientY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);

  const groupDragRef = useRef<{
    pageIdx: number;
    startPt: { x: number; y: number };
    originStrokes: A4Stroke[];
    originTexts: A4TextItem[];
    currentStrokes: A4Stroke[];
    currentTexts: A4TextItem[];
    moved: boolean;
  } | null>(null);

  const dragTransformRef = useRef<{
    pageIdx: number;
    type: 'stroke' | 'text';
    id: string;
    handle: A4ResizeHandle | 'move';
    originStroke?: A4Stroke;
    originText?: A4TextItem;
    currentStroke?: A4Stroke;
    currentText?: A4TextItem;
    startPt: { x: number; y: number };
    moved: boolean;
  } | null>(null);

  const rulerDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  const undoStackRef = useRef<A4Page[][]>([]);
  const redoStackRef = useRef<A4Page[][]>([]);
  const rafDrawIdRef = useRef<number | null>(null);
  const [drawTick, setDrawTick] = useState(0);

  const safeIdx = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const currentPage: A4Page = pages[safeIdx] || {
    id: 'p1',
    background: 'grid',
    template: 'grid',
    paperTint: 'white',
    orientation: 'portrait',
    strokes: [],
    textItems: [],
  };

  const isLandscape = currentPage.orientation === 'landscape';
  const logicalW = isLandscape ? 960 : 680;
  const logicalH = isLandscape ? 680 : 960;

  // Measure actual DOM canvas width for 1:1 physical real-paper stroke preview
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const rect = cvs.getBoundingClientRect();
      if (rect.width > 40) setCanvasRenderedWidth(rect.width);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(cvs);
    return () => ro.disconnect();
  }, [pageViewMode, zoom, logicalW]);

  useEffect(() => {
    setPageIndex(0);
    setSelectedObject(null);
    setSelectedGroupIds(null);
    baseCacheRef.current = null;
    undoStackRef.current = [];
    redoStackRef.current = [];
  }, [noteId]);

  useEffect(() => {
    if (isFullscreen) {
      setPagesDeckOpen(true);
      setToolsExpanded(true);
    } else if (isSplit) {
      setPagesDeckOpen(false);
    }
  }, [isFullscreen, isSplit]);

  const paintSingleSceneNow = useCallback(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    if (!scratchInkRef.current) scratchInkRef.current = document.createElement('canvas');

    const active = activeStrokeRef.current?.pageIdx === safeIdx ? activeStrokeRef.current.stroke : null;
    const laser = laserTrailRef.current?.pageIdx === safeIdx ? laserTrailRef.current.points : null;
    const lasso = lassoPointsRef.current?.pageIdx === safeIdx ? lassoPointsRef.current.points : null;
    const activeTransform = dragTransformRef.current?.pageIdx === safeIdx ? dragTransformRef.current : null;
    const activeGroupDrag = groupDragRef.current?.pageIdx === safeIdx ? groupDragRef.current : null;
    const eraseWork = strokeEraseWorkingRef.current?.pageIdx === safeIdx ? strokeEraseWorkingRef.current : null;

    if (
      active?.tool !== 'eraser' &&
      !activeTransform &&
      !activeGroupDrag &&
      !eraseWork
    ) {
      if (!baseCacheRef.current) {
        baseCacheRef.current = { canvas: document.createElement('canvas'), key: '' };
      }
      const cache = baseCacheRef.current;
      const cacheKey = `${currentPage.id}:${currentPage.strokes.length}:${currentPage.textItems?.length || 0}:${
        currentPage.paperTint || 'white'
      }:${getTemplateForPage(currentPage)}:${logicalW}x${logicalH}:${
        currentPage.strokes.map((s) => `${s.id}:${s.color}:${s.width}:${s.opacity ?? 1}:${s.rotation || 0}:${s.label || ''}`).join('|')
      }:${
        (currentPage.textItems || []).map((t) => `${t.id}:${t.x}:${t.y}:${t.text}:${t.color}`).join('|')
      }`;

      if (cache.canvas.width !== logicalW) cache.canvas.width = logicalW;
      if (cache.canvas.height !== logicalH) cache.canvas.height = logicalH;
      if (cache.key !== cacheKey) {
        const bCtx = cache.canvas.getContext('2d');
        if (bCtx) {
          drawCanvasScene(bCtx, currentPage, logicalW, logicalH, null, null, null, scratchInkRef.current);
          cache.key = cacheKey;
        }
      }

      ctx.clearRect(0, 0, logicalW, logicalH);
      ctx.drawImage(cache.canvas, 0, 0);
      if (active) renderStrokeToContext(ctx, active);
      drawSelectionAndEraseOverlays(
        ctx,
        currentPage.strokes,
        currentPage.textItems || [],
        selectedObject,
        hoveredEraseIdRef.current,
        laser,
        lasso,
        selectedGroupIds
      );
      return;
    }

    let strokesList = eraseWork ? eraseWork.strokes : activeGroupDrag ? activeGroupDrag.currentStrokes : currentPage.strokes;
    let textList = activeGroupDrag ? activeGroupDrag.currentTexts : (currentPage.textItems || []);
    if (activeTransform?.type === 'stroke' && activeTransform.currentStroke) {
      strokesList = strokesList.map((s) => (s.id === activeTransform.id ? activeTransform.currentStroke! : s));
    } else if (activeTransform?.type === 'text' && activeTransform.currentText) {
      textList = textList.map((t) => (t.id === activeTransform.id ? activeTransform.currentText! : t));
    }

    drawCanvasScene(
      ctx,
      currentPage,
      logicalW,
      logicalH,
      active,
      laser,
      selectedObject,
      scratchInkRef.current,
      strokesList,
      textList,
      hoveredEraseIdRef.current,
      lasso,
      selectedGroupIds
    );
  }, [currentPage, logicalW, logicalH, safeIdx, selectedObject, selectedGroupIds]);

  const scheduleSingleDraw = useCallback(() => {
    if (rafDrawIdRef.current !== null) return;
    rafDrawIdRef.current = requestAnimationFrame(() => {
      rafDrawIdRef.current = null;
      if (pageViewMode !== 'single') {
        setDrawTick((n) => n + 1);
      } else {
        paintSingleSceneNow();
      }
    });
  }, [pageViewMode, paintSingleSceneNow]);

  useEffect(() => {
    if (pageViewMode === 'single') {
      paintSingleSceneNow();
    }
  }, [pageViewMode, paintSingleSceneNow]);

  useEffect(() => {
    const cvs = canvasRef.current;
    const scratch = scratchInkRef.current;
    const baseCache = baseCacheRef.current;
    return () => {
      if (rafDrawIdRef.current !== null) {
        cancelAnimationFrame(rafDrawIdRef.current);
      }
      if (baseCache?.canvas) {
        baseCache.canvas.width = 0;
        baseCache.canvas.height = 0;
      }
      baseCacheRef.current = null;
      if (scratch) {
        scratch.width = 0;
        scratch.height = 0;
      }
      scratchInkRef.current = null;
      if (cvs) {
        cvs.width = 0;
        cvs.height = 0;
      }
    };
  }, []);

  const commitPages = (nextPages: A4Page[]) => {
    undoStackRef.current.push(pages);
    redoStackRef.current = [];
    baseCacheRef.current = null;
    saveNoteA4Pages(noteId, nextPages);
  };

  const toLogicalPointForCanvas = (
    cvs: HTMLCanvasElement,
    pageObj: A4Page,
    clientX: number,
    clientY: number
  ) => {
    const rect = cvs.getBoundingClientRect();
    const pLand = pageObj.orientation === 'landscape';
    const pw = pLand ? 960 : 680;
    const ph = pLand ? 680 : 960;
    let x = ((clientX - rect.left) / rect.width) * pw;
    let y = ((clientY - rect.top) / rect.height) * ph;

    if (snapGrid && tool !== 'select' && tool !== 'pan' && tool !== 'lasso') {
      const snapped = snapPointToGrid({ x, y }, 24);
      x = snapped.x;
      y = snapped.y;
    }

    if (rulerVisible && tool !== 'select' && tool !== 'pan' && tool !== 'lasso') {
      const rad = (rulerAngle * Math.PI) / 180;
      const dx = x - rulerX;
      const dy = y - rulerY;
      const localX = dx * Math.cos(-rad) - dy * Math.sin(-rad);
      const localY = dx * Math.sin(-rad) + dy * Math.cos(-rad);
      if (Math.abs(localY) < 20) {
        x = rulerX + localX * Math.cos(rad);
        y = rulerY + localX * Math.sin(rad);
      }
    }
    return { x, y };
  };

  const handleCanvasPointerDown = (targetIdx: number, e: React.PointerEvent<HTMLCanvasElement>) => {
    if (targetIdx !== safeIdx) setPageIndex(targetIdx);
    const targetPage = pages[targetIdx] || currentPage;

    if (tool === 'pan') {
      e.currentTarget.setPointerCapture(e.pointerId);
      panStateRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startScrollLeft: viewportRef.current?.scrollLeft || 0,
        startScrollTop: viewportRef.current?.scrollTop || 0,
      };
      return;
    }

    const pt = toLogicalPointForCanvas(e.currentTarget, targetPage, e.clientX, e.clientY);

    if (tool === 'step') {
      setSelectedObject(null);
      setSelectedGroupIds(null);
      const nextStep = getNextStepBadgeNumber(targetPage.textItems);
      const stepItem: A4TextItem = {
        id: `step-${Date.now()}`,
        kind: 'step',
        x: pt.x,
        y: pt.y,
        text: String(nextStep),
        fontSize: 13,
        color,
      };
      commitPages(
        pages.map((p, idx) =>
          idx === targetIdx ? { ...p, textItems: [...(p.textItems || []), stepItem] } : p
        )
      );
      return;
    }

    if (tool === 'text' || tool === 'sticky' || tool === 'formula') {
      setSelectedObject(null);
      setSelectedGroupIds(null);
      setTextDraft({
        pageIdx: targetIdx,
        kind: tool,
        x: pt.x,
        y: pt.y,
        header: tool === 'sticky' ? 'KEY NOTE' : tool === 'formula' ? 'FORMULA' : '',
        value: '',
        fontSize: tool === 'formula' ? 14 : 15,
      });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    // Stroke Eraser Mode: delete whole targeted stroke or symbol cleanly
    if (tool === 'eraser' && eraserMode === 'stroke') {
      setSelectedObject(null);
      setSelectedGroupIds(null);
      const firstPass = eraseStrokesBySegment(targetPage.strokes, pt, pt);
      strokeEraseWorkingRef.current = {
        pageIdx: targetIdx,
        strokes: firstPass.nextStrokes,
        lastPt: pt,
        removedCount: firstPass.removedIds.length,
      };
      hoveredEraseIdRef.current = null;
      scheduleSingleDraw();
      return;
    }

    // Lasso Tool: drag inside existing group bounding box to move group, or start drawing freeform lasso loop
    if (tool === 'lasso') {
      setSelectedObject(null);
      const existingBox = getGroupBoundingBox(
        targetPage.strokes,
        targetPage.textItems || [],
        selectedGroupIds
      );
      if (
        existingBox &&
        selectedGroupIds &&
        pt.x >= existingBox.minX - 10 &&
        pt.x <= existingBox.maxX + 10 &&
        pt.y >= existingBox.minY - 10 &&
        pt.y <= existingBox.maxY + 10
      ) {
        groupDragRef.current = {
          pageIdx: targetIdx,
          startPt: pt,
          originStrokes: targetPage.strokes,
          originTexts: targetPage.textItems || [],
          currentStrokes: targetPage.strokes,
          currentTexts: targetPage.textItems || [],
          moved: false,
        };
        return;
      }
      setSelectedGroupIds(null);
      lassoPointsRef.current = { pageIdx: targetIdx, points: [pt] };
      scheduleSingleDraw();
      return;
    }

    if (tool === 'select') {
      setSelectedGroupIds(null);
      // Check active stroke handles first (resize / endpoints / rotate)
      if (selectedObject?.type === 'stroke') {
        const activeSel = targetPage.strokes.find((s) => s.id === selectedObject.id);
        if (activeSel) {
          const hitHandle = hitTestSelectionHandle(activeSel, pt, 14);
          if (hitHandle) {
            dragTransformRef.current = {
              pageIdx: targetIdx,
              type: 'stroke',
              id: activeSel.id,
              handle: hitHandle,
              originStroke: activeSel,
              currentStroke: activeSel,
              startPt: pt,
              moved: false,
            };
            return;
          }
        }
      }

      const textHit = [...(targetPage.textItems || [])]
        .reverse()
        .find((item) => {
          const b = getTextItemBounds(item);
          return pt.x >= b.x - 10 && pt.x <= b.x + b.w + 10 && pt.y >= b.y - 10 && pt.y <= b.y + b.h + 10;
        });
      if (textHit) {
        setSelectedObject({ type: 'text', id: textHit.id });
        dragTransformRef.current = {
          pageIdx: targetIdx,
          type: 'text',
          id: textHit.id,
          handle: 'move',
          originText: textHit,
          currentText: textHit,
          startPt: pt,
          moved: false,
        };
        return;
      }

      const strokeHit = findHitStroke(targetPage.strokes, pt, 10);
      if (strokeHit) {
        setSelectedObject({ type: 'stroke', id: strokeHit.id });
        dragTransformRef.current = {
          pageIdx: targetIdx,
          type: 'stroke',
          id: strokeHit.id,
          handle: 'move',
          originStroke: strokeHit,
          currentStroke: strokeHit,
          startPt: pt,
          moved: false,
        };
        return;
      }

      setSelectedObject(null);
      return;
    }

    setSelectedObject(null);
    setSelectedGroupIds(null);

    if (tool === 'laser') {
      laserTrailRef.current = { pageIdx: targetIdx, points: [pt] };
      scheduleSingleDraw();
      return;
    }

    const stroke: A4Stroke = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      tool,
      color: tool === 'highlighter' && color === '#0f172a' ? '#f59e0b' : color,
      width,
      dash,
      filled,
      opacity: tool === 'eraser' ? 1 : strokeOpacity,
      points: [{ x: pt.x, y: pt.y, p: e.pressure && e.pressure > 0 ? e.pressure : undefined }],
    };
    activeStrokeRef.current = { pageIdx: targetIdx, stroke };
    scheduleSingleDraw();
  };

  const handleCanvasPointerMove = (targetIdx: number, e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'pan' && panStateRef.current && viewportRef.current) {
      const dx = e.clientX - panStateRef.current.startClientX;
      const dy = e.clientY - panStateRef.current.startClientY;
      viewportRef.current.scrollLeft = panStateRef.current.startScrollLeft - dx;
      viewportRef.current.scrollTop = panStateRef.current.startScrollTop - dy;
      return;
    }

    const targetPage = pages[targetIdx] || currentPage;
    const pt = toLogicalPointForCanvas(e.currentTarget, targetPage, e.clientX, e.clientY);

    // Stroke eraser hover preview + active sweep deletion
    if (tool === 'eraser' && eraserMode === 'stroke') {
      if (strokeEraseWorkingRef.current && strokeEraseWorkingRef.current.pageIdx === targetIdx) {
        const work = strokeEraseWorkingRef.current;
        const pass = eraseStrokesBySegment(work.strokes, work.lastPt, pt);
        work.lastPt = pt;
        if (pass.removedIds.length > 0) {
          work.strokes = pass.nextStrokes;
          work.removedCount += pass.removedIds.length;
          scheduleSingleDraw();
        }
      } else {
        const hovered = findHitStroke(targetPage.strokes, pt, 8);
        const nextHoverId = hovered?.id || null;
        if (hoveredEraseIdRef.current !== nextHoverId) {
          hoveredEraseIdRef.current = nextHoverId;
          scheduleSingleDraw();
        }
      }
      return;
    }
    if (hoveredEraseIdRef.current) {
      hoveredEraseIdRef.current = null;
      scheduleSingleDraw();
    }

    // Lasso Group drag or freeform polygon drawing
    if (tool === 'lasso') {
      if (groupDragRef.current && selectedGroupIds) {
        const drag = groupDragRef.current;
        const dx = pt.x - drag.startPt.x;
        const dy = pt.y - drag.startPt.y;
        if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) drag.moved = true;
        const strokeSet = new Set(selectedGroupIds.strokeIds);
        const textSet = new Set(selectedGroupIds.textIds);
        drag.currentStrokes = drag.originStrokes.map((s) =>
          strokeSet.has(s.id)
            ? { ...s, points: s.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) }
            : s
        );
        drag.currentTexts = drag.originTexts.map((t) =>
          textSet.has(t.id) ? { ...t, x: t.x + dx, y: t.y + dy } : t
        );
        scheduleSingleDraw();
        return;
      }
      if (lassoPointsRef.current) {
        const pts = lassoPointsRef.current.points;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 4) {
          pts.push(pt);
          scheduleSingleDraw();
        }
        return;
      }
    }

    // Select mode: move / resize / rotate in transient ref (commit on pointerup)
    if (tool === 'select' && dragTransformRef.current) {
      const drag = dragTransformRef.current;
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      if (Math.abs(dx) > 0.3 || Math.abs(dy) > 0.3) {
        drag.moved = true;
      }

      if (drag.type === 'text' && drag.originText) {
        drag.currentText = {
          ...drag.originText,
          x: drag.originText.x + dx,
          y: drag.originText.y + dy,
        };
      } else if (drag.type === 'stroke' && drag.originStroke) {
        if (drag.handle === 'move') {
          drag.currentStroke = {
            ...drag.originStroke,
            points: drag.originStroke.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })),
          };
        } else {
          drag.currentStroke = applyHandleTransformToStroke(drag.originStroke, drag.handle, pt, {
            snapAngle: e.shiftKey,
          });
        }
      }
      scheduleSingleDraw();
      return;
    }

    if (tool === 'laser' && laserTrailRef.current) {
      laserTrailRef.current.points.push(pt);
      if (laserTrailRef.current.points.length > 26) laserTrailRef.current.points.shift();
      scheduleSingleDraw();
      return;
    }

    if (!activeStrokeRef.current) return;
    const st = activeStrokeRef.current.stroke;
    if (isShapeOrSymbolTool(st.tool)) {
      let endPt = pt;
      if (e.shiftKey && !isConnectorTool(st.tool)) {
        const start = st.points[0];
        const side = Math.max(Math.abs(pt.x - start.x), Math.abs(pt.y - start.y));
        endPt = {
          x: start.x + (pt.x >= start.x ? side : -side),
          y: start.y + (pt.y >= start.y ? side : -side),
        };
      }
      st.points = [st.points[0], endPt];
    } else {
      const prev = st.points[st.points.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.4) {
        st.points.push({ x: pt.x, y: pt.y, p: e.pressure && e.pressure > 0 ? e.pressure : undefined });
      }
    }
    scheduleSingleDraw();
  };

  const finishStroke = () => {
    if (panStateRef.current) {
      panStateRef.current = null;
      return;
    }
    if (strokeEraseWorkingRef.current) {
      const work = strokeEraseWorkingRef.current;
      strokeEraseWorkingRef.current = null;
      if (work.removedCount > 0) {
        const nextPages = pages.map((p, idx) =>
          idx === work.pageIdx ? { ...p, strokes: work.strokes } : p
        );
        commitPages(nextPages);
        showToast(`Erased ${work.removedCount} stroke${work.removedCount === 1 ? '' : 's'}`, 'info');
      }
      return;
    }
    if (groupDragRef.current) {
      const drag = groupDragRef.current;
      groupDragRef.current = null;
      if (drag.moved) {
        const nextPages = pages.map((p, idx) =>
          idx === drag.pageIdx
            ? { ...p, strokes: drag.currentStrokes, textItems: drag.currentTexts }
            : p
        );
        commitPages(nextPages);
      }
      return;
    }
    if (lassoPointsRef.current) {
      const { pageIdx: targetIdx, points } = lassoPointsRef.current;
      lassoPointsRef.current = null;
      const targetPage = pages[targetIdx] || currentPage;
      const found = findElementsInsideLasso(
        points,
        targetPage.strokes,
        targetPage.textItems || [],
        getTextItemBounds
      );
      if (found.strokeIds.length > 0 || found.textIds.length > 0) {
        setSelectedGroupIds(found);
        showToast(
          `Selected ${found.strokeIds.length + found.textIds.length} elements`,
          'info'
        );
      } else {
        setSelectedGroupIds(null);
      }
      scheduleSingleDraw();
      return;
    }
    if (dragTransformRef.current) {
      const drag = dragTransformRef.current;
      dragTransformRef.current = null;
      if (drag.moved) {
        const nextPages = pages.map((p, idx) => {
          if (idx !== drag.pageIdx) return p;
          if (drag.type === 'text' && drag.currentText) {
            return {
              ...p,
              textItems: (p.textItems || []).map((t) => (t.id === drag.id ? drag.currentText! : t)),
            };
          }
          if (drag.type === 'stroke' && drag.currentStroke) {
            return {
              ...p,
              strokes: p.strokes.map((s) => (s.id === drag.id ? drag.currentStroke! : s)),
            };
          }
          return p;
        });
        commitPages(nextPages);
      }
      return;
    }
    if (laserTrailRef.current) {
      window.setTimeout(() => {
        laserTrailRef.current = null;
        scheduleSingleDraw();
      }, 650);
      return;
    }
    if (!activeStrokeRef.current) return;
    const { pageIdx: targetIdx, stroke: rawFinalized } = activeStrokeRef.current;
    activeStrokeRef.current = null;

    let finalized = rawFinalized;
    if (
      autoShapeSnap &&
      (finalized.tool === 'pen' || finalized.tool === 'fountain' || finalized.tool === 'pencil')
    ) {
      const detected = detectAutoShapeFromStroke(finalized.points);
      if (detected) {
        finalized = {
          ...finalized,
          tool: detected.tool,
          points: detected.points,
        };
        showToast(`Snapped ink to clean ${detected.tool}`, 'info');
      }
    }

    const nextPages = pages.map((p, idx) =>
      idx === targetIdx ? { ...p, strokes: [...p.strokes, finalized] } : p
    );
    commitPages(nextPages);
  };

  const handleCanvasDoubleClick = (targetIdx: number, e: React.MouseEvent<HTMLCanvasElement>) => {
    const targetPage = pages[targetIdx] || currentPage;
    const pt = toLogicalPointForCanvas(e.currentTarget, targetPage, e.clientX, e.clientY);
    const hitItem = [...(targetPage.textItems || [])]
      .reverse()
      .find((item) => {
        if (item.kind === 'stamp' || item.kind === 'step') return false;
        const b = getTextItemBounds(item);
        return pt.x >= b.x - 10 && pt.x <= b.x + b.w + 10 && pt.y >= b.y - 10 && pt.y <= b.y + b.h + 10;
      });
    if (hitItem) {
      setPageIndex(targetIdx);
      setTextDraft({
        editingItemId: hitItem.id,
        pageIdx: targetIdx,
        kind: hitItem.kind as 'text' | 'sticky' | 'formula',
        x: hitItem.x,
        y: hitItem.y,
        header: hitItem.header || '',
        value: hitItem.text,
        fontSize: hitItem.fontSize,
      });
      return;
    }

    // Double-click any stroke/symbol to jump straight into Select & edit mode
    const hitStroke = findHitStroke(targetPage.strokes, pt, 10);
    if (hitStroke) {
      setPageIndex(targetIdx);
      setTool('select');
      setSelectedObject({ type: 'stroke', id: hitStroke.id });
    }
  };

  const handleUndo = () => {
    setSelectedObject(null);
    if (undoStackRef.current.length > 0) {
      const prev = undoStackRef.current.pop()!;
      redoStackRef.current.push(pages);
      baseCacheRef.current = null;
      saveNoteA4Pages(noteId, prev);
      setDrawTick((n) => n + 1);
      return;
    }
    if (currentPage.strokes.length > 0) {
      const nextPages = pages.map((p, idx) =>
        idx === safeIdx ? { ...p, strokes: p.strokes.slice(0, -1) } : p
      );
      redoStackRef.current.push(pages);
      baseCacheRef.current = null;
      saveNoteA4Pages(noteId, nextPages);
      setDrawTick((n) => n + 1);
    }
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    setSelectedObject(null);
    const restored = redoStackRef.current.pop()!;
    undoStackRef.current.push(pages);
    baseCacheRef.current = null;
    saveNoteA4Pages(noteId, restored);
    setDrawTick((n) => n + 1);
  };

  const updateSelectedStroke = (updater: (s: A4Stroke) => A4Stroke) => {
    if (!selectedObject || selectedObject.type !== 'stroke') return;
    const nextPages = pages.map((p, idx) =>
      idx === safeIdx
        ? {
            ...p,
            strokes: p.strokes.map((s) => (s.id === selectedObject.id ? updater(s) : s)),
          }
        : p
    );
    commitPages(nextPages);
  };

  const handleApplyColor = (nextColor: string) => {
    setColor(nextColor);
    if (selectedGroupIds && (selectedGroupIds.strokeIds.length > 0 || selectedGroupIds.textIds.length > 0)) {
      const strokeSet = new Set(selectedGroupIds.strokeIds);
      const textSet = new Set(selectedGroupIds.textIds);
      commitPages(
        pages.map((p, idx) =>
          idx === safeIdx
            ? {
                ...p,
                strokes: p.strokes.map((s) => (strokeSet.has(s.id) ? { ...s, color: nextColor } : s)),
                textItems: (p.textItems || []).map((it) =>
                  textSet.has(it.id) ? { ...it, color: nextColor } : it
                ),
              }
            : p
        )
      );
      return;
    }
    if (!selectedObject) return;
    const nextPages = pages.map((p, idx) => {
      if (idx !== safeIdx) return p;
      if (selectedObject.type === 'stroke') {
        return {
          ...p,
          strokes: p.strokes.map((s) => (s.id === selectedObject.id ? { ...s, color: nextColor } : s)),
        };
      }
      return {
        ...p,
        textItems: (p.textItems || []).map((it) =>
          it.id === selectedObject.id ? { ...it, color: nextColor } : it
        ),
      };
    });
    commitPages(nextPages);
  };

  const handleWidthChange = (nextWidth: number) => {
    setWidth(nextWidth);
    if (selectedObject && selectedObject.type === 'stroke') {
      const nextPages = pages.map((p, idx) =>
        idx === safeIdx
          ? {
              ...p,
              strokes: p.strokes.map((s) =>
                s.id === selectedObject.id ? { ...s, width: nextWidth } : s
              ),
            }
          : p
      );
      baseCacheRef.current = null;
      saveNoteA4Pages(noteId, nextPages);
    }
  };

  const handleDuplicateSelected = () => {
    const offset = 22;
    if (selectedGroupIds && (selectedGroupIds.strokeIds.length > 0 || selectedGroupIds.textIds.length > 0)) {
      const strokeSet = new Set(selectedGroupIds.strokeIds);
      const textSet = new Set(selectedGroupIds.textIds);
      const clonedStrokes: A4Stroke[] = currentPage.strokes
        .filter((s) => strokeSet.has(s.id))
        .map((s) => ({
          ...s,
          id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          points: s.points.map((p) => ({ ...p, x: p.x + offset, y: p.y + offset })),
        }));
      const clonedTexts: A4TextItem[] = (currentPage.textItems || [])
        .filter((t) => textSet.has(t.id))
        .map((t) => ({
          ...t,
          id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          x: t.x + offset,
          y: t.y + offset,
        }));
      commitPages(
        pages.map((p, idx) =>
          idx === safeIdx
            ? {
                ...p,
                strokes: [...p.strokes, ...clonedStrokes],
                textItems: [...(p.textItems || []), ...clonedTexts],
              }
            : p
        )
      );
      setSelectedGroupIds({
        strokeIds: clonedStrokes.map((s) => s.id),
        textIds: clonedTexts.map((t) => t.id),
      });
      showToast('Duplicated lasso selection', 'success');
      return;
    }

    if (!selectedObject) return;
    if (selectedObject.type === 'stroke') {
      const src = currentPage.strokes.find((s) => s.id === selectedObject.id);
      if (!src) return;
      const cloned: A4Stroke = {
        ...src,
        id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        points: src.points.map((p) => ({ ...p, x: p.x + offset, y: p.y + offset })),
      };
      commitPages(
        pages.map((p, idx) => (idx === safeIdx ? { ...p, strokes: [...p.strokes, cloned] } : p))
      );
      setSelectedObject({ type: 'stroke', id: cloned.id });
    } else {
      const src = (currentPage.textItems || []).find((t) => t.id === selectedObject.id);
      if (!src) return;
      const cloned: A4TextItem = {
        ...src,
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        x: src.x + offset,
        y: src.y + offset,
      };
      commitPages(
        pages.map((p, idx) =>
          idx === safeIdx ? { ...p, textItems: [...(p.textItems || []), cloned] } : p
        )
      );
      setSelectedObject({ type: 'text', id: cloned.id });
    }
    showToast('Duplicated selected element', 'success');
  };

  const handleDeleteSelected = () => {
    if (selectedGroupIds && (selectedGroupIds.strokeIds.length > 0 || selectedGroupIds.textIds.length > 0)) {
      const strokeSet = new Set(selectedGroupIds.strokeIds);
      const textSet = new Set(selectedGroupIds.textIds);
      commitPages(
        pages.map((p, idx) =>
          idx === safeIdx
            ? {
                ...p,
                strokes: p.strokes.filter((s) => !strokeSet.has(s.id)),
                textItems: (p.textItems || []).filter((it) => !textSet.has(it.id)),
              }
            : p
        )
      );
      setSelectedGroupIds(null);
      showToast('Deleted lasso selection', 'info');
      return;
    }

    if (!selectedObject) return;
    const nextPages = pages.map((p, idx) => {
      if (idx !== safeIdx) return p;
      if (selectedObject.type === 'stroke') {
        return { ...p, strokes: p.strokes.filter((s) => s.id !== selectedObject.id) };
      }
      return { ...p, textItems: (p.textItems || []).filter((it) => it.id !== selectedObject.id) };
    });
    commitPages(nextPages);
    setSelectedObject(null);
    showToast('Removed selected element', 'info');
  };

  const handleClearPage = () => {
    setSelectedObject(null);
    setSelectedGroupIds(null);
    commitPages(pages.map((p, idx) => (idx === safeIdx ? { ...p, strokes: [], textItems: [] } : p)));
  };

  const handleAddPage = () => {
    const newPage: A4Page = {
      id: `a4-${Date.now()}`,
      background: currentPage.background,
      template: getTemplateForPage(currentPage),
      paperTint: currentPage.paperTint || 'white',
      orientation: currentPage.orientation || 'portrait',
      strokes: [],
      textItems: [],
    };
    const nextPages = [...pages, newPage];
    commitPages(nextPages);
    setSelectedObject(null);
    setPageIndex(nextPages.length - 1);
  };

  const handleClonePage = (targetIdx: number = safeIdx) => {
    const srcPage = pages[targetIdx];
    if (!srcPage) return;
    const cloned: A4Page = {
      ...srcPage,
      id: `a4-${Date.now()}`,
      strokes: srcPage.strokes.map((s) => ({
        ...s,
        id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      })),
      textItems: (srcPage.textItems || []).map((t) => ({
        ...t,
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      })),
    };
    const nextPages = [...pages.slice(0, targetIdx + 1), cloned, ...pages.slice(targetIdx + 1)];
    commitPages(nextPages);
    setPageIndex(targetIdx + 1);
    showToast('A4 page duplicated', 'success');
  };

  const handleMovePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    const nextPages = [...pages];
    const [moved] = nextPages.splice(idx, 1);
    nextPages.splice(target, 0, moved);
    commitPages(nextPages);
    if (safeIdx === idx) setPageIndex(target);
    else if (safeIdx === target) setPageIndex(idx);
  };

  const handleDeletePage = (targetIdx: number = safeIdx) => {
    if (pages.length <= 1) {
      handleClearPage();
      return;
    }
    const nextPages = pages.filter((_, idx) => idx !== targetIdx);
    commitPages(nextPages);
    setSelectedObject(null);
    setPageIndex((cur) => Math.min(cur, nextPages.length - 1));
  };

  const setPageTemplate = (template: A4TemplateId) => {
    commitPages(
      pages.map((p, idx) =>
        idx === safeIdx ? { ...p, template, background: getLegacyBgFromTemplate(template) } : p
      )
    );
  };

  const setPageTint = (paperTint: A4PaperTint) => {
    commitPages(pages.map((p, idx) => (idx === safeIdx ? { ...p, paperTint } : p)));
  };

  const toggleOrientation = () => {
    const nextOrient = isLandscape ? 'portrait' : 'landscape';
    commitPages(pages.map((p, idx) => (idx === safeIdx ? { ...p, orientation: nextOrient } : p)));
  };

  const placeQuickStamp = (label: string, stampColor: string) => {
    const item: A4TextItem = {
      id: `stamp-${Date.now()}`,
      kind: 'stamp',
      x: 48 + ((currentPage.textItems?.length || 0) % 3) * 145,
      y: 72 + ((currentPage.textItems?.length || 0) % 4) * 44,
      text: label,
      fontSize: 13,
      color: stampColor,
    };
    commitPages(
      pages.map((p, idx) =>
        idx === safeIdx ? { ...p, textItems: [...(p.textItems || []), item] } : p
      )
    );
    showToast(`Stamped "${label}" on A4 sheet`, 'success');
  };

  const handleCommitTextDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textDraft) return;
    if (!textDraft.value.trim()) {
      setTextDraft(null);
      return;
    }
    const targetPageIdx = textDraft.pageIdx;
    if (textDraft.editingItemId) {
      commitPages(
        pages.map((p, idx) =>
          idx === targetPageIdx
            ? {
                ...p,
                textItems: (p.textItems || []).map((it) =>
                  it.id === textDraft.editingItemId
                    ? {
                        ...it,
                        header: textDraft.header.trim() || undefined,
                        text: textDraft.value.trim(),
                        fontSize: Math.max(11, Math.min(48, textDraft.fontSize)),
                      }
                    : it
                ),
              }
            : p
        )
      );
      showToast('Updated A4 item', 'success');
    } else {
      const item: A4TextItem = {
        id: `tx-${Date.now()}`,
        kind: textDraft.kind,
        x: textDraft.x,
        y: textDraft.y,
        header: textDraft.header.trim() || undefined,
        text: textDraft.value.trim(),
        fontSize: Math.max(11, Math.min(48, textDraft.fontSize)),
        color,
      };
      commitPages(
        pages.map((p, idx) =>
          idx === targetPageIdx ? { ...p, textItems: [...(p.textItems || []), item] } : p
        )
      );
    }
    setTextDraft(null);
  };

  const exportPageDataUrl = (
    page: A4Page,
    mime: 'image/png' | 'image/jpeg' = 'image/png',
    quality = 0.92
  ): string | null => {
    const pageLand = page.orientation === 'landscape';
    const w = pageLand ? 960 : 680;
    const h = pageLand ? 680 : 960;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    if (!ctx) return null;
    drawCanvasScene(ctx, page, w, h, null, null, null, null);
    return mime === 'image/jpeg' ? off.toDataURL('image/jpeg', quality) : off.toDataURL('image/png');
  };

  const handleDownloadPng = () => {
    const pageLand = currentPage.orientation === 'landscape';
    const w = pageLand ? 960 : 680;
    const h = pageLand ? 680 : 960;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    if (!ctx) return;
    drawCanvasScene(ctx, currentPage, w, h, null, null, null, null);
    const filename = `BELIVER-A4-Page-${safeIdx + 1}.png`;
    if (isNativeAndroid()) {
      if (typeof off.toBlob === 'function') {
        off.toBlob((blob) => {
          if (!blob) return;
          void blobToBase64(blob)
            .then((b64) =>
              saveOrShareFileNative({
                filename,
                content: b64,
                mimeType: 'image/png',
                isBase64: true,
                dialogTitle: 'Save A4 Drafting Page (PNG)',
              })
            )
            .then(() => showToast('Exported A4 page as PNG', 'success'));
        }, 'image/png');
        return;
      }
    }
    if (typeof off.toBlob === 'function') {
      off.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1200);
        showToast('Downloaded A4 page as PNG', 'success');
      }, 'image/png');
    } else {
      const dataUrl = off.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      a.click();
      showToast('Downloaded A4 page as PNG', 'success');
    }
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const urls: string[] = [];
      for (let i = 0; i < pages.length; i += 1) {
        const u = exportPageDataUrl(pages[i], 'image/jpeg', 0.92);
        if (u) urls.push(u);
        if (i + 1 < pages.length) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
      }
      const ok = exportA4PagesToPdf({
        title: companionNote?.title || 'A4 Drafting Sheet',
        pages,
        pageDataUrls: urls,
      });
      if (ok) showToast(`Prepared A4 PDF (${urls.length} page${urls.length === 1 ? '' : 's'})`, 'success');
      else showToast('Unable to open print frame for A4 PDF export', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleInsertIntoNote = () => {
    const dataUrl = exportPageDataUrl(currentPage, 'image/png');
    if (!dataUrl || !onInsertImageToNote) return;
    onInsertImageToNote(dataUrl);
  };

  const handleInsertAllIntoNote = () => {
    if (!onInsertAllPagesToNote) return;
    const activePages = pages.filter(
      (p, idx) => p.strokes.length > 0 || (p.textItems?.length || 0) > 0 || idx === safeIdx
    );
    const urls = activePages
      .map((p) => exportPageDataUrl(p, 'image/jpeg', 0.92))
      .filter((u): u is string => Boolean(u));
    if (urls.length > 0) {
      onInsertAllPagesToNote(urls);
    }
  };

  const handleStudioKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedObject || selectedGroupIds)) {
      e.preventDefault();
      handleDeleteSelected();
      return;
    }

    const key = e.key.toLowerCase();
    if (key === 's') {
      e.preventDefault();
      setTool(lastShapeTool);
      return;
    }
    if (key === 'z' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setZenFocus((v) => !v);
      return;
    }
    const map: Record<string, ActiveTool> = {
      v: 'select',
      q: 'lasso',
      h: 'pan',
      p: 'pen',
      f: 'fountain',
      g: 'pencil',
      m: 'marker',
      l: 'line',
      e: 'eraser',
      t: 'text',
    };
    if (map[key]) {
      e.preventDefault();
      setTool(map[key]);
    }
  };

  const activeTemplate = getTemplateForPage(currentPage);
  const activeTint: A4PaperTint = currentPage.paperTint || 'white';
  const previewMetrics = useMemo(
    () =>
      computeRealPaperPreviewMetrics({
        tool,
        width,
        canvasRenderedWidth,
        logicalWidth: logicalW,
      }),
    [tool, width, canvasRenderedWidth, logicalW]
  );

  const selectedStroke =
    selectedObject?.type === 'stroke'
      ? currentPage.strokes.find((s) => s.id === selectedObject.id) || null
      : null;
  const selectedText =
    selectedObject?.type === 'text'
      ? (currentPage.textItems || []).find((t) => t.id === selectedObject.id) || null
      : null;

  const shapeMenuItems: Array<{
    id: A4StrokeTool;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = useMemo(
    () => [
      { id: 'line', label: 'Line', Icon: Minus },
      { id: 'arrow', label: 'Arrow', Icon: ArrowRight },
      { id: 'darrow', label: '2-Way', Icon: ArrowLeftRight },
      { id: 'curve', label: 'Curve', Icon: Spline },
      { id: 'angle', label: 'Angle', Icon: Compass },
      { id: 'rect', label: 'Rect', Icon: Square },
      { id: 'rrect', label: 'Round', Icon: Square },
      { id: 'circle', label: 'Circle', Icon: Circle },
      { id: 'triangle', label: 'Tri', Icon: Triangle },
      { id: 'diamond', label: 'Diam', Icon: Shapes },
      { id: 'star', label: 'Star', Icon: Star },
      { id: 'check', label: 'Check', Icon: Check },
      { id: 'cross', label: 'Cross', Icon: X },
      { id: 'brace', label: 'Brace', Icon: Braces },
      { id: 'callout', label: 'Callout', Icon: MessageSquare },
      { id: 'axes', label: 'Axes', Icon: Axis3d },
    ],
    []
  );

  const isShapeActive = (A4_SHAPE_AND_SYMBOL_TOOLS as readonly string[]).includes(tool);
  const selectedGroupCount =
    (selectedGroupIds?.strokeIds.length || 0) + (selectedGroupIds?.textIds.length || 0);

  const headerClass = isFullscreen
    ? 'bg-[#090d16] text-slate-100 border-slate-800/90'
    : 'bg-[#0e1526] text-slate-100 border-slate-800/90';
  const subBarClass = 'bg-[#12192a] text-slate-200 border-slate-800/90';
  const stageClass = 'bg-[#090e1a]';

  return (
    <div
      tabIndex={0}
      onKeyDown={handleStudioKeyDown}
      className={`flex flex-col h-full min-w-0 overflow-hidden select-none relative focus:outline-none ${stageClass}`}
      data-testid="a4-studio"
      data-a4-mode={mode}
    >
      {/* Sleek Primary Top Studio Header (48px) */}
      {!zenFocus && (
        <div className={`flex flex-wrap items-center justify-between gap-2 px-3 min-h-[48px] py-1.5 border-b shrink-0 ${headerClass}`}>
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600/90 text-white text-xs font-extrabold tracking-tight whitespace-nowrap shrink-0 shadow-xs">
              <PenTool className="w-3.5 h-3.5" />
              <span>{isFullscreen ? 'A4 Studio' : 'A4 Sheet'}</span>
            </span>

            <button
              type="button"
              onClick={() => setToolsExpanded((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                toolsExpanded
                  ? 'bg-indigo-600/20 text-indigo-200 border-indigo-500/50'
                  : 'bg-slate-800/90 text-slate-200 border-slate-700 hover:border-slate-500'
              }`}
              title="Toggle drafting property & tool rails"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{toolsExpanded ? 'Tools' : 'Show Tools'}</span>
            </button>

            {/* Consolidated Paper Studio Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                data-testid="a4-paper-studio-btn"
                onClick={(e) => openStudioPopover('paperStudio', e.currentTarget, { w: 296, h: 360 })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  studioPopover === 'paperStudio'
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-indigo-400'
                }`}
                title="Configure Paper Template, Tint, Orientation & View Mode"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-slate-400 shrink-0"
                  style={{ backgroundColor: PAPER_TINTS.find((t) => t.id === activeTint)?.hex || '#ffffff' }}
                />
                <span className="capitalize">{PAPER_TEMPLATES.find((t) => t.id === activeTemplate)?.label || activeTemplate}</span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {isLandscape ? 'Land' : 'Port'}
                </span>
              </button>
            </div>

            {!isSplit && (
              <button
                type="button"
                onClick={() => setPagesDeckOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  pagesDeckOpen
                    ? 'bg-violet-600 text-white border-violet-500'
                    : 'bg-slate-800/90 text-slate-200 border-slate-700 hover:border-slate-500'
                }`}
                title="Toggle Live Page Thumbnails Deck"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="tabular-nums">Deck ({pages.length})</span>
              </button>
            )}

            <button
              type="button"
              data-testid="a4-unlimited-toggle"
              onClick={() => setPageViewMode((v) => (v === 'single' ? 'unlimited' : 'single'))}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                pageViewMode === 'unlimited'
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-slate-800/90 text-slate-200 border-slate-700 hover:border-emerald-500'
              }`}
              title="Switch between single paged sheet and continuous vertical scroll"
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{pageViewMode === 'unlimited' ? 'Unlimited' : 'Paged'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <button
              type="button"
              aria-label="Undo A4 stroke"
              onClick={handleUndo}
              className="p-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700 cursor-pointer shrink-0"
              title="Undo (Ctrl+Z)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Redo A4 stroke"
              disabled={redoStackRef.current.length === 0}
              onClick={handleRedo}
              className="p-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-200 disabled:opacity-35 cursor-pointer shrink-0"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            {/* Zoom HUD Pill */}
            <div className="hidden sm:inline-flex items-center rounded-lg border border-slate-700 bg-slate-800/90 overflow-hidden shrink-0">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                className="px-1.5 py-1 text-xs text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                -
              </button>
              <select
                aria-label="A4 zoom"
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="text-[11px] px-1 py-1 bg-transparent text-slate-100 font-mono tabular-nums outline-none cursor-pointer"
              >
                <option value={0.75} className="bg-slate-900">75%</option>
                <option value={0.85} className="bg-slate-900">85%</option>
                <option value={1} className="bg-slate-900">100%</option>
                <option value={1.25} className="bg-slate-900">125%</option>
                <option value={1.5} className="bg-slate-900">150%</option>
              </select>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))}
                className="px-1.5 py-1 text-xs text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                +
              </button>
            </div>

            <div className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-800/90 overflow-hidden shrink-0">
              <button
                type="button"
                aria-label="Previous A4 page"
                disabled={safeIdx === 0}
                onClick={() => {
                  setSelectedObject(null);
                  setSelectedGroupIds(null);
                  setPageIndex((i) => Math.max(0, i - 1));
                }}
                className="p-1 text-slate-200 disabled:opacity-35 hover:bg-slate-700 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono tabular-nums px-1.5 text-slate-200 whitespace-nowrap">
                P{safeIdx + 1}/{pages.length}
              </span>
              <button
                type="button"
                aria-label="Next A4 page"
                disabled={safeIdx >= pages.length - 1}
                onClick={() => {
                  setSelectedObject(null);
                  setSelectedGroupIds(null);
                  setPageIndex((i) => Math.min(pages.length - 1, i + 1));
                }}
                className="p-1 text-slate-200 disabled:opacity-35 hover:bg-slate-700 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Add A4 page"
                onClick={handleAddPage}
                className="p-1 border-l border-slate-700 text-indigo-300 hover:bg-indigo-600 hover:text-white cursor-pointer"
                title="Add new A4 page"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {!isSplit && (
              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-100 text-xs font-semibold hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                title="Download Active A4 Page as PNG"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" /> PNG
              </button>
            )}

            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-100 text-xs font-semibold hover:bg-slate-700 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              title="Export All A4 Pages to PDF"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 text-rose-400 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-rose-400" />
              )}
              <span>PDF</span>
            </button>

            {onInsertImageToNote && (
              <button
                type="button"
                onClick={handleInsertIntoNote}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 cursor-pointer whitespace-nowrap shrink-0"
                title="Embed active A4 page into companion Note"
              >
                Insert
              </button>
            )}

            {onInsertAllPagesToNote && pages.length > 1 && !isSplit && (
              <button
                type="button"
                onClick={handleInsertAllIntoNote}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-600 text-white text-xs font-bold hover:bg-teal-500 cursor-pointer whitespace-nowrap shrink-0"
                title="Insert all drafted A4 pages into companion Note"
              >
                All ({pages.length})
              </button>
            )}

            <button
              type="button"
              data-testid="a4-zen-focus-btn"
              aria-label="Toggle Zen Focus Mode"
              onClick={() => setZenFocus(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-200 text-xs font-semibold hover:border-indigo-400 cursor-pointer whitespace-nowrap shrink-0"
              title="Zen Focus Mode (Z)"
            >
              <Eye className="w-3.5 h-3.5 text-indigo-300" />
              <span className="hidden lg:inline">Zen</span>
            </button>

            {onClose && (
              <button
                type="button"
                aria-label="Close A4 Studio"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Paper Studio Popover */}
      {studioPopover === 'paperStudio' && (
        <div
          ref={studioPopoverPanelRef}
          data-testid="a4-paper-studio-popover"
          style={
            studioPopoverPos
              ? {
                  position: 'fixed',
                  left: `${studioPopoverPos.left}px`,
                  top: `${studioPopoverPos.top}px`,
                  width: `${studioPopoverPos.width}px`,
                  maxHeight: `${studioPopoverPos.maxHeight}px`,
                }
              : { position: 'fixed', left: '16px', top: '56px', width: '296px' }
          }
          className="z-[75] overflow-y-auto rounded-2xl border border-slate-700 bg-[#141b2d] text-slate-100 shadow-2xl p-3.5 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-300">
              Paper &amp; Grid Studio
            </span>
            <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-950/60 border border-emerald-700/50 px-1.5 py-0.5 rounded">
              Grid Protected
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-slate-400">Template Pattern</div>
            <div className="grid grid-cols-4 gap-1.5">
              {PAPER_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPageTemplate(t.id)}
                  className={`py-1.5 px-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    activeTemplate === t.id
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-slate-400">Sheet Tint</div>
            <div className="grid grid-cols-2 gap-1.5">
              {PAPER_TINTS.map((tint) => (
                <button
                  key={tint.id}
                  type="button"
                  aria-label={`Paper tint ${tint.label}`}
                  onClick={() => setPageTint(tint.id)}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    activeTint === tint.id
                      ? 'border-indigo-400 bg-indigo-950/60 text-white'
                      : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-slate-500 shrink-0"
                    style={{ backgroundColor: tint.hex }}
                  />
                  <span className="truncate">{tint.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800">
            <button
              type="button"
              onClick={toggleOrientation}
              className="inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:border-indigo-400 text-xs font-semibold cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5 text-indigo-300" />
              {isLandscape ? 'Landscape' : 'Portrait'}
            </button>
            <button
              type="button"
              onClick={() => setPageViewMode((v) => (v === 'single' ? 'unlimited' : 'single'))}
              className="inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:border-emerald-400 text-xs font-semibold cursor-pointer"
            >
              <ScrollText className="w-3.5 h-3.5 text-emerald-300" />
              {pageViewMode === 'unlimited' ? 'Unlimited' : 'Single Page'}
            </button>
          </div>
        </div>
      )}

      {/* Sleek Contextual Sub-bar: Ink Palette, Nib Presets, 1:1 Preview, Dual Eraser, Snap & Auto-Shape, Stamps */}
      {toolsExpanded && !zenFocus && (
        <div className={`flex flex-wrap items-center justify-between gap-2 px-3 min-h-[42px] py-1 border-b shrink-0 relative ${subBarClass}`}>
          <div className="flex items-center gap-1.5 flex-wrap">
            {PEN_COLORS.slice(0, 6).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Ink color ${c}`}
                onClick={() => handleApplyColor(c)}
                className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                  color === c
                    ? 'scale-115 ring-2 ring-indigo-400 ring-offset-1 ring-offset-slate-900'
                    : 'border-slate-500'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            {recentColors
              .filter((rc) => !PEN_COLORS.slice(0, 6).includes(rc.toLowerCase()))
              .slice(0, 3)
              .map((rc) => (
                <button
                  key={rc}
                  type="button"
                  aria-label={`Recent ink color ${rc}`}
                  onClick={() => handleApplyColor(rc)}
                  title={`Recent: ${rc}`}
                  className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                    color === rc
                      ? 'scale-115 ring-2 ring-indigo-400 ring-offset-1 ring-offset-slate-900'
                      : 'border-slate-500'
                  }`}
                  style={{ backgroundColor: rc }}
                />
              ))}
            <div className="relative flex items-center">
              <RainbowColorButton
                testId="a4-pro-color-trigger"
                ariaLabel="Custom ink color picker"
                color={color}
                active={colorPopoverOpen}
                onClick={() => setColorPopoverOpen((v) => !v)}
              />
              {colorPopoverOpen && (
                <>
                  <div
                    aria-hidden="true"
                    onClick={() => {
                      addRecentColor(color);
                      setColorPopoverOpen(false);
                    }}
                    className="fixed inset-0 z-40"
                  />
                  <div className="fixed left-1/2 -translate-x-1/2 top-24 sm:absolute sm:left-0 sm:translate-x-0 sm:top-full sm:mt-2 z-50">
                    <ProColorPicker
                      testId="a4-pro-color-picker"
                      value={color}
                      onChange={(nextCss) => handleApplyColor(nextCss)}
                    />
                  </div>
                </>
              )}
            </div>

            {/* Nib Size Presets + 1:1 Real-Paper Scaled Stroke Preview + Loupe */}
            <div className="flex items-center gap-1 ml-1 text-[11px] font-mono text-slate-300 relative">
              <div className="hidden lg:inline-flex items-center gap-0.5 p-0.5 rounded-md border border-slate-700 bg-slate-900/90 mr-1">
                {NIB_PRESETS.map((nib) => (
                  <button
                    key={nib.id}
                    type="button"
                    data-testid={`a4-nib-${nib.id}`}
                    onClick={() => handleWidthChange(nib.width)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold cursor-pointer ${
                      Math.abs(width - nib.width) < 0.2
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                    title={`${nib.label} (${nib.width}px)`}
                  >
                    {nib.label}
                  </button>
                ))}
              </div>
              <div
                data-testid="a4-size-preview"
                data-real-stroke-px={previewMetrics.realScreenWidthPx}
                data-preview-tint={activeTint}
                data-preview-template={activeTemplate}
                title={`1:1 Real Paper Preview: ${previewMetrics.realScreenWidthPx}px on ${activeTemplate}`}
                className="w-14 h-6 rounded-md border border-slate-600 flex items-center justify-center shrink-0 shadow-inner overflow-hidden"
              >
                <RealPaperStrokePreviewCanvas
                  tool={tool}
                  width={width}
                  color={color}
                  dash={dash}
                  tint={activeTint}
                  template={activeTemplate}
                  scale={previewMetrics.scale}
                  boxW={56}
                  boxH={24}
                />
              </div>
              <span className="tabular-nums w-10 text-slate-200">{width}px</span>
              <input
                type="range"
                aria-label="Stroke width slider"
                min={1}
                max={36}
                step={0.5}
                value={width}
                onPointerDown={() => setSizeLoupeActive(true)}
                onPointerUp={() => setSizeLoupeActive(false)}
                onBlur={() => setSizeLoupeActive(false)}
                onChange={(e) => handleWidthChange(Number(e.target.value))}
                className="w-16 sm:w-20 accent-indigo-500 cursor-pointer"
              />
              {sizeLoupeActive && (
                <div className="absolute left-0 top-full mt-2 z-40 rounded-lg border border-slate-600 bg-slate-900 p-2 shadow-2xl space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-300 gap-3">
                    <span>1:1 Real Sheet</span>
                    <span className="tabular-nums font-bold text-indigo-300">
                      {previewMetrics.realScreenWidthPx}px
                    </span>
                  </div>
                  <div className="rounded border border-slate-700 overflow-hidden">
                    <RealPaperStrokePreviewCanvas
                      tool={tool}
                      width={width}
                      color={color}
                      dash={dash}
                      tint={activeTint}
                      template={activeTemplate}
                      scale={previewMetrics.scale}
                      boxW={128}
                      boxH={52}
                    />
                  </div>
                </div>
              )}
            </div>

            {tool === 'eraser' && (
              <div className="flex items-center gap-0.5 p-0.5 rounded-md border border-rose-500/40 bg-slate-900">
                <button
                  type="button"
                  data-testid="a4-eraser-mode-area"
                  onClick={() => setEraserMode('area')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    eraserMode === 'area' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Area
                </button>
                <button
                  type="button"
                  data-testid="a4-eraser-mode-stroke"
                  onClick={() => setEraserMode('stroke')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    eraserMode === 'stroke' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Stroke
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              data-testid="a4-snap-grid-btn"
              aria-pressed={snapGrid}
              onClick={() => setSnapGrid((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                snapGrid
                  ? 'bg-cyan-600 text-white border-cyan-400'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-cyan-500'
              }`}
              title="Snap coordinates & geometry to 24px grid"
            >
              <Grid3x3 className="w-3 h-3" /> Snap
            </button>

            <button
              type="button"
              data-testid="a4-auto-shape-btn"
              aria-pressed={autoShapeSnap}
              onClick={() => setAutoShapeSnap((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                autoShapeSnap
                  ? 'bg-violet-600 text-white border-violet-400'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-violet-500'
              }`}
              title="Auto-convert hand-drawn lines, rectangles, and circles into clean vector shapes"
            >
              <Wand2 className="w-3 h-3" /> Auto-Shape
            </button>

            <select
              aria-label="Stroke dash pattern"
              value={dash}
              onChange={(e) => setDash(e.target.value as 'solid' | 'dashed' | 'dotted')}
              className="text-[11px] px-1.5 py-0.5 rounded border border-slate-700 bg-slate-800 text-slate-100"
            >
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>

            <button
              type="button"
              onClick={() => setFilled((v) => !v)}
              className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                filled
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'border-slate-700 bg-slate-800 text-slate-200'
              }`}
            >
              Fill
            </button>

            <label
              title="Ink Opacity"
              className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-slate-300 px-1.5 py-0.5 rounded border border-slate-700 bg-slate-800/80"
            >
              <span>α</span>
              <input
                type="range"
                aria-label="Stroke opacity"
                min={20}
                max={100}
                step={5}
                value={Math.round(strokeOpacity * 100)}
                onChange={(e) => {
                  const nextOp = Number(e.target.value) / 100;
                  setStrokeOpacity(nextOp);
                  if (selectedObject?.type === 'stroke') {
                    updateSelectedStroke((s) => ({ ...s, opacity: nextOp }));
                  }
                }}
                className="w-12 accent-indigo-500 cursor-pointer"
              />
              <span className="tabular-nums w-7 text-right">{Math.round(strokeOpacity * 100)}%</span>
            </label>

            <button
              type="button"
              onClick={() => setRulerVisible((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                rulerVisible
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-800 border-slate-700 text-slate-200'
              }`}
              title="Toggle Magnetic Rotatable Straight-Edge Ruler"
            >
              <Ruler className="w-3 h-3" /> Ruler
            </button>

            {/* Compact Stamps Menu */}
            <button
              type="button"
              data-testid="a4-stamps-menu-btn"
              onClick={(e) => openStudioPopover('stamps', e.currentTarget, { w: 190, h: 145 })}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                studioPopover === 'stamps'
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'border-slate-700 bg-slate-800 text-amber-300 hover:border-amber-400'
              }`}
              title="Place Study Stamps"
            >
              <Stamp className="w-3 h-3" /> Stamps
            </button>

            <button
              type="button"
              onClick={handleClearPage}
              className="p-1 rounded border border-slate-700 bg-slate-800 text-rose-400 hover:bg-rose-950/50 cursor-pointer"
              title="Clear current page"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Compact Stamps Popover */}
      {studioPopover === 'stamps' && (
        <div
          ref={studioPopoverPanelRef}
          style={
            studioPopoverPos
              ? {
                  position: 'fixed',
                  left: `${studioPopoverPos.left}px`,
                  top: `${studioPopoverPos.top}px`,
                  width: `${studioPopoverPos.width}px`,
                  maxHeight: `${studioPopoverPos.maxHeight}px`,
                }
              : { position: 'fixed', right: '24px', top: '96px', width: '190px' }
          }
          className="z-[75] rounded-xl border border-slate-700 bg-[#141b2d] shadow-2xl p-2 space-y-1.5 text-xs"
        >
          <button
            type="button"
            onClick={() => {
              placeQuickStamp('HIGH-YIELD ★', '#d97706');
              setStudioPopover(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40 font-bold hover:bg-amber-500/25 cursor-pointer"
          >
            HIGH-YIELD ★
          </button>
          <button
            type="button"
            onClick={() => {
              placeQuickStamp('EXAM TRAP ⚠', '#e11d48');
              setStudioPopover(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/40 font-bold hover:bg-rose-500/25 cursor-pointer"
          >
            EXAM TRAP ⚠
          </button>
          <button
            type="button"
            onClick={() => {
              placeQuickStamp('REVISE', '#6366f1');
              setStudioPopover(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/40 font-bold hover:bg-indigo-500/25 cursor-pointer"
          >
            REVISE
          </button>
        </div>
      )}

      {/* Selected Element / Lasso Group / Symbol Inspector Bar */}
      {(selectedStroke || selectedText || selectedGroupCount > 0) && !zenFocus && (
        <div
          data-testid="a4-selected-inspector"
          className="px-3 py-1.5 border-b border-indigo-500/40 bg-indigo-950/55 text-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedGroupCount > 0 ? (
              <span className="font-bold text-cyan-300 tabular-nums">
                Lasso Selection ({selectedGroupCount} element{selectedGroupCount === 1 ? '' : 's'})
              </span>
            ) : (
              <span className="font-bold text-indigo-300 capitalize">
                {selectedStroke ? selectedStroke.tool : selectedText?.kind}
              </span>
            )}

            {selectedStroke && isShapeOrSymbolTool(selectedStroke.tool) && (
              <>
                <select
                  aria-label="Change selected symbol shape"
                  data-testid="a4-selected-symbol-select"
                  value={selectedStroke.tool}
                  onChange={(e) =>
                    updateSelectedStroke((s) => ({ ...s, tool: e.target.value as A4StrokeTool }))
                  }
                  className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-slate-100 cursor-pointer"
                >
                  {SYMBOL_SWAP_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  data-testid="a4-selected-label-input"
                  value={selectedStroke.label || ''}
                  onChange={(e) => updateSelectedStroke((s) => ({ ...s, label: e.target.value }))}
                  placeholder="Symbol label..."
                  className="w-32 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-white placeholder-slate-400 focus:border-indigo-400 outline-none"
                />

                {!isConnectorTool(selectedStroke.tool) && (
                  <>
                    <button
                      type="button"
                      data-testid="a4-selected-rotate-ccw"
                      onClick={() =>
                        updateSelectedStroke((s) => ({
                          ...s,
                          rotation: (((s.rotation || 0) - 15) + 360) % 360,
                        }))
                      }
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 cursor-pointer"
                      title="Rotate -15°"
                    >
                      <RotateCcw className="w-3 h-3" /> 15°
                    </button>
                    <button
                      type="button"
                      data-testid="a4-selected-rotate-cw"
                      onClick={() =>
                        updateSelectedStroke((s) => ({
                          ...s,
                          rotation: ((s.rotation || 0) + 15) % 360,
                        }))
                      }
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 cursor-pointer"
                      title="Rotate +15°"
                    >
                      <RotateCw className="w-3 h-3" /> 15°
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelectedStroke((s) => ({ ...s, filled: !s.filled }))}
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                        selectedStroke.filled
                          ? 'bg-indigo-600 border-indigo-400 text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-200'
                      }`}
                    >
                      Fill
                    </button>
                  </>
                )}
              </>
            )}

            {selectedText && selectedText.kind !== 'step' && (
              <button
                type="button"
                onClick={() =>
                  setTextDraft({
                    editingItemId: selectedText.id,
                    pageIdx: safeIdx,
                    kind: (selectedText.kind === 'stamp' ? 'text' : selectedText.kind) as 'text' | 'sticky' | 'formula',
                    x: selectedText.x,
                    y: selectedText.y,
                    header: selectedText.header || '',
                    value: selectedText.text,
                    fontSize: selectedText.fontSize,
                  })
                }
                className="px-2 py-0.5 rounded border border-indigo-400 bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
              >
                Edit Content
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {selectedGroupCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedGroupIds(null)}
                className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 text-[11px] font-semibold cursor-pointer"
              >
                Deselect
              </button>
            )}
            <button
              type="button"
              onClick={handleDuplicateSelected}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 text-[11px] font-semibold cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Duplicate
            </button>
            <button
              type="button"
              data-testid="a4-selected-delete"
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-500/60 bg-rose-500/20 text-rose-200 hover:bg-rose-600 hover:text-white text-[11px] font-bold cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Delete
            </button>
          </div>
        </div>
      )}

      {/* Main Drafting Body: Sleek Docked Rail (w-14) + Live Pages Deck + Sheet Stage */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {zenFocus && (
          <div
            data-testid="a4-zen-floating-hud"
            className="absolute top-3 right-3 z-30 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-slate-950/95 border border-slate-700/80 shadow-2xl text-xs text-slate-100"
          >
            <button
              type="button"
              aria-label="Undo in Zen mode"
              onClick={handleUndo}
              className="p-1 rounded-full hover:bg-slate-800 cursor-pointer"
              title="Undo"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono tabular-nums px-1 text-slate-300">
              P{safeIdx + 1}/{pages.length}
            </span>
            <button
              type="button"
              data-testid="a4-zen-exit-btn"
              onClick={() => setZenFocus(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
            >
              <EyeOff className="w-3 h-3" /> Exit Zen
            </button>
          </div>
        )}

        {toolsExpanded && !zenFocus && (
          <aside className="w-14 border-r border-slate-800 bg-[#0d1323] overflow-y-auto p-1 flex flex-col gap-1.5 shrink-0 items-center">
            {[
              { id: 'select' as const, label: 'Select', shortcut: 'V', Icon: MousePointer2 },
              { id: 'lasso' as const, label: 'Lasso', shortcut: 'Q', Icon: Lasso },
              { id: 'pan' as const, label: 'Pan', shortcut: 'H', Icon: Hand },
            ].map(({ id, label, shortcut, Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`a4-tool-${id}`}
                aria-label={`A4 ${label}`}
                title={`${label} (${shortcut})`}
                onClick={() => setTool(id)}
                className={`w-11 py-1.5 px-0.5 rounded-xl flex flex-col items-center justify-center text-[9px] font-semibold cursor-pointer transition-colors ${
                  tool === id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 mb-0.5" />
                <span className="truncate w-full text-center">{label}</span>
              </button>
            ))}

            <div className="w-8 h-px bg-slate-800 my-0.5" />

            {[
              { id: 'pen' as const, label: 'Pen', shortcut: 'P', Icon: PenTool },
              { id: 'fountain' as const, label: 'Ink', shortcut: 'F', Icon: Sparkles },
              { id: 'pencil' as const, label: 'Pencil', shortcut: 'G', Icon: Pencil },
              { id: 'marker' as const, label: 'Marker', shortcut: 'M', Icon: Highlighter },
              { id: 'highlighter' as const, label: 'Hilite', shortcut: '', Icon: Highlighter },
              { id: 'eraser' as const, label: 'Eraser', shortcut: 'E', Icon: Eraser },
              { id: 'laser' as const, label: 'Laser', shortcut: '', Icon: Sparkles },
            ].map(({ id, label, shortcut, Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`a4-tool-${id}`}
                aria-label={`A4 ${label}`}
                title={shortcut ? `${label} (${shortcut})` : label}
                onClick={() => setTool(id)}
                className={`w-11 py-1.5 px-0.5 rounded-xl flex flex-col items-center justify-center text-[9px] font-semibold cursor-pointer transition-colors ${
                  tool === id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 mb-0.5" />
                <span className="truncate w-full text-center">{label}</span>
              </button>
            ))}

            <div className="w-8 h-px bg-slate-800 my-0.5" />

            {/* Consolidated Shapes & Symbols 4x4 Popover Trigger */}
            <button
              type="button"
              data-testid="a4-tool-shapes-trigger"
              aria-label="A4 Shapes and Symbols"
              aria-expanded={studioPopover === 'shapes'}
              title="Shapes & Symbols (S)"
              onClick={(e) => {
                if (!isShapeActive) setTool(lastShapeTool);
                openStudioPopover('shapes', e.currentTarget, { w: 264, h: 276 });
              }}
              className={`w-11 py-1.5 px-0.5 rounded-xl flex flex-col items-center justify-center text-[9px] font-semibold cursor-pointer transition-colors ${
                isShapeActive || studioPopover === 'shapes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Shapes className="w-3.5 h-3.5 mb-0.5" />
              <span className="truncate w-full text-center">Shapes</span>
            </button>

            <div className="w-8 h-px bg-slate-800 my-0.5" />

            {[
              { id: 'text' as const, label: 'Text', shortcut: 'T', Icon: Type },
              { id: 'sticky' as const, label: 'Sticky', shortcut: '', Icon: StickyNote },
              { id: 'formula' as const, label: 'Formula', shortcut: '', Icon: FilePlus2 },
              { id: 'step' as const, label: 'Step #', shortcut: '', Icon: Hash },
            ].map(({ id, label, shortcut, Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`a4-tool-${id}`}
                aria-label={`A4 ${label}`}
                title={shortcut ? `${label} (${shortcut})` : label}
                onClick={() => setTool(id)}
                className={`w-11 py-1.5 px-0.5 rounded-xl flex flex-col items-center justify-center text-[9px] font-semibold cursor-pointer transition-colors ${
                  tool === id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 mb-0.5" />
                <span className="truncate w-full text-center">{label}</span>
              </button>
            ))}
          </aside>
        )}

        {/* Consolidated 4x4 Shapes & Symbols Popover */}
        {studioPopover === 'shapes' && (
          <div
            ref={studioPopoverPanelRef}
            data-testid="a4-shapes-popover"
            style={
              studioPopoverPos
                ? {
                    position: 'fixed',
                    left: `${studioPopoverPos.left}px`,
                    top: `${studioPopoverPos.top}px`,
                    width: `${studioPopoverPos.width}px`,
                    maxHeight: `${studioPopoverPos.maxHeight}px`,
                  }
                : { position: 'fixed', left: '64px', top: '260px', width: '264px' }
            }
            className="z-[75] overflow-y-auto rounded-2xl border border-slate-700 bg-[#141b2d] text-slate-100 shadow-2xl p-2.5 space-y-2 text-xs"
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-300">
                Shapes &amp; Geometry
              </span>
              <span className="text-[10px] text-slate-400">Hold Shift for 1:1</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {shapeMenuItems.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`a4-shape-${id}`}
                  onClick={() => {
                    setLastShapeTool(id);
                    setTool(id);
                    setStudioPopover(null);
                  }}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-[10px] font-semibold cursor-pointer transition-colors ${
                    tool === id
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 mb-1" />
                  <span className="truncate w-full text-center">{label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Live Pages Thumbnail Sidebar */}
        {pagesDeckOpen && !zenFocus && (
          <aside className="w-36 border-r border-slate-800 bg-[#0c1220] overflow-y-auto p-2 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 px-0.5">
              <span>Pages Deck</span>
              <button
                type="button"
                onClick={handleAddPage}
                className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] cursor-pointer"
                title="Add blank page"
              >
                + Page
              </button>
            </div>
            <div className="space-y-2">
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  className={`rounded-lg p-1.5 border transition-colors ${
                    idx === safeIdx
                      ? 'border-indigo-500 bg-indigo-950/50'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedObject(null);
                      setSelectedGroupIds(null);
                      setPageIndex(idx);
                    }}
                    className="w-full cursor-pointer text-left space-y-1"
                  >
                    <PageThumbnailCanvas page={p} />
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-300 px-0.5 tabular-nums">
                      <span>P{idx + 1}</span>
                      <span>{p.strokes.length + (p.textItems?.length || 0)} obj</span>
                    </div>
                  </button>
                  <div className="flex items-center justify-between gap-0.5 pt-1 mt-1 border-t border-slate-800">
                    <button
                      type="button"
                      aria-label={`Move page ${idx + 1} up`}
                      disabled={idx === 0}
                      onClick={() => handleMovePage(idx, -1)}
                      className="p-0.5 rounded text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move page ${idx + 1} down`}
                      disabled={idx === pages.length - 1}
                      onClick={() => handleMovePage(idx, 1)}
                      className="p-0.5 rounded text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Duplicate page ${idx + 1}`}
                      onClick={() => handleClonePage(idx)}
                      className="p-0.5 rounded text-slate-400 hover:text-indigo-400 cursor-pointer"
                      title="Clone page"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete page ${idx + 1}`}
                      onClick={() => handleDeletePage(idx)}
                      className="p-0.5 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                      title={pages.length > 1 ? 'Delete page' : 'Clear page'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* Sheet Viewport */}
        <div
          ref={viewportRef}
          className={`flex-1 min-w-0 overflow-auto p-3 sm:p-5 flex flex-col items-center relative gap-5 ${stageClass}`}
        >
          {pageViewMode === 'unlimited' ? (
            <>
              {pages.map((p, idx) => (
                <UnlimitedPageCanvas
                  key={p.id}
                  page={p}
                  pageIdx={idx}
                  isActivePage={idx === safeIdx}
                  zoom={zoom}
                  tool={tool}
                  selectedObject={selectedObject}
                  selectedGroupIds={selectedGroupIds}
                  previewStrokeRef={activeStrokeRef}
                  laserTrailRef={laserTrailRef}
                  lassoPointsRef={lassoPointsRef}
                  drawTick={drawTick}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={finishStroke}
                  onDoubleClick={handleCanvasDoubleClick}
                  onActivatePage={(targetIdx) => {
                    setSelectedObject(null);
                    setSelectedGroupIds(null);
                    setPageIndex(targetIdx);
                  }}
                />
              ))}
              <button
                type="button"
                data-testid="a4-unlimited-add-page"
                onClick={handleAddPage}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg cursor-pointer shrink-0 mb-6"
              >
                <Plus className="w-4 h-4" /> Add Another A4 Page ({pages.length} total)
              </button>
            </>
          ) : (
            <div
              className="shadow-2xl border border-slate-700/80 rounded-md overflow-hidden shrink-0 relative"
              style={{
                width: zoom > 1 ? `${Math.round((isLandscape ? 780 : 560) * zoom)}px` : '100%',
                maxWidth: `${Math.round((isLandscape ? 780 : 560) * zoom)}px`,
              }}
            >
              <canvas
                ref={canvasRef}
                width={logicalW}
                height={logicalH}
                data-a4-page-index={safeIdx}
                onPointerDown={(e) => handleCanvasPointerDown(safeIdx, e)}
                onPointerMove={(e) => handleCanvasPointerMove(safeIdx, e)}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                onPointerLeave={() => {
                  if (hoveredEraseIdRef.current) {
                    hoveredEraseIdRef.current = null;
                    scheduleSingleDraw();
                  }
                }}
                onDoubleClick={(e) => handleCanvasDoubleClick(safeIdx, e)}
                className={`w-full h-auto block touch-none ${
                  tool === 'pan' ? 'cursor-grab active:cursor-grabbing' : tool === 'select' ? 'cursor-move' : 'cursor-crosshair'
                }`}
              />

              {/* Magnetic Rotatable Draggable Straight-Edge Ruler */}
              {rulerVisible && (
                <div
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    rulerDragRef.current = {
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startX: rulerX,
                      startY: rulerY,
                    };
                  }}
                  onPointerMove={(e) => {
                    if (!rulerDragRef.current || !canvasRef.current) return;
                    const rect = canvasRef.current.getBoundingClientRect();
                    const scaleX = logicalW / rect.width;
                    const scaleY = logicalH / rect.height;
                    setRulerX(
                      Math.max(40, Math.min(logicalW - 40, rulerDragRef.current.startX + (e.clientX - rulerDragRef.current.startClientX) * scaleX))
                    );
                    setRulerY(
                      Math.max(40, Math.min(logicalH - 40, rulerDragRef.current.startY + (e.clientY - rulerDragRef.current.startClientY) * scaleY))
                    );
                  }}
                  onPointerUp={() => {
                    rulerDragRef.current = null;
                  }}
                  style={{
                    top: `${(rulerY / logicalH) * 100}%`,
                    left: `${(rulerX / logicalW) * 100}%`,
                    width: '96%',
                    transform: `translate(-50%, -50%) rotate(${rulerAngle}deg)`,
                  }}
                  className="absolute h-8 bg-amber-300/80 border-y-2 border-amber-700 flex items-center justify-between px-4 text-[10px] font-mono font-bold text-amber-950 shadow-md pointer-events-auto cursor-move"
                >
                  <span className="truncate">RULER · {rulerAngle}° · SNAP EDGE</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setRulerY((y) => Math.max(40, y - 36))}
                      className="px-1.5 py-0.5 rounded bg-white/85 hover:bg-white cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => setRulerY((y) => Math.min(logicalH - 40, y + 36))}
                      className="px-1.5 py-0.5 rounded bg-white/85 hover:bg-white cursor-pointer"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setRulerAngle((a) => Math.max(-60, a - 15))}
                      className="px-1.5 py-0.5 rounded bg-white/85 hover:bg-white cursor-pointer inline-flex items-center gap-0.5"
                    >
                      <RotateCcw className="w-2.5 h-2.5" /> 15°
                    </button>
                    <button
                      type="button"
                      onClick={() => setRulerAngle((a) => Math.min(60, a + 15))}
                      className="px-1.5 py-0.5 rounded bg-white/85 hover:bg-white cursor-pointer inline-flex items-center gap-0.5"
                    >
                      <RotateCw className="w-2.5 h-2.5" /> 15°
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRulerX(logicalW / 2);
                        setRulerAngle(0);
                      }}
                      className="px-1.5 py-0.5 rounded bg-white/85 hover:bg-white cursor-pointer"
                    >
                      0°
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Quick Pagination Strip */}
      <div className="px-3 py-1.5 border-t border-slate-800 bg-[#090d16] flex items-center justify-between gap-2 overflow-x-auto shrink-0 text-slate-200">
        <div className="flex items-center gap-1.5">
          {pages.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelectedObject(null);
                setPageIndex(idx);
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap border tabular-nums ${
                idx === safeIdx
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              P{idx + 1} ({p.strokes.length + (p.textItems?.length || 0)})
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleClonePage(safeIdx)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-800 text-[11px] font-medium hover:bg-slate-700 cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3 h-3" /> Clone
          </button>
          <button
            type="button"
            onClick={() => handleDeletePage(safeIdx)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-800 text-[11px] font-medium text-rose-400 hover:bg-rose-950/50 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3 h-3" /> {pages.length > 1 ? 'Del Page' : 'Reset'}
          </button>
        </div>
      </div>

      {/* Text / Sticky / Formula Modal */}
      {textDraft && (
        <div className="absolute inset-0 z-30 bg-slate-950/65 flex items-center justify-center p-4">
          <form
            onSubmit={handleCommitTextDraft}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white capitalize">
                {textDraft.editingItemId ? `Edit ${textDraft.kind}` : `Place ${textDraft.kind} on A4 Sheet`}
              </h4>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">{textDraft.fontSize}px</span>
            </div>

            {(textDraft.kind === 'sticky' || textDraft.kind === 'formula') && (
              <input
                type="text"
                value={textDraft.header}
                onChange={(e) => setTextDraft((prev) => (prev ? { ...prev, header: e.target.value } : null))}
                placeholder={textDraft.kind === 'sticky' ? 'Sticky Card Header (optional)' : 'Formula Title (optional)'}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
              />
            )}

            <textarea
              rows={3}
              autoFocus
              value={textDraft.value}
              onChange={(e) => setTextDraft((prev) => (prev ? { ...prev, value: e.target.value } : null))}
              placeholder={
                textDraft.kind === 'formula'
                  ? 'e.g. Tax = Income × Rate - Rebate'
                  : textDraft.kind === 'sticky'
                    ? 'Margin sticky reminder...'
                    : 'Type annotation text...'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="text-slate-500 font-medium">Font Size</label>
                <input
                  type="range"
                  min={11}
                  max={42}
                  value={textDraft.fontSize}
                  onChange={(e) =>
                    setTextDraft((prev) => (prev ? { ...prev, fontSize: Number(e.target.value) } : null))
                  }
                  className="flex-1 accent-indigo-600 cursor-pointer"
                />
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 overflow-hidden">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                  Live Size Preview
                </div>
                <div
                  className="truncate font-semibold"
                  style={{
                    fontSize: `${Math.min(28, textDraft.fontSize)}px`,
                    color,
                  }}
                >
                  {textDraft.value.trim() || 'Sample Preview Text'}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTextDraft(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                {textDraft.editingItemId ? 'Update Item' : 'Place Item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
