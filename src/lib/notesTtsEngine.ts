import { decodeBasicEntities } from './richTextTools';

export type TtsScope = 'all' | 'selection' | 'fromHeading' | 'currentPage';

export type TtsVoiceProfileId = 'us' | 'uk' | 'in_en' | 'in_hi' | 'all_rounder';

export type TtsPauseStyle = 'crisp' | 'balanced' | 'relaxed';

export interface TtsCustomDictionaryEntry {
  from: string;
  to: string;
}

export interface TtsVoiceProfile {
  id: TtsVoiceProfileId;
  name: string;
  shortLabel: string;
  localeBadge: string;
  tagline: string;
  preferredLangs: string[];
  defaultPitch: number;
  defaultRateMul: number;
  samplePhrase: string;
}

export const TTS_VOICE_PROFILES: readonly TtsVoiceProfile[] = [
  {
    id: 'us',
    name: 'US English',
    shortLabel: 'US',
    localeBadge: 'en-US',
    tagline: 'Neutral studio American pronunciation',
    preferredLangs: ['en-us', 'en-ca', 'en'],
    defaultPitch: 1.0,
    defaultRateMul: 1.0,
    samplePhrase: 'Section 143 requires fair valuation u/s 2(42) w.e.f. Assessment Year 2026.',
  },
  {
    id: 'uk',
    name: 'UK English',
    shortLabel: 'UK',
    localeBadge: 'en-GB',
    tagline: 'Crisp Oxford academic articulation',
    preferredLangs: ['en-gb', 'en-au', 'en-ie', 'en'],
    defaultPitch: 0.98,
    defaultRateMul: 0.98,
    samplePhrase: 'Schedule III classifies equity and liabilities i.e. capital reserves and debt.',
  },
  {
    id: 'in_en',
    name: 'Indian English',
    shortLabel: 'IN-EN',
    localeBadge: 'en-IN',
    tagline: 'Fluent Indian legal, CA & STEM diction',
    preferredLangs: ['en-in', 'en-gb', 'en'],
    defaultPitch: 1.02,
    defaultRateMul: 0.98,
    samplePhrase: 'Revenue crossed ₹ 125 Cr. with 18% EBITDA margin u/s 80IAC.',
  },
  {
    id: 'in_hi',
    name: 'Indian Hindi',
    shortLabel: 'HI',
    localeBadge: 'hi-IN',
    tagline: 'Devanagari & Hinglish mixed fluency',
    preferredLangs: ['hi-in', 'hi', 'en-in', 'en'],
    defaultPitch: 1.0,
    defaultRateMul: 0.96,
    samplePhrase: 'आज हम धारा 139 और ₹ 50 लाख की छूट पर ध्यान केंद्रित करेंगे।',
  },
  {
    id: 'all_rounder',
    name: 'All-Rounder Voice',
    shortLabel: 'ALL',
    localeBadge: 'Adaptive',
    tagline: 'Auto-switches language, formulas & terms',
    preferredLangs: ['en-in', 'en-gb', 'en-us', 'hi-in', 'en'],
    defaultPitch: 1.0,
    defaultRateMul: 1.0,
    samplePhrase: 'All-Rounder mode reads English formulas like E=mc², Sec. IV, और हिंदी नोट्स एक साथ।',
  },
] as const;

export interface TtsPronunciationOptions {
  profileId: TtsVoiceProfileId;
  skipCitations?: boolean;
  expandAbbreviations?: boolean;
  pauseStyle?: TtsPauseStyle;
  customDictionary?: TtsCustomDictionaryEntry[];
}

export interface NoteTtsSegment {
  id: string;
  index: number;
  tagName: string;
  text: string;
  isHeading: boolean;
  isAnnotationBox: boolean;
  estimatedSeconds: number;
  pageNumber?: number;
}

export interface ExtractTtsOptions {
  skipCodeAndTables?: boolean;
  pauseAfterHeadings?: boolean;
  selectedText?: string;
  scope?: TtsScope;
  startIndex?: number;
}

export interface TtsUserPreferences {
  voiceProfileId: TtsVoiceProfileId;
  rate: number;
  pitch: number;
  volume: number;
  pauseStyle: TtsPauseStyle;
  autoHighlight: boolean;
  skipCodeAndTables: boolean;
  pauseAfterHeadings: boolean;
  skipCitations: boolean;
  expandAbbreviations: boolean;
  customDictionary: TtsCustomDictionaryEntry[];
}

const TTS_PREFS_STORAGE_KEY = 'beliver:tts-prefs-v2';

export function getDefaultTtsPreferences(): TtsUserPreferences {
  return {
    voiceProfileId: 'all_rounder',
    rate: 1,
    pitch: 1,
    volume: 1,
    pauseStyle: 'balanced',
    autoHighlight: true,
    skipCodeAndTables: true,
    pauseAfterHeadings: true,
    skipCitations: false,
    expandAbbreviations: true,
    customDictionary: [],
  };
}

export function loadTtsPreferences(): TtsUserPreferences {
  const defaults = getDefaultTtsPreferences();
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(TTS_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<TtsUserPreferences>;
    const validProfile = TTS_VOICE_PROFILES.some((p) => p.id === parsed.voiceProfileId)
      ? (parsed.voiceProfileId as TtsVoiceProfileId)
      : defaults.voiceProfileId;
    const validPause: TtsPauseStyle =
      parsed.pauseStyle === 'crisp' || parsed.pauseStyle === 'balanced' || parsed.pauseStyle === 'relaxed'
        ? parsed.pauseStyle
        : defaults.pauseStyle;
    const dict = Array.isArray(parsed.customDictionary)
      ? parsed.customDictionary.filter(
          (d): d is TtsCustomDictionaryEntry =>
            Boolean(d && typeof d.from === 'string' && typeof d.to === 'string' && d.from.trim())
        )
      : [];
    return {
      voiceProfileId: validProfile,
      rate: typeof parsed.rate === 'number' ? Math.max(0.6, Math.min(2.2, parsed.rate)) : defaults.rate,
      pitch: typeof parsed.pitch === 'number' ? Math.max(0.7, Math.min(1.4, parsed.pitch)) : defaults.pitch,
      volume: typeof parsed.volume === 'number' ? Math.max(0.1, Math.min(1, parsed.volume)) : defaults.volume,
      pauseStyle: validPause,
      autoHighlight: parsed.autoHighlight ?? defaults.autoHighlight,
      skipCodeAndTables: parsed.skipCodeAndTables ?? defaults.skipCodeAndTables,
      pauseAfterHeadings: parsed.pauseAfterHeadings ?? defaults.pauseAfterHeadings,
      skipCitations: parsed.skipCitations ?? defaults.skipCitations,
      expandAbbreviations: parsed.expandAbbreviations ?? defaults.expandAbbreviations,
      customDictionary: dict.slice(0, 40),
    };
  } catch {
    return defaults;
  }
}

export function saveTtsPreferences(prefs: TtsUserPreferences): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(TTS_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

const ROMAN_MAP: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
  XIII: 13,
  XIV: 14,
  XV: 15,
  XVI: 16,
  XVII: 17,
  XVIII: 18,
  XIX: 19,
  XX: 20,
  XXI: 21,
  XXII: 22,
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/**
 * Expands statutory/academic abbreviations, Indian & USD currency, formulas, Roman numerals,
 * camelCase identifiers, and custom dictionary rules so TTS models understand domain vocabulary cleanly.
 */
export function prepareSpeechTextForVoice(
  rawText: string,
  options: TtsPronunciationOptions
): string {
  let out = (rawText || '').trim();
  if (!out) return '';

  // 1. User custom pronunciation dictionary first (exact word-boundary match when alphanumeric)
  if (options.customDictionary && options.customDictionary.length > 0) {
    for (const entry of options.customDictionary) {
      const term = entry.from.trim();
      const repl = entry.to.trim();
      if (!term || !repl) continue;
      const isAlphaNum = /^[A-Za-z0-9_.\-]+$/.test(term);
      const pattern = isAlphaNum
        ? new RegExp(`\\b${escapeRegExp(term)}\\b`, 'gi')
        : new RegExp(escapeRegExp(term), 'gi');
      out = out.replace(pattern, repl);
    }
  }

  // 2. Replace noisy URLs cleanly and drop leftover markdown markers
  out = out
    .replace(/https?:\/\/[^\s)]+/gi, ' web link ')
    .replace(/[`*_~]/g, '');

  // 3. Optional citation / footnote stripping (e.g., [12], [1, 2], (p. 44))
  if (options.skipCitations) {
    out = out
      .replace(/\[\s*\d+(?:\s*[-,]\s*\d+)*\s*\]/g, ' ')
      .replace(/\(\s*(?:pp?\.|para\.?|ch\.?)\s*\d+(?:\s*[-,]\s*\d+)*\s*\)/gi, ' ');
  }

  const expand = options.expandAbbreviations ?? true;
  if (expand) {
    // 4. Currency normalization (Indian Rupees Cr / Lakh + USD B/M)
    out = out
      .replace(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)\s*(?:Cr\.?|Crores?)\b/gi, '$1 Crore Rupees')
      .replace(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)\s*(?:L|Lakhs?|Lacs?)\b/gi, '$1 Lakh Rupees')
      .replace(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)\b/gi, '$1 Rupees')
      .replace(/\$\s*([\d,]+(?:\.\d+)?)\s*([BMK])\b/gi, (_, num: string, unit: string) => {
        const u = unit.toUpperCase();
        const word = u === 'B' ? 'billion' : u === 'M' ? 'million' : 'thousand';
        return `${num} ${word} dollars`;
      })
      .replace(/\$\s*([\d,]+(?:\.\d+)?)\b/g, '$1 dollars');

    // 5. Contextual Roman numerals (Section IV -> Section 4, Schedule III -> Schedule 3)
    out = out.replace(
      /\b(Section|Sec\.|Article|Art\.|Schedule|Part|Chapter|Phase|Clause|Appendix|Unit)\s+(XXI|XXII|XIX|XX|XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|IV|V|III|II|I)\b/gi,
      (_, label: string, roman: string) => {
        const num = ROMAN_MAP[roman.toUpperCase()];
        return num ? `${label} ${num}` : `${label} ${roman}`;
      }
    );

    // 6. Legal / CA / Tax / Academic abbreviations
    const abbrRules: Array<[RegExp, string]> = [
      [/\bu\/s\b/gi, 'under section'],
      [/\bu\/r\b/gi, 'under rule'],
      [/\bu\/c\b/gi, 'under clause'],
      [/\bw\.e\.f\.?/gi, 'with effect from'],
      [/\bw\.r\.t\.?/gi, 'with respect to'],
      [/\bi\.e\.?/gi, 'that is'],
      [/\be\.g\.?/gi, 'for example'],
      [/\bviz\.?/gi, 'namely'],
      [/\betc\.?/gi, 'and so on'],
      [/\bA\.Y\.?/g, 'Assessment Year'],
      [/\bF\.Y\.?/g, 'Financial Year'],
      [/\bP\.Y\.?/g, 'Previous Year'],
      [/\bp\.a\.?/gi, 'per annum'],
      [/\bN\.B\.?/gi, 'Note well'],
      [/\bapprox\.?/gi, 'approximately'],
      [/\bSecs?\.\s*(?=\d)/gi, 'Section '],
      [/\bArts?\.\s*(?=\d)/gi, 'Article '],
      [/\bCl\.\s*(?=\d)/gi, 'Clause '],
      [/\b(?:vs\.?|v\.)(?=\s+[A-Z0-9])/gi, 'versus'],
      [/\bmax\.(?=\s|$)/gi, 'maximum'],
      [/\bmin\.(?=\s|$)/gi, 'minimum'],
      [/\bEBITDA\b/g, 'E-bit-da'],
      [/\bCAGR\b/g, 'C-A-G-R'],
      [/\bCGST\b/g, 'C G S T'],
      [/\bSGST\b/g, 'S G S T'],
      [/\bIGST\b/g, 'I G S T'],
      [/\bIFRS\b/g, 'I F R S'],
      [/\bICAI\b/g, 'I C A I'],
      [/\bUPSC\b/g, 'U P S C'],
      [/\bNCLT\b/g, 'N C L T'],
      [/\bSEBI\b/g, 'Sebi'],
      [/\bRBI\b/g, 'R B I'],
      [/\bGST\b/g, 'G S T'],
      [/\bTDS\b/g, 'T D S'],
      [/\bROI\b/g, 'R O I'],
      [/\bGDP\b/g, 'G D P'],
    ];
    for (const [regex, replacement] of abbrRules) {
      out = out.replace(regex, replacement);
    }

    // 7. Split camelCase and snake_case identifiers gracefully
    out = out
      .replace(/([a-z0-9])_([a-z0-9])/gi, '$1 $2')
      .replace(/([a-z])([A-Z])/g, '$1 $2');

    // 8. Mathematical & logical symbols
    out = out
      .replace(/>=/g, ' is greater than or equal to ')
      .replace(/<=/g, ' is less than or equal to ')
      .replace(/!=/g, ' is not equal to ')
      .replace(/=>|->|→|⇒/g, ', leads to ')
      .replace(/±/g, ' plus or minus ')
      .replace(/≈/g, ' approximately equals ')
      .replace(/≠/g, ' is not equal to ')
      .replace(/∑/g, ' sum of ')
      .replace(/Δ/g, ' delta ')
      .replace(/π/g, ' pi ')
      .replace(/²/g, ' squared')
      .replace(/³/g, ' cubed')
      .replace(/(\d+(?:\.\d+)?)\s*%/g, '$1 percent')
      .replace(/\s&\s/g, ' and ');
  }

  // 9. Voice-specific Hindi/English numeral clarity note & pause cadence shaping
  const pauseStyle = options.pauseStyle ?? 'balanced';
  if (pauseStyle === 'relaxed') {
    out = out.replace(/[:;—–]/g, ', ... ').replace(/\s-\s/g, ', ');
  } else if (pauseStyle === 'balanced') {
    out = out.replace(/[:;—–]/g, ', ');
  }

  // Normalize extra whitespace while keeping clean punctuation
  return out.replace(/\s+([,.;!?])/g, '$1').replace(/\s+/g, ' ').trim();
}

/**
 * Splits long passages along sentence/clause boundaries so browser SpeechSynthesis
 * never silently cuts off multi-sentence blocks (>220 chars).
 */
export function splitTextIntoSpeechChunks(preparedText: string, maxChars = 220): string[] {
  const clean = (preparedText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let buf = '';

  const flushBuf = () => {
    const trimmed = buf.trim();
    if (trimmed) chunks.push(trimmed);
    buf = '';
  };

  for (const sentence of sentences) {
    if ((buf ? `${buf} ${sentence}` : sentence).length <= maxChars) {
      buf = buf ? `${buf} ${sentence}` : sentence;
      continue;
    }
    flushBuf();
    if (sentence.length <= maxChars) {
      buf = sentence;
      continue;
    }
    // Split oversized sentence cleanly on commas / clauses
    const clauses = sentence.split(/(?<=[,;])\s+/);
    for (const clause of clauses) {
      if ((buf ? `${buf} ${clause}` : clause).length <= maxChars) {
        buf = buf ? `${buf} ${clause}` : clause;
      } else {
        flushBuf();
        if (clause.length <= maxChars) {
          buf = clause;
        } else {
          const words = clause.split(/\s+/);
          for (const w of words) {
            if ((buf ? `${buf} ${w}` : w).length <= maxChars) {
              buf = buf ? `${buf} ${w}` : w;
            } else {
              flushBuf();
              buf = w;
            }
          }
        }
      }
    }
  }
  flushBuf();
  return chunks;
}

/**
 * Selects the highest-quality OS Web Speech voice matching one of the 5 curated profiles
 * (or auto-detects Devanagari script in All-Rounder / Indian Hindi modes).
 */
export function pickBestOsVoiceForProfile(
  voices: SpeechSynthesisVoice[],
  profileId: TtsVoiceProfileId,
  segmentText = ''
): { voice: SpeechSynthesisVoice | null; langTag: string } {
  const profile = TTS_VOICE_PROFILES.find((p) => p.id === profileId) || TTS_VOICE_PROFILES[4];
  const hasHindiScript = containsDevanagari(segmentText);

  let targetLangs = [...profile.preferredLangs];
  let fallbackLangTag = profile.localeBadge === 'Adaptive' ? 'en-IN' : profile.localeBadge;

  if (profileId === 'all_rounder') {
    if (hasHindiScript) {
      targetLangs = ['hi-in', 'hi', 'en-in', 'en'];
      fallbackLangTag = 'hi-IN';
    } else {
      targetLangs = ['en-in', 'en-gb', 'en-us', 'en'];
      fallbackLangTag = 'en-IN';
    }
  } else if (profileId === 'in_hi') {
    fallbackLangTag = 'hi-IN';
  }

  if (!voices || voices.length === 0) {
    return { voice: null, langTag: fallbackLangTag };
  }

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -1;

  for (const v of voices) {
    const langLower = (v.lang || '').toLowerCase().replace('_', '-');
    const nameLower = (v.name || '').toLowerCase();
    let score = 0;

    for (let i = 0; i < targetLangs.length; i += 1) {
      const pref = targetLangs[i];
      if (langLower === pref) {
        score += (targetLangs.length - i) * 30;
        break;
      }
      if (langLower.startsWith(`${pref}-`) || langLower.startsWith(pref)) {
        score += (targetLangs.length - i) * 18;
        break;
      }
    }

    if (score === 0) continue;

    // Prefer modern Neural / Natural / Online studio voices over legacy robotic voices
    if (/(natural|neural|online|wavenet|studio|enhanced|siri|google)/i.test(nameLower)) {
      score += 24;
    }
    if (v.localService === false) {
      score += 6;
    }
    if (v.default) {
      score += 3;
    }

    if (score > bestScore) {
      bestScore = score;
      bestVoice = v;
    }
  }

  if (!bestVoice) {
    bestVoice =
      voices.find((v) => (v.lang || '').toLowerCase().startsWith('en')) ||
      voices[0] ||
      null;
  }

  return {
    voice: bestVoice,
    langTag: bestVoice?.lang || fallbackLangTag,
  };
}

function stripTagsAndNormalize(htmlFragment: string): string {
  const withoutScripts = htmlFragment
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<div[^>]*data-mermaid-src[\s\S]*?<\/div>/gi, ' [Diagram] ');
  const spaced = withoutScripts
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(td|th|li|summary|div|p)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeBasicEntities(spaced).replace(/\s+/g, ' ').trim();
}

export function extractNoteTtsSegments(
  html: string,
  options: ExtractTtsOptions = {}
): NoteTtsSegment[] {
  const scope = options.scope ?? 'all';
  const skipCodeAndTables = options.skipCodeAndTables ?? true;

  if (scope === 'selection') {
    const rawSel = (options.selectedText || '').trim();
    if (!rawSel) return [];
    const parts = rawSel
      .split(/\n+|(?<=[.!?।])\s+/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const list = parts.length > 0 ? parts : [rawSel.replace(/\s+/g, ' ').trim()];
    return list.map((chunk, idx) => {
      const words = chunk.split(/\s+/).length;
      return {
        id: `tts-sel-${idx}`,
        index: idx,
        tagName: 'selection',
        text: chunk,
        isHeading: false,
        isAnnotationBox: false,
        estimatedSeconds: Math.max(1, Math.round((words / 155) * 60)),
      };
    });
  }

  let source = (html || '').trim();
  if (!source) return [];

  if (skipCodeAndTables) {
    source = source
      .replace(/<pre\b[\s\S]*?<\/pre>/gi, '')
      .replace(/<table\b[\s\S]*?<\/table>/gi, '')
      .replace(/<div[^>]*data-mermaid-src[\s\S]*?<\/div>/gi, '');
  }

  const segments: NoteTtsSegment[] = [];
  const blockRegex =
    /<(h[1-4]|p|li|blockquote|pre|table|summary)\b[^>]*>([\s\S]*?)<\/\1>|<div[^>]*class="[^"]*callout-block[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(source)) !== null) {
    const rawTag = (match[1] || 'callout').toLowerCase();
    const rawInner = match[2] ?? match[3] ?? '';
    const text = stripTagsAndNormalize(rawInner);
    if (!text) continue;
    const isHeading = /^h[1-4]$/.test(rawTag) || rawTag === 'summary';
    const isAnnotationBox = rawTag === 'callout';
    const words = text.split(/\s+/).length;
    const baseSec = Math.max(1, Math.round((words / 155) * 60));
    const pauseExtra = isHeading && options.pauseAfterHeadings ? 1 : 0;

    segments.push({
      id: `tts-seg-${segments.length}`,
      index: segments.length,
      tagName: rawTag,
      text,
      isHeading,
      isAnnotationBox,
      estimatedSeconds: baseSec + pauseExtra,
    });
  }

  if (segments.length === 0) {
    const fallbackText = stripTagsAndNormalize(source);
    if (fallbackText) {
      const sentences = fallbackText
        .split(/(?<=[.!?।])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const chunks = sentences.length > 0 ? sentences : [fallbackText];
      chunks.forEach((chunk, idx) => {
        const words = chunk.split(/\s+/).length;
        segments.push({
          id: `tts-seg-${idx}`,
          index: idx,
          tagName: 'p',
          text: chunk,
          isHeading: false,
          isAnnotationBox: false,
          estimatedSeconds: Math.max(1, Math.round((words / 155) * 60)),
        });
      });
    }
  }

  if (scope === 'fromHeading' && typeof options.startIndex === 'number' && options.startIndex > 0) {
    const sliced = segments.slice(Math.min(Math.max(0, segments.length - 1), options.startIndex));
    return sliced.map((seg, idx) => ({
      ...seg,
      id: `tts-from-${options.startIndex}-${idx}`,
      index: idx,
    }));
  }

  return segments;
}

/**
 * Extracts structured TTS segments from multi-page plain text documents (PDF / TXT / Drive Viewer)
 * supporting full-document, current-page-only ('currentPage'), current-page-onward ('fromHeading'),
 * and selected excerpt ('selection') scopes without silently falling back to Page 1.
 */
export function extractPlainTextTtsSegments(
  pages: string[],
  options: {
    scope?: TtsScope;
    activePage?: number;
    selectedText?: string;
    pauseAfterHeadings?: boolean;
  } = {}
): NoteTtsSegment[] {
  const scope = options.scope ?? 'all';
  if (scope === 'selection') {
    const rawSel = (options.selectedText || '').trim();
    if (!rawSel) return [];
    const parts = rawSel
      .split(/\n+|(?<=[.!?।])\s+/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const list = parts.length > 0 ? parts : [rawSel.replace(/\s+/g, ' ').trim()];
    return list.map((chunk, idx) => {
      const words = chunk.split(/\s+/).length;
      return {
        id: `doc-sel-${idx}`,
        index: idx,
        tagName: 'selection',
        text: chunk,
        isHeading: false,
        isAnnotationBox: false,
        estimatedSeconds: Math.max(1, Math.round((words / 155) * 60)),
        pageNumber: options.activePage ?? 1,
      };
    });
  }

  if (!pages || pages.length === 0) return [];
  const safeActiveIdx = Math.min(Math.max(0, pages.length - 1), Math.max(0, (options.activePage ?? 1) - 1));
  const startPageIdx =
    scope === 'fromHeading' || scope === 'currentPage' ? safeActiveIdx : 0;
  const endPageIdx = scope === 'currentPage' ? safeActiveIdx : pages.length - 1;

  const segments: NoteTtsSegment[] = [];
  for (let pIdx = startPageIdx; pIdx <= endPageIdx; pIdx += 1) {
    const pageNumber = pIdx + 1;
    const rawPage = (pages[pIdx] || '').trim();
    if (!rawPage) continue;

    const blocks = rawPage
      .split(/\n{2,}|(?<=[.!?।])\s+(?=[A-Z\u0900-\u097F0-9])/)
      .map((b) => b.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    let lineOnPage = 0;
    for (const block of blocks) {
      const words = block.split(/\s+/).length;
      const isHeading = words <= 12 && !/[.!?]$/.test(block);
      const baseSec = Math.max(1, Math.round((words / 155) * 60));
      const pauseExtra = isHeading && options.pauseAfterHeadings ? 1 : 0;
      segments.push({
        id: `doc-p${pageNumber}-l${lineOnPage}`,
        index: segments.length,
        tagName: isHeading ? 'h3' : 'p',
        text: block,
        isHeading,
        isAnnotationBox: false,
        estimatedSeconds: baseSec + pauseExtra,
        pageNumber,
      });
      lineOnPage += 1;
    }
  }
  return segments;
}

export function findNextPlayableSegmentIndex(
  segments: NoteTtsSegment[],
  skippedIds: ReadonlySet<string>,
  fromIndex: number,
  direction: 1 | -1 = 1
): number {
  if (!segments || segments.length === 0) return -1;
  const start = Math.max(0, Math.min(segments.length - 1, fromIndex));
  for (let i = start; i >= 0 && i < segments.length; i += direction) {
    if (!skippedIds.has(segments[i].id)) return i;
  }
  return -1;
}

export interface TtsSessionProgress {
  skippedIds: string[];
  readIds: string[];
  lastSegmentId?: string;
}

const TTS_SESSION_PREFIX = 'beliver:tts-session-v1:';

export function loadTtsSessionProgress(sourceKey: string): TtsSessionProgress {
  if (!sourceKey || typeof window === 'undefined' || typeof sessionStorage === 'undefined') {
    return { skippedIds: [], readIds: [] };
  }
  try {
    const raw = sessionStorage.getItem(`${TTS_SESSION_PREFIX}${sourceKey}`);
    if (!raw) return { skippedIds: [], readIds: [] };
    const parsed = JSON.parse(raw) as Partial<TtsSessionProgress>;
    return {
      skippedIds: Array.isArray(parsed.skippedIds)
        ? parsed.skippedIds.filter((s): s is string => typeof s === 'string').slice(0, 600)
        : [],
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((s): s is string => typeof s === 'string').slice(0, 600)
        : [],
      lastSegmentId: typeof parsed.lastSegmentId === 'string' ? parsed.lastSegmentId : undefined,
    };
  } catch {
    return { skippedIds: [], readIds: [] };
  }
}

export function saveTtsSessionProgress(sourceKey: string, progress: TtsSessionProgress): void {
  if (!sourceKey || typeof window === 'undefined' || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(
      `${TTS_SESSION_PREFIX}${sourceKey}`,
      JSON.stringify({
        skippedIds: progress.skippedIds.slice(-600),
        readIds: progress.readIds.slice(-600),
        lastSegmentId: progress.lastSegmentId,
      })
    );
  } catch {
    // ignore session quota limits
  }
}

export function estimateRemainingTtsSeconds(
  segments: NoteTtsSegment[],
  currentIndex: number,
  rate = 1
): number {
  if (!segments || segments.length === 0) return 0;
  const safeRate = Math.max(0.5, Math.min(2.5, rate || 1));
  const safeStart = Math.max(0, Math.min(segments.length - 1, currentIndex));
  const rawTotal = segments
    .slice(safeStart)
    .reduce((acc, seg) => acc + Math.max(1, seg.estimatedSeconds), 0);
  return Math.max(1, Math.round(rawTotal / safeRate));
}

export function formatTtsDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
