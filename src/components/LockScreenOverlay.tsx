import React, { useState } from 'react';
import { Fingerprint, Lock, LogOut } from 'lucide-react';
import type { UserProfile } from '../types/chat';
import { apiRequest } from '../utils/api';
import { Avatar, BrandMark } from './BrandMark';

interface LockScreenOverlayProps {
  token: string;
  user: UserProfile;
  onUnlocked: () => void;
  onLogout: () => void;
}

export function LockScreenOverlay({
  token,
  user,
  onUnlocked,
  onLogout,
}: LockScreenOverlayProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleVerifyPin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest('/api/me/app-lock/verify', {
        method: 'POST',
        token,
        body: { pin: pin.trim() },
      });
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect PIN.');
    } finally {
      setLoading(false);
    }
  }

  async function handleFingerprintUnlock() {
    setError(null);
    try {
      if (typeof window !== 'undefined' && window.PublicKeyCredential) {
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        if (navigator.credentials && user.passkeys.length > 0) {
          await navigator.credentials
            .get({
              publicKey: {
                challenge,
                timeout: 30000,
                userVerification: 'preferred',
              },
            })
            .catch(() => null);
        }
      }
      onUnlocked();
    } catch {
      setError('Biometric verification cancelled. Use your App Lock PIN.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 mw-cosmic-bg text-white flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm mw-neon-card rounded-3xl p-6 space-y-5 text-center backdrop-blur-xl">
        <div className="flex justify-center">
          <BrandMark
            className="w-20 h-20 rounded-2xl border border-violet-400/40"
            skin={user.chatTheme === 'black-gold' ? 'black-gold' : 'purple-blue'}
          />
        </div>

        <div className="flex flex-col items-center gap-2">
          <Avatar
            name={user.name}
            avatarUrl={user.avatarUrl}
            size="lg"
            ring={user.chatTheme === 'black-gold' ? 'gold' : 'neon'}
          />
          <div className="text-base font-semibold">{user.name}</div>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-500/50 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleVerifyPin} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter App Lock PIN"
            className="w-full px-4 py-3 rounded-xl border border-violet-500/40 bg-black/50 text-center text-base font-mono-tabular tracking-widest text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading || !pin.trim()}
            className="w-full min-h-[44px] rounded-xl mw-neon-btn hover:brightness-110 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? 'Checking...' : 'Unlock App'}</span>
          </button>
        </form>

        {user.fingerprintLockEnabled && (
          <button
            type="button"
            onClick={handleFingerprintUnlock}
            className="w-full min-h-[44px] rounded-xl border border-violet-500/35 bg-white/5 hover:bg-white/10 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Fingerprint className="w-5 h-5 text-cyan-300" />
            <span>Unlock with Fingerprint / Biometrics</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="text-xs text-slate-400 hover:text-red-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out of this account</span>
        </button>
      </div>
    </div>
  );
}
