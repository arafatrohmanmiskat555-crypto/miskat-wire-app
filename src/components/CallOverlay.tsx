import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BadgeCheck,
  ChevronsUp,
  Flashlight,
  FlashlightOff,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  Phone,
  PhoneOff,
  PictureInPicture2,
  RefreshCw,
  Sun,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CallPhase, PublicUserView } from '../types/chat';
import { formatBDPhoneDisplay, formatDuration } from '../utils/phone';
import { APP_ICON_ASSETS } from '../utils/themeSkin';
import { Avatar } from './BrandMark';

declare global {
  interface Window {
    MiskatNative?: {
      setCallActive?: (active: boolean, callType: string, displayName: string) => void;
      openBatterySettings?: () => void;
      openNotificationSettings?: () => void;
      enterPipNow?: () => void;
    };
  }
}

interface CallOverlayProps {
  phase: CallPhase;
  callType: 'audio' | 'video';
  peer: PublicUserView | null;
  groupTitle?: string | null;
  groupParticipants?: string[];
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  isSpeakerOn: boolean;
  isScreenSharing: boolean;
  isRemoteScreenSharing?: boolean;
  facingMode?: 'user' | 'environment';
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
  waitingCall: { callId: string; callType: 'audio' | 'video'; fromUser: PublicUserView } | null;
  mediaError: string | null;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onToggleSpeaker: () => void;
  onToggleScreenShare: () => void;
  onAcceptWaitingCall: () => void;
  onDeclineWaitingCall: () => void;
  onDismissMediaError?: () => void;
}

export function CallOverlay({
  phase,
  callType,
  peer,
  groupTitle,
  groupParticipants,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  isSpeakerOn,
  isScreenSharing,
  isRemoteScreenSharing = false,
  facingMode = 'user',
  isMinimized = false,
  onToggleMinimize,
  waitingCall,
  mediaError,
  onAccept,
  onReject,
  onHangup,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onToggleSpeaker,
  onToggleScreenShare,
  onAcceptWaitingCall,
  onDeclineWaitingCall,
  onDismissMediaError,
}: CallOverlayProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isSystemPip, setIsSystemPip] = useState(false);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [isFrontLightOn, setIsFrontLightOn] = useState(false);
  const [lightNotice, setLightNotice] = useState<string | null>(null);
  const [isVideoSwapped, setIsVideoSwapped] = useState(false);
  const [pipSize, setPipSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [pipPos, setPipPos] = useState<{ x: number; y: number } | null>(null);
  const pipDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const pipContainerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const lightNoticeTimerRef = useRef<number | null>(null);

  const [swipeAnswerOffset, setSwipeAnswerOffset] = useState(0);
  const swipeAnswerStartYRef = useRef<number | null>(null);
  const hasVideo = callType === 'video' || isScreenSharing || isRemoteScreenSharing;
  const displayName = groupTitle || peer?.name || 'MISKAT WIRE';

  // Reset PiP layout & notify native Android bridge (enables auto-PiP & call foreground service)
  useEffect(() => {
    if (phase === 'idle') {
      setIsVideoSwapped(false);
      setPipPos(null);
      setPipSize('md');
      setSwipeAnswerOffset(0);
      swipeAnswerStartYRef.current = null;
    }
    try {
      const isActive = phase === 'connected' || phase === 'calling' || phase === 'ringing' || phase === 'incoming';
      window.MiskatNative?.setCallActive?.(isActive, callType, displayName);
    } catch {
      // Ignore non-native web browser
    }
    return () => {
      try {
        window.MiskatNative?.setCallActive?.(false, callType, displayName);
      } catch {
        // Ignore
      }
    };
  }, [phase, callType, displayName]);

  const pipWidthPx = pipSize === 'sm' ? 104 : pipSize === 'lg' ? 176 : 136;
  const pipHeightPx = Math.round((pipWidthPx * 4) / 3);

  const handlePipPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement)?.closest('button')) return;
      const el = pipContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      pipDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: rect.left,
        originY: rect.top,
        moved: false,
      };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
    },
    [],
  );

  const handlePipPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pipDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    const maxW = Math.max(8, window.innerWidth - (pipContainerRef.current?.offsetWidth || 136) - 8);
    const maxH = Math.max(8, window.innerHeight - (pipContainerRef.current?.offsetHeight || 180) - 8);
    setPipPos({
      x: Math.min(maxW, Math.max(8, drag.originX + dx)),
      y: Math.min(maxH, Math.max(8, drag.originY + dy)),
    });
  }, []);

  const handlePipPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pipDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const wasTap = !drag.moved;
    pipDragRef.current = null;
    try {
      pipContainerRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (wasTap && hasVideo && phase === 'connected' && remoteStream) {
      setIsVideoSwapped((prev) => !prev);
    }
  }, [hasVideo, phase, remoteStream]);

  const showLightNotice = useCallback((msg: string) => {
    setLightNotice(msg);
    if (lightNoticeTimerRef.current) {
      window.clearTimeout(lightNoticeTimerRef.current);
    }
    lightNoticeTimerRef.current = window.setTimeout(() => {
      setLightNotice(null);
    }, 3200);
  }, []);

  const applyHardwareTorch = useCallback(
    async (enable: boolean): Promise<boolean> => {
      const track = localStream?.getVideoTracks()[0];
      if (!track) return false;
      try {
        const caps = track.getCapabilities?.() as
          | (MediaTrackCapabilities & { torch?: boolean })
          | undefined;
        if (!caps || !caps.torch) {
          return false;
        }
        await track.applyConstraints({
          advanced: [{ torch: enable } as MediaTrackConstraintSet],
        });
        return true;
      } catch {
        return false;
      }
    },
    [localStream],
  );

  const handleToggleFlashlight = useCallback(async () => {
    if (isCameraOff) {
      showLightNotice('ফ্ল্যাশলাইট ব্যবহার করতে ক্যামেরা চালু করুন।');
      return;
    }
    if (facingMode === 'environment') {
      const next = !isTorchOn;
      const ok = await applyHardwareTorch(next);
      if (ok) {
        setIsTorchOn(next);
      } else {
        setIsTorchOn(false);
        showLightNotice('এই ফোন বা ব্রাউজারে ব্যাক ফ্ল্যাশলাইট সাপোর্ট নেই।');
      }
    } else {
      const next = !isFrontLightOn;
      if (next) {
        // Use hardware front torch if supported, otherwise activate soft-white screen light
        const hwOk = await applyHardwareTorch(true);
        setIsTorchOn(hwOk);
        setIsFrontLightOn(true);
      } else {
        if (isTorchOn) {
          await applyHardwareTorch(false);
          setIsTorchOn(false);
        }
        setIsFrontLightOn(false);
      }
    }
  }, [applyHardwareTorch, facingMode, isCameraOff, isFrontLightOn, isTorchOn, showLightNotice]);

  // Reset torch & screen light when camera switches, turns off, or call ends
  useEffect(() => {
    return () => {
      if (lightNoticeTimerRef.current) {
        window.clearTimeout(lightNoticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (phase === 'idle' || isCameraOff || callType !== 'video') {
      if (isTorchOn) {
        void applyHardwareTorch(false);
      }
      setIsTorchOn(false);
      setIsFrontLightOn(false);
      setLightNotice(null);
    }
  }, [phase, isCameraOff, callType, isTorchOn, applyHardwareTorch]);

  const prevFacingRef = useRef(facingMode);
  useEffect(() => {
    if (prevFacingRef.current !== facingMode) {
      prevFacingRef.current = facingMode;
      if (isTorchOn) {
        void applyHardwareTorch(false);
      }
      setIsTorchOn(false);
      setIsFrontLightOn(false);
      setLightNotice(null);
    }
  }, [facingMode, isTorchOn, applyHardwareTorch]);

  useEffect(() => {
    if (phase !== 'connected') {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const attachStream = useCallback(
    (el: HTMLVideoElement | null, stream: MediaStream | null, mute: boolean) => {
      if (!el) return;
      el.muted = mute;
      el.playsInline = true;
      el.autoplay = true;
      if (stream) {
        if (el.srcObject !== stream) {
          el.srcObject = stream;
        }
        el.play().catch(() => {});
      } else {
        el.srcObject = null;
      }
    },
    [],
  );

  const canSwap = hasVideo && phase === 'connected' && Boolean(remoteStream) && Boolean(localStream) && (!isCameraOff || isScreenSharing);
  const showLocalInMain = canSwap && isVideoSwapped;

  useEffect(() => {
    const localEl = showLocalInMain ? remoteVideoRef.current : localVideoRef.current;
    const remoteEl = showLocalInMain ? localVideoRef.current : remoteVideoRef.current;

    attachStream(localEl, localStream, true);
    attachStream(remoteEl, remoteStream, false);

    if (remoteEl && remoteStream) {
      (remoteEl as HTMLVideoElement & { autoPictureInPicture?: boolean }).autoPictureInPicture =
        hasVideo && phase === 'connected';
    }

    const aud = remoteAudioRef.current;
    if (aud && remoteStream) {
      if (aud.srcObject !== remoteStream) {
        aud.srcObject = remoteStream;
      }
      aud.volume = isSpeakerOn ? 1 : 0.45;
      aud.play().catch(() => {});
    }
  }, [
    attachStream,
    localStream,
    remoteStream,
    phase,
    isCameraOff,
    isScreenSharing,
    isSpeakerOn,
    hasVideo,
    isMinimized,
    showLocalInMain,
  ]);

  // Picture-in-Picture state listeners
  useEffect(() => {
    const vid = remoteVideoRef.current;
    if (!vid) return;
    const onEnter = () => setIsSystemPip(true);
    const onLeave = () => setIsSystemPip(false);
    vid.addEventListener('enterpictureinpicture', onEnter);
    vid.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      vid.removeEventListener('enterpictureinpicture', onEnter);
      vid.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [hasVideo, phase, remoteStream]);

  const handleToggleSystemPip = useCallback(async () => {
    const vid = remoteVideoRef.current as
      | (HTMLVideoElement & {
          requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
          webkitSetPresentationMode?: (mode: string) => void;
          webkitPresentationMode?: string;
        })
      | null;
    if (!vid || !remoteStream) {
      onToggleMinimize?.();
      return;
    }
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }
      if (document.pictureInPictureEnabled && typeof vid.requestPictureInPicture === 'function') {
        await vid.play().catch(() => {});
        await vid.requestPictureInPicture();
        return;
      }
      if (typeof vid.webkitSetPresentationMode === 'function') {
        const nextMode =
          vid.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
        vid.webkitSetPresentationMode(nextMode);
        return;
      }
    } catch {
      // Fallback cleanly to in-app floating call window
    }
    onToggleMinimize?.();
  }, [remoteStream, onToggleMinimize]);

  // Auto-trigger Picture-in-Picture & resume playback across app background/foreground transitions
  useEffect(() => {
    if (phase === 'idle') return;

    const handleVisibility = () => {
      const vid = remoteVideoRef.current as
        | (HTMLVideoElement & { requestPictureInPicture?: () => Promise<PictureInPictureWindow> })
        | null;
      const aud = remoteAudioRef.current;

      if (document.visibilityState === 'hidden') {
        if (
          hasVideo &&
          phase === 'connected' &&
          vid &&
          remoteStream &&
          document.pictureInPictureEnabled &&
          !document.pictureInPictureElement &&
          typeof vid.requestPictureInPicture === 'function'
        ) {
          vid.requestPictureInPicture().catch(() => {});
        }
      } else {
        vid?.play().catch(() => {});
        aud?.play().catch(() => {});
        localVideoRef.current?.play().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [phase, hasVideo, remoteStream]);

  // Screen Wake Lock during active call so phone doesn't kill the call session
  useEffect(() => {
    if (phase === 'idle') return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const wl = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
        if (wl && !cancelled) {
          sentinel = await wl.request('screen');
        }
      } catch {
        // Ignore if unsupported or battery saver denies wake lock
      }
    };
    acquire();

    const onVis = () => {
      if (document.visibilityState === 'visible' && !sentinel) {
        acquire();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [phase]);

  // MediaSession integration keeps WebRTC audio & PiP alive in Chrome/Android background
  useEffect(() => {
    if (phase === 'idle' || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({
        title: displayName,
        artist: 'Mishkat Wire Call',
        album: callType === 'video' ? 'Video Call' : 'Audio Call',
        artwork: peer?.avatarUrl
          ? [{ src: peer.avatarUrl, sizes: '192x192', type: 'image/png' }]
          : [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      });
      ms.playbackState = 'playing';
    } catch {
      // Ignore MediaMetadata failures
    }

    const safeSetHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Action unsupported on this browser
      }
    };

    safeSetHandler('enterpictureinpicture' as MediaSessionAction, () => {
      const vid = remoteVideoRef.current as
        | (HTMLVideoElement & { requestPictureInPicture?: () => Promise<PictureInPictureWindow> })
        | null;
      if (vid && hasVideo && document.pictureInPictureEnabled && !document.pictureInPictureElement) {
        vid.requestPictureInPicture?.().catch(() => {});
      }
    });
    safeSetHandler('hangup' as MediaSessionAction, () => onHangup());

    return () => {
      try {
        ms.playbackState = 'none';
      } catch {
        // Ignore
      }
      safeSetHandler('enterpictureinpicture' as MediaSessionAction, null);
      safeSetHandler('hangup' as MediaSessionAction, null);
    };
  }, [phase, displayName, callType, peer?.avatarUrl, hasVideo, onHangup]);

  // Exit PiP when call returns to idle
  useEffect(() => {
    if (phase === 'idle' && document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    }
  }, [phase]);

  if (phase === 'idle' || (!peer && !groupTitle)) return null;

  const statusText =
    phase === 'incoming'
      ? `Incoming ${callType === 'video' ? 'Video' : 'Audio'} Call`
      : phase === 'ringing'
        ? 'Ringing...'
        : phase === 'calling'
          ? 'Calling...'
          : formatDuration(elapsedSeconds);

  const canUsePip =
    hasVideo &&
    phase === 'connected' &&
    Boolean(remoteStream) &&
    typeof document !== 'undefined' &&
    Boolean(document.pictureInPictureEnabled);

  return (
    <>
      {/* Persistent audio element (never unmounts while call is active) */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* In-App Minimized Floating Call Window (when user browses chats during a call) */}
      {isMinimized ? (
        <div className="mw-keep-dark fixed top-3 right-3 z-50 w-44 sm:w-52 rounded-2xl overflow-hidden bg-slate-900 text-white border border-emerald-500/50 shadow-2xl">
          <div className="relative h-28 bg-slate-950 flex flex-col items-center justify-center">
            {hasVideo && remoteStream ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={`w-full h-full ${isRemoteScreenSharing ? 'object-contain' : 'object-cover'}`}
              />
            ) : (
              <div className="flex flex-col items-center gap-1.5 px-2 text-center">
                <Avatar name={displayName} avatarUrl={peer?.avatarUrl} size="sm" />
                <span className="text-xs font-semibold truncate max-w-full">{displayName}</span>
              </div>
            )}
            <div className="absolute top-1.5 left-2 px-1.5 py-0.5 rounded bg-black/60 text-xs font-mono-tabular text-emerald-300">
              {statusText}
            </div>
            <button
              type="button"
              onClick={onToggleMinimize}
              title="Expand call"
              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="px-2.5 py-2 flex items-center justify-between gap-1.5 bg-slate-900">
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                isMuted ? 'bg-white text-slate-950' : 'bg-white/15 text-white'
              }`}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            {canUsePip && (
              <button
                type="button"
                onClick={handleToggleSystemPip}
                title="Floating PiP Video"
                className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                  isSystemPip ? 'bg-emerald-600 text-white' : 'bg-white/15 text-white'
                }`}
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onHangup}
              title="End Call"
              className="w-8 h-8 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : phase === 'incoming' ? (
        <div
          className="mw-keep-dark fixed inset-0 z-50 text-white flex flex-col justify-between items-center px-6 pt-12 pb-10 select-none overflow-hidden"
          style={{
            background:
              'radial-gradient(ellipse 85% 55% at 15% 18%, rgba(168,85,247,0.68) 0%, transparent 60%), radial-gradient(ellipse 80% 55% at 88% 35%, rgba(37,99,235,0.62) 0%, transparent 62%), radial-gradient(ellipse 90% 50% at 50% 96%, rgba(124,58,237,0.58) 0%, transparent 60%), linear-gradient(160deg, #0b0321 0%, #110a38 48%, #070924 100%)',
          }}
        >
          {/* Ambient neon silk wave streaks */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full bg-fuchsia-500/25 blur-[95px] animate-pulse"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -right-24 w-[420px] h-[420px] rounded-full bg-cyan-500/25 blur-[95px]"
          />

          {/* Top label */}
          <div className="relative z-10 flex items-center gap-2.5 text-lg font-medium tracking-wide text-white/95">
            {callType === 'video' ? (
              <Video className="w-5 h-5 text-cyan-200 animate-pulse" />
            ) : (
              <Phone className="w-5 h-5 text-white animate-pulse" />
            )}
            <span>Incoming {callType === 'video' ? 'Video' : 'Voice'} Call...</span>
          </div>

          {/* Center Glowing Ring Avatar / MISKAT WIRE Logo */}
          <div className="relative z-10 flex flex-col items-center text-center my-auto w-full max-w-sm">
            <div className="relative flex items-center justify-center mb-6">
              {/* Outer pulsing neon rings */}
              <div
                aria-hidden="true"
                className="absolute w-52 h-52 sm:w-56 sm:h-56 rounded-full border border-cyan-400/25 animate-ping"
                style={{ animationDuration: '2.4s' }}
              />
              <div
                aria-hidden="true"
                className="w-44 h-44 sm:w-48 sm:h-48 rounded-full p-[3.5px] shadow-[0_0_48px_rgba(168,85,247,0.75),0_0_24px_rgba(56,189,248,0.55)]"
                style={{
                  background: 'linear-gradient(135deg, #d946ef 0%, #8b5cf6 45%, #38bdf8 100%)',
                }}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-[#0a0422] flex items-center justify-center p-1">
                  {peer?.avatarUrl ? (
                    <img
                      src={peer.avatarUrl}
                      alt={displayName}
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <img
                      src={APP_ICON_ASSETS['purple-blue']}
                      alt="MISKAT WIRE"
                      className="w-full h-full rounded-full object-cover"
                    />
                  )}
                </div>
              </div>
              {/* Small MISKAT WIRE brand badge on ring when caller has personal avatar */}
              {peer?.avatarUrl && (
                <img
                  src={APP_ICON_ASSETS['purple-blue']}
                  alt="MISKAT WIRE"
                  className="absolute bottom-1 right-1 w-11 h-11 rounded-full border-2 border-[#0b0422] shadow-lg object-cover"
                />
              )}
            </div>

            <div className="flex items-center justify-center gap-2 max-w-full">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-md truncate">
                {displayName}
              </h2>
              <BadgeCheck className="w-7 h-7 text-[#38bdf8] fill-[#38bdf8]/20 shrink-0" />
            </div>

            <p className="mt-1.5 text-lg font-medium text-white/90">
              {callType === 'video' ? 'Video Call...' : 'Voice Call...'}
            </p>

            {peer && !groupTitle && (
              <p className="mt-1 text-xs font-mono-tabular text-cyan-200/80">
                {formatBDPhoneDisplay(peer.phone)}
              </p>
            )}

            <div className="mt-5 px-5 py-2.5 rounded-full bg-white/10 border border-white/20 backdrop-blur-md shadow-[0_6px_28px_rgba(0,0,0,0.35)] flex items-center gap-2.5 max-w-full">
              {callType === 'video' ? (
                <Video className="w-4 h-4 text-cyan-200 shrink-0" />
              ) : (
                <Phone className="w-4 h-4 text-white shrink-0" />
              )}
              <span className="text-sm font-medium text-white/95 truncate">
                Incoming call from {displayName}
              </span>
            </div>
          </div>

          {/* Bottom Controls: Answer (Green Glow) • Swipe up to answer • Decline (Red Glow) */}
          <div className="relative z-10 w-full max-w-sm flex items-end justify-between gap-2 pb-1">
            {/* Answer Button (matches reference image left position) */}
            <div className="flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={onAccept}
                aria-label="Answer call"
                style={{ transform: `translateY(-${Math.min(swipeAnswerOffset, 44)}px)` }}
                className="relative w-20 h-20 rounded-full bg-[#16c92c] hover:bg-[#19dc31] active:scale-95 border-[3px] border-white/85 flex items-center justify-center shadow-[0_0_38px_rgba(22,201,44,0.85),0_0_16px_rgba(255,255,255,0.4)] transition-transform cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-2 border-emerald-300/70 animate-ping"
                  style={{ animationDuration: '1.7s' }}
                />
                {callType === 'video' ? (
                  <Video className="w-9 h-9 text-white fill-white/15" />
                ) : (
                  <Phone className="w-9 h-9 text-white fill-white" />
                )}
              </button>
              <span className="text-base font-semibold tracking-tight text-white">Answer</span>
            </div>

            {/* Interactive Swipe Up To Answer Control */}
            <div
              onPointerDown={(e) => {
                swipeAnswerStartYRef.current = e.clientY;
                e.currentTarget.setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (swipeAnswerStartYRef.current === null) return;
                const delta = swipeAnswerStartYRef.current - e.clientY;
                setSwipeAnswerOffset(Math.max(0, Math.min(delta, 95)));
              }}
              onPointerUp={() => {
                if (swipeAnswerOffset >= 56) {
                  try {
                    navigator.vibrate?.(25);
                  } catch {
                    // Ignore
                  }
                  onAccept();
                }
                swipeAnswerStartYRef.current = null;
                setSwipeAnswerOffset(0);
              }}
              onPointerCancel={() => {
                swipeAnswerStartYRef.current = null;
                setSwipeAnswerOffset(0);
              }}
              style={{
                touchAction: 'none',
                transform: `translateY(-${Math.min(swipeAnswerOffset, 72)}px)`,
              }}
              className="flex flex-col items-center gap-1 pb-2 px-2 cursor-grab active:cursor-grabbing transition-transform"
            >
              <ChevronsUp className="w-7 h-7 text-white/85 animate-bounce" />
              <span className="text-xs font-medium text-white/80 whitespace-nowrap">
                Swipe up to answer
              </span>
            </div>

            {/* Decline Button (matches reference image right position) */}
            <div className="flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={onReject}
                aria-label="Decline call"
                className="w-20 h-20 rounded-full bg-[#ef2218] hover:bg-[#ff2c22] active:scale-95 border-[3px] border-white/85 flex items-center justify-center shadow-[0_0_38px_rgba(239,34,24,0.85),0_0_16px_rgba(255,255,255,0.35)] transition-transform cursor-pointer"
              >
                <PhoneOff className="w-9 h-9 text-white fill-white/15" />
              </button>
              <span className="text-base font-semibold tracking-tight text-white">Decline</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mw-keep-dark fixed inset-0 z-50 bg-slate-950/95 text-white flex flex-col justify-between p-5 sm:p-8 select-none">
          {hasVideo && (showLocalInMain ? Boolean(localStream) : Boolean(remoteStream)) && (
            <video
              ref={remoteVideoRef}
              autoPlay
              muted={showLocalInMain}
              playsInline
              onLoadedMetadata={(e) => {
                (e.currentTarget as HTMLVideoElement).play().catch(() => {});
              }}
              className={`absolute inset-0 w-full h-full ${
                (!showLocalInMain && isRemoteScreenSharing)
                  ? 'object-contain bg-black'
                  : 'object-cover'
              } ${
                showLocalInMain && !isScreenSharing && facingMode === 'user' ? 'scale-x-[-1]' : ''
              }`}
            />
          )}

          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/75 via-transparent to-slate-950/85 pointer-events-none" />

          {/* Selfie Front Screen-Light Ring Overlay (works on every phone in dark rooms) */}
          {isFrontLightOn && facingMode === 'user' && callType === 'video' && !isCameraOff && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 border-[18px] sm:border-[26px] border-white/95 shadow-[inset_0_0_90px_45px_rgba(255,255,255,0.82)] transition-opacity duration-200"
            />
          )}

          {/* Top Bar Controls: Minimize & System Floating Video (PiP) */}
          <div className="relative z-20 flex items-center justify-between gap-2">
              {onToggleMinimize ? (
                <button
                  type="button"
                  onClick={onToggleMinimize}
                  title="Minimize Call Window"
                  className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {canSwap && (
                  <button
                    type="button"
                    onClick={() => setIsVideoSwapped((s) => !s)}
                    title="Swap main & small video"
                    className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                    <span>Swap</span>
                  </button>
                )}
                {canUsePip && (
                  <button
                    type="button"
                    onClick={handleToggleSystemPip}
                    title="Floating Video Window (use outside app)"
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      isSystemPip
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                    <span>{isSystemPip ? 'In PiP' : 'Floating'}</span>
                  </button>
                )}
              </div>
            </div>

          {/* Call Waiting Banner (#68) */}
          {waitingCall && (
            <div className="relative z-20 mx-auto w-full max-w-md bg-slate-900/95 border border-emerald-500/60 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-300">Call Waiting</div>
                <div className="text-sm font-semibold truncate">
                  {waitingCall.fromUser.name} ({waitingCall.callType})
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onDeclineWaitingCall}
                  className="px-3 py-1.5 rounded-xl bg-red-600 text-xs font-semibold cursor-pointer"
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={onAcceptWaitingCall}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-xs font-semibold cursor-pointer"
                >
                  Hold & Answer
                </button>
              </div>
            </div>
          )}

          {/* Top Info */}
          <div className="relative z-10 flex flex-col items-center text-center pt-2 sm:pt-4">
            {!(callType === 'video' && phase === 'connected' && remoteStream) && (
              <div className="mb-4">
                {groupTitle ? (
                  <div className="w-24 h-24 rounded-full bg-emerald-800 flex items-center justify-center">
                    <Users className="w-10 h-10 text-white" />
                  </div>
                ) : peer ? (
                  <Avatar name={peer.name} avatarUrl={peer.avatarUrl} size="xl" />
                ) : null}
              </div>
            )}
            <h2 className="text-2xl font-bold tracking-tight">{displayName}</h2>
            {peer && !groupTitle && (
              <p className="text-xs font-mono-tabular text-slate-300 mt-1">
                {formatBDPhoneDisplay(peer.phone)}
              </p>
            )}
            {groupParticipants && groupParticipants.length > 0 && (
              <p className="text-xs text-slate-300 mt-1">
                {groupParticipants.length} participant(s) connected
              </p>
            )}
            <p className="mt-3 text-sm font-medium font-mono-tabular text-emerald-300">
              {statusText}
            </p>
            {(isScreenSharing || isRemoteScreenSharing) && (
              <div className="mt-2 px-3 py-1 rounded-full bg-sky-600/80 text-white text-xs font-semibold flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5" />
                <span>{isScreenSharing ? 'Sharing your screen' : 'Viewing shared screen'}</span>
              </div>
            )}
            {mediaError && (
              <div className="mt-3 max-w-md text-xs text-amber-200 bg-amber-950/80 border border-amber-700/60 rounded-xl px-3.5 py-2 flex items-center gap-2">
                <span className="flex-1 text-left">{mediaError}</span>
                {onDismissMediaError && (
                  <button
                    type="button"
                    onClick={onDismissMediaError}
                    aria-label="Dismiss error"
                    className="p-0.5 text-amber-300 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {lightNotice && (
              <div className="mt-2.5 max-w-md text-xs text-amber-100 bg-amber-900/85 border border-amber-400/50 rounded-xl px-3.5 py-2 shadow-lg">
                {lightNotice}
              </div>
            )}
          </div>

          {/* Draggable, Swappable & Resizable PiP Video Window */}
          {(callType === 'video' || isScreenSharing) &&
            (showLocalInMain ? Boolean(remoteStream) : Boolean(localStream) && (!isCameraOff || isScreenSharing)) && (
              <div
                ref={pipContainerRef}
                onPointerDown={handlePipPointerDown}
                onPointerMove={handlePipPointerMove}
                onPointerUp={handlePipPointerUp}
                onPointerCancel={handlePipPointerUp}
                style={
                  pipPos
                    ? {
                        left: `${pipPos.x}px`,
                        top: `${pipPos.y}px`,
                        width: `${pipWidthPx}px`,
                        height: `${pipHeightPx}px`,
                        touchAction: 'none',
                      }
                    : {
                        right: '14px',
                        bottom: '132px',
                        width: `${pipWidthPx}px`,
                        height: `${pipHeightPx}px`,
                        touchAction: 'none',
                      }
                }
                title="Drag to move • Tap to swap"
                className="fixed z-30 rounded-2xl overflow-hidden border-2 border-white/35 bg-slate-900 shadow-2xl cursor-grab active:cursor-grabbing"
              >
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted={!showLocalInMain}
                  playsInline
                  onLoadedMetadata={(e) => {
                    (e.currentTarget as HTMLVideoElement).play().catch(() => {});
                  }}
                  className={`w-full h-full object-cover ${
                    !showLocalInMain && !isScreenSharing && facingMode === 'user'
                      ? 'scale-x-[-1]'
                      : ''
                  }`}
                />
                <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                  {canSwap && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsVideoSwapped((s) => !s);
                      }}
                      title="Swap video"
                      className="w-6 h-6 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPipSize((sz) => (sz === 'sm' ? 'md' : sz === 'md' ? 'lg' : 'sm'));
                    }}
                    title="Resize window"
                    className="h-6 px-1.5 rounded-full bg-black/65 hover:bg-black/85 text-white text-[11px] font-bold flex items-center justify-center cursor-pointer"
                  >
                    {pipSize === 'sm' ? 'S' : pipSize === 'md' ? 'M' : 'L'}
                  </button>
                </div>
                <div className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/60 text-[10px] font-semibold text-white/90 pointer-events-none">
                  {showLocalInMain ? displayName.slice(0, 12) : 'You'}
                </div>
              </div>
            )}

          {/* Bottom Controls (#62, #65, #66, #67) */}
          <div className="relative z-10 flex flex-wrap items-center justify-center gap-3.5 sm:gap-5 pb-4">
              <>
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
                  className={`w-13 h-13 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isMuted ? 'bg-white text-slate-950' : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  title={isSpeakerOn ? 'Speaker On' : 'Earpiece / Soft'}
                  className={`w-13 h-13 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isSpeakerOn ? 'bg-emerald-600 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>

                {callType === 'video' && (
                  <>
                    <button
                      type="button"
                      onClick={onToggleCamera}
                      title={isCameraOff ? 'Camera On' : 'Camera Off'}
                      aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                      className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        isCameraOff ? 'bg-white text-slate-950' : 'bg-white/15 hover:bg-white/25 text-white'
                      }`}
                    >
                      {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                    </button>
                    <button
                      type="button"
                      onClick={onSwitchCamera}
                      title={facingMode === 'user' ? 'Switch to Back Camera' : 'Switch to Front Camera'}
                      aria-label="Switch Front or Rear Camera"
                      className="h-12 sm:h-13 px-3 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw className="w-4.5 h-4.5" />
                      <span className="hidden xs:inline">
                        {facingMode === 'user' ? 'Back' : 'Front'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleFlashlight}
                      title={
                        facingMode === 'environment'
                          ? isTorchOn
                            ? 'Flashlight OFF'
                            : 'Flashlight ON'
                          : isFrontLightOn
                            ? 'Front Light OFF'
                            : 'Front Light ON'
                      }
                      aria-label={
                        facingMode === 'environment'
                          ? 'Toggle rear flashlight'
                          : 'Toggle front screen light'
                      }
                      className={`h-12 sm:h-13 px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        (facingMode === 'environment' ? isTorchOn : isFrontLightOn)
                          ? 'bg-amber-400 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.75)]'
                          : 'bg-white/15 hover:bg-white/25 text-white'
                      }`}
                    >
                      {facingMode === 'environment' ? (
                        isTorchOn ? (
                          <Flashlight className="w-4.5 h-4.5" />
                        ) : (
                          <FlashlightOff className="w-4.5 h-4.5" />
                        )
                      ) : (
                        <Sun className="w-4.5 h-4.5" />
                      )}
                      <span className="hidden xs:inline">
                        {facingMode === 'environment'
                          ? isTorchOn
                            ? 'Torch ON'
                            : 'Torch'
                          : isFrontLightOn
                            ? 'Light ON'
                            : 'Light'}
                      </span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onToggleScreenShare}
                  title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
                  className={`w-13 h-13 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isScreenSharing ? 'bg-sky-600 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  <Monitor className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={onHangup}
                  title="End Call"
                  className="w-15 h-15 rounded-full bg-red-600 hover:bg-red-700 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <PhoneOff className="w-6 h-6" />
                </button>
              </>
          </div>
        </div>
      )}
    </>
  );
}
