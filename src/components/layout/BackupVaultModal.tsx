import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Download,
  History,
  KeyRound,
  Layers,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { setNativeWebViewOverlayLock } from '../canvas/webDriveSessionRegistry';
import {
  isNativeAndroid,
  saveOrShareFileNative,
  saveRollingAutoBackupNative,
} from '../../lib/androidBridge';
import {
  formatAutoBackupCountsSummary,
  readAutoBackupConfig,
  readLocalAutoBackupSnapshot,
  recordAutoBackupRun,
  writeAutoBackupConfig,
  writeLocalAutoBackupSnapshot,
  type AutoBackupConfig,
} from '../../lib/androidPowerEngine';
import { formatLocalDateISO } from '../../lib/scheduler';
import {
  captureCompanionStorage,
  computeCountsFromState,
  DEFAULT_MODULE_SELECTION,
  type BackupInspectionResult,
  type BackupModuleKey,
  type BackupModuleSelection,
  type BackupRestoreMode,
} from '../../lib/backupEngine';

const MODULE_META: Array<{ key: BackupModuleKey; label: string }> = [
  { key: 'syllabus', label: 'Syllabus & Schedule' },
  { key: 'notes', label: 'Notes & A4 Sheets' },
  { key: 'flashcards', label: 'Flashcard Decks' },
  { key: 'mcqs', label: 'MCQ & Case Banks' },
  { key: 'resources', label: 'Resource Library' },
  { key: 'preferences', label: 'Themes & Focus Setup' },
  { key: 'companion', label: 'Widgets, Browser & Reminders' },
];

export function BackupVaultModal() {
  const {
    backupModalOpen,
    setBackupModalOpen,
    subjects,
    topics,
    scheduleConfig,
    resources,
    notes,
    a4Sheets,
    flashcards,
    mcqs,
    canvasWorkspace,
    preferences,
    backupCheckpoints,
    hasPreRestoreCheckpoint,
    exportBackupArchive,
    inspectBackupFile,
    unlockEncryptedBackup,
    restoreBackupState,
    undoLastRestore,
    saveQuickSnapshot,
    restoreQuickSnapshot,
    deleteQuickSnapshot,
    showToast,
  } = useStudy();

  const [encryptEnabled, setEncryptEnabled] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [inspection, setInspection] = useState<BackupInspectionResult | null>(null);
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('replace');
  const [moduleSelection, setModuleSelection] = useState<BackupModuleSelection>(
    DEFAULT_MODULE_SELECTION
  );
  const [busy, setBusy] = useState(false);
  const [autoBackupCfg, setAutoBackupCfg] = useState<AutoBackupConfig>(() =>
    readAutoBackupConfig()
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleRunAutoBackupNow = async () => {
    try {
      setBusy(true);
      const json = await exportBackupArchive();
      const todayISO = formatLocalDateISO();
      const nativeRes = await saveRollingAutoBackupNative(todayISO, json);
      writeLocalAutoBackupSnapshot(json);
      const summaryText = formatAutoBackupCountsSummary({
        subjects: subjects.length,
        topics: topics.length,
        notes: notes.filter((n) => !n.trashed).length,
        flashcards: flashcards.length,
      });
      const nextCfg = recordAutoBackupRun(
        autoBackupCfg,
        {
          dateISO: todayISO,
          savedAt: Date.now(),
          filename: nativeRes.filename,
          location: nativeRes.saved ? 'android-documents' : 'local-vault',
          summaryText,
        },
        {
          summaryText,
          queueNextOpenNotice: false,
        }
      );
      setAutoBackupCfg(nextCfg);
      writeAutoBackupConfig(nextCfg);
      showToast(
        nativeRes.saved
          ? `Auto-backup saved to Documents/BELIVER/auto-backups/${nativeRes.filename}`
          : `Daily auto-backup snapshot saved locally (${nativeRes.filename})`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Auto-backup failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadLatestAutoBackup = () => {
    const json = readLocalAutoBackupSnapshot();
    if (!json) {
      showToast('Run an auto-backup first to download it.', 'info');
      return;
    }
    const filename =
      autoBackupCfg.history[0]?.filename || `BELIVER-AutoBackup-${formatLocalDateISO()}.json`;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${filename}`, 'success');
  };

  useEffect(() => {
    setNativeWebViewOverlayLock('backup-vault-modal', backupModalOpen);
    if (!backupModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setBackupModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => {
      setNativeWebViewOverlayLock('backup-vault-modal', false);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [backupModalOpen, setBackupModalOpen]);

  const liveCounts = useMemo(
    () =>
      computeCountsFromState(
        {
          subjects,
          topics,
          scheduleConfig,
          resources,
          notes,
          a4Sheets,
          flashcards,
          mcqs,
          canvasWorkspace,
          preferences,
        },
        backupModalOpen ? captureCompanionStorage() : undefined
      ),
    [
      backupModalOpen,
      subjects,
      topics,
      scheduleConfig,
      resources,
      notes,
      a4Sheets,
      flashcards,
      mcqs,
      canvasWorkspace,
      preferences,
    ]
  );

  if (!backupModalOpen) return null;

  const handleExport = async () => {
    try {
      setBusy(true);
      if (encryptEnabled && exportPassphrase.trim().length < 4) {
        showToast('Passphrase must be at least 4 characters for AES-256 export', 'error');
        return;
      }
      const json = await exportBackupArchive(encryptEnabled ? exportPassphrase : undefined);
      const dateTag = new Date().toISOString().slice(0, 10);
      const filename = encryptEnabled
        ? `beliver-encrypted-vault-${dateTag}.json`
        : `beliver-archive-v3-${dateTag}.json`;
      const handledNatively = await saveOrShareFileNative({
        filename,
        content: json,
        mimeType: 'application/json',
        dialogTitle: encryptEnabled ? 'Save Encrypted BELIVER Vault' : 'Save BELIVER Backup Archive v3',
      });
      if (!handledNatively) {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }
      showToast(
        encryptEnabled
          ? 'AES-256 encrypted v3 vault archive exported'
          : 'Complete BELIVER v3 archive (SHA-256) exported',
        'success'
      );
      setExportPassphrase('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = inspectBackupFile(text);
      setInspection(result);
      setUnlockPassphrase('');
      showToast(`Inspected ${result.formatLabel}`, 'info');
    } catch (err) {
      setInspection(null);
      showToast(err instanceof Error ? err.message : 'Invalid backup file', 'error');
    }
    e.target.value = '';
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspection?.encryptedEnvelope) return;
    try {
      setBusy(true);
      const unlocked = await unlockEncryptedBackup(
        inspection.encryptedEnvelope,
        unlockPassphrase
      );
      setInspection(unlocked);
      showToast('Encrypted vault unlocked & verified', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to decrypt vault', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRestore = async () => {
    if (!inspection?.state) return;
    const anySelected = Object.values(moduleSelection).some(Boolean);
    if (!anySelected) {
      showToast('Select at least one module to restore', 'info');
      return;
    }
    try {
      setBusy(true);
      await restoreBackupState(inspection.state, {
        mode: restoreMode,
        modules: moduleSelection,
        companionStorage: inspection.companionStorage,
      });
      setInspection(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Backup and Restore Vault"
      data-testid="backup-vault-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) setBackupModalOpen(false);
      }}
      className="fixed inset-0 z-[212] bg-slate-900/30 dark:bg-slate-950/45 backdrop-blur-[6px] flex items-center justify-center p-4 no-print"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Snapshot &amp; Recovery Vault
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Complete v3 archives (SHA-256), AES-256 encryption, smart merge &amp; safety rollback
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close backup modal"
            onClick={() => setBackupModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Live Full-Workspace Stats Strip */}
          <div className="space-y-2">
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[
                { label: 'Subjects', val: liveCounts.subjects },
                { label: 'Topics', val: liveCounts.topics },
                { label: 'Notes', val: liveCounts.notes },
                { label: 'Cards', val: liveCounts.flashcardCards },
                { label: 'MCQs', val: liveCounts.mcqQuestions },
                { label: 'Resources', val: liveCounts.resources },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/65 px-2.5 py-2 text-center"
                >
                  <div className="text-sm font-extrabold font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {stat.val}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600 dark:text-slate-300">
              <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-mono">
                {liveCounts.boards || 0} Desks
              </span>
              <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-mono">
                {liveCounts.quests || 0} Quests
              </span>
              <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-mono">
                {liveCounts.companion?.bookmarks || 0} Bookmarks
              </span>
              <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-mono">
                {(liveCounts.companion?.reminders || 0) + (liveCounts.companion?.stickyNotes || 0)} Reminders &amp; Stickies
              </span>
              <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-mono">
                {liveCounts.companion?.companionKeys || 0} Companion Keys
              </span>
              {(liveCounts.trashedItems || 0) > 0 && (
                <span className="px-2 py-0.5 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-mono">
                  {liveCounts.trashedItems} In Recycle Bin
                </span>
              )}
            </div>
          </div>

          {/* 1-Click Undo Last Restore Banner */}
          {hasPreRestoreCheckpoint && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-semibold">
                <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
                <span>A pre-restore safety snapshot is stored locally.</span>
              </div>
              <button
                type="button"
                onClick={() => void undoLastRestore()}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                Undo Last Restore
              </button>
            </div>
          )}

          {/* Export & Inspect Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Export Panel */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/60 dark:bg-slate-950/45">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Archive className="w-3.5 h-3.5 text-indigo-500" /> Export Backup Archive
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                  v3 SHA-256
                </span>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={encryptEnabled}
                  onChange={(e) => setEncryptEnabled(e.target.checked)}
                />
                <Lock className="w-3.5 h-3.5 text-violet-500" />
                <span>Encrypt with AES-256 passphrase</span>
              </label>
              {encryptEnabled && (
                <input
                  type="password"
                  value={exportPassphrase}
                  onChange={(e) => setExportPassphrase(e.target.value)}
                  placeholder="Enter vault passphrase (min 4 chars)"
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                />
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExport()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {encryptEnabled ? 'Export Encrypted Vault v3' : 'Export Complete Archive v3 (.json)'}
              </button>
            </div>

            {/* Inspect & Restore Panel */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/60 dark:bg-slate-950/45">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-emerald-500" /> Inspect &amp; Restore File
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold">
                  v1/v2/v3/HTML
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Supports BELIVER v3 &amp; v2 archives, encrypted vaults, and legacy HTML backups. Preview counts before applying.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-indigo-400 text-xs font-bold cursor-pointer"
              >
                <Upload className="w-4 h-4 text-indigo-500" /> Select Backup to Inspect
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileSelect(e)}
                className="hidden"
              />
            </div>
          </div>

          {/* File Inspection Preview & Selective Merge/Replace Controls */}
          {inspection && (
            <div className="rounded-2xl border-2 border-indigo-400/70 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Preview: {inspection.formatLabel}
                  </span>
                  {inspection.checksumValid === true && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> Checksum Verified
                    </span>
                  )}
                  {inspection.checksumValid === false && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                      <AlertTriangle className="w-3 h-3" /> Checksum Mismatch
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setInspection(null)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Clear
                </button>
              </div>

              {inspection.warnings.length > 0 && (
                <div className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-950/40 px-3 py-1.5 rounded-lg">
                  {inspection.warnings.join(' ')}
                </div>
              )}

              {inspection.encrypted && inspection.encryptedEnvelope ? (
                <form onSubmit={(e) => void handleUnlock(e)} className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-violet-500 shrink-0" />
                  <input
                    type="password"
                    required
                    value={unlockPassphrase}
                    onChange={(e) => setUnlockPassphrase(e.target.value)}
                    placeholder="Enter vault passphrase to decrypt..."
                    className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" /> Unlock
                  </button>
                </form>
              ) : (
                inspection.counts && (
                  <>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-[11px]">
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <strong className="block font-mono">{inspection.counts.subjects}</strong>
                        <span className="text-[10px] text-slate-500">Subjects</span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <strong className="block font-mono">{inspection.counts.topics}</strong>
                        <span className="text-[10px] text-slate-500">Topics</span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <strong className="block font-mono">{inspection.counts.notes}</strong>
                        <span className="text-[10px] text-slate-500">Notes</span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <strong className="block font-mono">{inspection.counts.flashcardCards}</strong>
                        <span className="text-[10px] text-slate-500">Cards</span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <strong className="block font-mono">{inspection.counts.mcqQuestions}</strong>
                        <span className="text-[10px] text-slate-500">MCQs</span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <strong className="block font-mono">{inspection.counts.resources}</strong>
                        <span className="text-[10px] text-slate-500">Resources</span>
                      </div>
                    </div>

                    {(inspection.counts.companion || inspection.sha256) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600 dark:text-slate-300">
                        {inspection.counts.companion && (
                          <>
                            <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono">
                              {inspection.counts.companion.companionKeys} Companion Keys
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono">
                              {inspection.counts.companion.bookmarks} Bookmarks
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono">
                              {inspection.counts.companion.reminders} Reminders
                            </span>
                          </>
                        )}
                        {inspection.sha256 && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono">
                            SHA-256: {inspection.sha256.slice(0, 12)}…
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Restore Strategy:
                      </span>
                      <div className="inline-flex p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => setRestoreMode('replace')}
                          className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                            restoreMode === 'replace'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Full Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestoreMode('merge')}
                          className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                            restoreMode === 'merge'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Smart Merge
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {MODULE_META.map((m) => (
                        <label
                          key={m.key}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-semibold cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={moduleSelection[m.key] ?? true}
                            onChange={(e) =>
                              setModuleSelection((prev) => ({ ...prev, [m.key]: e.target.checked }))
                            }
                          />
                          <span className="truncate">{m.label}</span>
                        </label>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApplyRestore()}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Apply {restoreMode === 'merge' ? 'Smart Merge' : 'Restore'} (Saves Safety Rollback)
                    </button>
                  </>
                )
              )}
            </div>
          )}

          {/* Automatic Local Backup Safety Net */}
          <div
            data-testid="auto-backup-safety-net-card"
            className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Automatic Local Backup Safety Net</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {isNativeAndroid()
                    ? 'Saves a rolling 7-day backup automatically into Android Documents/BELIVER/auto-backups/ and notifies you in-app on next open.'
                    : 'Automatically saves a daily safety snapshot locally (and notifies you in-app the next time you open BELIVER).'}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="auto-backup-toggle"
                  checked={autoBackupCfg.enabled}
                  onChange={(e) => {
                    const next = { ...autoBackupCfg, enabled: e.target.checked };
                    setAutoBackupCfg(next);
                    writeAutoBackupConfig(next);
                    showToast(
                      next.enabled
                        ? 'Daily Automatic Backup enabled'
                        : 'Daily Automatic Backup paused',
                      'info'
                    );
                  }}
                />
                <span>{autoBackupCfg.enabled ? 'Daily ON' : 'Paused'}</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-600 dark:text-slate-300 font-mono">
                {autoBackupCfg.lastBackupAt > 0
                  ? `Last auto-backup: ${new Date(autoBackupCfg.lastBackupAt).toLocaleString([], {
                      month: 'short',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'No daily auto-backup recorded yet'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  data-testid="auto-backup-run-now-btn"
                  onClick={() => void handleRunAutoBackupNow()}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  Run Auto-Backup Now
                </button>
                {autoBackupCfg.history.length > 0 && !isNativeAndroid() && (
                  <button
                    type="button"
                    onClick={handleDownloadLatestAutoBackup}
                    className="px-2.5 py-1 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/10 cursor-pointer"
                  >
                    Download Latest
                  </button>
                )}
              </div>
            </div>

            {autoBackupCfg.history.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {autoBackupCfg.history.slice(0, 5).map((item) => (
                  <span
                    key={item.dateISO}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 text-[10px] font-mono text-slate-600 dark:text-slate-300"
                  >
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    {item.dateISO}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Local IndexedDB Checkpoint Slots */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <History className="w-4 h-4 text-indigo-500" />
                <span>Quick Local Checkpoints ({backupCheckpoints.length}/5)</span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveQuickSnapshot(snapshotLabel);
                  setSnapshotLabel('');
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={snapshotLabel}
                  onChange={(e) => setSnapshotLabel(e.target.value)}
                  placeholder="Checkpoint name..."
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs w-40"
                />
                <button
                  type="submit"
                  className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Save Checkpoint
                </button>
              </form>
            </div>

            {backupCheckpoints.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save instant before-exam or pre-edit local snapshots inside IndexedDB (no download needed).
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {backupCheckpoints.map((cp) => (
                  <div key={cp.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {cp.label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-2 font-mono">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(cp.createdAt).toLocaleString([], {
                            month: 'short',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span>·</span>
                        <span>
                          {cp.counts.topics}T / {cp.counts.notes}N / {cp.counts.mcqQuestions}Q
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void restoreQuickSnapshot(cp.id)}
                        className="px-2.5 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete checkpoint ${cp.label}`}
                        onClick={() => void deleteQuickSnapshot(cp.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
