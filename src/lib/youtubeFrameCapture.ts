/**
 * Pure frame-capture geometry, YouTube storyboard parser, and balanced JSON
 * extraction helpers for BELIVER's Built-in App YouTube Player (#19).
 *
 * Strictly scoped to the App's Built-in YouTube Player (NOT Browser YouTube website).
 */

export interface SlotViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ComputedFrameCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  targetW: number;
  targetH: number;
}

export type YoutubeFrameCaptureTier =
  | 'native_pixelcopy'
  | 'live_tab_display'
  | 'server_timestamp_frame'
  | 'thumbnail_fallback';

/**
 * Computes clamped pixel crop coordinates inside a captured tab/window frame
 * matching the exact on-screen slot of the Built-in App YouTube Player.
 */
export function computeSlotCropRect(
  slotRect: SlotViewportRect,
  viewportWidth: number,
  viewportHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  maxOutputWidth = 860
): ComputedFrameCrop | null {
  if (
    !slotRect ||
    slotRect.width < 16 ||
    slotRect.height < 16 ||
    viewportWidth < 32 ||
    viewportHeight < 32 ||
    sourceWidth < 16 ||
    sourceHeight < 16
  ) {
    return null;
  }

  const scaleX = sourceWidth / viewportWidth;
  const scaleY = sourceHeight / viewportHeight;

  const sx = Math.max(0, Math.min(sourceWidth - 16, Math.round(slotRect.left * scaleX)));
  const sy = Math.max(0, Math.min(sourceHeight - 16, Math.round(slotRect.top * scaleY)));
  const rawSw = Math.round(slotRect.width * scaleX);
  const rawSh = Math.round(slotRect.height * scaleY);
  const sw = Math.max(16, Math.min(sourceWidth - sx, rawSw));
  const sh = Math.max(16, Math.min(sourceHeight - sy, rawSh));

  const clampedMaxW = Math.max(160, Math.min(1280, Math.round(maxOutputWidth)));
  const targetW = Math.min(clampedMaxW, sw);
  const targetH = Math.max(90, Math.round((targetW * sh) / Math.max(1, sw)));

  return { sx, sy, sw, sh, targetW, targetH };
}

/**
 * Determines the ordered capture pipeline for the Built-in App YouTube Player.
 * Native Android uses PixelCopy first (captures real hardware video frames offline in 1 tap).
 */
export function resolveYoutubeCapturePipeline(options: {
  isNativeAndroid: boolean;
  hasDisplayMedia: boolean;
  hasServerApi: boolean;
}): YoutubeFrameCaptureTier[] {
  const pipeline: YoutubeFrameCaptureTier[] = [];
  if (options.isNativeAndroid) {
    pipeline.push('native_pixelcopy');
  }
  if (options.hasDisplayMedia) {
    pipeline.push('live_tab_display');
  }
  if (options.hasServerApi) {
    pipeline.push('server_timestamp_frame');
  }
  pipeline.push('thumbnail_fallback');
  return pipeline;
}

/**
 * Safely extracts a balanced JSON object starting after a marker such as
 * `ytInitialPlayerResponse = ` without breaking on nested `};` inside strings.
 */
export function extractBalancedJsonObject(source: string, marker: string): string | null {
  if (!source || !marker) return null;
  const idx = source.indexOf(marker);
  if (idx < 0) return null;
  const startBrace = source.indexOf('{', idx + marker.length);
  if (startBrace < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startBrace; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(startBrace, i + 1);
      }
    }
  }
  return null;
}

export interface StoryboardFrameLocation {
  sheetUrl: string;
  tileWidth: number;
  tileHeight: number;
  cropX: number;
  cropY: number;
  frameIndex: number;
  level: number;
}

/**
 * Parses YouTube's `playerStoryboardSpecRenderer.spec` and resolves the exact
 * storyboard sprite sheet URL + tile crop rectangle for a given playback second.
 * Returns candidates ordered from highest resolution tier down to lowest.
 */
export function parseYoutubeStoryboardCandidates(
  spec: string,
  durationSec: number,
  targetSec: number
): StoryboardFrameLocation[] {
  if (!spec || typeof spec !== 'string') return [];
  const parts = spec.split('|');
  if (parts.length < 2) return [];
  const basePattern = parts[0];
  if (!basePattern || !/^https?:\/\//i.test(basePattern)) return [];

  const safeSec = Math.max(0, Number.isFinite(targetSec) ? targetSec : 0);
  const durMs = Math.max(1000, (Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 60) * 1000);
  const results: StoryboardFrameLocation[] = [];

  // Iterate from highest resolution tier down to tier 1 (skipping tier 0 tiny preview if higher exists)
  for (let i = parts.length - 1; i >= 1; i -= 1) {
    const fields = parts[i].split('#');
    if (fields.length < 8) continue;
    const tileWidth = Number(fields[0]);
    const tileHeight = Number(fields[1]);
    const totalFrames = Number(fields[2]);
    const cols = Math.max(1, Number(fields[3]));
    const rows = Math.max(1, Number(fields[4]));
    const intervalMs = Number(fields[5]);
    const namePattern = fields[6] || 'M$M';
    const sigh = fields[7];

    if (
      !Number.isFinite(tileWidth) ||
      tileWidth < 20 ||
      !Number.isFinite(tileHeight) ||
      tileHeight < 20 ||
      !Number.isFinite(totalFrames) ||
      totalFrames < 1 ||
      !sigh
    ) {
      continue;
    }

    const msPerFrame = intervalMs > 0 ? intervalMs : durMs / Math.max(1, totalFrames);
    const frameIndex = Math.max(
      0,
      Math.min(totalFrames - 1, Math.floor((safeSec * 1000) / Math.max(200, msPerFrame)))
    );
    const perSheet = cols * rows;
    const sheetIdx = Math.floor(frameIndex / perSheet);
    const idxInSheet = frameIndex % perSheet;
    const col = idxInSheet % cols;
    const row = Math.floor(idxInSheet / cols);
    const level = i - 1;
    const resolvedName = namePattern.replace('$M', String(sheetIdx));
    const urlBase = basePattern
      .replace('$L', String(level))
      .replace('$N', resolvedName);
    const sheetUrl = urlBase.concat(
      urlBase.includes('?') ? `&sigh=${encodeURIComponent(sigh)}` : `?sigh=${encodeURIComponent(sigh)}`
    );

    results.push({
      sheetUrl,
      tileWidth,
      tileHeight,
      cropX: col * tileWidth,
      cropY: row * tileHeight,
      frameIndex,
      level,
    });
  }

  return results;
}

export interface BlankFrameAnalysis {
  isBlank: boolean;
  reason: 'empty' | 'solid_black' | 'solid_uniform' | 'low_variance' | null;
  meanLuma: number;
  minLuma: number;
  maxLuma: number;
  dynamicRange: number;
  lumaStdDev: number;
  sampleCount: number;
}

/**
 * Deterministic pure luminance variance analyzer over RGBA image buffers.
 * Rejects solid black hardware-overlay frames (PixelCopy/DRM blank surfaces),
 * blank white/grey frames, and flat unrendered video frames while allowing
 * genuine dark-mode coding/slide lectures with text or diagram contrast.
 */
export function analyzeFramePixelsForBlankPure(
  rgba: ArrayLike<number>,
  width: number,
  height: number
): BlankFrameAnalysis {
  const safeW = Math.floor(width);
  const safeH = Math.floor(height);
  if (!rgba || safeW < 8 || safeH < 8 || rgba.length < safeW * safeH * 4) {
    return {
      isBlank: true,
      reason: 'empty',
      meanLuma: 0,
      minLuma: 0,
      maxLuma: 0,
      dynamicRange: 0,
      lumaStdDev: 0,
      sampleCount: 0,
    };
  }

  const cols = Math.min(24, safeW);
  const rows = Math.min(16, safeH);
  // Inset slightly from 1px outer borders so rounded corners / hairline borders don't fake variance
  const marginX = safeW >= 32 ? Math.max(2, Math.floor(safeW * 0.04)) : 0;
  const marginY = safeH >= 32 ? Math.max(2, Math.floor(safeH * 0.04)) : 0;
  const spanX = Math.max(1, safeW - marginX * 2 - 1);
  const spanY = Math.max(1, safeH - marginY * 2 - 1);

  const lumaValues: number[] = [];
  let minLuma = 255;
  let maxLuma = 0;
  let sumLuma = 0;
  let nonOpaqueCount = 0;

  for (let r = 0; r < rows; r += 1) {
    const py = marginY + Math.round((r / Math.max(1, rows - 1)) * spanY);
    for (let c = 0; c < cols; c += 1) {
      const px = marginX + Math.round((c / Math.max(1, cols - 1)) * spanX);
      const idx = (py * safeW + px) * 4;
      const alpha = rgba[idx + 3] ?? 255;
      if (alpha < 16) nonOpaqueCount += 1;
      const red = rgba[idx] ?? 0;
      const green = rgba[idx + 1] ?? 0;
      const blue = rgba[idx + 2] ?? 0;
      const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      lumaValues.push(luma);
      sumLuma += luma;
      if (luma < minLuma) minLuma = luma;
      if (luma > maxLuma) maxLuma = luma;
    }
  }

  const count = lumaValues.length;
  if (count === 0 || nonOpaqueCount > count * 0.85) {
    return {
      isBlank: true,
      reason: 'empty',
      meanLuma: 0,
      minLuma: 0,
      maxLuma: 0,
      dynamicRange: 0,
      lumaStdDev: 0,
      sampleCount: count,
    };
  }

  const meanLuma = sumLuma / count;
  let sqDiffSum = 0;
  for (let i = 0; i < count; i += 1) {
    const d = lumaValues[i] - meanLuma;
    sqDiffSum += d * d;
  }
  const lumaStdDev = Math.sqrt(sqDiffSum / count);
  const dynamicRange = maxLuma - minLuma;

  if (maxLuma < 14 && lumaStdDev < 4.5) {
    return {
      isBlank: true,
      reason: 'solid_black',
      meanLuma,
      minLuma,
      maxLuma,
      dynamicRange,
      lumaStdDev,
      sampleCount: count,
    };
  }

  if (dynamicRange < 10 && lumaStdDev < 3.2) {
    return {
      isBlank: true,
      reason: 'solid_uniform',
      meanLuma,
      minLuma,
      maxLuma,
      dynamicRange,
      lumaStdDev,
      sampleCount: count,
    };
  }

  if (dynamicRange < 16 && lumaStdDev < 2.2) {
    return {
      isBlank: true,
      reason: 'low_variance',
      meanLuma,
      minLuma,
      maxLuma,
      dynamicRange,
      lumaStdDev,
      sampleCount: count,
    };
  }

  return {
    isBlank: false,
    reason: null,
    meanLuma,
    minLuma,
    maxLuma,
    dynamicRange,
    lumaStdDev,
    sampleCount: count,
  };
}

/**
 * Computes a center 16:9 crop rectangle for 4:3 letterboxed YouTube fallback thumbnails
 * (like hqdefault 480x360) so black top/bottom letterbox bars are trimmed automatically.
 */
export function computeThumbLetterboxCropRect(
  naturalWidth: number,
  naturalHeight: number
): { sx: number; sy: number; sw: number; sh: number } {
  const w = Math.max(1, Math.round(naturalWidth));
  const h = Math.max(1, Math.round(naturalHeight));
  const ratio = w / h;
  // Standard 4:3 YouTube thumbnails (ratio ~1.333) pack 16:9 video centered with black top & bottom bars
  if (ratio > 1.25 && ratio < 1.45 && w >= 240) {
    const targetH = Math.round((w * 9) / 16);
    if (targetH > 40 && targetH < h) {
      const sy = Math.floor((h - targetH) / 2);
      return { sx: 0, sy, sw: w, sh: targetH };
    }
  }
  return { sx: 0, sy: 0, sw: w, sh: h };
}

