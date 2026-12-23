import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  KeyRound,
  MessageSquare,
  Mic,
  Palette,
  Pause,
  Phone,
  Play,
  Send,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { AppSkinMode } from '../utils/themeSkin';
import { BrandMark } from './BrandMark';

interface AiTutorialVideoModalProps {
  token: string;
  skin?: AppSkinMode;
  onClose: () => void;
}

interface VideoChapter {
  id: string;
  durationSec: number;
  titleBn: string;
  titleEn: string;
  subtitle: string;
  narration: string;
  highlights: string[];
  badge: string;
}

const VIDEO_CHAPTERS: VideoChapter[] = [
  {
    id: 'security',
    durationSec: 8,
    titleBn: '১. নিজের গোপন পিন ও পাসওয়ার্ড রিসেট',
    titleEn: 'Personal Key & Admin Recovery',
    subtitle:
      'প্রথমবার ঢুকে নিজের গোপন পিন/কী বানিয়ে নিন—অন্য কেউ আপনার একাউন্টে ঢুকতে পারবে না। Settings > Privacy & Security থেকে যেকোনো সময় পিন বদলানো যাবে। ভুলে গেলে লগইন স্ক্রিনে Forgot Key চাপলে অ্যাডমিন (01618071324) থেকে ৬ সংখ্যার OTP কোড পেয়ে রিসেট করতে পারবেন।',
    narration:
      'Welcome to Mishkat Wire Chat. First, set your own personal key or PIN so only you can access your account. You can change it anytime in Settings. If you ever forget your key, tap Forgot Key on the login screen to receive a 6-digit OTP from the admin.',
    highlights: ['Personal PIN / Key Set', 'Change Anytime in Settings', 'Forgot Key → Admin OTP (01618071324)'],
    badge: 'Step 01 · Security',
  },
  {
    id: 'chats',
    durationSec: 8,
    titleBn: '২. মেসেজ, ভয়েস নোট ও ফাইল শেয়ার',
    titleEn: 'Chats, Voice Notes & Media',
    subtitle:
      'নিচের Chats ট্যাবে গিয়ে + আইকনে চাপ দিয়ে যেকোনো নম্বর বা বন্ধুর সাথে চ্যাট শুরু করুন। মেসেজ টাইপ করে Send বাটনে চাপ দিন, অথবা ডান পাশের Mic বাটন ধরে রেখে ভয়েস নোট পাঠান। ছবি, ভিডিও ও ডকুমেন্ট সহজেই পাঠাতে পারবেন।',
    narration:
      'In the Chats tab, tap New Chat to message any contact. Type your message and hit Send, or hold the Microphone button to record crystal-clear voice notes, plus share photos, videos, and documents instantly.',
    highlights: ['+ New Chat by Number', 'Hold Mic for Voice Note', 'HD Photos, Videos & Docs'],
    badge: 'Step 02 · Messaging',
  },
  {
    id: 'calls',
    durationSec: 7,
    titleBn: '৩. অডিও ও ভিডিও কলিং',
    titleEn: 'HD Audio & Video Calls',
    subtitle:
      'যেকোনো চ্যাটের উপরের ফোন বা ভিডিও ক্যামেরা আইকনে চাপ দিয়ে সরাসরি কল করুন। Calls ট্যাব থেকে সব মিসড কল, কল লগ ও শেয়ারযোগ্য কল লিংক তৈরি করা যায়।',
    narration:
      'Inside any conversation, tap the phone or camera icon at the top to start an audio or video call. Open the Calls tab anytime to view your call history or create shareable call links.',
    highlights: ['1-tap Audio & Video Call', 'Group Voice & Video Calls', 'Call History & Call Links'],
    badge: 'Step 03 · Calling',
  },
  {
    id: 'status',
    durationSec: 8,
    titleBn: '৪. ২৪ ঘণ্টার স্ট্যাটাস, গ্রুপ ও কমিউনিটি',
    titleEn: '24h Status, Groups & Communities',
    subtitle:
      'Status ট্যাবে গিয়ে + Add Status চাপুন—নিজের ছবি, সুন্দর ব্যাকগ্রাউন্ড, টেক্সট, ইমোজি ও গান দিয়ে ২৪ ঘণ্টার স্ট্যাটাস দিন। Communities ট্যাবে গ্রুপ ও চ্যানেল তৈরি করে সবার সাথে যুক্ত থাকুন।',
    narration:
      'Open the Status tab and tap Add Status to post 24-hour text, photo, sticker, or music stories. Visit Communities to organize groups, broadcast lists, and channels.',
    highlights: ['Text, Photo & Music Status', 'Groups & Communities', 'Channels & Broadcasts'],
    badge: 'Step 04 · Social',
  },
  {
    id: 'privacy',
    durationSec: 8,
    titleBn: '৫. অ্যাপ বন্ধ থাকলেও নোটিফিকেশন ও প্রাইভেসি',
    titleEn: 'Closed-App Alerts & Last Seen Privacy',
    subtitle:
      'Settings > Notifications থেকে Background Push চালু রাখুন—অ্যাপ বন্ধ থাকলেও ফোনে মেসেজ ও কলের সাউন্ড নোটিফিকেশন আসবে। Privacy থেকে Last Seen, Profile Photo ও Status কে দেখবে (Everyone / Contacts / Nobody / Selected) তা স্থায়ীভাবে সেট করুন।',
    narration:
      'Turn on Background Push in Settings Notifications so messages and calls ring even when the app is closed. In Privacy, control exactly who sees your Last Seen exit time, Profile Photo, and Status.',
    highlights: ['Closed-App Push Alerts', 'Real Last Seen Control', 'Audience Privacy Locks'],
    badge: 'Step 05 · Alerts & Privacy',
  },
  {
    id: 'themes',
    durationSec: 7,
    titleBn: '৬. থিম, অটো-ব্যাকআপ ও মাল্টি-সিম',
    titleEn: 'Themes, Daily Backup & Multi-SIM',
    subtitle:
      'Settings থেকে আপনার পছন্দের Purple + Blue Premium বা Black + Gold Luxury থিম বেছে নিন। Daily Auto-Backup আপনার সব চ্যাট সুরক্ষিত রাখে এবং Multi-SIM দিয়ে একসাথে একাধিক নম্বর ব্যবহার করা যায়। যেকোনো সময় Settings থেকে এই AI ভিডিওটি আবার দেখতে পারবেন।',
    narration:
      'Switch between Purple Blue Premium and Black Gold Luxury themes in Settings. Daily Auto-Backup protects your chats across devices, Multi-SIM lets you switch numbers effortlessly, and you can replay this AI guide anytime from Settings.',
    highlights: ['Purple+Blue & Black+Gold Skins', 'Daily Auto-Backup', 'Replay Anytime in Settings'],
    badge: 'Step 06 · Customize',
  },
];

export function AiTutorialVideoModal({
  token,
  skin = 'purple-blue',
  onClose,
}: AiTutorialVideoModalProps) {
  const [chapterIdx, setChapterIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [elapsedInScene, setElapsedInScene] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [question, setQuestion] = useState('');
  const [askingAi, setAskingAi] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const lastSpokenIdxRef = useRef<number>(-1);

  const chapter = VIDEO_CHAPTERS[chapterIdx] || VIDEO_CHAPTERS[0];
  const isGold = skin === 'black-gold';

  const totalDuration = useMemo(
    () => VIDEO_CHAPTERS.reduce((sum, c) => sum + c.durationSec, 0),
    [],
  );

  const overallElapsed = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < chapterIdx; i += 1) {
      sum += VIDEO_CHAPTERS[i].durationSec;
    }
    return sum + Math.min(elapsedInScene, chapter.durationSec);
  }, [chapterIdx, elapsedInScene, chapter.durationSec]);

  // Playback ticker (smooth 100ms frame progression)
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setElapsedInScene((prev) => {
        const next = prev + 0.1;
        if (next >= chapter.durationSec) {
          if (chapterIdx < VIDEO_CHAPTERS.length - 1) {
            setChapterIdx((c) => c + 1);
            return 0;
          }
          setPlaying(false);
          return chapter.durationSec;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing, chapterIdx, chapter.durationSec]);

  // Optional AI Voiceover narration via Web Speech API
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!voiceEnabled || !playing) {
      window.speechSynthesis.cancel();
      lastSpokenIdxRef.current = -1;
      return;
    }
    if (lastSpokenIdxRef.current !== chapterIdx) {
      lastSpokenIdxRef.current = chapterIdx;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(chapter.narration);
      utter.rate = 1.02;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
    }
  }, [voiceEnabled, playing, chapterIdx, chapter.narration]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function jumpToChapter(idx: number) {
    const safe = Math.max(0, Math.min(VIDEO_CHAPTERS.length - 1, idx));
    lastSpokenIdxRef.current = -1;
    setChapterIdx(safe);
    setElapsedInScene(0);
    setPlaying(true);
  }

  async function handleAskGuide(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || askingAi) return;
    setAskingAi(true);
    try {
      const res = await apiRequest<{ answer: string; chapterIndex: number }>('/api/ai/guide', {
        method: 'POST',
        token,
        body: { question: q },
      });
      setAiAnswer(res.answer);
      if (typeof res.chapterIndex === 'number') {
        jumpToChapter(res.chapterIndex);
      }
      setQuestion('');
    } catch {
      setAiAnswer(
        'ভিডিওর উপরের অধ্যায়গুলোতে ট্যাপ করে প্রতিটি ফিচারের ব্যবহার দেখতে পারবেন।',
      );
    } finally {
      setAskingAi(false);
    }
  }

  const sceneProgressPct = Math.min(100, (elapsedInScene / chapter.durationSec) * 100);
  const totalProgressPct = Math.min(100, (overallElapsed / totalDuration) * 100);

  return (
    <div className="fixed inset-0 z-[75] bg-black/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5">
      <div className="w-full max-w-2xl mw-neon-card rounded-3xl overflow-hidden text-white shadow-2xl flex flex-col max-h-[94dvh]">
        {/* Top Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#080B1C]/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark skin={skin} className="w-9 h-9 rounded-xl shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Sparkles className={`w-3.5 h-3.5 ${isGold ? 'text-amber-300' : 'text-cyan-300'} shrink-0`} />
                <span className="font-display text-sm font-extrabold mw-text-brand truncate">
                  MISKAT WIRE CHAT · AI Video Guide
                </span>
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                অ্যাপের কোথায় কী আছে ও কীভাবে ব্যবহার করবেন
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              aria-label={voiceEnabled ? 'Mute AI voice' : 'Enable AI voice'}
              title={voiceEnabled ? 'Mute AI Voice' : 'Play AI Voiceover'}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                voiceEnabled
                  ? 'mw-neon-btn border-transparent text-white'
                  : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Voice'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close guide"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Video Stage & Controls */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Animated AI Video Viewport */}
          <div className="relative rounded-2xl overflow-hidden border border-violet-500/35 bg-[#050816] aspect-[16/10] sm:aspect-[16/9] flex flex-col justify-between p-4 sm:p-6">
            {/* Animated cosmic stage backdrop */}
            <div
              className={`absolute inset-0 pointer-events-none opacity-80 ${
                isGold
                  ? 'bg-[radial-gradient(circle_at_25%_20%,rgba(245,158,11,0.22),transparent_50%),radial-gradient(circle_at_80%_75%,rgba(234,179,8,0.16),transparent_52%)]'
                  : 'bg-[radial-gradient(circle_at_25%_20%,rgba(168,85,247,0.28),transparent_50%),radial-gradient(circle_at_80%_75%,rgba(6,182,212,0.22),transparent_52%)]'
              }`}
            />

            {/* Top Scene Progress Badge */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wide text-cyan-300 uppercase">
                {chapter.badge}
              </span>
              <span className="text-[11px] font-mono-tabular text-slate-300">
                {chapterIdx + 1} / {VIDEO_CHAPTERS.length}
              </span>
            </div>

            {/* Interactive Animated Scene Preview */}
            <div className="relative z-10 flex-1 flex flex-col sm:flex-row items-center justify-center gap-4 py-2">
              {/* Animated Mini Phone Visual per Chapter */}
              <div className="w-44 sm:w-48 rounded-2xl border border-violet-400/45 bg-[#090D24]/95 p-3 shadow-[0_0_24px_rgba(139,92,246,0.35)] shrink-0">
                {chapterIdx === 0 && (
                  <div className="space-y-2 text-center">
                    <div className="w-10 h-10 rounded-xl mx-auto overflow-hidden border border-cyan-400/40">
                      <BrandMark skin={skin} className="w-full h-full" />
                    </div>
                    <div className="text-[11px] font-bold text-white">Personal Key / PIN</div>
                    <div className="px-2 py-1.5 rounded-lg bg-black/50 border border-cyan-400/40 font-mono-tabular text-xs text-cyan-200 tracking-widest animate-pulse">
                      • • • • • •
                    </div>
                    <div className="flex items-center justify-center gap-1 text-[10px] text-amber-300">
                      <KeyRound className="w-3 h-3" />
                      <span>Forgot? Admin OTP</span>
                    </div>
                  </div>
                )}

                {chapterIdx === 1 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-fuchsia-500 to-cyan-400 flex items-center justify-center">
                        <MessageSquare className="w-3.5 h-3.5 text-white" />
                      </div>
                      <span className="text-[11px] font-bold text-white">Chats & Voice</span>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-xl bg-violet-600/35 border border-violet-400/40 text-[10px] text-white self-end">
                      Assalamu Alaikum ✨
                    </div>
                    <div className="px-2.5 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-[10px] text-cyan-200 flex items-center gap-1.5 animate-pulse">
                      <Mic className="w-3 h-3 text-cyan-300" />
                      <span>Voice 0:12 ılılılı</span>
                    </div>
                  </div>
                )}

                {chapterIdx === 2 && (
                  <div className="space-y-2 text-center">
                    <div className="w-11 h-11 rounded-full mx-auto bg-gradient-to-tr from-emerald-500 to-cyan-400 flex items-center justify-center animate-bounce shadow-lg">
                      <Phone className="w-5 h-5 text-white" />
                    </div>
                    <div className="text-[11px] font-bold text-white">HD Audio & Video Call</div>
                    <div className="text-[10px] text-emerald-300 font-mono-tabular">
                      Connected · 02:14
                    </div>
                  </div>
                )}

                {chapterIdx === 3 && (
                  <div className="space-y-2 text-center">
                    <div className="w-10 h-10 rounded-full mx-auto bg-gradient-to-tr from-fuchsia-500 to-violet-500 flex items-center justify-center ring-2 ring-cyan-300">
                      <CircleDot className="w-5 h-5 text-white" />
                    </div>
                    <div className="text-[11px] font-bold text-white">24h Status Studio</div>
                    <div className="flex items-center justify-center gap-2 text-[10px] text-cyan-200">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Photo · Text · Music</span>
                    </div>
                  </div>
                )}

                {chapterIdx === 4 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-white">
                      <Bell className="w-4 h-4 text-cyan-300 animate-bounce" />
                      <span>Outside-App Push</span>
                    </div>
                    <div className="p-2 rounded-xl bg-black/55 border border-cyan-400/35 text-[10px] text-slate-200">
                      New message arrives even when app is closed.
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-violet-200">
                      <Shield className="w-3 h-3 text-violet-300" />
                      <span>Last Seen · Profile Privacy</span>
                    </div>
                  </div>
                )}

                {chapterIdx === 5 && (
                  <div className="space-y-2 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <Palette className="w-5 h-5 text-fuchsia-300" />
                      <span className="text-[11px] font-bold text-white">Skins & Backup</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[9px] font-semibold">
                      <div className="py-1.5 rounded-lg bg-gradient-to-r from-fuchsia-600 to-cyan-500 text-white">
                        Purple+Blue
                      </div>
                      <div className="py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-yellow-500 text-black">
                        Black+Gold
                      </div>
                    </div>
                    <div className="text-[10px] text-emerald-300">Daily Backup · Multi-SIM</div>
                  </div>
                )}
              </div>

              {/* Chapter Headline + Key Takeaways */}
              <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
                <h2 className="text-base sm:text-lg font-display font-bold text-white leading-snug">
                  {chapter.titleBn}
                </h2>
                <div className="text-xs text-cyan-200/90 font-medium">{chapter.titleEn}</div>
                <div className="space-y-1 pt-0.5">
                  {chapter.highlights.map((h) => (
                    <div
                      key={h}
                      className="text-xs text-slate-200 flex items-center justify-center sm:justify-start gap-1.5"
                    >
                      <span className="text-cyan-400">▸</span>
                      <span>{h}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Scene Subtitle & Progress Line */}
            <div className="relative z-10 space-y-2">
              <div className="p-2.5 sm:p-3 rounded-xl bg-black/75 border border-white/10 text-xs sm:text-[13px] text-slate-100 leading-relaxed">
                {chapter.subtitle}
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full mw-neon-btn transition-all duration-100"
                  style={{ width: `${sceneProgressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Video Transport Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => jumpToChapter(chapterIdx - 1)}
                disabled={chapterIdx === 0}
                aria-label="Previous chapter"
                className="min-h-[40px] px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40 cursor-pointer flex items-center gap-1 text-xs font-semibold"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!playing && chapterIdx === VIDEO_CHAPTERS.length - 1 && elapsedInScene >= chapter.durationSec) {
                    jumpToChapter(0);
                  } else {
                    setPlaying((p) => !p);
                  }
                }}
                className="min-h-[40px] px-4 rounded-xl mw-neon-btn text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{playing ? 'Pause' : 'Play Video'}</span>
              </button>
              <button
                type="button"
                onClick={() => jumpToChapter(chapterIdx + 1)}
                disabled={chapterIdx === VIDEO_CHAPTERS.length - 1}
                aria-label="Next chapter"
                className="min-h-[40px] px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40 cursor-pointer flex items-center gap-1 text-xs font-semibold"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs font-mono-tabular text-slate-400">
              {Math.floor(overallElapsed)}s / {totalDuration}s ({Math.round(totalProgressPct)}%)
            </div>
          </div>

          {/* Chapter Jump Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {VIDEO_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => jumpToChapter(idx)}
                className={`px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                  idx === chapterIdx
                    ? 'mw-neon-btn border-transparent text-white font-bold'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div className="truncate">{ch.titleBn}</div>
              </button>
            ))}
          </div>

          {/* Ask AI Guide Mini Prompt */}
          <form onSubmit={handleAskGuide} className="space-y-2 pt-1 border-t border-white/10">
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={240}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="অ্যাপ ব্যবহার নিয়ে কোনো প্রশ্ন থাকলে লিখুন..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-violet-500/35 bg-black/45 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={askingAi || !question.trim()}
                className="min-h-[40px] px-4 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{askingAi ? '...' : 'Ask AI'}</span>
              </button>
            </div>
            {aiAnswer && (
              <div className="p-3 rounded-xl bg-violet-500/15 border border-cyan-400/35 text-xs text-slate-100 leading-relaxed">
                {aiAnswer}
              </div>
            )}
          </form>
        </div>

        {/* Bottom Action */}
        <div className="px-4 sm:px-5 py-3 border-t border-white/10 bg-[#080B1C]/90 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-6 py-2 rounded-xl mw-neon-btn text-white text-sm font-bold cursor-pointer"
          >
            বুঝেছি · Continue to App
          </button>
        </div>
      </div>
    </div>
  );
}
