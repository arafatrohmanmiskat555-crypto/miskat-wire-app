import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Info,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import type { AccountSummary, UserProfile } from '../types/chat';
import { ApiError, apiRequest } from '../utils/api';
import { type AccountEnrollmentProof, getOrCreateDeviceKeyInfo } from '../utils/localVault';
import { formatBDPhoneDisplay, normalizeBDPhone, toAsciiDigits } from '../utils/phone';
import { WALLPAPER_ASSETS } from '../utils/themeSkin';
import { BrandMark } from './BrandMark';

type AuthStep = 'phone' | 'login-otp' | 'set-pin' | 'enter-pin' | 'forgot-pin' | 'add-account';

const ADMIN_PHONE = '+8801618071324';
const PIN_LENGTH = 6;

interface AuthScreenProps {
  addAccountMode?: boolean;
  existingAccounts?: AccountSummary[];
  activeAccountId?: string;
  onCancelAddAccount?: () => void;
  onSelectExistingAccount?: (accountId: string) => void;
  onAuthenticated: (
    token: string,
    user: UserProfile,
    isNew: boolean,
    accounts?: AccountSummary[],
    authMeta?: {
      enrollmentProof?: string;
      accountProofs?: Record<string, AccountEnrollmentProof>;
      pinCredentialToken?: string;
      accountPinTokens?: Record<string, string>;
    },
  ) => void;
}

const COSMIC_LOGIN_BG: React.CSSProperties = {
  backgroundColor: '#05041a',
  backgroundImage: `radial-gradient(68% 46% at 15% 18%, rgba(168, 38, 245, 0.42) 0%, transparent 66%), radial-gradient(65% 48% at 88% 22%, rgba(0, 140, 255, 0.36) 0%, transparent 68%), radial-gradient(60% 42% at 20% 88%, rgba(124, 58, 237, 0.32) 0%, transparent 70%), radial-gradient(60% 42% at 88% 84%, rgba(14, 165, 233, 0.3) 0%, transparent 68%), linear-gradient(rgba(5, 4, 24, 0.72), rgba(5, 4, 24, 0.82)), url(${WALLPAPER_ASSETS['purple-blue']})`,
  backgroundSize: 'cover',
  backgroundPosition: 'center',
};

function PinBoxes({
  digits,
  onChange,
  autoFocusFirst = true,
  disabled = false,
  showDigits = false,
  onComplete,
}: {
  digits: string[];
  onChange: (next: string[]) => void;
  autoFocusFirst?: boolean;
  disabled?: boolean;
  showDigits?: boolean;
  onComplete?: (pin: string) => void;
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [focusedIdx, setFocusedIdx] = useState<number>(0);

  useEffect(() => {
    if (autoFocusFirst) {
      const t = window.setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 60);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [autoFocusFirst]);

  function handleDigitChange(index: number, raw: string) {
    const onlyDigits = toAsciiDigits(raw).replace(/\D/g, '');
    if (!onlyDigits) {
      const next = [...digits];
      next[index] = '';
      onChange(next);
      return;
    }

    const next = [...digits];
    if (onlyDigits.length > 1) {
      const slice = onlyDigits.slice(0, PIN_LENGTH);
      for (let i = 0; i < PIN_LENGTH; i++) {
        next[i] = slice[i] || '';
      }
      onChange(next);
      const focusIdx = Math.min(slice.length, PIN_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      if (slice.length === PIN_LENGTH) {
        onComplete?.(slice);
      }
      return;
    }

    next[index] = onlyDigits[onlyDigits.length - 1];
    onChange(next);
    if (index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    } else if (next.every((d) => d.length === 1)) {
      onComplete?.(next.join(''));
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        onChange(next);
        inputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  return (
    <div className="grid grid-cols-6 gap-2 w-full max-w-[360px] mx-auto">
      {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
        const hasVal = Boolean(digits[idx]);
        const isFocused = focusedIdx === idx;
        return (
          <div
            key={idx}
            onClick={() => inputRefs.current[idx]?.focus()}
            className={`relative h-[54px] rounded-xl border-2 flex items-center justify-center transition-all cursor-text ${
              isFocused
                ? 'border-cyan-400 bg-[#120e31]/90 shadow-[0_0_16px_rgba(56,189,248,0.45)]'
                : hasVal
                  ? 'border-purple-400/90 bg-[#100c2b]/88 shadow-[0_0_12px_rgba(168,85,247,0.35)]'
                  : 'border-purple-400/65 bg-[#0a0820]/80'
            }`}
          >
            {hasVal &&
              (showDigits ? (
                <span
                  aria-hidden="true"
                  className="text-xl font-extrabold font-mono-tabular text-white pointer-events-none"
                >
                  {digits[idx]}
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)] pointer-events-none"
                />
              ))}
            <input
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="tel"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={PIN_LENGTH}
              autoComplete="off"
              disabled={disabled}
              aria-label={`PIN digit ${idx + 1}`}
              value={digits[idx]}
              onFocus={() => setFocusedIdx(idx)}
              onChange={(e) => handleDigitChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-center"
            />
          </div>
        );
      })}
    </div>
  );
}

const EMPTY_PIN = () => ['', '', '', '', '', ''];

export function AuthScreen({
  addAccountMode = false,
  existingAccounts = [],
  activeAccountId,
  onCancelAddAccount,
  onSelectExistingAccount,
  onAuthenticated,
}: AuthScreenProps) {
  const [step, setStep] = useState<AuthStep>(addAccountMode ? 'add-account' : 'phone');
  const [rawPhone, setRawPhone] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [isAddingFlow, setIsAddingFlow] = useState(addAccountMode);
  const [pinDigits, setPinDigits] = useState<string[]>(EMPTY_PIN);
  const [twoStepRequired, setTwoStepRequired] = useState(false);
  const [twoStepPin, setTwoStepPin] = useState('');
  const [lockedUntil, setLockedUntil] = useState<number>(0);
  const [lockSecsLeft, setLockSecsLeft] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Forgot PIN recovery state
  const [resetRequested, setResetRequested] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [resetNewPin, setResetNewPin] = useState('');
  const [resetAdminHint, setResetAdminHint] = useState('01618071324');

  // Admin-controlled Login OTP state (for all non-admin numbers)
  const [loginOtpRequested, setLoginOtpRequested] = useState(false);
  const [loginOtpDigits, setLoginOtpDigits] = useState<string[]>(EMPTY_PIN);
  const [loginOtpCooldown, setLoginOtpCooldown] = useState(0);
  const [loginOtpAdminHint, setLoginOtpAdminHint] = useState('01618071324');

  useEffect(() => {
    if (loginOtpCooldown <= 0) return undefined;
    const t = window.setInterval(() => {
      setLoginOtpCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [loginOtpCooldown]);

  useEffect(() => {
    if (addAccountMode) {
      setStep('add-account');
      setIsAddingFlow(true);
    }
  }, [addAccountMode]);

  useEffect(() => {
    if (!lockedUntil || lockedUntil <= Date.now()) {
      setLockSecsLeft(0);
      return undefined;
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setLockSecsLeft(left);
      if (left <= 0) {
        setLockedUntil(0);
        setError(null);
      }
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  function resetPin() {
    setPinDigits(EMPTY_PIN());
    setTwoStepRequired(false);
    setTwoStepPin('');
    setError(null);
    setNotice(null);
  }

  async function handleCheckPhone(e: React.FormEvent, fromAddAccount: boolean) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      setError('সঠিক মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX অথবা +country code সহ নম্বর)।');
      return;
    }

    if (fromAddAccount && existingAccounts.length >= 2) {
      const alreadyLinked = existingAccounts.some((a) => a.phone === normalized);
      if (!alreadyLinked) {
        setError('একই অ্যাপে সর্বোচ্চ ২টি আলাদা মোবাইল নম্বরের অ্যাকাউন্ট যুক্ত করা যাবে।');
        return;
      }
    }

    setLoading(true);
    try {
      const res = await apiRequest<{
        exists: boolean;
        hasPin: boolean;
        phone: string;
        authMode?: 'admin-pin' | 'otp';
      }>('/api/auth/check-phone', {
        method: 'POST',
        body: { phone: normalized },
      });
      const resolvedPhone = res.phone || normalized;
      setNormalizedPhone(resolvedPhone);
      setIsAddingFlow(fromAddAccount);
      resetPin();
      setLockedUntil(0);
      if (resolvedPhone === ADMIN_PHONE || res.authMode === 'admin-pin') {
        setStep(res.exists ? 'enter-pin' : 'set-pin');
      } else {
        setLoginOtpRequested(false);
        setLoginOtpDigits(EMPTY_PIN());
        setLoginOtpCooldown(0);
        setStep('login-otp');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'নম্বর যাচাই করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestLoginOtp(targetPhone?: string) {
    const phoneToUse = targetPhone || normalizedPhone;
    if (!phoneToUse || loginOtpCooldown > 0) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        adminPhoneHint?: string;
        cooldownRemaining?: number;
      }>('/api/auth/login-otp/request', {
        method: 'POST',
        body: { phone: phoneToUse },
      });
      const hint = res.adminPhoneHint || '01618071324';
      setLoginOtpAdminHint(hint);
      setLoginOtpRequested(true);
      setLoginOtpCooldown(res.cooldownRemaining || 25);
      setNotice(`আপনার OTP রিকোয়েস্ট অ্যাডমিন (${hint}) এর কাছে পাঠানো হয়েছে। অ্যাডমিন থেকে ৬ সংখ্যার OTP নিয়ে নিচে বসান।`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP রিকোয়েস্ট পাঠানো যায়নি।');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyLoginOtp(otpValue?: string) {
    setError(null);
    setNotice(null);
    const otp = toAsciiDigits(otpValue ?? loginOtpDigits.join('')).replace(/\D/g, '');
    if (otp.length !== 6) {
      setError('অ্যাডমিন থেকে পাওয়া ৬ সংখ্যার OTP কোড দিন।');
      return;
    }
    if (twoStepRequired && !twoStepPin.trim()) {
      setError('Two-Step PIN দিন।');
      return;
    }

    setLoading(true);
    try {
      const isMobile =
        typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent);
      const deviceKey = await getOrCreateDeviceKeyInfo();
      const res = await apiRequest<{
        token?: string;
        user?: UserProfile;
        isNew?: boolean;
        accounts?: AccountSummary[];
        twoStepRequired?: boolean;
        enrollmentProof?: string;
        accountProofs?: Record<string, AccountEnrollmentProof>;
      }>('/api/auth/login-otp/verify', {
        method: 'POST',
        body: {
          phone: normalizedPhone,
          otp,
          twoStepPin: twoStepRequired ? twoStepPin.trim() : undefined,
          addAccount: isAddingFlow,
          deviceLabel: isMobile ? 'Mobile Browser / PWA' : 'Desktop Web Browser',
          deviceType: isMobile ? 'mobile' : 'web',
          devicePublicKey: deviceKey?.publicJwk,
          keyThumbprint: deviceKey?.keyThumbprint,
        },
      });
      if (res.twoStepRequired) {
        setTwoStepRequired(true);
        return;
      }
      if (res.token && res.user) {
        onAuthenticated(res.token, res.user, Boolean(res.isNew), res.accounts, {
          enrollmentProof: res.enrollmentProof,
          accountProofs: res.accountProofs,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP যাচাই করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }

  async function submitPin(pinValue?: string) {
    if (lockSecsLeft > 0) return;
    setError(null);
    setNotice(null);
    const pin = toAsciiDigits(pinValue ?? pinDigits.join('')).trim();

    if (step === 'set-pin') {
      if (!/^\d{6}$/.test(pin)) {
        setError('নতুন অ্যাকাউন্টের জন্য অবশ্যই ৬ সংখ্যার PIN দিন।');
        return;
      }
    } else if (!/^\d{4,6}$/.test(pin)) {
      setError('সঠিক ৬ সংখ্যার (বা পুরোনো ৪ সংখ্যার) PIN দিন।');
      return;
    }

    if (twoStepRequired && !twoStepPin.trim()) {
      setError('Two-Step PIN দিন।');
      return;
    }

    setLoading(true);
    try {
      const isMobile =
        typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent);
      const deviceKey = await getOrCreateDeviceKeyInfo();
      const res = await apiRequest<{
        token?: string;
        user?: UserProfile;
        isNew?: boolean;
        accounts?: AccountSummary[];
        twoStepRequired?: boolean;
        enrollmentProof?: string;
        accountProofs?: Record<string, AccountEnrollmentProof>;
        pinCredentialToken?: string;
        accountPinTokens?: Record<string, string>;
      }>('/api/auth/login', {
        method: 'POST',
        body: {
          phone: normalizedPhone,
          accessKey: pin,
          twoStepPin: twoStepRequired ? twoStepPin.trim() : undefined,
          addAccount: isAddingFlow,
          deviceLabel: isMobile ? 'Mobile Browser / PWA' : 'Desktop Web Browser',
          deviceType: isMobile ? 'mobile' : 'web',
          devicePublicKey: deviceKey?.publicJwk,
          keyThumbprint: deviceKey?.keyThumbprint,
        },
      });

      if (res.twoStepRequired) {
        setTwoStepRequired(true);
        return;
      }

      if (res.token && res.user) {
        onAuthenticated(res.token, res.user, Boolean(res.isNew), res.accounts, {
          enrollmentProof: res.enrollmentProof,
          accountProofs: res.accountProofs,
          pinCredentialToken: res.pinCredentialToken,
          accountPinTokens: res.accountPinTokens,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const until = Number(err.data?.lockedUntil || 0);
        if (until > Date.now()) {
          setLockedUntil(until);
        }
      }
      setError(err instanceof Error ? err.message : 'লগইন করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestResetCode() {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; adminPhoneHint?: string }>(
        '/api/auth/forgot-key/request',
        {
          method: 'POST',
          body: { phone: normalizedPhone },
        },
      );
      setResetAdminHint(res.adminPhoneHint || '01618071324');
      setResetRequested(true);
      setNotice(`রিসেট কোড পাঠানো হয়েছে (${res.adminPhoneHint || '01618071324'})। কোডটি দিয়ে নতুন ৬ সংখ্যার PIN সেট করুন।`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'রিসেট অনুরোধ পাঠানো যায়নি।');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const code = toAsciiDigits(resetCode).replace(/\D/g, '');
    const nextPin = toAsciiDigits(resetNewPin).replace(/\D/g, '');
    if (code.length !== 6) {
      setError('৬ সংখ্যার রিকভারি কোড দিন।');
      return;
    }
    if (!/^\d{6}$/.test(nextPin)) {
      setError('নতুন PIN অবশ্যই ৬ সংখ্যার হতে হবে।');
      return;
    }
    setLoading(true);
    try {
      await apiRequest('/api/auth/forgot-key/verify', {
        method: 'POST',
        body: { phone: normalizedPhone, otp: code, newKey: nextPin },
      });
      setLockedUntil(0);
      setResetRequested(false);
      setResetCode('');
      setResetNewPin('');
      setPinDigits(EMPTY_PIN());
      setStep('enter-pin');
      setNotice('PIN সফলভাবে পরিবর্তন হয়েছে! নতুন ৬ সংখ্যার PIN দিয়ে লগইন করুন।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN রিসেট করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }

  const slots = [0, 1].map((idx) => existingAccounts[idx] || null);

  return (
    <div
      className="mw-keep-dark fixed inset-0 h-[100dvh] w-full overflow-y-auto overflow-x-hidden text-white flex flex-col"
      style={COSMIC_LOGIN_BG}
    >
      <div className="flex-1 w-full max-w-[440px] mx-auto px-5 sm:px-6 pt-4 pb-[max(env(safe-area-inset-bottom),20px)] flex flex-col justify-between min-h-full">
        {/* ======================================================= */}
        {/* ENTER YOUR MOBILE NUMBER                                */}
        {/* ======================================================= */}
        {step === 'phone' && (
          <>
            <div className="flex-1 flex flex-col items-center justify-center pt-4 pb-2">
              <div className="rounded-full p-[3px] bg-gradient-to-tr from-[#a826f5] via-[#d946ef] to-[#38bdf8] shadow-[0_0_32px_rgba(168,85,247,0.75)]">
                <div className="rounded-full bg-[#060618] p-[3px]">
                  <BrandMark className="w-[104px] h-[104px] rounded-full" />
                </div>
              </div>

              <h1 className="mt-4 font-display italic font-extrabold text-[2.125rem] leading-tight tracking-wide text-white drop-shadow-[0_2px_16px_rgba(168,85,247,0.55)]">
                MISKAT WIRE
              </h1>
              <p className="mt-1 text-[0.9375rem] font-semibold italic text-[#f43fbb] tracking-wide">
                Play • Compete • Achieve
              </p>

              <form
                onSubmit={(e) => void handleCheckPhone(e, false)}
                className="w-full mt-7 space-y-3"
              >
                <div className="relative flex items-center h-[54px] rounded-2xl border-2 border-purple-400/80 bg-[#08071f]/80 px-4 shadow-[0_0_18px_rgba(168,85,247,0.22)] focus-within:border-cyan-400 focus-within:shadow-[0_0_22px_rgba(56,189,248,0.4)] transition-all">
                  <Smartphone className="w-5 h-5 text-white shrink-0 mr-3" />
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Enter Your Mobile Number"
                    value={rawPhone}
                    onChange={(e) => {
                      setRawPhone(e.target.value);
                      if (error) setError(null);
                    }}
                    className="w-full bg-transparent text-[0.96875rem] text-white placeholder:text-slate-200/80 focus:outline-none"
                  />
                </div>

                <p className="text-center text-[0.8125rem] text-slate-200/90">
                  Use your active number
                </p>

                {error && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/85 border border-rose-400/55 text-xs text-rose-100 text-center">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[52px] mt-1 rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 active:scale-[0.99] text-white text-[1.0625rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-60 transition-all"
                >
                  <span>{loading ? 'Checking...' : 'Next'}</span>
                  {!loading && <ArrowRight className="w-5 h-5" />}
                </button>
              </form>

              <div className="w-full flex items-center gap-3 my-4">
                <div className="h-[1px] flex-1 bg-white/30" />
                <span className="text-[0.875rem] font-semibold text-white/95">or</span>
                <div className="h-[1px] flex-1 bg-white/30" />
              </div>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setRawPhone('');
                  setStep('add-account');
                }}
                className="w-full h-[50px] rounded-2xl border border-cyan-300/45 bg-[#0a0a24]/75 hover:bg-[#141438]/85 text-white text-[1rem] font-semibold flex items-center justify-center gap-2.5 shadow-[0_0_16px_rgba(56,189,248,0.14)] cursor-pointer transition-all"
              >
                <UserPlus className="w-5 h-5 text-white" />
                <span>Add Account</span>
                <Plus className="w-4.5 h-4.5 text-white" />
              </button>
            </div>

            <div className="pt-3 pb-1 flex items-center justify-center gap-2 text-[0.8125rem] text-slate-100/95">
              <ShieldCheck className="w-4.5 h-4.5 text-cyan-400 shrink-0" />
              <span>Login is secure &amp; private</span>
            </div>
          </>
        )}

        {/* ======================================================= */}
        {/* LOGIN OTP (ALL NON-ADMIN NUMBERS — ADMIN GIVES OTP)     */}
        {/* ======================================================= */}
        {step === 'login-otp' && (
          <>
            <div className="flex items-center justify-between pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  resetPin();
                  setLoginOtpRequested(false);
                  setLoginOtpDigits(EMPTY_PIN());
                  setStep(isAddingFlow ? 'add-account' : 'phone');
                }}
                aria-label="Back"
                className="w-10 h-10 -ml-2 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <h2 className="text-[1.25rem] font-bold text-white">OTP Login</h2>
              <div className="w-8" />
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-2">
              <div className="rounded-full p-[3px] bg-gradient-to-tr from-[#a826f5] via-[#d946ef] to-[#38bdf8] shadow-[0_0_28px_rgba(168,85,247,0.7)]">
                <div className="rounded-full bg-[#060618] p-[2.5px]">
                  <BrandMark className="w-[88px] h-[88px] rounded-full" />
                </div>
              </div>

              <h1 className="mt-3 font-display italic font-extrabold text-[1.9rem] leading-tight text-white">
                MISKAT WIRE
              </h1>

              <div className="w-full mt-4 px-4 py-2.5 rounded-2xl border border-cyan-400/45 bg-[#0a0824]/85 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="text-[0.9375rem] font-semibold font-mono-tabular text-white truncate">
                    {formatBDPhoneDisplay(normalizedPhone)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetPin();
                    setLoginOtpRequested(false);
                    setLoginOtpDigits(EMPTY_PIN());
                    setStep(isAddingFlow ? 'add-account' : 'phone');
                  }}
                  className="text-[0.8125rem] font-semibold text-cyan-300 hover:text-cyan-200 underline shrink-0 cursor-pointer"
                >
                  Change
                </button>
              </div>

              <div className="mt-4 text-center space-y-1">
                <p className="text-[1rem] font-semibold text-white">
                  {loginOtpRequested ? '৬ সংখ্যার OTP কোড দিন' : 'OTP রিকোয়েস্ট পাঠান'}
                </p>
                <p className="text-[0.8125rem] text-slate-200/85 leading-relaxed">
                  নিচের বাটনে চাপ দিলে আপনার OTP অ্যাডমিনের ({loginOtpAdminHint}) কাছে যাবে।
                  সেখান থেকে কোডটি নিয়ে লগইন করুন।
                </p>
              </div>

              {notice && (
                <div className="w-full mt-3 px-3.5 py-2.5 rounded-xl bg-emerald-950/85 border border-emerald-400/55 text-xs text-emerald-100 text-center">
                  {notice}
                </div>
              )}

              {error && (
                <div className="w-full mt-3 px-3.5 py-2.5 rounded-xl bg-rose-950/85 border border-rose-400/55 text-xs text-rose-100 text-center">
                  {error}
                </div>
              )}

              {!loginOtpRequested ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleRequestLoginOtp()}
                  className="w-full h-[52px] mt-5 rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 active:scale-[0.99] text-white text-[1.0625rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-60 transition-all"
                >
                  <span>{loading ? 'Sending...' : 'Request OTP'}</span>
                  {!loading && <ArrowRight className="w-5 h-5" />}
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleVerifyLoginOtp();
                  }}
                  className="w-full mt-4 space-y-4"
                >
                  <PinBoxes
                    digits={loginOtpDigits}
                    onChange={setLoginOtpDigits}
                    disabled={loading}
                    showDigits
                  />

                  {twoStepRequired && (
                    <div className="space-y-1.5">
                      <label className="block text-xs text-center text-cyan-200 font-medium">
                        Two-Step PIN
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        value={twoStepPin}
                        onChange={(e) => setTwoStepPin(e.target.value)}
                        placeholder="Enter Two-Step PIN"
                        className="w-full h-[46px] px-4 rounded-xl bg-[#0a0820]/85 border border-cyan-400/60 text-white text-center focus:outline-none"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[52px] rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 active:scale-[0.99] text-white text-[1.0625rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-60 transition-all"
                  >
                    <span>{loading ? 'Verifying...' : 'Verify & Log In'}</span>
                    {!loading && <ArrowRight className="w-5 h-5" />}
                  </button>

                  <button
                    type="button"
                    disabled={loading || loginOtpCooldown > 0}
                    onClick={() => void handleRequestLoginOtp()}
                    className="w-full text-[0.8125rem] font-semibold text-cyan-300 hover:text-cyan-200 disabled:text-slate-400 underline cursor-pointer disabled:no-underline"
                  >
                    {loginOtpCooldown > 0
                      ? `আবার OTP চান (${loginOtpCooldown}s)`
                      : 'Resend OTP Request'}
                  </button>
                </form>
              )}

              <div className="mt-6 flex items-center justify-center gap-2 text-[0.8125rem] text-slate-100/90">
                <ShieldCheck className="w-4.5 h-4.5 text-cyan-400 shrink-0" />
                <span>একবার লগইন করলে আর বারবার OTP লাগবে না</span>
              </div>
            </div>

            <div className="h-4" />
          </>
        )}

        {/* ======================================================= */}
        {/* SET YOUR 6-DIGIT PIN (ADMIN FIRST-TIME SETUP)           */}
        {/* ======================================================= */}
        {step === 'set-pin' && (
          <>
            <div className="flex items-center justify-between pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  resetPin();
                  setStep(isAddingFlow ? 'add-account' : 'phone');
                }}
                aria-label="Back"
                className="w-10 h-10 -ml-2 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <h2 className="text-[1.25rem] font-bold text-white">Set Your PIN</h2>
              <div className="w-8" />
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-2">
              <div className="rounded-full p-[3px] bg-gradient-to-tr from-[#a826f5] via-[#d946ef] to-[#38bdf8] shadow-[0_0_28px_rgba(168,85,247,0.7)]">
                <div className="rounded-full bg-[#060618] p-[2.5px]">
                  <BrandMark className="w-[88px] h-[88px] rounded-full" />
                </div>
              </div>

              <div className="w-full mt-5 px-4 py-2.5 rounded-2xl border border-cyan-400/45 bg-[#0a0824]/85 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="text-[0.9375rem] font-semibold font-mono-tabular text-white truncate">
                    {formatBDPhoneDisplay(normalizedPhone)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetPin();
                    setStep(isAddingFlow ? 'add-account' : 'phone');
                  }}
                  className="text-[0.8125rem] font-semibold text-cyan-300 hover:text-cyan-200 underline shrink-0 cursor-pointer"
                >
                  Change
                </button>
              </div>

              <div className="mt-4 text-center">
                <p className="text-[1.0625rem] font-semibold text-white">
                  Create a 6-digit PIN
                </p>
                <p className="text-[0.875rem] text-slate-200/90 mt-0.5">
                  (to login next time)
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitPin();
                }}
                className="w-full mt-5 space-y-6"
              >
                <PinBoxes
                  digits={pinDigits}
                  onChange={setPinDigits}
                  disabled={loading}
                />

                {error && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/85 border border-rose-400/55 text-xs text-rose-100 text-center">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[52px] rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 active:scale-[0.99] text-white text-[1.0625rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-60 transition-all"
                >
                  <span>{loading ? 'Creating...' : 'Confirm'}</span>
                  {!loading && <ArrowRight className="w-5 h-5" />}
                </button>
              </form>

              <div className="mt-8 flex items-center justify-center gap-2.5 text-[0.8125rem] text-slate-100/95">
                <Lock className="w-5 h-5 text-white shrink-0" />
                <span className="leading-snug text-left">
                  Your 6-digit PIN will be
                  <br />
                  used for future logins
                </span>
              </div>
            </div>

            <div className="h-4" />
          </>
        )}

        {/* ======================================================= */}
        {/* LOG IN (EXISTING NUMBER — 5 WRONG = 1 MIN WAIT)         */}
        {/* ======================================================= */}
        {step === 'enter-pin' && (
          <>
            <div className="flex items-center justify-between pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  resetPin();
                  setStep(isAddingFlow ? 'add-account' : 'phone');
                }}
                aria-label="Back"
                className="w-10 h-10 -ml-2 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <h2 className="text-[1.25rem] font-bold text-white">Log In</h2>
              <div className="w-8" />
            </div>

            <div className="flex-1 flex flex-col items-center justify-center py-2">
              <div className="rounded-full p-[3px] bg-gradient-to-tr from-[#a826f5] via-[#d946ef] to-[#38bdf8] shadow-[0_0_28px_rgba(168,85,247,0.7)]">
                <div className="rounded-full bg-[#060618] p-[2.5px]">
                  <BrandMark className="w-[88px] h-[88px] rounded-full" />
                </div>
              </div>

              <h1 className="mt-3 font-display italic font-extrabold text-[1.95rem] leading-tight text-white">
                MISKAT WIRE
              </h1>
              <p className="mt-0.5 text-[0.875rem] font-semibold italic text-[#f43fbb]">
                Play • Compete • Achieve
              </p>

              <div className="w-full mt-4 px-4 py-2.5 rounded-2xl border border-cyan-400/45 bg-[#0a0824]/85 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span className="text-[0.9375rem] font-semibold font-mono-tabular text-white truncate">
                    {formatBDPhoneDisplay(normalizedPhone)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetPin();
                    setStep(isAddingFlow ? 'add-account' : 'phone');
                  }}
                  className="text-[0.8125rem] font-semibold text-cyan-300 hover:text-cyan-200 underline shrink-0 cursor-pointer"
                >
                  Change
                </button>
              </div>

              <div className="mt-4 text-center">
                <p className="text-[1rem] font-semibold text-white">Enter Your PIN</p>
                <p className="text-[0.875rem] text-slate-200/85">(Existing PIN)</p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitPin();
                }}
                className="w-full mt-4 space-y-4"
              >
                <PinBoxes
                  digits={pinDigits}
                  onChange={setPinDigits}
                  disabled={loading || lockSecsLeft > 0}
                />

                {twoStepRequired && (
                  <div className="space-y-1.5">
                    <label className="block text-xs text-center text-cyan-200 font-medium">
                      Two-Step PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      value={twoStepPin}
                      onChange={(e) => setTwoStepPin(e.target.value)}
                      placeholder="Enter Two-Step PIN"
                      className="w-full h-[46px] px-4 rounded-xl bg-[#0a0820]/85 border border-cyan-400/60 text-white text-center focus:outline-none"
                    />
                  </div>
                )}

                {notice && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/85 border border-emerald-400/55 text-xs text-emerald-100 text-center">
                    {notice}
                  </div>
                )}

                {lockSecsLeft > 0 ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/85 border border-amber-400/60 text-xs text-amber-100 text-center font-medium">
                    পরপর ৫ বার ভুল PIN দেওয়া হয়েছে। আবার চেষ্টা করতে{' '}
                    <span className="font-mono-tabular font-bold text-amber-300">
                      {lockSecsLeft} সেকেন্ড
                    </span>{' '}
                    অপেক্ষা করুন।
                  </div>
                ) : error ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/85 border border-rose-400/55 text-xs text-rose-100 text-center">
                    {error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={loading || lockSecsLeft > 0}
                  className="w-full h-[52px] rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 active:scale-[0.99] text-white text-[1.0625rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-55 transition-all"
                >
                  <span>
                    {lockSecsLeft > 0
                      ? `Wait ${lockSecsLeft}s`
                      : loading
                        ? 'Logging in...'
                        : 'Log In'}
                  </span>
                  {!loading && lockSecsLeft <= 0 && <ArrowRight className="w-5 h-5" />}
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setResetRequested(false);
                  setResetCode('');
                  setResetNewPin('');
                  setStep('forgot-pin');
                }}
                className="mt-4 text-[0.875rem] font-semibold text-cyan-300 hover:text-cyan-200 underline underline-offset-4 cursor-pointer"
              >
                Forgot PIN?
              </button>

              <div className="mt-5 flex items-center justify-center gap-2 text-[0.8125rem] text-slate-100/90">
                <Info className="w-4.5 h-4.5 text-white shrink-0" />
                <span>Use your existing PIN to login</span>
              </div>
            </div>

            <div className="h-4" />
          </>
        )}

        {/* ======================================================= */}
        {/* FORGOT PIN RECOVERY                                     */}
        {/* ======================================================= */}
        {step === 'forgot-pin' && (
          <>
            <div className="flex items-center justify-between pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setStep('enter-pin');
                }}
                aria-label="Back"
                className="w-10 h-10 -ml-2 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <h2 className="text-[1.25rem] font-bold text-white">Forgot PIN</h2>
              <div className="w-8" />
            </div>

            <div className="flex-1 flex flex-col items-center justify-center gap-5 py-2">
              <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#a826f5] to-[#00b4ff] flex items-center justify-center shadow-[0_0_24px_rgba(139,92,246,0.55)]">
                <KeyRound className="w-8 h-8 text-white" />
              </div>

              <div className="text-center space-y-1">
                <p className="text-base font-bold text-white">
                  {formatBDPhoneDisplay(normalizedPhone)}
                </p>
                <p className="text-xs text-slate-200/85 leading-relaxed">
                  PIN ভুলে গেলে নিরাপদভাবে নতুন ৬ সংখ্যার PIN সেট করতে নিচের বাটনে চাপুন।
                  রিসেট কোডটি অ্যাডমিন নম্বরে ({resetAdminHint}) যাবে।
                </p>
              </div>

              {notice && (
                <div className="w-full px-3.5 py-2.5 rounded-xl bg-emerald-950/85 border border-emerald-400/55 text-xs text-emerald-100 text-center">
                  {notice}
                </div>
              )}

              {error && (
                <div className="w-full px-3.5 py-2.5 rounded-xl bg-rose-950/85 border border-rose-400/55 text-xs text-rose-100 text-center">
                  {error}
                </div>
              )}

              {!resetRequested ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleRequestResetCode()}
                  className="w-full h-[52px] rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 text-white text-[1rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-60"
                >
                  <span>{loading ? 'Sending...' : 'Request Reset Code'}</span>
                  {!loading && <ArrowRight className="w-5 h-5" />}
                </button>
              ) : (
                <form onSubmit={(e) => void handleVerifyReset(e)} className="w-full space-y-3.5">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit recovery code"
                    className="w-full h-[50px] px-4 rounded-2xl border-2 border-purple-400/75 bg-[#08071f]/85 text-white text-center font-mono-tabular tracking-widest placeholder:text-slate-400 placeholder:tracking-normal focus:outline-none focus:border-cyan-400"
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetNewPin}
                    onChange={(e) => setResetNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Create new 6-digit PIN"
                    className="w-full h-[50px] px-4 rounded-2xl border-2 border-purple-400/75 bg-[#08071f]/85 text-white text-center font-mono-tabular tracking-widest placeholder:text-slate-400 placeholder:tracking-normal focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-[52px] rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 text-white text-[1rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-60"
                  >
                    <span>{loading ? 'Updating...' : 'Save New PIN'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleRequestResetCode()}
                    className="w-full text-xs text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                  >
                    Resend recovery code
                  </button>
                </form>
              )}
            </div>

            <div className="h-4" />
          </>
        )}

        {/* ======================================================= */}
        {/* ADD ACCOUNT (MAX 2 ACCOUNTS — SIM 1 / SIM 2)            */}
        {/* ======================================================= */}
        {step === 'add-account' && (
          <>
            <div className="flex items-center justify-between pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  if (addAccountMode && onCancelAddAccount) {
                    onCancelAddAccount();
                  } else {
                    setStep('phone');
                    setIsAddingFlow(false);
                  }
                }}
                aria-label="Back"
                className="w-10 h-10 -ml-2 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <h2 className="text-[1.25rem] font-bold text-white">Add Account</h2>
              <div className="w-8" />
            </div>

            <div className="flex-1 flex flex-col justify-center gap-6 py-2">
              <p className="text-center text-[0.9375rem] text-slate-100/95 leading-snug px-2">
                Enter a new mobile number
                <br />
                to add a second account
              </p>

              <form
                onSubmit={(e) => void handleCheckPhone(e, true)}
                className="w-full space-y-4"
              >
                <div className="relative flex items-center h-[52px] rounded-2xl border-2 border-purple-400/75 bg-[#08071f]/80 px-4 focus-within:border-cyan-400 transition-all">
                  <Smartphone className="w-5 h-5 text-white shrink-0 mr-3" />
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Enter Mobile Number"
                    value={rawPhone}
                    onChange={(e) => {
                      setRawPhone(e.target.value);
                      if (error) setError(null);
                    }}
                    className="w-full bg-transparent text-[0.96875rem] text-white placeholder:text-slate-200/80 focus:outline-none"
                  />
                </div>

                {error && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/85 border border-rose-400/55 text-xs text-rose-100 text-center">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[52px] rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] hover:brightness-110 active:scale-[0.99] text-white text-[1.0625rem] font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.55)] cursor-pointer disabled:opacity-60 transition-all"
                >
                  <span>{loading ? 'Checking...' : 'Next'}</span>
                  {!loading && <ArrowRight className="w-5 h-5" />}
                </button>
              </form>

              <div className="rounded-3xl border border-purple-400/55 bg-[#0b0924]/82 px-4 py-5 space-y-4 shadow-[0_0_22px_rgba(124,58,237,0.2)]">
                <div className="text-center">
                  <h3 className="text-[1.0625rem] font-bold text-white">
                    Switch Account
                  </h3>
                  <p className="text-[0.8125rem] text-slate-200/85 mt-0.5">
                    You can use up to 2 accounts
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 max-w-[240px] mx-auto">
                  {slots.map((acc, idx) => {
                    const isFilled = Boolean(acc);
                    const isActive = Boolean(acc && activeAccountId && acc.id === activeAccountId);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (acc && onSelectExistingAccount) {
                            onSelectExistingAccount(acc.id);
                          }
                        }}
                        title={
                          acc ? `${acc.name} (${formatBDPhoneDisplay(acc.phone)})` : `Account ${idx + 1} empty`
                        }
                        className="flex flex-col items-center gap-2 cursor-pointer group"
                      >
                        <div
                          className={`rounded-full p-[2.5px] transition-all ${
                            isActive
                              ? 'bg-gradient-to-tr from-[#a826f5] via-[#d946ef] to-[#38bdf8] shadow-[0_0_20px_rgba(168,85,247,0.65)]'
                              : isFilled
                                ? 'bg-gradient-to-tr from-emerald-400 to-cyan-400 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
                                : 'bg-gradient-to-tr from-cyan-400/55 to-purple-500/55 opacity-75 group-hover:opacity-100'
                          }`}
                        >
                          <div className="rounded-full bg-[#060618] p-[2px]">
                            <BrandMark className="w-14 h-14 rounded-full" />
                          </div>
                        </div>
                        <span className="text-[0.8125rem] font-semibold text-white">
                          Account {idx + 1}
                        </span>
                        {acc && (
                          <span className="text-[0.75rem] text-cyan-200/85 truncate max-w-full -mt-1">
                            {acc.phone.slice(-4)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="h-4" />
          </>
        )}
      </div>
    </div>
  );
}
