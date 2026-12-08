import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { testGeminiKeyViaApi } from '../../lib/aiClient';
import {
  DEFAULT_GEMINI_FALLBACK_ORDER,
  DEFAULT_GEMINI_MODEL_ID,
  GEMINI_MODEL_CATALOG,
  clampGeminiKeyIndex,
  maskApiKey,
  normalizeFallbackOrder,
  normalizeGeminiKeys,
  resolveModelFallbackChain,
  resolveSelectedModelId,
} from '../../lib/geminiEngine';

interface SlotTestState {
  status: 'idle' | 'testing' | 'ok' | 'error';
  message?: string;
}

export function GeminiVaultModal() {
  const { geminiVaultOpen, setGeminiVaultOpen, preferences, updatePreferences, showToast } = useStudy();

  const keys = useMemo(() => normalizeGeminiKeys(preferences.geminiKeys), [preferences.geminiKeys]);
  const activeKeyIndex = clampGeminiKeyIndex(preferences.activeGeminiKeyIndex);
  const selectedModel = preferences.geminiModel || DEFAULT_GEMINI_MODEL_ID;
  const customModel = preferences.geminiCustomModel || '';
  const fallbackOrder = useMemo(
    () => normalizeFallbackOrder(preferences.geminiFallbackOrder),
    [preferences.geminiFallbackOrder]
  );

  // Collapsed by default: displays ONLY the active key slot currently in use until expanded
  const [keysExpanded, setKeysExpanded] = useState(false);
  const [revealedSlots, setRevealedSlots] = useState<Record<number, boolean>>({});
  const [slotTests, setSlotTests] = useState<Record<number, SlotTestState>>({});

  if (!geminiVaultOpen) return null;

  const effectiveModelId = resolveSelectedModelId(selectedModel, customModel);
  const fallbackChain = resolveModelFallbackChain(effectiveModelId, fallbackOrder);
  const populatedCount = keys.filter(Boolean).length;
  const visibleSlotIndices = keysExpanded ? [0, 1, 2, 3, 4] : [activeKeyIndex];

  const handleKeyChange = (slotIdx: number, value: string) => {
    const next = [...keys];
    next[slotIdx] = value;
    updatePreferences({ geminiKeys: next });
    setSlotTests((prev) => ({ ...prev, [slotIdx]: { status: 'idle' } }));
  };

  const handleSelectActiveSlot = (slotIdx: number) => {
    updatePreferences({ activeGeminiKeyIndex: slotIdx });
    showToast(`Switched active Gemini Key to Slot #${slotIdx + 1}`, 'success');
  };

  const handleMoveFallbackModel = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= fallbackOrder.length) return;
    const next = [...fallbackOrder];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    updatePreferences({ geminiFallbackOrder: next });
  };

  const handleResetFallbackOrder = () => {
    updatePreferences({ geminiFallbackOrder: [...DEFAULT_GEMINI_FALLBACK_ORDER] });
    showToast('Reset auto-fallback sequence to recommended defaults', 'info');
  };

  const handleTestSlot = async (slotIdx: number) => {
    const apiKey = keys[slotIdx]?.trim();
    if (!apiKey) {
      setSlotTests((prev) => ({
        ...prev,
        [slotIdx]: { status: 'error', message: 'Enter an API key first.' },
      }));
      return;
    }
    setSlotTests((prev) => ({ ...prev, [slotIdx]: { status: 'testing' } }));
    try {
      const res = await testGeminiKeyViaApi({ apiKey, model: effectiveModelId });
      if (res.ok) {
        setSlotTests((prev) => ({
          ...prev,
          [slotIdx]: { status: 'ok', message: `Verified on ${res.model || effectiveModelId}` },
        }));
      } else {
        setSlotTests((prev) => ({
          ...prev,
          [slotIdx]: { status: 'error', message: res.error || 'Verification failed.' },
        }));
      }
    } catch (err) {
      setSlotTests((prev) => ({
        ...prev,
        [slotIdx]: {
          status: 'error',
          message: err instanceof Error ? err.message : 'Network error during check.',
        },
      }));
    }
  };

  const modelCatalogMap = new Map(GEMINI_MODEL_CATALOG.map((m) => [m.id, m]));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gemini API Key Vault and Model Selector"
      className="fixed inset-0 z-[80] bg-slate-950/80 flex items-center justify-center p-3 sm:p-4 no-print"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-indigo-50/70 via-violet-50/60 to-cyan-50/60 dark:from-indigo-950/30 dark:via-violet-950/20 dark:to-cyan-950/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                Gemini AI Keys Vault &amp; Model Engine
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Active Slot #{activeKeyIndex + 1} · {populatedCount}/5 backup keys saved · Model: {effectiveModelId}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close AI Keys & Model Vault"
            onClick={() => setGeminiVaultOpen(false)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Auto-Fallback Architecture Banner */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 p-3.5 flex items-start gap-3 text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-emerald-900 dark:text-emerald-200">
                Resilient Auto-Fallback Active (Keys + Custom Model Chain)
              </div>
              <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                If your active key hits rate limits or quota exhaustion, BELIVER automatically steps through populated backup slots (#1 → #5). If a model fails or is unavailable, it follows your custom model sequence below.
              </p>
            </div>
          </div>

          {/* Section 1: Collapsible Active Key + 5-Slot Backup Ring */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
                  <span>
                    {keysExpanded
                      ? '5-Slot Backup Key Ring (Click slot badge to activate)'
                      : `Active API Key Slot (#${activeKeyIndex + 1} of 5)`}
                  </span>
                </h4>
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                  {populatedCount}/5 saved
                </span>
              </div>

              <button
                type="button"
                data-testid="toggle-all-key-slots-btn"
                onClick={() => setKeysExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:border-indigo-400 cursor-pointer shrink-0"
              >
                {keysExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>{keysExpanded ? 'Show Active Key Only' : 'Show All 5 Key Slots'}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {visibleSlotIndices.map((idx) => {
                const val = keys[idx] || '';
                const isActive = activeKeyIndex === idx;
                const isRevealed = Boolean(revealedSlots[idx]);
                const testState = slotTests[idx] || { status: 'idle' };
                const hasValue = Boolean(val.trim());

                return (
                  <div
                    key={idx}
                    data-testid={`gemini-key-slot-${idx + 1}`}
                    className={`rounded-xl border p-3 transition-all space-y-2 ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/25 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectActiveSlot(idx)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer shrink-0 transition-all ${
                          isActive
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        }`}
                        title={`Set Key #${idx + 1} as Primary Active Key`}
                      >
                        {isActive && <Check className="w-3 h-3" />}
                        <span>Key #{idx + 1}</span>
                      </button>

                      <div className="relative flex-1 min-w-[180px]">
                        <input
                          type={isRevealed ? 'text' : 'password'}
                          aria-label={`Gemini API Key Slot ${idx + 1}`}
                          value={val}
                          onChange={(e) => handleKeyChange(idx, e.target.value)}
                          placeholder={`Paste Gemini API key for Slot #${idx + 1} (AIza...)`}
                          className="w-full pl-3 pr-9 py-1.5 rounded-lg border text-xs font-mono"
                          autoComplete="off"
                        />
                        <button
                          type="button"
                          aria-label={isRevealed ? `Hide Key ${idx + 1}` : `Reveal Key ${idx + 1}`}
                          onClick={() => setRevealedSlots((p) => ({ ...p, [idx]: !p[idx] }))}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!hasValue || testState.status === 'testing'}
                          onClick={() => void handleTestSlot(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 disabled:opacity-40 cursor-pointer"
                        >
                          {testState.status === 'testing' ? (
                            <Loader2 className="w-3 h-3 animate-spin text-indigo-500" />
                          ) : (
                            <RefreshCw className="w-3 h-3 text-emerald-600" />
                          )}
                          <span>Test</span>
                        </button>
                        {hasValue && (
                          <button
                            type="button"
                            aria-label={`Clear Key ${idx + 1}`}
                            onClick={() => handleKeyChange(idx, '')}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 cursor-pointer"
                            title={`Clear Key #${idx + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] px-0.5">
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {hasValue ? `Saved: ${maskApiKey(val)}` : 'Empty slot'}
                      </span>
                      {testState.status === 'ok' && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                          <CheckCircle2 className="w-3 h-3" /> {testState.message}
                        </span>
                      )}
                      {testState.status === 'error' && (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                          <AlertCircle className="w-3 h-3" /> {testState.message}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 2: Expanded Model Catalog (Free / Paid Tags + Custom Model) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-violet-500" />
                <span>Gemini Model Catalog (Latest 4.0 + Imported 3.x Series)</span>
              </h4>
              <span className="text-[11px] font-mono text-violet-600 dark:text-violet-400 font-bold">
                {effectiveModelId}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {GEMINI_MODEL_CATALOG.map((m) => {
                const selected = selectedModel === m.id;
                const isFree = m.tier === 'free';
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updatePreferences({ geminiModel: m.id })}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      selected
                        ? 'border-violet-500 bg-violet-50/70 dark:bg-violet-950/35 ring-1 ring-violet-500/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
                          {m.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide ${
                              isFree
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                            }`}
                          >
                            {isFree ? 'Free' : 'Paid'}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                              selected
                                ? 'bg-violet-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {m.badge}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 truncate">
                      {m.id}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                      {m.description}
                    </p>
                  </button>
                );
              })}

              {/* Custom Model Card */}
              <div
                onClick={() => updatePreferences({ geminiModel: 'custom' })}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                  selectedModel === 'custom'
                    ? 'border-violet-500 bg-violet-50/70 dark:bg-violet-950/35 ring-1 ring-violet-500/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Custom Model ID
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[9px] font-extrabold text-slate-600 dark:text-slate-300">
                    Override
                  </span>
                </div>
                <input
                  type="text"
                  aria-label="Custom Gemini Model ID"
                  value={customModel}
                  onFocus={() => updatePreferences({ geminiModel: 'custom' })}
                  onChange={(e) =>
                    updatePreferences({ geminiModel: 'custom', geminiCustomModel: e.target.value })
                  }
                  placeholder="e.g. gemini-4-hydrogen"
                  className="w-full px-2.5 py-1 rounded-lg border text-[11px] font-mono"
                />
              </div>
            </div>

            {/* Section 3: Custom Auto-Fallback Model Sequence Configurator */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Custom Auto-Fallback Sequence
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Arrange the exact order BELIVER switches models if your primary model fails or hits quota limits.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetFallbackOrder}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Order
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {fallbackOrder.map((id, idx) => {
                  const meta = modelCatalogMap.get(id);
                  const isFree = meta?.tier === 'free';
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {meta ? meta.name : id}
                        </span>
                        {meta && (
                          <span
                            className={`px-1 py-0.5 rounded text-[8px] font-extrabold uppercase shrink-0 ${
                              isFree
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {isFree ? 'Free' : 'Paid'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Move ${id} up in fallback chain`}
                          disabled={idx === 0}
                          onClick={() => handleMoveFallbackModel(idx, -1)}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${id} down in fallback chain`}
                          disabled={idx === fallbackOrder.length - 1}
                          onClick={() => handleMoveFallbackModel(idx, 1)}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Effective Live Chain Preview */}
              <div className="pt-1 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-500">Live Chain:</span>
                {fallbackChain.slice(0, 6).map((m, idx) => (
                  <React.Fragment key={m}>
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                        idx === 0
                          ? 'bg-indigo-600 text-white font-bold'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {m}
                    </span>
                    {idx < Math.min(fallbackChain.length, 6) - 1 && (
                      <span className="text-slate-400">→</span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-50/60 dark:bg-slate-950/40">
          <span className="text-[11px] text-slate-500">
            Keys are stored locally in your browser IndexedDB vault and never hardcoded.
          </span>
          <button
            type="button"
            onClick={() => setGeminiVaultOpen(false)}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
