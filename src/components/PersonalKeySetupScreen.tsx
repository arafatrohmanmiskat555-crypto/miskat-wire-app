import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import type { UserProfile } from '../types/chat';
import { apiRequest } from '../utils/api';
import { BrandMark } from './BrandMark';

interface PersonalKeySetupScreenProps {
  token: string;
  user: UserProfile;
  onComplete: (updatedUser: UserProfile, pinCredentialToken?: string) => void;
  onSessionExpired?: () => void;
}

export function PersonalKeySetupScreen({
  token,
  user,
  onComplete,
  onSessionExpired,
}: PersonalKeySetupScreenProps) {
  const [newKey, setNewKey] = useState('');
  const [confirmKey, setConfirmKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = newKey.trim();
    if (trimmed.length < 4 || trimmed.length > 32) {
      setError('কমপক্ষে ৪ থেকে ৩২ অক্ষরের মধ্যে আপনার নিজের পিন/কী দিন।');
      return;
    }
    if (trimmed !== confirmKey.trim()) {
      setError('দুইটি পিন/কী মিলছে না। আবার চেক করুন।');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ user: UserProfile; pinCredentialToken?: string }>('/api/me/personal-key', {
        method: 'POST',
        token,
        body: { newKey: trimmed },
      });
      onComplete(res.user, res.pinCredentialToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'পার্সোনাল কী সেভ করা যায়নি।';
      if (/session expired|invalid/i.test(msg) && onSessionExpired) {
        onSessionExpired();
        return;
      }
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto mw-cosmic-bg text-white flex items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-md mw-neon-card rounded-3xl p-6 sm:p-8 backdrop-blur-xl space-y-5">
        <div className="flex flex-col items-center gap-2.5 text-center">
          <BrandMark
            skin={user.chatTheme === 'black-gold' ? 'black-gold' : 'purple-blue'}
            className="w-20 h-20 rounded-2xl border border-violet-400/40 shadow-[0_0_24px_rgba(139,92,246,0.45)]"
          />
          <h1 className="text-lg font-display font-extrabold tracking-wide mw-text-brand">
            MISKAT WIRE CHAT
          </h1>
        </div>

        <div className="p-3.5 rounded-2xl bg-violet-500/10 border border-cyan-400/30 space-y-1 text-center">
          <div className="flex items-center justify-center gap-1.5 text-sm font-bold text-white">
            <ShieldCheck className="w-4 h-4 text-cyan-300" />
            <span>আপনার নিজের পার্সোনাল পিন / কী সেট করুন</span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            এখন নিজের গোপন পিন/কী বানিয়ে নিন। এরপর থেকে লগইন করতে আপনার নিজের এই কী-ই লাগবে—অন্য কেউ আপনার একাউন্টে ঢুকতে পারবে না। Settings থেকে যেকোনো সময় পরিবর্তন করতে পারবেন।
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-950/60 border border-red-500/50 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="setup-personal-key"
              className="block text-xs font-semibold text-cyan-200 mb-1.5"
            >
              নতুন পার্সোনাল পিন / কী (New Personal Key)
            </label>
            <div className="flex items-stretch rounded-xl border border-violet-500/40 bg-black/45 focus-within:border-cyan-400 overflow-hidden">
              <div className="px-3.5 flex items-center text-violet-300 shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <input
                id="setup-personal-key"
                type={showKey ? 'text' : 'password'}
                maxLength={32}
                autoFocus
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="কমপক্ষে ৪ সংখ্যা বা অক্ষর"
                className="w-full pr-2 py-3 bg-transparent text-base font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Hide key' : 'Show key'}
                className="px-3.5 flex items-center text-slate-400 hover:text-cyan-300 cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="confirm-personal-key"
              className="block text-xs font-semibold text-cyan-200 mb-1.5"
            >
              পুনরায় দিন (Confirm Key / PIN)
            </label>
            <input
              id="confirm-personal-key"
              type={showKey ? 'text' : 'password'}
              maxLength={32}
              value={confirmKey}
              onChange={(e) => setConfirmKey(e.target.value)}
              placeholder="একই পিন/কী আবার লিখুন"
              className="w-full px-3.5 py-3 rounded-xl border border-violet-500/40 bg-black/45 text-base font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl mw-neon-btn hover:brightness-110 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{saving ? 'Saving...' : 'Save Personal Key & Continue'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
