import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FlipHorizontal,
  Image as ImageIcon,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Square,
  Video,
  X,
} from 'lucide-react';
import type { ConversationSummary, GroupChat, MessageAttachment } from '../types/chat';
import { uploadAttachment } from '../utils/api';
import { compressImageForLowData, isUltraLowDataPreferred } from '../utils/lowData';
import { formatDuration } from '../utils/phone';
import { Avatar } from './BrandMark';

interface CameraSendPayload {
  attachment: MessageAttachment;
  caption: string;
  viewOnce: boolean;
}

interface WhatsAppCameraModalProps {
  token: string;
  targetTitle?: string;
  ultraLowData?: boolean;
  conversations?: ConversationSummary[];
  groups?: GroupChat[];
  onClose: () => void;
  onSendDirect?: (payload: CameraSendPayload) => void;
  onSendToTargets?: (targets: Array<{ kind: 'dm' | 'group'; id: string }>, payload: CameraSendPayload) => Promise<void> | void;
  onOpenQrScanner?: () => void;
}

export function WhatsAppCameraModal({
  token,
  targetTitle,
  ultraLowData,
  conversations = [],
  groups = [],
  onClose,
  onSendDirect,
  onSendToTargets,
  onOpenQrScanner,
}: WhatsAppCameraModalProps) {
  const effectiveUltraLow = ultraLowData ?? isUltraLowDataPreferred();
  const [captureMode, setCaptureMode] = useState<'photo' | 'video'>('photo');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [mirrorPreview, setMirrorPreview] = useState(false);
  const [deviceIndex, setDeviceIndex] = useState(0);
  const [camError, setCamError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [uploading, setUploading] = useState(false);

  // Preview / Send State
  const [pendingAttachment, setPendingAttachment] = useState<MessageAttachment | null>(null);
  const [caption, setCaption] = useState('');
  const [viewOnce, setViewOnce] = useState(false);
  const [isHd, setIsHd] = useState(!effectiveUltraLow);

  // Recipient Picker (when opened from Chat List without a specific chat open)
  const [pickingRecipients, setPickingRecipients] = useState(false);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cancelledRef = useRef(false);

  const stopStream = useCallback(() => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user', devIdx?: number) => {
      stopStream();
      setCamError(null);
      // Small delay helps Android release camera hardware before reopening opposite lens
      await new Promise((r) => window.setTimeout(r, 90));
      if (cancelledRef.current) return;

      const needAudio = captureMode === 'video';
      let stream: MediaStream | null = null;
      let resolvedMirror = mode === 'user';

      try {
        if (typeof devIdx === 'number') {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          const picked = videoInputs[devIdx % Math.max(1, videoInputs.length)];
          if (picked?.deviceId) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { deviceId: { exact: picked.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
              audio: needAudio,
            });
            const labelLower = (picked.label || '').toLowerCase();
            resolvedMirror = labelLower.includes('front') || labelLower.includes('user') || mode === 'user';
          }
        }
      } catch {
        stream = null;
      }

      if (!stream) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { exact: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: needAudio,
          });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
              audio: needAudio,
            });
          } catch {
            try {
              stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: needAudio,
              });
            } catch {
              setCamError('Camera access unavailable. You can still select a photo or video from Gallery below.');
              return;
            }
          }
        }
      }

      if (cancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const track = stream.getVideoTracks()[0];
      const trackFacing = track?.getSettings?.()?.facingMode;
      if (trackFacing === 'user') resolvedMirror = true;
      else if (trackFacing === 'environment') resolvedMirror = false;

      streamRef.current = stream;
      setMirrorPreview(resolvedMirror);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    },
    [captureMode, stopStream],
  );

  useEffect(() => {
    cancelledRef.current = false;
    if (!pendingAttachment) {
      startCamera(facingMode);
    }
    return () => {
      cancelledRef.current = true;
      stopStream();
    };
  }, [facingMode, captureMode, pendingAttachment, startCamera, stopStream]);

  async function handleFlipCamera() {
    if (isRecording) return;
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    const nextIndex = deviceIndex + 1;
    setDeviceIndex(nextIndex);
    setFacingMode(nextFacing);
    await startCamera(nextFacing, nextIndex);
  }

  async function handleSnapPhoto() {
    if (!videoRef.current || uploading) return;
    const video = videoRef.current;
    const w = video.videoWidth || 1080;
    const h = video.videoHeight || 1440;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (mirrorPreview) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);

    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        stopStream();
        setUploading(true);
        try {
          const prepared = await compressImageForLowData(blob, {
            isHd,
            ultraLowData: effectiveUltraLow,
            filename: `camera-${Date.now()}.jpg`,
          });
          const att = await uploadAttachment(prepared.blob, token, {
            filename: prepared.filename,
            isHd,
          });
          setPendingAttachment(att);
        } catch (err) {
          setCamError(err instanceof Error ? err.message : 'Failed to process photo.');
        } finally {
          setUploading(false);
        }
      },
      'image/jpeg',
      0.86,
    );
  }

  async function handleToggleVideoRecord() {
    if (isRecording) {
      recorderRef.current?.stop();
      return;
    }
    if (!streamRef.current) return;
    chunksRef.current = [];
    setRecSeconds(0);
    let secs = 0;
    const rec = new MediaRecorder(streamRef.current);
    recTimerRef.current = window.setInterval(() => {
      secs += 1;
      setRecSeconds(secs);
    }, 1000);
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = async () => {
      if (recTimerRef.current) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      setIsRecording(false);
      stopStream();
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      if (blob.size < 100) return;
      setUploading(true);
      try {
        const att = await uploadAttachment(blob, token, {
          filename: `video-${Date.now()}.webm`,
          isHd,
          durationSeconds: Math.max(1, secs),
        });
        setPendingAttachment(att);
      } catch (err) {
        setCamError(err instanceof Error ? err.message : 'Failed to upload video.');
      } finally {
        setUploading(false);
      }
    };
    recorderRef.current = rec;
    rec.start();
    setIsRecording(true);
  }

  async function handleGalleryPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopStream();
    setUploading(true);
    setCamError(null);
    try {
      const prepared = await compressImageForLowData(file, {
        isHd,
        ultraLowData: effectiveUltraLow,
      });
      const att = await uploadAttachment(prepared.blob, token, {
        filename: prepared.filename,
        isHd,
      });
      setPendingAttachment(att);
    } catch (err) {
      setCamError(err instanceof Error ? err.message : 'Could not load gallery media.');
    } finally {
      setUploading(false);
    }
  }

  async function handleFinalSend() {
    if (!pendingAttachment) return;
    const payload: CameraSendPayload = {
      attachment: { ...pendingAttachment, isHd },
      caption: caption.trim(),
      viewOnce,
    };

    if (onSendDirect) {
      onSendDirect(payload);
      onClose();
      return;
    }

    if (!pickingRecipients) {
      setPickingRecipients(true);
      return;
    }

    if (selectedTargets.length === 0 || !onSendToTargets) return;
    setSending(true);
    try {
      const parsed = selectedTargets.map((key) => {
        if (key.startsWith('group:')) return { kind: 'group' as const, id: key.slice(6) };
        return { kind: 'dm' as const, id: key };
      });
      await onSendToTargets(parsed, payload);
      onClose();
    } finally {
      setSending(false);
    }
  }

  // Recipient Picker Stage (when launched from Chat List camera)
  if (pickingRecipients && pendingAttachment) {
    const q = recipientSearch.trim().toLowerCase();
    const filteredDms = conversations.filter(
      (c) => !q || c.peer.name.toLowerCase().includes(q) || c.peer.phone.includes(q),
    );
    const filteredGroups = groups.filter(
      (g) => !q || g.name.toLowerCase().includes(q),
    );

    const toggleKey = (key: string) => {
      setSelectedTargets((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
      );
    };

    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-[#111B21] text-slate-900 dark:text-[#E9EDEF] flex flex-col">
        <header className="h-14 px-3 bg-[#008069] dark:bg-[#202C33] text-white flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setPickingRecipients(false)}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold">Send to...</div>
            <div className="text-xs opacity-80">{selectedTargets.length} selected</div>
          </div>
        </header>

        <div className="p-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#F0F2F5] dark:bg-[#202C33]">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={recipientSearch}
              onChange={(e) => setRecipientSearch(e.target.value)}
              placeholder="Search chats..."
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 pb-20">
          {filteredGroups.map((g) => {
            const key = `group:${g.id}`;
            const checked = selectedTargets.includes(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleKey(key)}
                className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/60 cursor-pointer"
              >
                <Avatar name={g.name} avatarUrl={g.avatarUrl} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{g.name}</div>
                  <div className="text-xs text-slate-500">Group · {g.memberIds.length} members</div>
                </div>
                <span
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                    checked
                      ? 'bg-[#25D366] border-[#25D366] text-[#111B21]'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
              </button>
            );
          })}
          {filteredDms.map((c) => {
            const key = c.peer.id;
            const checked = selectedTargets.includes(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleKey(key)}
                className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/60 cursor-pointer"
              >
                <Avatar name={c.peer.name} avatarUrl={c.peer.avatarUrl} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{c.peer.name}</div>
                  <div className="text-xs text-slate-500 truncate">{c.peer.about}</div>
                </div>
                <span
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                    checked
                      ? 'bg-[#25D366] border-[#25D366] text-[#111B21]'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
              </button>
            );
          })}
        </div>

        {selectedTargets.length > 0 && (
          <button
            type="button"
            disabled={sending}
            onClick={handleFinalSend}
            className="fixed bottom-5 right-5 w-14 h-14 rounded-full bg-[#25D366] text-[#111B21] shadow-xl flex items-center justify-center cursor-pointer disabled:opacity-50"
            title="Send"
          >
            <Send className="w-6 h-6" />
          </button>
        )}
      </div>
    );
  }

  // Media Preview Stage (after snap/record/gallery pick)
  if (pendingAttachment) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0B141A] text-white flex flex-col">
        <div className="h-16 px-4 flex items-center justify-between bg-black/50 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPendingAttachment(null);
              setCaption('');
              setViewOnce(false);
            }}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsHd((h) => !h)}
              className={`px-3 py-1 rounded-full text-xs font-bold border cursor-pointer ${
                isHd ? 'bg-white text-slate-900 border-white' : 'bg-white/10 text-white border-white/30'
              }`}
            >
              HD
            </button>
            <button
              type="button"
              onClick={() => setViewOnce((v) => !v)}
              title="View once"
              className={`w-8 h-8 rounded-full border-2 text-xs font-bold flex items-center justify-center cursor-pointer ${
                viewOnce
                  ? 'bg-[#00A884] border-[#00A884] text-white'
                  : 'bg-white/10 border-white/60 text-white'
              }`}
            >
              1
            </button>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
          {pendingAttachment.kind === 'video' ? (
            <video
              src={pendingAttachment.url}
              controls
              autoPlay
              playsInline
              className="max-h-full max-w-full rounded-xl bg-black"
            />
          ) : (
            <img
              src={pendingAttachment.url}
              alt="Preview"
              className="max-h-full max-w-full object-contain rounded-xl"
            />
          )}
        </div>

        <div className="p-3 bg-black/60 border-t border-white/10 flex items-center gap-2.5 shrink-0">
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={targetTitle ? `Add a caption for ${targetTitle}...` : 'Add a caption...'}
            className="flex-1 px-4 py-2.5 rounded-full bg-[#202C33] text-sm text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleFinalSend}
            className="w-12 h-12 rounded-full bg-[#25D366] hover:bg-[#1fb857] text-[#111B21] flex items-center justify-center shadow-lg cursor-pointer shrink-0"
            title={targetTitle ? 'Send' : 'Next'}
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
    );
  }

  // Live Camera Stage
  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleGalleryPicked}
        className="hidden"
      />

      {/* Top Overlay Controls */}
      <div className="relative z-10 h-16 px-4 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent shrink-0">
        <button
          type="button"
          onClick={() => {
            stopStream();
            onClose();
          }}
          className="w-10 h-10 rounded-full bg-black/40 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          aria-label="Close camera"
        >
          <X className="w-5 h-5" />
        </button>

        {isRecording ? (
          <div className="px-3 py-1 rounded-full bg-red-600 text-xs font-mono-tabular font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <span>{formatDuration(recSeconds)}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setMirrorPreview((m) => !m)}
            title="Toggle mirror orientation"
            className="px-3 py-1 rounded-full bg-black/45 border border-white/20 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
            <span>{facingMode === 'user' ? 'Front' : 'Back'}</span>
          </button>
        )}

        {onOpenQrScanner ? (
          <button
            type="button"
            onClick={() => {
              stopStream();
              onOpenQrScanner();
            }}
            title="QR Scanner"
            className="w-10 h-10 rounded-full bg-black/40 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <QrCode className="w-5 h-5" />
          </button>
        ) : (
          <span className="w-10" />
        )}
      </div>

      {/* Viewfinder */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`w-full h-full object-cover ${mirrorPreview ? 'scale-x-[-1]' : ''}`}
        />

        {camError && (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center gap-4">
            <Camera className="w-10 h-10 text-slate-400" />
            <p className="text-sm text-slate-300 max-w-xs">{camError}</p>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="px-5 py-2.5 rounded-full bg-[#25D366] text-[#111B21] text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              <span>Choose from Gallery</span>
            </button>
          </div>
        )}

        {uploading && (
          <div className="absolute inset-0 bg-black/65 flex items-center justify-center text-sm font-semibold">
            Preparing media...
          </div>
        )}
      </div>

      {/* Bottom Camera Controls: Gallery | Shutter | Flip Camera */}
      <div className="relative z-10 pb-6 pt-4 px-6 bg-gradient-to-t from-black/85 via-black/60 to-transparent space-y-4 shrink-0">
        <div className="flex items-center justify-around max-w-sm mx-auto">
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            title="Choose from Gallery"
            className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <ImageIcon className="w-5 h-5" />
          </button>

          {captureMode === 'photo' ? (
            <button
              type="button"
              onClick={handleSnapPhoto}
              disabled={Boolean(camError) || uploading}
              aria-label="Take photo"
              className="w-18 h-18 rounded-full border-4 border-white flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <span className="w-14 h-14 rounded-full bg-white active:scale-90 transition-transform" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleToggleVideoRecord}
              disabled={Boolean(camError) || uploading}
              aria-label={isRecording ? 'Stop video' : 'Record video'}
              className="w-18 h-18 rounded-full border-4 border-white flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              {isRecording ? (
                <Square className="w-7 h-7 fill-red-500 text-red-500" />
              ) : (
                <span className="w-14 h-14 rounded-full bg-red-600 active:scale-90 transition-transform" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleFlipCamera}
            disabled={isRecording}
            title="Switch Front / Back Camera"
            className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center justify-center gap-4 text-xs font-semibold">
          <button
            type="button"
            disabled={isRecording}
            onClick={() => setCaptureMode('photo')}
            className={`px-3.5 py-1 rounded-full flex items-center gap-1.5 cursor-pointer ${
              captureMode === 'photo' ? 'bg-white/20 text-white' : 'text-slate-400'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Photo</span>
          </button>
          <button
            type="button"
            disabled={isRecording}
            onClick={() => setCaptureMode('video')}
            className={`px-3.5 py-1 rounded-full flex items-center gap-1.5 cursor-pointer ${
              captureMode === 'video' ? 'bg-white/20 text-white' : 'text-slate-400'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Video</span>
          </button>
        </div>
      </div>
    </div>
  );
}
