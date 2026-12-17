import React, { useEffect, useMemo, useState } from 'react';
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
  Layers,
  Loader2,
  Plus,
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
  DEFAULT_GEMINI_KEY_FALLBACK_ORDER,
  DEFAULT_GEMINI_MODEL_ID,
  GEMINI_MODEL_CATALOG,
  buildLiveKeyModelFallbackPlan,
  clampGeminiKeyIndex,
  maskApiKey,
  normalizeFallbackOrder,
  normalizeGeminiKeys,
  normalizeKeyFallbackOrder,
  normalizePerKeyModelSequences,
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
  const keyFallbackOrder = useMemo(
    () => normalizeKeyFallbackOrder(preferences.geminiKeyFallbackOrder),
    [preferences.geminiKeyFallbackOrder]
  );
  const perKeyModelSequences = useMemo(
    () => normalizePerKeyModelSequences(preferences.geminiPerKeyModelSequences),
    [preferences.geminiPerKeyModelSequences]
  );

  // Collapsed by default: displays ONLY the active key slot currently in use until expanded
  const [keysExpanded, setKeysExpanded] = useState(false);
  const [revealedSlots, setRevealedSlots] = useState<Record<number, boolean>>({});
  const [slotTests, setSlotTests] = useState<Record<number, SlotTestState>>({});
  const [expandedKeyModelsSlot, setExpandedKeyModelsSlot] = useState<number | null>(null);
  const [globalModelToAdd, setGlobalModelToAdd] = useState<string>('');
  const [globalCustomAdd, setGlobalCustomAdd] = useState<string>('');
  const [perKeyModelToAdd, setPerKeyModelToAdd] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!geminiVaultOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGeminiVaultOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [geminiVaultOpen, setGeminiVaultOpen]);

  if (!geminiVaultOpen) return null;

  const effectiveModelId = resolveSelectedModelId(selectedModel, customModel);
  const fallbackChain = resolveModelFallbackChain(effectiveModelId, fallbackOrder);
  const populatedCount = keys.filter(Boolean).length;
  const visibleSlotIndices = keysExpanded ? keyFallbackOrder : [activeKeyIndex];
  const livePlan = buildLiveKeyModelFallbackPlan({
    keys,
    keyFallbackOrder,
    perKeyModelSequences,
    globalModels: fallbackChain,
  });

  const handleKeyChange = (slotIdx: number, value: string) => {
    const next = [...keys];
    next[slotIdx] = value;
    updatePreferences({ geminiKeys: next });
    setSlotTests((prev) => ({ ...prev, [slotIdx]: { status: 'idle' } }));
  };

  const handleSelectActiveSlot = (slotIdx: number) => {
    // Also place selected active slot at the front of the key fallback sequence so active = Priority #1
    const nextOrder = [slotIdx, ...keyFallbackOrder.filter((i) => i !== slotIdx)];
    updatePreferences({
      activeGeminiKeyIndex: slotIdx,
      geminiKeyFallbackOrder: nextOrder,
    });
    showToast(`Switched primary Gemini Key to Slot #${slotIdx + 1}`, 'success');
  };

  const handleMoveKeyInFallbackOrder = (orderPos: number, delta: -1 | 1) => {
    const target = orderPos + delta;
    if (target < 0 || target >= keyFallbackOrder.length) return;
    const next = [...keyFallbackOrder];
    const [picked] = next.splice(orderPos, 1);
    next.splice(target, 0, picked);
    updatePreferences({
      geminiKeyFallbackOrder: next,
      activeGeminiKeyIndex: next[0],
    });
  };

  const handleResetKeyOrder = () => {
    updatePreferences({
      geminiKeyFallbackOrder: [...DEFAULT_GEMINI_KEY_FALLBACK_ORDER],
      activeGeminiKeyIndex: 0,
    });
    showToast('Reset API key fallback sequence to #1 → #5', 'info');
  };

  // Global fallback model sequence handlers
  const handleMoveFallbackModel = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= fallbackOrder.length) return;
    const next = [...fallbackOrder];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    updatePreferences({ geminiFallbackOrder: next });
  };

  const handleAddGlobalFallbackModel = (rawId: string) => {
    const clean = rawId.trim();
    if (!clean) return;
    if (clean.includes('1.5') || clean.includes('2.0')) {
      showToast('Deprecated 1.5/2.0 models are unsupported. Pick an active 3.x or 4.0 Gemini model.', 'error');
      return;
    }
    if (fallbackOrder.includes(clean)) {
      showToast(`${clean} is already in your fallback sequence`, 'info');
      return;
    }
    updatePreferences({ geminiFallbackOrder: [...fallbackOrder, clean] });
    setGlobalModelToAdd('');
    setGlobalCustomAdd('');
  };

  const handleRemoveGlobalFallbackModel = (id: string) => {
    if (fallbackOrder.length <= 1) {
      showToast('Keep at least one model in the fallback sequence', 'info');
      return;
    }
    updatePreferences({ geminiFallbackOrder: fallbackOrder.filter((m) => m !== id) });
  };

  const handleResetFallbackOrder = () => {
    updatePreferences({ geminiFallbackOrder: [...DEFAULT_GEMINI_FALLBACK_ORDER] });
    showToast('Reset auto-fallback sequence to recommended defaults', 'info');
  };

  // Per-API-Key model sequence handlers (Item #11)
  const getModelsForSlot = (slotIdx: number): string[] =>
    perKeyModelSequences[slotIdx] && perKeyModelSequences[slotIdx].length > 0
      ? perKeyModelSequences[slotIdx]
      : [...fallbackChain];

  const saveSlotModels = (slotIdx: number, nextModels: string[]) => {
    const nextMap = { ...perKeyModelSequences };
    if (nextModels.length === 0) {
      delete nextMap[slotIdx];
    } else {
      nextMap[slotIdx] = nextModels;
    }
    updatePreferences({ geminiPerKeyModelSequences: nextMap });
  };

  const handleMoveSlotModel = (slotIdx: number, idx: number, delta: -1 | 1) => {
    const list = [...getModelsForSlot(slotIdx)];
    const target = idx + delta;
    if (target < 0 || target >= list.length) return;
    const [picked] = list.splice(idx, 1);
    list.splice(target, 0, picked);
    saveSlotModels(slotIdx, list);
  };

  const handleAddSlotModel = (slotIdx: number, modelId: string) => {
    const clean = modelId.trim();
    if (!clean) return;
    if (clean.includes('1.5') || clean.includes('2.0')) {
      showToast('Deprecated 1.5/2.0 models are unsupported.', 'error');
      return;
    }
    const list = [...getModelsForSlot(slotIdx)];
    if (list.includes(clean)) {
      showToast(`${clean} is already assigned to Key #${slotIdx + 1}`, 'info');
      return;
    }
    saveSlotModels(slotIdx, [...list, clean]);
    setPerKeyModelToAdd((prev) => ({ ...prev, [slotIdx]: '' }));
  };

  const handleRemoveSlotModel = (slotIdx: number, modelId: string) => {
    const list = getModelsForSlot(slotIdx);
    if (list.length <= 1) {
      showToast('Each key needs at least 1 model in its sequence', 'info');
      return;
    }
    saveSlotModels(slotIdx, list.filter((m) => m !== modelId));
  };

  const handleResetSlotModelsToGlobal = (slotIdx: number) => {
    const nextMap = { ...perKeyModelSequences };
    delete nextMap[slotIdx];
    updatePreferences({ geminiPerKeyModelSequences: nextMap });
    showToast(`Key #${slotIdx + 1} now inherits the global model sequence`, 'info');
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
    const slotFirstModel = getModelsForSlot(slotIdx)[0] || effectiveModelId;
    setSlotTests((prev) => ({ ...prev, [slotIdx]: { status: 'testing' } }));
    try {
      const res = await testGeminiKeyViaApi({ apiKey, model: slotFirstModel });
      if (res.ok) {
        setSlotTests((prev) => ({
          ...prev,
          [slotIdx]: { status: 'ok', message: `Verified on ${res.model || slotFirstModel}` },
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
  const availableToAddGlobally = GEMINI_MODEL_CATALOG.filter((m) => !fallbackOrder.includes(m.id));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gemini API Key Vault and Model Selector"
      onClick={(e) => {
        if (e.target === e.currentTarget) setGeminiVaultOpen(false);
      }}
      className="fixed inset-0 z-[212] bg-slate-900/30 dark:bg-slate-950/45 backdrop-blur-[6px] flex items-center justify-center p-3 sm:p-4 no-print"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700/80 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-indigo-50/70 via-violet-50/60 to-cyan-50/60 dark:from-indigo-950/30 dark:via-violet-950/20 dark:to-cyan-950/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                Gemini AI Keys Vault &amp; Model Sequence Engine
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Primary Key #{activeKeyIndex + 1} · {populatedCount}/5 saved · Primary Model: {effectiveModelId}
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
                Custom Key + Per-Key Model Fallback Sequence Active
              </div>
              <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                Arrange your API keys in any priority order and freely select which models (and their exact sequence) run inside each key. If a model or key hits quota limits, BELIVER automatically advances down your exact chain.
              </p>
            </div>
          </div>

          {/* Section 1: API Key Fallback Sequence + Per-Key Model Sequence */}
          <section className="space-y-3" data-testid="gemini-key-fallback-section">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
                  <span>
                    {keysExpanded
                      ? 'API Key Fallback Sequence (Drag/Arrows + Per-Key Models)'
                      : `Primary API Key Slot (#${activeKeyIndex + 1} of 5)`}
                  </span>
                </h4>
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                  {populatedCount}/5 saved
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {keysExpanded && (
                  <button
                    type="button"
                    onClick={handleResetKeyOrder}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Key Order
                  </button>
                )}
                <button
                  type="button"
                  data-testid="toggle-all-key-slots-btn"
                  onClick={() => setKeysExpanded((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:border-indigo-400 cursor-pointer shrink-0"
                >
                  {keysExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  <span>{keysExpanded ? 'Show Active Key Only' : 'Show All 5 Keys & Order'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {visibleSlotIndices.map((slotIdx, orderPos) => {
                const val = keys[slotIdx] || '';
                const isActive = activeKeyIndex === slotIdx;
                const isRevealed = Boolean(revealedSlots[slotIdx]);
                const testState = slotTests[slotIdx] || { status: 'idle' };
                const hasValue = Boolean(val.trim());
                const customSlotModels = perKeyModelSequences[slotIdx];
                const slotModels = getModelsForSlot(slotIdx);
                const isModelsOpen = expandedKeyModelsSlot === slotIdx;
                const availableForSlot = GEMINI_MODEL_CATALOG.filter((m) => !slotModels.includes(m.id));
                const slotPickVal = perKeyModelToAdd[slotIdx] || availableForSlot[0]?.id || '';

                return (
                  <div
                    key={slotIdx}
                    data-testid={`gemini-key-slot-${slotIdx + 1}`}
                    data-priority-position={orderPos + 1}
                    className={`rounded-xl border p-3 transition-all space-y-2.5 ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/25 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {keysExpanded && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <span className="w-5 h-5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center mr-0.5" title="Fallback Priority">
                            {orderPos + 1}
                          </span>
                          <button
                            type="button"
                            aria-label={`Move Key ${slotIdx + 1} up in key fallback sequence`}
                            data-testid={`move-key-${slotIdx + 1}-up`}
                            disabled={orderPos === 0}
                            onClick={() => handleMoveKeyInFallbackOrder(orderPos, -1)}
                            className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move Key ${slotIdx + 1} down in key fallback sequence`}
                            data-testid={`move-key-${slotIdx + 1}-down`}
                            disabled={orderPos === keyFallbackOrder.length - 1}
                            onClick={() => handleMoveKeyInFallbackOrder(orderPos, 1)}
                            className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleSelectActiveSlot(slotIdx)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer shrink-0 transition-all ${
                          isActive
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        }`}
                        title={`Set Key #${slotIdx + 1} as Primary Active Key`}
                      >
                        {isActive && <Check className="w-3 h-3" />}
                        <span>Key #{slotIdx + 1}</span>
                      </button>

                      <div className="relative flex-1 min-w-[160px]">
                        <input
                          type={isRevealed ? 'text' : 'password'}
                          aria-label={`Gemini API Key Slot ${slotIdx + 1}`}
                          value={val}
                          onChange={(e) => handleKeyChange(slotIdx, e.target.value)}
                          placeholder={`Paste Gemini API key for Slot #${slotIdx + 1} (AIza...)`}
                          className="w-full pl-3 pr-9 py-1.5 rounded-lg border text-xs font-mono"
                          autoComplete="off"
                        />
                        <button
                          type="button"
                          aria-label={isRevealed ? `Hide Key ${slotIdx + 1}` : `Reveal Key ${slotIdx + 1}`}
                          onClick={() => setRevealedSlots((p) => ({ ...p, [slotIdx]: !p[slotIdx] }))}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid={`configure-key-${slotIdx + 1}-models-btn`}
                          onClick={() => setExpandedKeyModelsSlot(isModelsOpen ? null : slotIdx)}
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                            customSlotModels
                              ? 'border-violet-400 bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                          }`}
                          title="Choose custom models and sequence for this API key"
                        >
                          <Layers className="w-3 h-3" />
                          <span>Models ({slotModels.length})</span>
                        </button>

                        <button
                          type="button"
                          disabled={!hasValue || testState.status === 'testing'}
                          onClick={() => void handleTestSlot(slotIdx)}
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
                            aria-label={`Clear Key ${slotIdx + 1}`}
                            onClick={() => handleKeyChange(slotIdx, '')}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 cursor-pointer"
                            title={`Clear Key #${slotIdx + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] px-0.5">
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {hasValue ? `Saved: ${maskApiKey(val)}` : 'Empty slot'} ·{' '}
                        <span className={customSlotModels ? 'text-violet-600 dark:text-violet-400 font-bold' : ''}>
                          {customSlotModels
                            ? `Custom chain: ${slotModels.slice(0, 3).join(' → ')}${slotModels.length > 3 ? ` +${slotModels.length - 3}` : ''}`
                            : 'Using Global Model Sequence'}
                        </span>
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

                    {/* Per-Key Model Sequence Configurator */}
                    {isModelsOpen && (
                      <div
                        data-testid={`key-${slotIdx + 1}-model-sequence-editor`}
                        className="rounded-lg border border-violet-200 dark:border-violet-800/70 bg-white dark:bg-slate-900 p-2.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300">
                            Key #{slotIdx + 1} Model Sequence ({customSlotModels ? 'Custom Override' : 'Inherited from Global'})
                          </span>
                          {customSlotModels && (
                            <button
                              type="button"
                              onClick={() => handleResetSlotModelsToGlobal(slotIdx)}
                              className="text-[10px] font-semibold text-slate-500 hover:text-indigo-600 underline cursor-pointer"
                            >
                              Use Global Sequence
                            </button>
                          )}
                        </div>

                        <div className="space-y-1">
                          {slotModels.map((mId, mIdx) => {
                            const meta = modelCatalogMap.get(mId);
                            return (
                              <div
                                key={mId}
                                className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-[11px]"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="w-4 h-4 rounded bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 text-[9px] font-mono font-bold flex items-center justify-center shrink-0">
                                    {mIdx + 1}
                                  </span>
                                  <span className="font-mono font-semibold truncate text-slate-800 dark:text-slate-100">
                                    {meta ? meta.name : mId}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    aria-label={`Move ${mId} up in Key ${slotIdx + 1}`}
                                    disabled={mIdx === 0}
                                    onClick={() => handleMoveSlotModel(slotIdx, mIdx, -1)}
                                    className="p-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Move ${mId} down in Key ${slotIdx + 1}`}
                                    disabled={mIdx === slotModels.length - 1}
                                    onClick={() => handleMoveSlotModel(slotIdx, mIdx, 1)}
                                    className="p-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${mId} from Key ${slotIdx + 1}`}
                                    disabled={slotModels.length <= 1}
                                    onClick={() => handleRemoveSlotModel(slotIdx, mId)}
                                    className="p-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 disabled:opacity-30 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {availableForSlot.length > 0 && (
                          <div className="flex items-center gap-1.5 pt-0.5 min-w-0">
                            <select
                              aria-label={`Select model to add to Key ${slotIdx + 1}`}
                              data-testid={`key-${slotIdx + 1}-model-select`}
                              value={slotPickVal}
                              onChange={(e) =>
                                setPerKeyModelToAdd((prev) => ({ ...prev, [slotIdx]: e.target.value }))
                              }
                              className="flex-1 min-w-0 px-2 py-1 rounded-lg border text-[11px] bg-white dark:bg-slate-900"
                            >
                              {availableForSlot.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.tier === 'free' ? 'Free' : 'Paid'})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              data-testid={`key-${slotIdx + 1}-add-model-btn`}
                              onClick={() => handleAddSlotModel(slotIdx, slotPickVal)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-bold hover:bg-violet-700 cursor-pointer shrink-0"
                            >
                              <Plus className="w-3 h-3" /> Add Model
                            </button>
                          </div>
                        )}
                      </div>
                    )}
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
                <span>Primary Gemini Model Selector</span>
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
                  className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-[11px] font-mono"
                />
              </div>
            </div>

            {/* Section 3: Freely Selectable & Reorderable Global Auto-Fallback Model Sequence */}
            <div
              data-testid="global-fallback-sequence-builder"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Global Model Selector &amp; Auto-Fallback Sequence
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Freely add, remove, or reorder the exact Gemini models used when stepping through fallback.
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

              {/* Add Model Selector Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availableToAddGlobally.length > 0 && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <select
                      aria-label="Select Gemini model to add to fallback sequence"
                      data-testid="global-fallback-model-selector"
                      value={globalModelToAdd || availableToAddGlobally[0]?.id || ''}
                      onChange={(e) => setGlobalModelToAdd(e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs bg-white dark:bg-slate-900"
                    >
                      {availableToAddGlobally.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.tier === 'free' ? 'Free' : 'Paid'})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="global-fallback-add-btn"
                      onClick={() =>
                        handleAddGlobalFallbackModel(globalModelToAdd || availableToAddGlobally[0]?.id || '')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5 min-w-0">
                  <input
                    type="text"
                    aria-label="Add custom model ID to fallback sequence"
                    data-testid="global-fallback-custom-input"
                    value={globalCustomAdd}
                    onChange={(e) => setGlobalCustomAdd(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddGlobalFallbackModel(globalCustomAdd);
                      }
                    }}
                    placeholder="Add custom model ID..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs font-mono bg-white dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    disabled={!globalCustomAdd.trim()}
                    onClick={() => handleAddGlobalFallbackModel(globalCustomAdd)}
                    className="px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    + Custom
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {fallbackOrder.map((id, idx) => {
                  const meta = modelCatalogMap.get(id);
                  const isFree = meta?.tier === 'free';
                  return (
                    <div
                      key={id}
                      data-testid={`global-fallback-item-${idx}`}
                      data-model-id={id}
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
                        <button
                          type="button"
                          aria-label={`Remove ${id} from fallback chain`}
                          disabled={fallbackOrder.length <= 1}
                          onClick={() => handleRemoveGlobalFallbackModel(id)}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 disabled:opacity-30 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Effective Live Key + Model Execution Plan */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Live Execution Fallback Plan (Key Sequence + Models Inside)
                </div>
                <div
                  data-testid="live-key-model-plan"
                  className="flex flex-wrap items-center gap-1.5 text-[10px]"
                >
                  {livePlan.filter((p) => p.hasKey).length > 0 ? (
                    livePlan
                      .filter((p) => p.hasKey)
                      .map((entry, idx, arr) => (
                        <React.Fragment key={entry.slotIndex}>
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 font-mono">
                            <strong className="text-indigo-600 dark:text-indigo-400">
                              Key #{entry.slotNumber}
                            </strong>
                            <span className="text-slate-500">
                              [{entry.models.slice(0, 3).join(' → ')}
                              {entry.models.length > 3 ? ` +${entry.models.length - 3}` : ''}]
                            </span>
                          </span>
                          {idx < arr.length - 1 && <span className="text-slate-400 font-bold">➔</span>}
                        </React.Fragment>
                      ))
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400 font-mono">
                      Server Key [{fallbackChain.slice(0, 4).join(' → ')}
                      {fallbackChain.length > 4 ? ` +${fallbackChain.length - 4}` : ''}]
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-50/60 dark:bg-slate-950/40">
          <span className="text-[11px] text-slate-500">
            Keys &amp; sequences are stored locally in your browser IndexedDB vault and never hardcoded.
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
