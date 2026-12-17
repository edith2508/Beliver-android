import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, Sparkles, UserCog, X } from 'lucide-react';
import { assistNoteTextViaApi } from '../../lib/aiClient';
import { renderMathAndDiagramsInElement, sanitizeNoteHtml } from '../../lib/renderRichText';
import { setNativeWebViewOverlayLock } from '../canvas/webDriveSessionRegistry';
import {
  AI_ASSIST_ACTIONS,
  NOTES_PERSONA_PRESETS,
  resolveNotesPersonaInstruction,
} from './notesEditorCatalog';

interface NotesAiAssistModalProps {
  open: boolean;
  initialAction: string;
  selectedText: string;
  hasSelectionRange: boolean;
  savedPersona: string;
  isDarkTheme: boolean;
  onSavePersona: (personaStr: string) => void;
  onApplyResult: (sanitizedHtml: string, mode: 'replace' | 'insertBelow') => void;
  onClose: () => void;
  onNotify: (msg: string, tone: 'success' | 'info' | 'error') => void;
}

export function NotesAiAssistModal({
  open,
  initialAction,
  selectedText,
  hasSelectionRange,
  savedPersona,
  isDarkTheme,
  onSavePersona,
  onApplyResult,
  onClose,
  onNotify,
}: NotesAiAssistModalProps) {
  const [action, setAction] = useState(initialAction || 'Explain This');
  const [extra, setExtra] = useState('');
  const [presetId, setPresetId] = useState<string>('scholar');
  const [customPersona, setCustomPersona] = useState('');
  const [showPersonaBox, setShowPersonaBox] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [previewHtml, setPreviewHtml] = useState('');
  const previewRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setNativeWebViewOverlayLock('notes-ai-assist', open);
    if (!open) {
      abortRef.current?.abort();
      setLoading(false);
      return;
    }
    setAction(initialAction || 'Explain This');
    setErrorMsg('');
    setPreviewHtml('');

    // Parse savedPersona into presetId + optional custom directive
    const matched = NOTES_PERSONA_PRESETS.find((p) =>
      savedPersona.toLowerCase().startsWith(p.name.toLowerCase())
    );
    if (matched) {
      setPresetId(matched.id);
      const sepIdx = savedPersona.indexOf('Extra directive:');
      setCustomPersona(sepIdx >= 0 ? savedPersona.slice(sepIdx + 16).trim() : '');
    } else if (savedPersona.trim()) {
      setPresetId('custom');
      setCustomPersona(savedPersona.replace(/^Custom Persona:\s*/i, '').trim());
    } else {
      setPresetId('scholar');
      setCustomPersona('');
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, initialAction, savedPersona, onClose]);

  useEffect(() => {
    return () => {
      setNativeWebViewOverlayLock('notes-ai-assist', false);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (previewHtml && previewRef.current) {
      renderMathAndDiagramsInElement(previewRef.current, isDarkTheme);
    }
  }, [previewHtml, isDarkTheme]);

  if (!open) return null;

  const activePersonaStr = resolveNotesPersonaInstruction(presetId, customPersona);
  const currentPresetMeta = NOTES_PERSONA_PRESETS.find((p) => p.id === presetId);

  const handleCloseSafely = () => {
    abortRef.current?.abort();
    onClose();
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedText.trim()) {
      setErrorMsg('Write or select some text in the note first.');
      return;
    }
    onSavePersona(activePersonaStr);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setErrorMsg('');
    try {
      const rawHtml = await assistNoteTextViaApi({
        selectedText,
        action,
        extra: extra.trim(),
        personaInstruction: activePersonaStr,
        thinkingMode: 'auto',
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      const stripped = rawHtml.replace(/^```html\s*/i, '').replace(/```\s*$/g, '').trim();
      const clean = sanitizeNoteHtml(stripped);
      if (!clean) throw new Error('AI returned empty content.');
      setPreviewHtml(clean);
    } catch (err) {
      const isAbort =
        ctrl.signal.aborted ||
        (err instanceof Error && (err.name === 'AbortError' || /abort|cancelled/i.test(err.message)));
      if (!isAbort) {
        setErrorMsg(err instanceof Error ? err.message : 'AI Assist failed.');
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
      }
      setLoading(false);
    }
  };

  const handleCopyPlain = async () => {
    if (!previewHtml) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = previewHtml;
    const text = (tmp.textContent || '').trim();
    try {
      await navigator.clipboard?.writeText(text);
      onNotify('Copied AI result to clipboard', 'success');
    } catch {
      onNotify('Clipboard unavailable in this environment', 'info');
    }
  };

  return (
    <div
      data-testid="notes-ai-assist-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Notes AI Assist — Review Before Insert"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseSafely();
      }}
      className="no-print fixed inset-0 z-[212] bg-slate-900/28 dark:bg-slate-950/42 backdrop-blur-[6px] flex items-center justify-center p-3 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                AI Assist — Review Before Insert
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {previewHtml
                  ? `${action} ready · Nothing has been changed in your note yet`
                  : `${hasSelectionRange ? 'Using highlighted selection' : 'Using active note context'} · Choose from 15 academic actions`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowPersonaBox((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                showPersonaBox
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="Configure Notes System Persona"
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>{currentPresetMeta ? currentPresetMeta.name : 'Custom'}</span>
            </button>
            <button
              type="button"
              aria-label="Close AI Assist Modal"
              onClick={handleCloseSafely}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {showPersonaBox && (
            <div className="p-3.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/50 dark:bg-purple-950/25 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-purple-800 dark:text-purple-300">
                  Notes AI Persona Preset
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSavePersona(activePersonaStr);
                    setShowPersonaBox(false);
                    onNotify('Notes persona saved', 'success');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Check className="w-3 h-3" /> Save Persona
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {NOTES_PERSONA_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPresetId(p.id)}
                    className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                      presetId === p.id
                        ? 'bg-purple-600 text-white border-purple-600 font-bold'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-purple-400'
                    }`}
                  >
                    <div className="font-bold">{p.name}</div>
                    <div className="text-[10px] opacity-80 truncate">{p.desc}</div>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPresetId('custom')}
                  className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                    presetId === 'custom'
                      ? 'bg-purple-600 text-white border-purple-600 font-bold'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-purple-400'
                  }`}
                >
                  <div className="font-bold">Custom</div>
                  <div className="text-[10px] opacity-80 truncate">Your instructions</div>
                </button>
              </div>
              <input
                type="text"
                value={customPersona}
                onChange={(e) => setCustomPersona(e.target.value)}
                placeholder="Optional custom persona instructions (e.g. Include ICAI section references)..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs"
              />
            </div>
          )}

          {!previewHtml ? (
            <form onSubmit={handleGenerate} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Source Text Excerpt
                </label>
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-600 dark:text-slate-300 max-h-24 overflow-y-auto whitespace-pre-wrap">
                  {selectedText || 'No text found in current note.'}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="notes-ai-action-select"
                    className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                  >
                    What should AI do? (15 Modes)
                  </label>
                  <select
                    id="notes-ai-action-select"
                    value={action}
                    onChange={(e) => setAction(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-semibold"
                  >
                    {AI_ASSIST_ACTIONS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label} — {a.hint}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="notes-ai-extra-input"
                    className="block text-[11px] font-bold uppercase text-slate-500 mb-1"
                  >
                    Optional Instruction
                  </label>
                  <input
                    id="notes-ai-extra-input"
                    type="text"
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                    placeholder="e.g. Add journal entry example or statutory limit..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCloseSafely}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !selectedText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold shadow-xs hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Preparing Preview...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" /> Generate Preview
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div
                ref={previewRef}
                data-testid="notes-ai-assist-preview"
                className="note-editor-surface rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 max-h-72 overflow-y-auto text-xs"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewHtml('')}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  ← Try Another Mode
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCloseSafely}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPlain}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </button>
                  {hasSelectionRange && (
                    <button
                      type="button"
                      onClick={() => onApplyResult(previewHtml, 'replace')}
                      className="px-3 py-2 rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-xs font-bold cursor-pointer"
                    >
                      Replace Selection
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onApplyResult(previewHtml, 'insertBelow')}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Insert Into Note
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
