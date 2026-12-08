import type { NoteAccentColor, NoteReviewStage, PaperStyleId } from '../../types/study';

export const PAPER_STYLES: Array<{ id: PaperStyleId; label: string }> = [
  { id: 'paper-mode-blank', label: 'Blank' },
  { id: 'paper-mode-dots', label: 'Dot Matrix' },
  { id: 'paper-mode-grid', label: 'Square Grid' },
  { id: 'paper-mode-fine-grid', label: 'Fine Graph' },
  { id: 'paper-mode-lines', label: 'Ruled Lines' },
  { id: 'paper-mode-wide-lines', label: 'Wide Ruled' },
  { id: 'paper-mode-cornell', label: 'Cornell Split' },
  { id: 'paper-mode-isometric', label: 'Isometric' },
];

export const HIGHLIGHT_SWATCHES = [
  { label: 'Yellow', hex: '#fef08a' },
  { label: 'Mint', hex: '#bbf7d0' },
  { label: 'Sky', hex: '#bae6fd' },
  { label: 'Rose', hex: '#fecdd3' },
  { label: 'Lavender', hex: '#e9d5ff' },
  { label: 'Peach', hex: '#fed7aa' },
];

export const TEXT_COLOR_SWATCHES = [
  { label: 'Slate', hex: '#334155' },
  { label: 'Indigo', hex: '#4f46e5' },
  { label: 'Emerald', hex: '#059669' },
  { label: 'Rose', hex: '#e11d48' },
  { label: 'Amber', hex: '#d97706' },
  { label: 'Violet', hex: '#7c3aed' },
  { label: 'Cyan', hex: '#0891b2' },
  { label: 'White', hex: '#f8fafc' },
];

export const BLOCK_FORMAT_OPTIONS: Array<{
  tag: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'pre';
  label: string;
  shortLabel: string;
}> = [
  { tag: 'p', label: 'Normal Text', shortLabel: 'Normal' },
  { tag: 'h1', label: 'Heading 1', shortLabel: 'H1' },
  { tag: 'h2', label: 'Heading 2', shortLabel: 'H2' },
  { tag: 'h3', label: 'Heading 3', shortLabel: 'H3' },
  { tag: 'blockquote', label: 'Quote Block', shortLabel: 'Quote' },
  { tag: 'pre', label: 'Code Block', shortLabel: 'Code' },
];

export const STAGE_OPTIONS: Array<{ id: NoteReviewStage; label: string }> = [
  { id: 'unread', label: 'Unread' },
  { id: 'summarized', label: 'Summarized' },
  { id: 'revised', label: 'Revised' },
  { id: 'exam-ready', label: 'Exam-Ready' },
];

export const NOTE_ACCENT_DOTS: Array<{
  id: NoteAccentColor;
  label: string;
  bgClass: string;
  ringClass: string;
}> = [
  { id: 'default', label: 'Default Neutral', bgClass: 'bg-slate-500', ringClass: 'ring-slate-400' },
  { id: 'red', label: 'Urgent / Red', bgClass: 'bg-rose-600', ringClass: 'ring-rose-500' },
  { id: 'blue', label: 'Concept / Blue', bgClass: 'bg-blue-500', ringClass: 'ring-blue-400' },
  { id: 'green', label: 'Mastered / Green', bgClass: 'bg-emerald-500', ringClass: 'ring-emerald-400' },
  { id: 'yellow', label: 'High-Yield / Yellow', bgClass: 'bg-amber-400', ringClass: 'ring-amber-400' },
];

export interface NotesPersonaPreset {
  id: string;
  name: string;
  desc: string;
  prompt: string;
}

export const NOTES_PERSONA_PRESETS: NotesPersonaPreset[] = [
  {
    id: 'scholar',
    name: 'Scholar',
    desc: 'Deep academic · Detailed · Conceptual',
    prompt:
      'Teach with deep academic rigor. Explain concepts from first principles, define terminology precisely, connect related ideas, include nuanced exceptions and well-structured examples.',
  },
  {
    id: 'examiner',
    name: 'Examiner',
    desc: 'Exam-focused · Strict · Marks-oriented',
    prompt:
      'Write like a senior examiner. Emphasize exam relevance, common traps, marks allocation, answer structure, PYQs, model answers and high-priority provisions.',
  },
  {
    id: 'teacher',
    name: 'Teacher',
    desc: 'Structured teaching · Step-by-step · Clear',
    prompt:
      'Teach step by step as an expert teacher. Build prerequisites first, explain simply, then deepen the concept with examples and checks for understanding.',
  },
  {
    id: 'researcher',
    name: 'Researcher',
    desc: 'Analytical · Evidence-aware · Connected',
    prompt:
      'Use an analytical research style. Compare interpretations, identify assumptions, relationships, edge cases and practical implications while remaining clear.',
  },
  {
    id: 'mentor',
    name: 'Mentor',
    desc: 'Guided learning · Strategic · Supportive',
    prompt:
      'Act as a study mentor. Prioritize understanding, memory hooks, learning sequence, exam strategy and practical ways to retain the material.',
  },
  {
    id: 'simplifier',
    name: 'Simplifier',
    desc: 'Plain language · Clear · Beginner-friendly',
    prompt:
      'Explain difficult material in plain language without losing important technical accuracy. Use analogies, short steps, examples and recap points.',
  },
  {
    id: 'practitioner',
    name: 'Practitioner',
    desc: 'Practical · Applied · Scenario-driven',
    prompt:
      'Focus on real-world application. Use practical scenarios, calculations, decisions, accounting/tax/legal implications and implementation steps where relevant.',
  },
];

export const AI_ASSIST_ACTIONS: Array<{ value: string; label: string; hint: string }> = [
  { value: 'Explain This', label: 'Explain This', hint: 'Clearer / deeper understanding' },
  { value: 'Simplify', label: 'Simplify', hint: 'Plain beginner-friendly language' },
  { value: 'Summarize', label: 'Summarize', hint: 'Concise key takeaways' },
  { value: 'Elaborate', label: 'Elaborate', hint: 'Add depth & statutory detail' },
  { value: 'Examples', label: 'Examples', hint: 'Add worked illustrations' },
  { value: 'Key Points', label: 'Key Points', hint: 'Extract essential bullet rules' },
  { value: 'Rephrase', label: 'Rephrase', hint: 'Improve clarity & wording' },
  { value: 'Check Grammar', label: 'Check Grammar', hint: 'Correct grammar & phrasing' },
  { value: 'Make Notes', label: 'Make Notes', hint: 'Convert into structured notes' },
  { value: 'Add Formula', label: 'Add Formula', hint: 'Provide key formula / KaTeX math' },
  { value: 'Create Table', label: 'Create Table', hint: 'Structured HTML comparison table' },
  { value: 'Create Flowchart', label: 'Create Flowchart', hint: 'Visual Mermaid process flow' },
  { value: 'Question Generator', label: 'Question Generator', hint: 'Practice exam questions' },
  { value: 'Continue Writing', label: 'Continue Writing', hint: 'Continue the current train of thought' },
  { value: 'Improve', label: 'Improve', hint: 'Polish without changing intent' },
];

export function resolveNotesPersonaInstruction(
  presetId: string,
  customInstruction: string
): string {
  if (presetId === 'custom' && customInstruction.trim()) {
    return `Custom Persona: ${customInstruction.trim()}`;
  }
  const preset =
    NOTES_PERSONA_PRESETS.find((p) => p.id === presetId) || NOTES_PERSONA_PRESETS[0];
  return customInstruction.trim()
    ? `${preset.name} (${preset.prompt}) Extra directive: ${customInstruction.trim()}`
    : `${preset.name}: ${preset.prompt}`;
}
