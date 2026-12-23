import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCheck, Mic, Pause, Play } from 'lucide-react';
import type { ChatMessage } from '../types/chat';
import { formatTimeShort } from '../utils/phone';
import { Avatar } from './BrandMark';

let currentlyPlayingAudio: HTMLAudioElement | null = null;

function formatVoiceTime(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function VoiceNoteBubble({
  msg,
  isMine,
  isGroup,
  senderName,
  senderAvatarUrl,
}: {
  msg: ChatMessage;
  isMine: boolean;
  isGroup: boolean;
  senderName: string;
  senderAvatarUrl?: string | null;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(msg.attachment?.durationSeconds || 0);
  const [playedOnce, setPlayedOnce] = useState(false);

  const bars = useMemo(() => {
    const seedStr = msg.id || 'voice';
    const arr: number[] = [];
    let hash = 0;
    for (let i = 0; i < seedStr.length; i += 1) {
      hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
    }
    for (let i = 0; i < 22; i += 1) {
      hash = (hash * 1664525 + 1013904223) >>> 0;
      arr.push(4 + (hash % 17));
    }
    return arr;
  }, [msg.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(Math.round(audio.duration));
      }
    };
    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const onPause = () => setPlaying(false);

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    return () => {
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
    };
  }, []);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    if (currentlyPlayingAudio && currentlyPlayingAudio !== audio) {
      currentlyPlayingAudio.pause();
    }
    currentlyPlayingAudio = audio;
    audio.play().then(() => {
      setPlaying(true);
      setPlayedOnce(true);
    }).catch(() => {});
  }

  function handleSeek(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    const seekDur = duration || msg.attachment?.durationSeconds || 0;
    if (!audio || !seekDur) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * seekDur;
    setCurrentTime(audio.currentTime);
  }

  const totalDur = duration || msg.attachment?.durationSeconds || 1;
  const progressRatio = Math.max(0, Math.min(1, currentTime / Math.max(1, totalDur)));
  const activeBarsCount = Math.round(progressRatio * bars.length);
  const micBlue = playedOnce || (isMine && msg.status === 'seen');

  return (
    <div
      className={`flex items-center gap-2.5 w-[min(264px,calc(100vw-88px))] sm:w-[290px] max-w-full min-w-0 py-0.5 ${
        isMine ? 'flex-row' : 'flex-row-reverse'
      }`}
    >
      <audio ref={audioRef} src={msg.attachment?.url} preload="metadata" className="hidden" />

      {/* Circular Sender Avatar with Small Mic Badge (WhatsApp Layout) */}
      <div className="relative shrink-0">
        <Avatar name={senderName} avatarUrl={senderAvatarUrl} size="sm" ring="none" />
        <span
          className={`absolute -bottom-0.5 ${
            isMine ? '-right-1' : '-left-1'
          } w-4.5 h-4.5 rounded-full flex items-center justify-center shadow ${
            micBlue
              ? 'bg-[#38bdf8] text-[#050816]'
              : 'bg-[#a855f7] text-white'
          }`}
        >
          <Mic className="w-2.5 h-2.5 stroke-[2.5]" />
        </span>
      </div>

      {/* Play / Pause Button */}
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className="w-8 h-8 rounded-full text-slate-200 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition"
      >
        {playing ? (
          <Pause className="w-5.5 h-5.5 fill-current" />
        ) : (
          <Play className="w-5.5 h-5.5 fill-current ml-0.5" />
        )}
      </button>

      {/* Waveform + Duration & Timestamp */}
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <div
          onClick={handleSeek}
          className="relative flex-1 min-w-0 h-6 flex items-center gap-[2px] cursor-pointer select-none overflow-hidden"
        >
          {bars.map((h, idx) => (
            <span
              key={idx}
              className={`flex-1 min-w-[2px] rounded-full transition-colors ${
                idx < activeBarsCount
                  ? 'bg-[#38bdf8]'
                  : isMine
                    ? 'bg-white/45'
                    : 'bg-slate-400/50'
              }`}
              style={{ height: `${Math.max(3, Math.round(h * 0.85))}px` }}
            />
          ))}
          <span
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#38bdf8] shadow-[0_0_8px_rgba(56,189,248,0.85)] pointer-events-none"
            style={{ left: `${progressRatio * 100}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[0.71875rem] font-mono-tabular text-slate-200/80">
          <span>{formatVoiceTime(playing || currentTime > 0 ? currentTime : totalDur)}</span>
          <span className="flex items-center gap-1">
            <span>{formatTimeShort(msg.createdAt)}</span>
            {isMine && !isGroup && (
              msg.status === 'seen' ? (
                <CheckCheck className="w-3.5 h-3.5 text-[#38bdf8]" />
              ) : msg.status === 'delivered' ? (
                <CheckCheck className="w-3.5 h-3.5 text-white/75" />
              ) : (
                <Check className="w-3.5 h-3.5 text-white/60" />
              )
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
