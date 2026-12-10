import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Lock,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ACCOUNT_PROVIDERS,
  auditPasswordVault,
  evaluatePasswordStrength,
  extractDomainHost,
  generateSecurePassword,
  type AccountAuthMethod,
  type AccountProviderId,
  type AccountStatus,
  type BrowserAccountRecord,
  type BrowserSavedPassword,
  type PasswordEntryCategory,
} from '../../lib/browserVaultEngine';

// ---------------------------------------------------------------------------
// 1. Scalable Password Manager Panel
// ---------------------------------------------------------------------------

interface PasswordManagerPanelProps {
  tabId: string;
  currentUrl: string;
  currentTitle: string;
  entries: BrowserSavedPassword[];
  accounts: BrowserAccountRecord[];
  askToSave: boolean;
  neverSaveDomains: string[];
  isVaultLocked: boolean;
  hasPasscodeSet: boolean;
  onBack: () => void;
  onClose: () => void;
  onToggleAskToSave: () => void;
  onRemoveNeverSaveDomain: (domain: string) => void;
  onSavePassword: (draft: {
    id?: string;
    siteName: string;
    url: string;
    username: string;
    password: string;
    category: PasswordEntryCategory;
    linkedAccountId?: string;
    notes?: string;
  }) => void;
  onDeletePassword: (id: string) => void;
  onQuickLogin: (entry: BrowserSavedPassword) => void;
  onCopySecret: (value: string, label: string) => void;
  onSetVaultPasscode: (passcode: string) => Promise<boolean>;
  onLockVault: () => Promise<void>;
  onUnlockVault: (passcode: string) => Promise<boolean>;
  onRemoveVaultPasscode: () => void;
  onOpenAccountsPanel: () => void;
}

const PASSWORD_CATEGORIES: Array<{ id: PasswordEntryCategory; label: string }> = [
  { id: 'study', label: 'Study' },
  { id: 'personal', label: 'Personal' },
  { id: 'work', label: 'Work' },
  { id: 'finance', label: 'Finance' },
  { id: 'social', label: 'Social' },
  { id: 'other', label: 'Other' },
];

export function PasswordManagerPanel({
  tabId,
  currentUrl,
  currentTitle,
  entries,
  accounts,
  askToSave,
  neverSaveDomains,
  isVaultLocked,
  hasPasscodeSet,
  onBack,
  onClose,
  onToggleAskToSave,
  onRemoveNeverSaveDomain,
  onSavePassword,
  onDeletePassword,
  onQuickLogin,
  onCopySecret,
  onSetVaultPasscode,
  onLockVault,
  onUnlockVault,
  onRemoveVaultPasscode,
  onOpenAccountsPanel,
}: PasswordManagerPanelProps) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'weak' | 'reused' | PasswordEntryCategory>('all');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedIdKey, setCopiedIdKey] = useState<string | null>(null);

  // Unlock / Set Passcode states
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [passcodeSetupOpen, setPasscodeSetupOpen] = useState(false);
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  // Add/Edit form
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [siteName, setSiteName] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showFormPw, setShowFormPw] = useState(false);
  const [category, setCategory] = useState<PasswordEntryCategory>('study');
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Generator controls
  const [genOpen, setGenOpen] = useState(false);
  const [genLength, setGenLength] = useState(16);
  const [genUpper, setGenUpper] = useState(true);
  const [genLower, setGenLower] = useState(true);
  const [genNumbers, setGenNumbers] = useState(true);
  const [genSymbols, setGenSymbols] = useState(true);

  const audit = useMemo(() => auditPasswordVault(entries), [entries]);
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const currentHost = extractDomainHost(currentUrl);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterMode === 'weak' && !audit.weakIds.includes(item.id)) return false;
      if (filterMode === 'reused' && !audit.reusedIds.includes(item.id)) return false;
      if (
        filterMode !== 'all' &&
        filterMode !== 'weak' &&
        filterMode !== 'reused' &&
        item.category !== filterMode
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.siteName.toLowerCase().includes(q) ||
        item.domain.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q)
      );
    });
  }, [entries, query, filterMode, audit]);

  const openCreateForm = (prefillCurrent = false) => {
    setEditingId(undefined);
    setSiteName(prefillCurrent && currentHost ? currentTitle || currentHost : '');
    setUrlInput(prefillCurrent && currentUrl ? currentUrl : '');
    setUsername('');
    setPassword('');
    setCategory('study');
    setLinkedAccountId('');
    setNotes('');
    setFormError(null);
    setShowFormPw(false);
    setFormOpen(true);
  };

  const openEditForm = (entry: BrowserSavedPassword) => {
    setEditingId(entry.id);
    setSiteName(entry.siteName);
    setUrlInput(entry.url);
    setUsername(entry.username);
    setPassword(entry.password);
    setCategory(entry.category);
    setLinkedAccountId(entry.linkedAccountId || '');
    setNotes(entry.notes || '');
    setFormError(null);
    setShowFormPw(false);
    setFormOpen(true);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setFormError('Username or email is required.');
      return;
    }
    if (!password) {
      setFormError('Password is required.');
      return;
    }
    onSavePassword({
      id: editingId,
      siteName: siteName.trim() || extractDomainHost(urlInput) || 'Saved Site',
      url: urlInput.trim(),
      username: username.trim(),
      password,
      category,
      linkedAccountId: linkedAccountId || undefined,
      notes,
    });
    setFormOpen(false);
    setEditingId(undefined);
  };

  const handleGenerate = () => {
    const next = generateSecurePassword({
      length: genLength,
      uppercase: genUpper,
      lowercase: genLower,
      numbers: genNumbers,
      symbols: genSymbols,
    });
    setPassword(next);
    setShowFormPw(true);
  };

  const triggerCopy = (idKey: string, val: string, label: string) => {
    onCopySecret(val, label);
    setCopiedIdKey(idKey);
    window.setTimeout(() => {
      setCopiedIdKey((prev) => (prev === idKey ? null : prev));
    }, 1500);
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    const ok = await onUnlockVault(unlockInput);
    if (!ok) {
      setUnlockError('Incorrect passcode. Please try again.');
    } else {
      setUnlockInput('');
    }
  };

  const handleSetupPasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError(null);
    if (newPasscode.length < 4) {
      setPasscodeError('Passcode must be at least 4 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setPasscodeError('Passcodes do not match.');
      return;
    }
    const ok = await onSetVaultPasscode(newPasscode);
    if (ok) {
      setPasscodeSetupOpen(false);
      setNewPasscode('');
      setConfirmPasscode('');
    } else {
      setPasscodeError('Unable to encrypt vault in this browser context.');
    }
  };

  // Locked Vault View
  if (isVaultLocked) {
    return (
      <div
        data-testid={`browser-passwords-panel-${tabId}`}
        className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)] flex items-center justify-center"
      >
        <form
          onSubmit={(e) => void handleUnlockSubmit(e)}
          className="w-full max-w-sm rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-elevated)] p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              className="p-1.5 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
              aria-label="Back to menu"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold">
              <Lock className="w-4 h-4 text-indigo-500" />
              <span>Password Vault Locked</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-[var(--theme-text-muted)] leading-relaxed text-center">
            Your credentials are encrypted locally with AES-GCM. Enter your Master Passcode to unlock Quick Login.
          </p>
          <input
            type="password"
            autoFocus
            data-testid={`vault-unlock-input-${tabId}`}
            value={unlockInput}
            onChange={(e) => setUnlockInput(e.target.value)}
            placeholder="Enter Master Passcode..."
            className="w-full px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-indigo-500"
          />
          {unlockError && <div className="text-[11px] text-rose-500 font-medium">{unlockError}</div>}
          <button
            type="submit"
            data-testid={`vault-unlock-submit-${tabId}`}
            className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>Unlock Password Vault</span>
          </button>
        </form>
      </div>
    );
  }

  const strength = evaluatePasswordStrength(password);

  return (
    <div
      data-testid={`browser-passwords-panel-${tabId}`}
      className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
    >
      <div className="max-w-2xl mx-auto space-y-3.5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="p-1 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              title="Back to Browser Menu"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
              Password Manager ({entries.length})
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid={`pw-add-btn-${tabId}`}
              onClick={() => openCreateForm(Boolean(currentHost))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Password</span>
            </button>
            {hasPasscodeSet ? (
              <button
                type="button"
                data-testid={`pw-lock-vault-btn-${tabId}`}
                onClick={() => void onLockVault()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                title="Encrypt & lock password vault"
              >
                <Lock className="w-3 h-3" /> Lock
              </button>
            ) : (
              <button
                type="button"
                data-testid={`pw-setup-passcode-btn-${tabId}`}
                onClick={() => setPasscodeSetupOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium hover:border-indigo-400 cursor-pointer"
                title="Protect vault with AES-GCM Master Passcode"
              >
                <ShieldCheck className="w-3 h-3 text-emerald-500" /> Passcode
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>

        {/* User-Choice Policy & Vault Health Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`p-2.5 rounded-xl border text-left cursor-pointer ${
              filterMode === 'all'
                ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/10'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-[var(--theme-text-muted)]">Saved Logins</div>
            <div className="text-base font-bold font-mono tabular-nums mt-0.5">{audit.total}</div>
          </button>
          <div className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
            <div className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Strong</div>
            <div className="text-base font-bold font-mono tabular-nums mt-0.5">{audit.strongCount}</div>
          </div>
          <button
            type="button"
            onClick={() => setFilterMode((m) => (m === 'weak' ? 'all' : 'weak'))}
            className={`p-2.5 rounded-xl border text-left cursor-pointer ${
              filterMode === 'weak'
                ? 'border-rose-500 bg-rose-500/10'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-rose-500">Weak</div>
            <div className="text-base font-bold font-mono tabular-nums mt-0.5">{audit.weakCount}</div>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode((m) => (m === 'reused' ? 'all' : 'reused'))}
            className={`p-2.5 rounded-xl border text-left cursor-pointer ${
              filterMode === 'reused'
                ? 'border-amber-500 bg-amber-500/10'
                : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">Reused</div>
            <div className="text-base font-bold font-mono tabular-nums mt-0.5">{audit.reusedCount}</div>
          </button>
        </div>

        {/* User-Choice Save Policy Bar */}
        <div className="px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={askToSave}
              onChange={onToggleAskToSave}
              className="accent-indigo-600 rounded cursor-pointer"
            />
            <span className="font-medium">Offer to save passwords when visiting sites (always user choice)</span>
          </label>
          <div className="flex items-center gap-2">
            {hasPasscodeSet && (
              <button
                type="button"
                onClick={onRemoveVaultPasscode}
                className="text-[11px] text-rose-500 hover:underline cursor-pointer"
              >
                Remove Passcode
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAccountsPanel}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              <UserCheck className="w-3 h-3" /> Account Manager ({accounts.length})
            </button>
          </div>
        </div>

        {/* Optional Master Passcode Setup */}
        {passcodeSetupOpen && (
          <form
            onSubmit={(e) => void handleSetupPasscodeSubmit(e)}
            className="p-3.5 rounded-xl border border-indigo-500/40 bg-indigo-500/5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-indigo-500" />
                Set Master Passcode (AES-GCM 256-bit Encryption)
              </span>
              <button
                type="button"
                onClick={() => setPasscodeSetupOpen(false)}
                className="p-1 text-[var(--theme-text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder="Master passcode (min 4 chars)"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-indigo-500"
              />
              <input
                type="password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Confirm passcode"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
            {passcodeError && <div className="text-[11px] text-rose-500 font-medium">{passcodeError}</div>}
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              Encrypt &amp; Enable Lock
            </button>
          </form>
        )}

        {/* Add / Edit Password Form */}
        {formOpen && (
          <form
            onSubmit={handleSubmitForm}
            data-testid={`pw-form-${tabId}`}
            className="p-4 rounded-2xl border border-[var(--theme-accent)]/40 bg-[var(--theme-bg-elevated)] space-y-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">
                {editingId ? 'Edit Saved Password' : 'Store New Website Password'}
              </span>
              <div className="flex items-center gap-1.5">
                {currentHost && !editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSiteName(currentTitle || currentHost);
                      setUrlInput(currentUrl);
                    }}
                    className="px-2 py-0.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[10px] font-semibold hover:border-[var(--theme-accent)] cursor-pointer"
                  >
                    Use Current Site
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="p-1 rounded-lg text-[var(--theme-text-muted)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                data-testid={`pw-site-input-${tabId}`}
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="Site name (e.g. NPTEL Portal)"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
              />
              <input
                type="text"
                data-testid={`pw-url-input-${tabId}`}
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://onlinecourses.nptel.ac.in"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-[var(--theme-accent)]"
              />
              <input
                type="text"
                data-testid={`pw-username-input-${tabId}`}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username or email"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
              />
              <div className="flex items-center gap-1">
                <div className="relative flex-1 min-w-0">
                  <input
                    type={showFormPw ? 'text' : 'password'}
                    data-testid={`pw-secret-input-${tabId}`}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full pl-2.5 pr-8 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-[var(--theme-accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormPw((v) => !v)}
                    aria-label={showFormPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)] cursor-pointer"
                  >
                    {showFormPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  data-testid={`pw-generate-btn-${tabId}`}
                  onClick={() => {
                    setGenOpen(true);
                    handleGenerate();
                  }}
                  title="Generate strong password"
                  className="px-2 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] hover:border-emerald-500 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3 h-3 text-emerald-500" /> Gen
                </button>
              </div>
            </div>

            {/* Password Strength Meter */}
            {password && (
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-[var(--theme-bg-surface)] overflow-hidden">
                  <div
                    style={{ width: `${(strength.score / 4) * 100}%` }}
                    className={`h-full transition-all ${strength.colorClass}`}
                  />
                </div>
                <span className="text-[10px] font-bold uppercase text-[var(--theme-text-muted)]">
                  {strength.label}
                </span>
              </div>
            )}

            {/* Cryptographic Generator Options */}
            {genOpen && (
              <div className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">Generator Length: {genLength}</span>
                  <input
                    type="range"
                    min={10}
                    max={36}
                    value={genLength}
                    onChange={(e) => setGenLength(Number(e.target.value))}
                    className="w-32 accent-emerald-600 cursor-pointer"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={genUpper} onChange={(e) => setGenUpper(e.target.checked)} />
                    A-Z
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={genLower} onChange={(e) => setGenLower(e.target.checked)} />
                    a-z
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={genNumbers} onChange={(e) => setGenNumbers(e.target.checked)} />
                    0-9
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={genSymbols} onChange={(e) => setGenSymbols(e.target.checked)} />
                    Symbols
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="ml-auto px-2 py-0.5 rounded-md bg-emerald-600 text-white font-semibold cursor-pointer"
                  >
                    Regenerate
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PasswordEntryCategory)}
                aria-label="Category"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none"
              >
                {PASSWORD_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    Category: {c.label}
                  </option>
                ))}
              </select>

              <select
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
                aria-label="Link to account"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none"
              >
                <option value="">No Linked Provider Account</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    Link: {acc.displayName} ({acc.emailOrHandle})
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional security notes / login hint..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
            />

            {formError && <div className="text-[11px] text-rose-500 font-medium">{formError}</div>}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-[var(--theme-border)] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid={`pw-save-submit-${tabId}`}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
              >
                {editingId ? 'Update Password' : 'Save to Vault'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Category Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[180px] flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
            <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sites, domains, or usernames..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
            {PASSWORD_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFilterMode((m) => (m === c.id ? 'all' : c.id))}
                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  filterMode === c.id
                    ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)]'
                    : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Saved Entries List */}
        {filteredEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center space-y-2">
            <KeyRound className="w-6 h-6 mx-auto text-[var(--theme-text-muted)]" />
            <div className="text-xs font-semibold">No saved passwords yet</div>
            <p className="text-[11px] text-[var(--theme-text-muted)] max-w-sm mx-auto">
              Store logins on demand at your choice and use Quick Login whenever you revisit exam portals, LMS sites, or study platforms.
            </p>
            <button
              type="button"
              onClick={() => openCreateForm(Boolean(currentHost))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add First Password
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredEntries.map((item) => {
              const isRevealed = Boolean(revealedIds[item.id]);
              const st = evaluatePasswordStrength(item.password);
              const linkedAcc = item.linkedAccountId ? accountMap.get(item.linkedAccountId) : undefined;
              const isWeak = audit.weakIds.includes(item.id);
              const isReused = audit.reusedIds.includes(item.id);

              return (
                <div
                  key={item.id}
                  data-testid={`pw-card-${item.id}`}
                  className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold truncate">{item.siteName}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)] uppercase font-semibold">
                          {item.category}
                        </span>
                        {(isWeak || isReused) && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-600 dark:text-amber-300 font-semibold">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            {isWeak ? 'Weak' : 'Reused'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--theme-text-muted)] truncate">
                        {item.username} · {item.domain || item.url}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--theme-bg-surface)] border border-[var(--theme-border)]">
                          {isRevealed ? item.password : '••••••••••••'}
                        </span>
                        <button
                          type="button"
                          aria-label={isRevealed ? 'Hide password' : 'Reveal password'}
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="p-1 rounded text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <span className="text-[10px] text-[var(--theme-text-muted)]">{st.label}</span>
                      </div>
                      {linkedAcc && (
                        <div className="text-[10px] text-sky-600 dark:text-sky-400 mt-1 inline-flex items-center gap-1">
                          <Link2 className="w-3 h-3" /> Linked to {linkedAcc.displayName} ({linkedAcc.emailOrHandle})
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit ${item.siteName}`}
                        onClick={() => openEditForm(item)}
                        className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-bg-surface)] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.siteName}`}
                        onClick={() => onDeletePassword(item.id)}
                        className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--theme-border)]/70">
                    <button
                      type="button"
                      data-testid={`pw-quick-login-${item.id}`}
                      onClick={() => onQuickLogin(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <LogIn className="w-3 h-3" /> Quick Login
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerCopy(`${item.id}-u`, item.username, 'Username')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium hover:border-[var(--theme-accent)] cursor-pointer"
                    >
                      {copiedIdKey === `${item.id}-u` ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      User
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerCopy(`${item.id}-p`, item.password, 'Password')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-medium hover:border-[var(--theme-accent)] cursor-pointer"
                    >
                      {copiedIdKey === `${item.id}-p` ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Pass
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Never-Save Domains list */}
        {neverSaveDomains.length > 0 && (
          <div className="p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-1.5">
            <div className="text-[11px] font-bold text-[var(--theme-text-muted)]">
              Never Save Passwords For ({neverSaveDomains.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {neverSaveDomains.map((dom) => (
                <span
                  key={dom}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px] font-mono"
                >
                  {dom}
                  <button
                    type="button"
                    onClick={() => onRemoveNeverSaveDomain(dom)}
                    aria-label={`Remove ${dom} from never-save list`}
                    className="text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Unified Multi-Provider Account Manager Panel
// ---------------------------------------------------------------------------

interface AccountManagerPanelProps {
  tabId: string;
  currentUrl: string;
  currentTitle: string;
  accounts: BrowserAccountRecord[];
  passwords: BrowserSavedPassword[];
  onBack: () => void;
  onClose: () => void;
  onSaveAccount: (draft: {
    id?: string;
    provider: AccountProviderId;
    customProviderName?: string;
    displayName: string;
    emailOrHandle: string;
    roleLabel?: string;
    status: AccountStatus;
    twoFactorEnabled: boolean;
    portalUrl?: string;
    recoveryHint?: string;
    notes?: string;
  }) => void;
  onDeleteAccount: (id: string) => void;
  onToggleAccountStatus: (id: string) => void;
  onAddConnectedSite: (
    accountId: string,
    site: { siteName?: string; url: string; authMethod: AccountAuthMethod }
  ) => void;
  onRemoveConnectedSite: (accountId: string, siteId: string) => void;
  onOpenSiteUrl: (url: string) => void;
  onOpenPasswordsPanel: () => void;
}

export function AccountManagerPanel({
  tabId,
  currentUrl,
  currentTitle,
  accounts,
  passwords,
  onBack,
  onClose,
  onSaveAccount,
  onDeleteAccount,
  onToggleAccountStatus,
  onAddConnectedSite,
  onRemoveConnectedSite,
  onOpenSiteUrl,
  onOpenPasswordsPanel,
}: AccountManagerPanelProps) {
  const [providerFilter, setProviderFilter] = useState<'all' | AccountProviderId>('all');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [provider, setProvider] = useState<AccountProviderId>('google');
  const [customProviderName, setCustomProviderName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [emailOrHandle, setEmailOrHandle] = useState('');
  const [roleLabel, setRoleLabel] = useState('');
  const [status, setStatus] = useState<AccountStatus>('active');
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [portalUrl, setPortalUrl] = useState('https://myaccount.google.com');
  const [recoveryHint, setRecoveryHint] = useState('');
  const [notes, setNotes] = useState('');

  // Inline "Add Connected Website" drawer per account
  const [addingSiteForId, setAddingSiteForId] = useState<string | null>(null);
  const [siteUrlDraft, setSiteUrlDraft] = useState('');
  const [siteNameDraft, setSiteNameDraft] = useState('');
  const [siteAuthMethod, setSiteAuthMethod] = useState<AccountAuthMethod>('sso');

  const currentHost = extractDomainHost(currentUrl);

  const totalConnectedSites = useMemo(
    () => accounts.reduce((acc, item) => acc + item.connectedSites.length, 0),
    [accounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (providerFilter !== 'all' && acc.provider !== providerFilter) return false;
      if (!q) return true;
      return (
        acc.displayName.toLowerCase().includes(q) ||
        acc.emailOrHandle.toLowerCase().includes(q) ||
        (acc.roleLabel || '').toLowerCase().includes(q) ||
        acc.connectedSites.some(
          (s) => s.siteName.toLowerCase().includes(q) || s.domain.toLowerCase().includes(q)
        )
      );
    });
  }, [accounts, providerFilter, search]);

  const openNewAccountForm = () => {
    setEditingId(undefined);
    setProvider('google');
    setCustomProviderName('');
    setDisplayName('');
    setEmailOrHandle('');
    setRoleLabel('');
    setStatus('active');
    setTwoFactorEnabled(true);
    setPortalUrl('https://myaccount.google.com');
    setRecoveryHint('');
    setNotes('');
    setFormOpen(true);
  };

  const openEditAccountForm = (acc: BrowserAccountRecord) => {
    setEditingId(acc.id);
    setProvider(acc.provider);
    setCustomProviderName(acc.customProviderName || '');
    setDisplayName(acc.displayName);
    setEmailOrHandle(acc.emailOrHandle);
    setRoleLabel(acc.roleLabel || '');
    setStatus(acc.status);
    setTwoFactorEnabled(acc.twoFactorEnabled);
    setPortalUrl(acc.portalUrl || '');
    setRecoveryHint(acc.recoveryHint || '');
    setNotes(acc.notes || '');
    setFormOpen(true);
  };

  const handleSelectProvider = (next: AccountProviderId) => {
    setProvider(next);
    const meta = ACCOUNT_PROVIDERS.find((p) => p.id === next);
    if (meta && !editingId) {
      setPortalUrl(meta.portalUrl);
    }
  };

  const handleSubmitAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailOrHandle.trim()) return;
    onSaveAccount({
      id: editingId,
      provider,
      customProviderName: provider === 'custom' ? customProviderName.trim() : undefined,
      displayName: displayName.trim() || emailOrHandle.trim(),
      emailOrHandle: emailOrHandle.trim(),
      roleLabel: roleLabel.trim() || undefined,
      status,
      twoFactorEnabled,
      portalUrl: portalUrl.trim() || undefined,
      recoveryHint: recoveryHint.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setFormOpen(false);
    setEditingId(undefined);
  };

  return (
    <div
      data-testid={`browser-accounts-panel-${tabId}`}
      className="flex-1 overflow-y-auto p-4 bg-[var(--theme-bg-surface)]"
    >
      <div className="max-w-2xl mx-auto space-y-3.5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="p-1 rounded-lg border border-[var(--theme-border)] hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
              title="Back to Browser Menu"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text-muted)] inline-flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-sky-500" />
              Account Manager ({accounts.length})
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid={`acc-add-btn-${tabId}`}
              onClick={openNewAccountForm}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Account</span>
            </button>
            <button
              type="button"
              onClick={onOpenPasswordsPanel}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-xs font-medium hover:border-indigo-400 cursor-pointer"
            >
              <KeyRound className="w-3 h-3 text-indigo-500" /> Passwords ({passwords.length})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] text-xs font-medium hover:bg-[var(--theme-bg-elevated)] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
            <div className="text-[10px] font-bold uppercase text-[var(--theme-text-muted)]">Provider Accounts</div>
            <div className="text-base font-bold font-mono tabular-nums mt-0.5">{accounts.length}</div>
          </div>
          <div className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
            <div className="text-[10px] font-bold uppercase text-sky-600 dark:text-sky-400">Connected Sites</div>
            <div className="text-base font-bold font-mono tabular-nums mt-0.5">{totalConnectedSites}</div>
          </div>
          <div className="p-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
            <div className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">2FA Protected</div>
            <div className="text-base font-bold font-mono tabular-nums mt-0.5">
              {accounts.filter((a) => a.twoFactorEnabled).length}
            </div>
          </div>
        </div>

        {/* Add / Edit Account Form */}
        {formOpen && (
          <form
            onSubmit={handleSubmitAccount}
            data-testid={`acc-form-${tabId}`}
            className="p-4 rounded-2xl border border-sky-500/40 bg-[var(--theme-bg-elevated)] space-y-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">
                {editingId ? 'Edit Account Profile' : 'Add Provider Account'}
              </span>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 rounded-lg text-[var(--theme-text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ACCOUNT_PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectProvider(p.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    provider === p.id
                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)] text-white'
                      : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {provider === 'custom' && (
                <input
                  type="text"
                  value={customProviderName}
                  onChange={(e) => setCustomProviderName(e.target.value)}
                  placeholder="Provider name (e.g. ICAI, Coursera)"
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
                />
              )}
              <input
                type="text"
                data-testid={`acc-name-input-${tabId}`}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Label (e.g. Personal Study Google)"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
              />
              <input
                type="text"
                data-testid={`acc-email-input-${tabId}`}
                value={emailOrHandle}
                onChange={(e) => setEmailOrHandle(e.target.value)}
                placeholder="Email, username, or registration ID"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
              />
              <input
                type="text"
                value={roleLabel}
                onChange={(e) => setRoleLabel(e.target.value)}
                placeholder="Role tag (e.g. Student, Primary, Exam)"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs focus:outline-none focus:border-[var(--theme-accent)]"
              />
              <input
                type="text"
                value={portalUrl}
                onChange={(e) => setPortalUrl(e.target.value)}
                placeholder="Account portal URL (optional)"
                className="px-2.5 py-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs font-mono focus:outline-none focus:border-[var(--theme-accent)]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={twoFactorEnabled}
                  onChange={(e) => setTwoFactorEnabled(e.target.checked)}
                  className="accent-emerald-600 cursor-pointer"
                />
                <span>2FA / Security Verification Enabled</span>
              </label>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AccountStatus)}
                aria-label="Account status"
                className="px-2.5 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-xs"
              >
                <option value="active">Status: Signed In</option>
                <option value="signed-out">Status: Signed Out</option>
                <option value="needs-review">Status: Needs Review</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-[var(--theme-border)] text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid={`acc-save-submit-${tabId}`}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
              >
                {editingId ? 'Update Account' : 'Save Account'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Provider Filter Strip */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)]">
            <Search className="w-3.5 h-3.5 text-[var(--theme-text-muted)] shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search accounts, emails, or logged-in websites..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-0.5">
            <button
              type="button"
              onClick={() => setProviderFilter('all')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                providerFilter === 'all'
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
              }`}
            >
              All ({accounts.length})
            </button>
            {ACCOUNT_PROVIDERS.map((p) => {
              const count = accounts.filter((a) => a.provider === p.id).length;
              if (count === 0 && providerFilter !== p.id) return null;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProviderFilter(p.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    providerFilter === p.id
                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/12 text-[var(--theme-accent)]'
                      : 'border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  {p.label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Account Cards */}
        {filteredAccounts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--theme-border)] p-6 text-center space-y-2">
            <UserCheck className="w-6 h-6 mx-auto text-[var(--theme-text-muted)]" />
            <div className="text-xs font-semibold">Manage all your website accounts in one place</div>
            <p className="text-[11px] text-[var(--theme-text-muted)] max-w-sm mx-auto">
              Track Google, Microsoft, GitHub, University LMS, and Exam Portal accounts signed into websites across the browser.
            </p>
            <button
              type="button"
              onClick={openNewAccountForm}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add First Account
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredAccounts.map((acc) => {
              const meta =
                ACCOUNT_PROVIDERS.find((p) => p.id === acc.provider) || ACCOUNT_PROVIDERS[0];
              const linkedPwCount = passwords.filter((p) => p.linkedAccountId === acc.id).length;
              const isAddingSite = addingSiteForId === acc.id;

              return (
                <div
                  key={acc.id}
                  data-testid={`acc-card-${acc.id}`}
                  className="p-3.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center text-[11px] font-extrabold shrink-0 ${meta.accentClass}`}
                      >
                        {meta.shortCode}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold truncate">{acc.displayName}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)] font-semibold">
                            {acc.provider === 'custom' ? acc.customProviderName || 'Custom' : meta.label}
                          </span>
                          {acc.roleLabel && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-semibold">
                              {acc.roleLabel}
                            </span>
                          )}
                          {acc.twoFactorEnabled && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                              <ShieldCheck className="w-3 h-3" /> 2FA
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--theme-text-muted)] truncate mt-0.5">
                          {acc.emailOrHandle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleAccountStatus(acc.id)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                          acc.status === 'active'
                            ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                            : 'border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[var(--theme-text-muted)]'
                        }`}
                        title="Toggle signed-in status"
                      >
                        {acc.status === 'active' ? 'Signed In' : 'Signed Out'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${acc.displayName}`}
                        onClick={() => openEditAccountForm(acc)}
                        className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-accent)] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${acc.displayName}`}
                        onClick={() => onDeleteAccount(acc.id)}
                        className="p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Connected Websites logged in with this Account */}
                  <div className="pt-2 border-t border-[var(--theme-border)]/70 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                        Connected Websites ({acc.connectedSites.length})
                        {linkedPwCount > 0 ? ` · ${linkedPwCount} linked password${linkedPwCount === 1 ? '' : 's'}` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {acc.portalUrl && (
                          <button
                            type="button"
                            onClick={() => onOpenSiteUrl(acc.portalUrl!)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[10px] font-semibold hover:border-[var(--theme-accent)] cursor-pointer"
                          >
                            <ExternalLink className="w-2.5 h-2.5" /> Account Portal
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`acc-connect-site-btn-${acc.id}`}
                          onClick={() => {
                            setAddingSiteForId((prev) => (prev === acc.id ? null : acc.id));
                            setSiteUrlDraft(currentHost ? currentUrl : '');
                            setSiteNameDraft(currentHost ? currentTitle || currentHost : '');
                            setSiteAuthMethod('sso');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-600/12 border border-sky-500/35 text-sky-600 dark:text-sky-300 text-[10px] font-bold cursor-pointer"
                        >
                          <Plus className="w-2.5 h-2.5" /> Connect Site
                        </button>
                      </div>
                    </div>

                    {isAddingSite && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!siteUrlDraft.trim()) return;
                          onAddConnectedSite(acc.id, {
                            siteName: siteNameDraft.trim() || undefined,
                            url: siteUrlDraft.trim(),
                            authMethod: siteAuthMethod,
                          });
                          setAddingSiteForId(null);
                          setSiteUrlDraft('');
                          setSiteNameDraft('');
                        }}
                        className="p-2.5 rounded-lg border border-sky-500/35 bg-[var(--theme-bg-surface)] flex flex-wrap items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={siteNameDraft}
                          onChange={(e) => setSiteNameDraft(e.target.value)}
                          placeholder="Website name"
                          className="w-32 px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] focus:outline-none"
                        />
                        <input
                          type="text"
                          data-testid={`acc-site-url-input-${acc.id}`}
                          value={siteUrlDraft}
                          onChange={(e) => setSiteUrlDraft(e.target.value)}
                          placeholder="https://coursera.org"
                          className="flex-1 min-w-[140px] px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px] font-mono focus:outline-none"
                        />
                        <select
                          value={siteAuthMethod}
                          onChange={(e) => setSiteAuthMethod(e.target.value as AccountAuthMethod)}
                          aria-label="Sign-in method"
                          className="px-2 py-1 rounded border border-[var(--theme-border)] bg-[var(--theme-bg-elevated)] text-[11px]"
                        >
                          <option value="sso">SSO</option>
                          <option value="password">Password</option>
                          <option value="passkey">Passkey</option>
                          <option value="otp">OTP</option>
                        </select>
                        <button
                          type="submit"
                          data-testid={`acc-site-save-btn-${acc.id}`}
                          className="px-2.5 py-1 rounded bg-sky-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Add
                        </button>
                      </form>
                    )}

                    {acc.connectedSites.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {acc.connectedSites.map((site) => (
                          <div
                            key={site.id}
                            className="inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-surface)] text-[11px]"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenSiteUrl(site.url)}
                              className="inline-flex items-center gap-1 hover:text-[var(--theme-accent)] font-medium cursor-pointer"
                              title={`Open ${site.url}`}
                            >
                              <Globe className="w-3 h-3 text-[var(--theme-text-muted)]" />
                              <span>{site.siteName}</span>
                              <span className="text-[9px] font-mono uppercase text-[var(--theme-text-muted)]">
                                {site.authMethod}
                              </span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${site.siteName}`}
                              onClick={() => onRemoveConnectedSite(acc.id, site.id)}
                              className="p-0.5 rounded text-[var(--theme-text-muted)] hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
