import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Code2,
  Copy,
  Image as ImageIcon,
  Languages,
  PenTool,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';

type AiMode = 'general' | 'study' | 'code' | 'translate' | 'write';

interface AiTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  mode?: AiMode;
  imagePreview?: string;
  createdAt: number;
}

const STORAGE_KEY = 'mw_miskat_ai_turns_v2';

const MODE_OPTIONS: Array<{
  id: AiMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}> = [
  { id: 'general', label: 'All', icon: Sparkles, hint: 'Ask Miskat AI anything...' },
  { id: 'study', label: 'Study', icon: BookOpen, hint: 'Explain a topic or homework photo...' },
  { id: 'code', label: 'Coding', icon: Code2, hint: 'Write, explain, or debug code...' },
  { id: 'translate', label: 'Translate', icon: Languages, hint: 'Translate BN / EN / Banglish / AR...' },
  { id: 'write', label: 'Writing', icon: PenTool, hint: 'Write messages, essays, emails...' },
];

const STARTERS: Array<{ mode: AiMode; title: string; prompt: string }> = [
  {
    mode: 'study',
    title: 'পড়াশোনা ও সহজ ব্যাখ্যা',
    prompt: 'নিউটনের গতির তিনটি সূত্র সহজ উদাহরণসহ বাংলায় বুঝিয়ে দাও।',
  },
  {
    mode: 'translate',
    title: 'বাংলা ↔ English অনুবাদ',
    prompt: 'Translate to natural English: "আমি কাল সকালে অফিসে এসে তোমার সাথে কথা বলবো।"',
  },
  {
    mode: 'code',
    title: 'কোডিং ও প্রোগ্রামিং',
    prompt: 'JavaScript-এ একটি পরিষ্কার function লিখে দাও যা email valid কি না চেক করে।',
  },
  {
    mode: 'write',
    title: 'মেসেজ বা লেখা তৈরি',
    prompt: 'বসকে ১ দিনের ছুটির জন্য ভদ্র ও সংক্ষিপ্ত একটি বাংলা মেসেজ লিখে দাও।',
  },
];

function MetaAiRing({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const dims = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-16 h-16' : 'w-10 h-10';
  const stroke = size === 'lg' ? 'p-[4px]' : 'p-[2.5px]';
  return (
    <div
      className={`${dims} ${stroke} rounded-full shrink-0 bg-[conic-gradient(from_140deg,#0064e0,#00c6ff,#c084fc,#ec4899,#0064e0)] shadow-[0_0_18px_rgba(56,189,248,0.45)]`}
    >
      <div className="w-full h-full rounded-full bg-[#090d1f] flex items-center justify-center">
        <span
          className={`${
            size === 'lg' ? 'w-7 h-7' : size === 'sm' ? 'w-2.5 h-2.5' : 'w-4 h-4'
          } rounded-full bg-gradient-to-tr from-[#38bdf8] via-[#a855f7] to-[#ec4899] opacity-85`}
        />
      </div>
    </div>
  );
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-black/45 text-cyan-200 font-mono text-[0.84em]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function FormattedAiMessage({ text }: { text: string }) {
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);
  const segments = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[0.92rem] leading-relaxed break-words">
      {segments.map((seg, idx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3);
          const firstBreak = inner.indexOf('\n');
          const lang = firstBreak > 0 ? inner.slice(0, firstBreak).trim() : 'code';
          const codeBody = firstBreak > 0 ? inner.slice(firstBreak + 1) : inner;
          return (
            <div
              key={idx}
              className="rounded-xl overflow-hidden border border-white/15 bg-[#060914] my-2"
            >
              <div className="px-3 py-1.5 bg-white/[0.06] flex items-center justify-between text-[0.72rem] text-slate-300">
                <span className="font-mono uppercase tracking-wide">{lang || 'code'}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(codeBody).catch(() => {});
                    setCopiedCodeIdx(idx);
                    window.setTimeout(() => setCopiedCodeIdx(null), 1600);
                  }}
                  className="flex items-center gap-1 hover:text-cyan-300 cursor-pointer"
                >
                  {copiedCodeIdx === idx ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3 overflow-x-auto text-[0.8rem] font-mono text-cyan-100 leading-relaxed">
                <code>{codeBody}</code>
              </pre>
            </div>
          );
        }

        const lines = seg.split('\n');
        return (
          <div key={idx} className="space-y-1.5">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1" />;
              if (/^#{1,3}\s+/.test(trimmed)) {
                return (
                  <h3 key={lIdx} className="font-bold text-white text-[0.98rem] pt-1">
                    {renderInlineFormatting(trimmed.replace(/^#{1,3}\s+/, ''))}
                  </h3>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
                    <span className="flex-1">
                      {renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ''))}
                    </span>
                  </div>
                );
              }
              const numMatch = trimmed.match(/^(\d+[.)])\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1">
                    <span className="font-semibold text-cyan-300 shrink-0">{numMatch[1]}</span>
                    <span className="flex-1">{renderInlineFormatting(numMatch[2])}</span>
                  </div>
                );
              }
              return <p key={lIdx}>{renderInlineFormatting(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

async function compressImageForAi(
  file: File,
): Promise<{ mimeType: string; data: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxSide = 1280;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          const ratio = Math.min(maxSide / w, maxSide / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing failed.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = compressedUrl.split(',')[1] || '';
        resolve({
          mimeType: 'image/jpeg',
          data: base64,
          previewUrl: compressedUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function AiAssistantPane({
  token,
  onBack,
}: {
  token: string;
  onBack?: () => void;
}) {
  const [turns, setTurns] = useState<AiTurn[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as AiTurn[];
      return Array.isArray(parsed) ? parsed.slice(-40) : [];
    } catch {
      return [];
    }
  });
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<AiMode>('general');
  const [pendingImage, setPendingImage] = useState<{
    mimeType: string;
    data: string;
    previewUrl: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      // Avoid storing huge image previews in localStorage
      const lightTurns = turns.slice(-30).map((t) => ({
        id: t.id,
        role: t.role,
        text: t.text,
        mode: t.mode,
        createdAt: t.createdAt,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lightTurns));
    } catch {
      // Ignore storage quota errors
    }
  }, [turns]);

  async function sendPrompt(
    textToSend: string,
    overrideMode?: AiMode,
    overrideImage?: { mimeType: string; data: string; previewUrl: string } | null,
    baseHistory?: AiTurn[],
  ) {
    const clean = textToSend.trim();
    const imgToSend = overrideImage !== undefined ? overrideImage : pendingImage;
    const activeMode = overrideMode || mode;
    if ((!clean && !imgToSend) || loading) return;

    setError(null);
    const historySource = baseHistory ?? turns;

    const userTurn: AiTurn = {
      id: crypto.randomUUID(),
      role: 'user',
      text: clean || 'এই ছবিটি বিশ্লেষণ করে বুঝিয়ে বলো।',
      mode: activeMode,
      imagePreview: imgToSend?.previewUrl,
      createdAt: Date.now(),
    };

    const nextTurns = [...historySource, userTurn];
    setTurns(nextTurns);
    setPrompt('');
    setPendingImage(null);
    setLoading(true);
    textareaRef.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'auto' }));

    try {
      const res = await apiRequest<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        token,
        body: {
          prompt: userTurn.text,
          mode: activeMode,
          history: historySource.slice(-12).map((t) => ({ role: t.role, text: t.text })),
          image: imgToSend
            ? { mimeType: imgToSend.mimeType, data: imgToSend.data }
            : undefined,
        },
      });
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'model',
          text: res.reply,
          mode: activeMode,
          createdAt: Date.now(),
        },
      ]);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'auto' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Miskat AI could not respond.');
    } finally {
      setLoading(false);
    }
  }

  async function handleImagePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('দয়া করে একটি ছবি (JPG/PNG/WebP) নির্বাচন করুন।');
      return;
    }
    try {
      const compressed = await compressImageForAi(file);
      setPendingImage(compressed);
      setError(null);
      textareaRef.current?.focus({ preventScroll: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ছবি লোড করা যায়নি।');
    }
  }

  function handleRegenerate() {
    if (loading || turns.length < 2) return;
    const lastUserIdx = [...turns].reverse().findIndex((t) => t.role === 'user');
    if (lastUserIdx < 0) return;
    const idx = turns.length - 1 - lastUserIdx;
    const lastUser = turns[idx];
    const prior = turns.slice(0, idx);
    void sendPrompt(lastUser.text, lastUser.mode || mode, null, prior);
  }

  const activeHint = MODE_OPTIONS.find((m) => m.id === mode)?.hint || 'Ask Miskat AI anything...';

  return (
    <div className="h-full flex flex-col bg-[#080c19] text-slate-100 pb-20 lg:pb-0">
      {/* Header */}
      <header className="h-16 px-3 sm:px-5 bg-[#0d1226] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chats"
              className="lg:hidden w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <MetaAiRing size="md" />
          <div className="min-w-0">
            <h1 className="text-[1.02rem] font-bold text-white flex items-center gap-1.5 truncate">
              <span>Miskat AI</span>
              <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
            </h1>
            <p className="text-[0.74rem] text-cyan-200/80 truncate">
              Study · Coding · Writing · Translate · Image Analysis
            </p>
          </div>
        </div>

        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setTurns([]);
              setError(null);
              try {
                localStorage.removeItem(STORAGE_KEY);
              } catch {
                // Ignore
              }
            }}
            className="px-3 py-1.5 rounded-full border border-white/15 bg-white/5 text-xs font-semibold text-slate-200 hover:bg-white/10 flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        )}
      </header>

      {/* Mode Selector Bar */}
      <div className="px-3 sm:px-5 py-2 bg-[#0a0f20] border-b border-white/[0.06] flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition border ${
                active
                  ? 'bg-gradient-to-r from-[#0064e0] via-[#7c3aed] to-[#db2777] border-transparent text-white shadow'
                  : 'bg-white/[0.05] border-white/10 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Chat Messages Viewport */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-4">
        {turns.length === 0 ? (
          <div className="max-w-xl mx-auto py-6 sm:py-10 space-y-6 text-center">
            <div className="flex justify-center">
              <MetaAiRing size="lg" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-white">
                কীভাবে সাহায্য করতে পারি?
              </h2>
              <p className="text-sm text-slate-300">
                বাংলা, বাংলিশ বা ইংরেজিতে যেকোনো প্রশ্ন করুন, কোড লিখুন, অনুবাদ করুন বা ছবি আপলোড করে বিশ্লেষণ করুন।
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {STARTERS.map((s) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => {
                    setMode(s.mode);
                    void sendPrompt(s.prompt, s.mode);
                  }}
                  className="p-3.5 rounded-2xl bg-[#131930] border border-white/10 hover:border-cyan-400/50 hover:bg-[#18203d] transition text-left cursor-pointer space-y-1"
                >
                  <div className="text-xs font-bold text-cyan-300">{s.title}</div>
                  <div className="text-xs text-slate-300 line-clamp-2">{s.prompt}</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-4">
            {turns.map((turn, idx) => {
              const isUser = turn.role === 'user';
              const isLastModel = !isUser && idx === turns.length - 1;
              return (
                <div
                  key={turn.id}
                  className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && <MetaAiRing size="sm" />}
                  <div className={`max-w-[86%] ${isUser ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
                    <div
                      className={`rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-gradient-to-br from-[#2563eb] via-[#6366f1] to-[#7c3aed] text-white rounded-br-sm text-[0.94rem] leading-relaxed whitespace-pre-wrap'
                          : 'bg-[#141a32] border border-white/10 text-slate-100 rounded-bl-sm'
                      }`}
                    >
                      {turn.imagePreview && (
                        <img
                          src={turn.imagePreview}
                          alt="Uploaded"
                          className="max-h-56 rounded-xl mb-2 object-cover border border-white/15"
                        />
                      )}
                      {isUser ? turn.text : <FormattedAiMessage text={turn.text} />}
                    </div>

                    {!isUser && (
                      <div className="flex items-center gap-2 px-1">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(turn.text).catch(() => {});
                            setCopiedTurnId(turn.id);
                            window.setTimeout(() => setCopiedTurnId(null), 1500);
                          }}
                          className="text-[0.72rem] text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                        >
                          {copiedTurnId === turn.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-300">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        {isLastModel && !loading && (
                          <button
                            type="button"
                            onClick={handleRegenerate}
                            className="text-[0.72rem] text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2.5">
                <MetaAiRing size="sm" />
                <div className="px-4 py-3 rounded-2xl bg-[#141a32] border border-white/10 text-xs text-cyan-200 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                  <span>Miskat AI চিন্তা করছে...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}

        {error && (
          <div className="max-w-3xl mx-auto p-3 rounded-xl bg-rose-500/15 border border-rose-400/50 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      {/* Image preview chip */}
      {pendingImage && (
        <div className="px-4 pt-2 bg-[#0d1226] border-t border-white/[0.06] shrink-0">
          <div className="max-w-3xl mx-auto flex items-center gap-3 p-2 rounded-xl bg-white/[0.06] border border-white/10">
            <img
              src={pendingImage.previewUrl}
              alt="Selected preview"
              className="w-12 h-12 rounded-lg object-cover shrink-0"
            />
            <span className="text-xs text-slate-200 flex-1 truncate">
              ছবি যুক্ত হয়েছে — প্রশ্ন লিখে পাঠান
            </span>
            <button
              type="button"
              onClick={() => setPendingImage(null)}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(prompt);
        }}
        className="p-3 bg-[#0d1226] border-t border-white/[0.08] flex items-end gap-2 shrink-0"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImagePicked}
          className="hidden"
        />

        <div className="flex-1 min-w-0 flex items-end gap-1 bg-[#161c36] border border-white/10 focus-within:border-cyan-400/60 rounded-3xl px-2 py-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Upload image to analyze"
            aria-label="Upload image"
            className="w-10 h-10 rounded-full hover:bg-white/10 text-cyan-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ImageIcon className="w-5 h-5" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            enterKeyHint="send"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt(prompt);
              }
            }}
            placeholder={activeHint}
            className="flex-1 min-w-0 max-h-28 py-2.5 px-1 bg-transparent text-[0.95rem] text-white placeholder:text-slate-400 focus:outline-none resize-none leading-snug"
          />
        </div>

        <button
          type="submit"
          disabled={loading || (!prompt.trim() && !pendingImage)}
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          aria-label="Send to Miskat AI"
          className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#0064e0] via-[#7c3aed] to-[#ec4899] disabled:opacity-45 text-white flex items-center justify-center shadow-lg shrink-0 cursor-pointer"
        >
          <Send className="w-5 h-5 ml-0.5" />
        </button>
      </form>
    </div>
  );
}
