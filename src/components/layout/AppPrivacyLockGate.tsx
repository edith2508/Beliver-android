import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Fingerprint, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import {
  authenticateAndroidDeviceLock,
  isAndroidDeviceLockAvailable,
  isNativeAndroid,
} from '../../lib/androidBridge';
import { nativeBrowserHideAll } from '../../lib/canvasBrowserBridge';
import {
  verifyPrivacyPin,
  type PrivacyLockConfig,
} from '../../lib/androidPowerEngine';

interface AppPrivacyLockGateProps {
  config: PrivacyLockConfig;
  onUnlock: () => void;
}

export function AppPrivacyLockGate({ config, onUnlock }: AppPrivacyLockGateProps) {
  const [pinInput, setPinInput] = useState('');
  const [errorText, setErrorText] = useState('');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const autoPromptedRef = useRef(false);

  // Immediately hide any native Android browser overlays while locked
  useEffect(() => {
    nativeBrowserHideAll();
    window.dispatchEvent(new CustomEvent<boolean>('canvas:overlay-change', { detail: true }));
    return () => {
      window.dispatchEvent(new CustomEvent<boolean>('canvas:overlay-change', { detail: false }));
    };
  }, []);

  const triggerDeviceBiometric = useCallback(async () => {
    if (!isNativeAndroid() || authenticating) return;
    setAuthenticating(true);
    setErrorText('');
    try {
      const res = await authenticateAndroidDeviceLock(
        'Unlock BELIVER',
        'Use your fingerprint, face, or device PIN to access your study workspace.'
      );
      if (res.authenticated) {
        onUnlock();
      } else if (res.reason === 'no_device_lock') {
        setBiometricAvailable(false);
        setErrorText('No Android screen lock is set on this phone. Unlock using your BELIVER PIN below.');
      } else {
        setErrorText('Authentication cancelled. Tap below to try again or enter your PIN.');
      }
    } finally {
      setAuthenticating(false);
    }
  }, [authenticating, onUnlock]);

  useEffect(() => {
    let mounted = true;
    if (isNativeAndroid() && config.useDeviceBiometric) {
      void isAndroidDeviceLockAvailable().then((avail) => {
        if (!mounted) return;
        setBiometricAvailable(avail);
        if (avail && !autoPromptedRef.current) {
          autoPromptedRef.current = true;
          void triggerDeviceBiometric();
        }
      });
    }
    return () => {
      mounted = false;
    };
  }, [config.useDeviceBiometric, triggerDeviceBiometric]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) return;
    const valid = await verifyPrivacyPin(cleaned, config);
    if (valid) {
      setPinInput('');
      setErrorText('');
      onUnlock();
    } else {
      setErrorText('Incorrect PIN. Please try again.');
      setPinInput('');
    }
  };

  const hasPinConfigured = Boolean(config.pinHash && config.pinSalt);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="BELIVER Privacy Lock"
      data-testid="app-privacy-lock-gate"
      className="fixed inset-0 z-[120] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-5 text-white no-print"
    >
      <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900/95 p-6 shadow-2xl space-y-5 text-center">
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <img
              src="/beliver-logo.png"
              alt="BELIVER"
              className="w-16 h-16 rounded-2xl object-cover shadow-lg border border-indigo-500/30"
            />
            <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-indigo-600 border-2 border-slate-900 flex items-center justify-center shadow">
              <Lock className="w-3.5 h-3.5 text-white" />
            </span>
          </div>
          <div>
            <h2 className="font-display font-extrabold text-lg tracking-tight">BELIVER Locked</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Your notes, browser tabs, and study vault are protected.
            </p>
          </div>
        </div>

        {biometricAvailable && config.useDeviceBiometric && (
          <button
            type="button"
            disabled={authenticating}
            data-testid="privacy-lock-biometric-btn"
            onClick={() => void triggerDeviceBiometric()}
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
          >
            <Fingerprint className="w-4 h-4" />
            {authenticating ? 'Verifying Device Lock...' : 'Unlock with Fingerprint / Device Lock'}
          </button>
        )}

        {hasPinConfigured && (
          <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-3 text-left">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-indigo-400" />
                Enter BELIVER Privacy PIN
              </span>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoFocus={!biometricAvailable}
                data-testid="privacy-lock-pin-input"
                value={pinInput}
                onChange={(e) => {
                  setErrorText('');
                  setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                }}
                placeholder="4–6 digit PIN"
                className="w-full px-4 py-2.5 rounded-xl !border-slate-700 !bg-slate-950 text-center font-mono text-base tracking-[0.4em] !text-white placeholder:tracking-normal placeholder:text-xs placeholder:!text-slate-400 focus:outline-none focus:!border-indigo-500"
              />
            </label>
            <button
              type="submit"
              data-testid="privacy-lock-unlock-btn"
              disabled={pinInput.length < 4}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              Unlock Workspace
            </button>
          </form>
        )}

        {!biometricAvailable && !hasPinConfigured && (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-400">
              Device biometric lock is active on Android APK builds. Set a 4–6 digit PIN in Settings to also lock Web sessions.
            </p>
            <button
              type="button"
              onClick={onUnlock}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              Continue to BELIVER
            </button>
          </div>
        )}

        {errorText && (
          <div
            role="alert"
            data-testid="privacy-lock-error"
            className="text-[11px] font-semibold text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2"
          >
            {errorText}
          </div>
        )}
      </div>
    </div>
  );
}
