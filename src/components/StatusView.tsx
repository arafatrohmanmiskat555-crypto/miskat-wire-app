import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Clock,
  Crop,
  Crown,
  Eraser,
  Eye,
  ImagePlus,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  MoreVertical,
  Music,
  Pencil,
  Phone,
  Send,
  Share2,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Sticker,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AppTab,
  ContactEntry,
  ConversationSummary,
  PrivacyRule,
  PrivacyScope,
  StoryItem,
  UserProfile,
} from '../types/chat';
import { apiRequest, uploadAttachment } from '../utils/api';
import { formatBDPhoneDisplay, formatTimeShort } from '../utils/phone';
import { WALLPAPER_ASSETS, resolveAppSkin } from '../utils/themeSkin';
import { Avatar, BrandMark } from './BrandMark';

interface StatusViewProps {
  token: string;
  currentUser: UserProfile;
  contacts: ContactEntry[];
  conversations: ConversationSummary[];
  stories: StoryItem[];
  totalUnreadCount?: number;
  onSelectTab?: (tab: AppTab) => void;
  onOpenStatusPrivacy?: () => void;
  onOpenChannels?: () => void;
  onOpenSettings?: () => void;
  onRefreshStories: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onReplyStoryDm: (authorId: string, storyPreview: string, replyText: string) => void;
}

const STUDIO_PRESETS = [
  {
    id: 'cosmic-mw',
    label: 'Cosmic MW',
    bgColor: '#3B0764',
    imageUrl: WALLPAPER_ASSETS.cosmic,
  },
  {
    id: 'aurora-night',
    label: 'Aurora Glow',
    bgColor: '#1E1B4B',
    imageUrl: WALLPAPER_ASSETS['purple-blue'],
  },
  {
    id: 'luxury-gold',
    label: 'Black + Gold',
    bgColor: '#1C1917',
    imageUrl: WALLPAPER_ASSETS['black-gold'],
  },
  {
    id: 'violet-rose',
    label: 'Violet Rose',
    bgColor: '#581C87',
    imageUrl: null,
  },
  {
    id: 'ocean-deep',
    label: 'Deep Blue',
    bgColor: '#0F172A',
    imageUrl: null,
  },
] as const;

const STUDIO_EMOJIS = ['👑', '💜', '✨', '🔥', '🦋', '😍', '🎧', '🌙', '💎', '🇧🇩', '🚀', '❤️'];
const STUDIO_STICKERS = [
  'MISKAT WIRE ❤️',
  'DREAM BIG 👑',
  'ONLINE NOW ⚡',
  'BLESSED NIGHT 🌙',
  'VIP VIBES 💎',
];
const STUDIO_MUSIC_TRACKS = [
  'Cosmic Chill Beat',
  'Midnight Lo-Fi',
  'Dhaka Night Drive',
  'Royal Gold Synth',
];
const DRAW_COLORS = ['#38BDF8', '#E879F9', '#FBBF24', '#FFFFFF', '#22C55E'];
const STORY_REACTIONS = ['❤️', '😂', '😮', '😢', '👏', '🔥'];

function formatRemainingHours(expiresAt: number): string {
  const diffMs = Math.max(0, expiresAt - Date.now());
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

function formatStatusRelativeTime(ts: number): string {
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins === 1) return '1 minute ago';
  if (mins < 60) return `${mins} minutes ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs === 1) return '1 hour ago';
  if (hrs < 24) return `${hrs} hours ago`;
  return formatTimeShort(ts);
}

export function StatusView({
  token,
  currentUser,
  contacts,
  conversations,
  stories,
  totalUnreadCount = 0,
  onSelectTab,
  onOpenChannels,
  onOpenSettings,
  onRefreshStories,
  onUserUpdated,
  onReplyStoryDm,
}: StatusViewProps) {
  const appSkin = resolveAppSkin(currentUser.chatTheme);
  const isGoldSkin = appSkin === 'black-gold';

  const [statusSearch, setStatusSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  // Add Status Studio State
  const [creating, setCreating] = useState(false);
  const [storyType, setStoryType] = useState<'text' | 'image' | 'video' | 'voice'>('text');
  const [activePresetId, setActivePresetId] = useState<string>(STUDIO_PRESETS[0].id);
  const [textContent, setTextContent] = useState('');
  const [activeTool, setActiveTool] = useState<'none' | 'text' | 'emoji' | 'sticker' | 'draw' | 'music'>('none');
  const [overlayEmoji, setOverlayEmoji] = useState<string | null>(null);
  const [overlaySticker, setOverlaySticker] = useState<string>('MISKAT WIRE ❤️');
  const [musicTag, setMusicTag] = useState<string | null>(null);
  const [drawColor, setDrawColor] = useState<string>(DRAW_COLORS[0]);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [mentionsText, setMentionsText] = useState('');

  const defaultScope: PrivacyScope =
    currentUser.privacy.status.scope === 'contacts' && contacts.length === 0
      ? 'everyone'
      : currentUser.privacy.status.scope;
  const [audienceScope, setAudienceScope] = useState<PrivacyScope>(defaultScope);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>(
    currentUser.privacy.status.selectedIds,
  );
  const [showAudienceSheet, setShowAudienceSheet] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMoreUpdates, setShowMoreUpdates] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  // Voice recording for Voice Status
  const [recordingVoice, setRecordingVoice] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Story Viewer State
  const [viewingGroup, setViewingGroup] = useState<StoryItem[] | null>(null);
  const [viewingIndex, setViewingIndex] = useState(0);
  const [showViewersDrawer, setShowViewersDrawer] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [showAddChooser, setShowAddChooser] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const mutedIds = new Set(currentUser.mutedStatusUserIds || []);

  const selectedPreset =
    STUDIO_PRESETS.find((p) => p.id === activePresetId) || STUDIO_PRESETS[0];

  useEffect(() => {
    if (!creating) return;
    setHasDrawing(false);
    const canvas = drawCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [creating]);

  function openCameraForStatus() {
    setError(null);
    setShowAddChooser(false);
    setAudienceScope(
      currentUser.privacy.status.scope === 'contacts' && contacts.length === 0
        ? 'everyone'
        : currentUser.privacy.status.scope,
    );
    setStoryType('image');
    setMediaUrl(null);
    setActiveTool('none');
    setCreating(true);
    window.setTimeout(() => {
      cameraCaptureInputRef.current?.click();
    }, 80);
  }

  function openGalleryForStatus() {
    setError(null);
    setShowAddChooser(false);
    setAudienceScope(
      currentUser.privacy.status.scope === 'contacts' && contacts.length === 0
        ? 'everyone'
        : currentUser.privacy.status.scope,
    );
    setStoryType('image');
    setMediaUrl(null);
    setActiveTool('none');
    setCreating(true);
    window.setTimeout(() => {
      fileInputRef.current?.click();
    }, 80);
  }

  function openStatusStudio(initialTool: 'none' | 'text' = 'none') {
    setError(null);
    setShowAddChooser(false);
    setAudienceScope(
      currentUser.privacy.status.scope === 'contacts' && contacts.length === 0
        ? 'everyone'
        : currentUser.privacy.status.scope,
    );
    setStoryType('text');
    setMediaUrl(null);
    setActiveTool(initialTool);
    setCreating(true);
  }

  const myStories = stories.filter((s) => s.userId === currentUser.id);
  const query = statusSearch.trim().toLowerCase();
  const recentOthers = stories
    .filter((s) => s.userId !== currentUser.id && !mutedIds.has(s.userId))
    .filter((s) => !query || (s.author?.name || '').toLowerCase().includes(query));
  const mutedOthers = stories
    .filter((s) => s.userId !== currentUser.id && mutedIds.has(s.userId))
    .filter((s) => !query || (s.author?.name || '').toLowerCase().includes(query));

  const groupByAuthor = (list: StoryItem[]) =>
    Object.values(
      list.reduce<Record<string, StoryItem[]>>((acc, item) => {
        if (!acc[item.userId]) acc[item.userId] = [];
        acc[item.userId].push(item);
        return acc;
      }, {}),
    );

  const groupedRecentAll = groupByAuthor(recentOthers);
  const groupedRecent = groupedRecentAll.filter((g) => g.some((s) => !s.hasViewed));
  const groupedViewed = groupedRecentAll.filter((g) => g.every((s) => s.hasViewed));
  const groupedMuted = groupByAuthor(mutedOthers);
  const extraGroupsCount = groupedViewed.length + groupedMuted.length;

  const selectablePeopleMap = new Map<string, { userId: string; name: string; phone: string }>();
  for (const c of contacts) {
    selectablePeopleMap.set(c.contactUserId, {
      userId: c.contactUserId,
      name: c.savedName,
      phone: c.phone,
    });
  }
  for (const conv of conversations) {
    if (conv.peer.id !== currentUser.id && !selectablePeopleMap.has(conv.peer.id)) {
      selectablePeopleMap.set(conv.peer.id, {
        userId: conv.peer.id,
        name: conv.peer.name,
        phone: conv.peer.phone,
      });
    }
  }
  const selectablePeople = Array.from(selectablePeopleMap.values());

  async function handleMediaUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const attachment = await uploadAttachment(file, token);
      if (
        attachment.kind !== 'image' &&
        attachment.kind !== 'video' &&
        attachment.kind !== 'audio'
      ) {
        setError('Please select a photo, video, or audio file.');
        return;
      }
      setStoryType(attachment.kind === 'audio' ? 'voice' : attachment.kind);
      setMediaUrl(attachment.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function toggleVoiceRecord() {
    if (recordingVoice) {
      recorderRef.current?.stop();
      setRecordingVoice(false);
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setUploading(true);
        try {
          const att = await uploadAttachment(blob, token, {
            filename: 'voice-status.webm',
            isVoiceNote: true,
          });
          setStoryType('voice');
          setMediaUrl(att.url);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Voice upload failed.');
        } finally {
          setUploading(false);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecordingVoice(true);
    } catch {
      setError('Microphone permission required for Voice Status.');
    }
  }

  // Drawing canvas pointer helpers
  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = drawCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handleDrawStart(e: React.PointerEvent<HTMLCanvasElement>) {
    if (activeTool !== 'draw') return;
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    isDrawingRef.current = true;
    const { x, y } = getCanvasCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = drawColor;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasDrawing(true);
  }

  function handleDrawMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || activeTool !== 'draw') return;
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function handleDrawEnd() {
    isDrawingRef.current = false;
  }

  function clearDrawingCanvas() {
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawing(false);
  }

  async function renderStudioCanvasPng(): Promise<Blob | null> {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = selectedPreset.bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (selectedPreset.imageUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const scale = Math.max(canvas.width / img.width, canvas.height / img.height);
          const w = img.width * scale;
          const h = img.height * scale;
          ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = selectedPreset.imageUrl!;
      });
    }

    ctx.fillStyle = 'rgba(5, 7, 20, 0.35)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (hasDrawing && drawCanvasRef.current) {
      ctx.drawImage(drawCanvasRef.current, 0, 0, canvas.width, canvas.height);
    }

    if (overlayEmoji) {
      ctx.font = '84px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(overlayEmoji, canvas.width / 2, 260);
    }

    if (textContent.trim()) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      const lines = textContent.trim().split('\n');
      lines.slice(0, 6).forEach((line, idx) => {
        ctx.fillText(line.slice(0, 32), canvas.width / 2, 500 + idx * 58);
      });
    }

    if (overlaySticker) {
      ctx.fillStyle = 'rgba(126, 34, 206, 0.85)';
      ctx.fillRect(150, 900, 420, 64);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(overlaySticker, canvas.width / 2, 942);
    }

    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }

  async function handleCreateStory(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    const privacy: PrivacyRule = {
      scope: audienceScope === 'nobody' ? 'selected' : audienceScope,
      selectedIds: selectedContactIds,
    };

    if (privacy.scope === 'selected' && privacy.selectedIds.length === 0) {
      setError('যাকে স্ট্যাটাস দেখাতে চান তাকে অন্তত একজন সিলেক্ট করুন।');
      return;
    }

    const composedCaptionParts = [
      caption.trim(),
      overlayEmoji && !mediaUrl ? '' : overlayEmoji ? overlayEmoji : '',
      musicTag ? `🎵 ${musicTag}` : '',
    ].filter(Boolean);

    const mentions = mentionsText
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith('@') && s.length > 1);

    setSubmitting(true);
    try {
      if (storyType === 'voice' || ((storyType === 'image' || storyType === 'video') && mediaUrl)) {
        if (!mediaUrl) {
          setError('Select or record media first.');
          setSubmitting(false);
          return;
        }
        await apiRequest('/api/stories', {
          method: 'POST',
          token,
          body: {
            type: storyType,
            mediaUrl,
            caption: [textContent.trim(), ...composedCaptionParts].filter(Boolean).join(' · ') || undefined,
            mentions,
            privacy,
          },
        });
      } else if (hasDrawing || (selectedPreset.imageUrl && (textContent.trim() || overlayEmoji || overlaySticker))) {
        const pngBlob = await renderStudioCanvasPng();
        if (pngBlob) {
          const att = await uploadAttachment(pngBlob, token, { filename: 'status-studio.png' });
          await apiRequest('/api/stories', {
            method: 'POST',
            token,
            body: {
              type: 'image',
              mediaUrl: att.url,
              caption: [textContent.trim(), musicTag ? `🎵 ${musicTag}` : ''].filter(Boolean).join(' · ') || undefined,
              mentions,
              privacy,
            },
          });
        } else {
          const fallbackText =
            textContent.trim() || overlaySticker || overlayEmoji || 'MISKAT WIRE ✨';
          await apiRequest('/api/stories', {
            method: 'POST',
            token,
            body: {
              type: 'text',
              text: fallbackText,
              bgColor: selectedPreset.bgColor,
              mentions,
              privacy,
            },
          });
        }
      } else {
        const finalText = [
          overlayEmoji || '',
          textContent.trim() || overlaySticker,
          musicTag ? `🎵 ${musicTag}` : '',
        ]
          .filter(Boolean)
          .join(' ');
        if (!finalText.trim()) {
          setError('Write a status, pick a preset, or upload a photo.');
          setSubmitting(false);
          return;
        }
        await apiRequest('/api/stories', {
          method: 'POST',
          token,
          body: {
            type: 'text',
            text: finalText.trim(),
            bgColor: selectedPreset.bgColor,
            mentions,
            privacy,
          },
        });
      }

      setCreating(false);
      setTextContent('');
      setMediaUrl(null);
      setCaption('');
      setMentionsText('');
      setOverlayEmoji(null);
      setMusicTag(null);
      clearDrawingCanvas();
      setStatusFeedback('Status sent ✅');
      window.setTimeout(() => setStatusFeedback(null), 3200);
      onRefreshStories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish status.');
    } finally {
      setSubmitting(false);
    }
  }

  async function saveDefaultStatusPrivacy(scope: PrivacyScope) {
    setSavingPrivacy(true);
    try {
      const nextPrivacy = {
        ...currentUser.privacy,
        status: {
          scope: scope === 'nobody' ? 'selected' : scope,
          selectedIds: selectedContactIds,
        },
      };
      const res = await apiRequest<{ user: UserProfile }>('/api/me/privacy', {
        method: 'PATCH',
        token,
        body: nextPrivacy,
      });
      onUserUpdated(res.user);
      setAudienceScope(res.user.privacy.status.scope);
      setShowPrivacyModal(false);
    } catch {
      // Ignore
    } finally {
      setSavingPrivacy(false);
    }
  }

  async function openStoryGroup(group: StoryItem[], startIdx = 0) {
    setViewingGroup(group);
    setViewingIndex(startIdx);
    setShowViewersDrawer(false);
    const target = group[startIdx];
    if (target && target.userId !== currentUser.id) {
      await apiRequest(`/api/stories/${target.id}/view`, { method: 'POST', token }).catch(() => {});
      onRefreshStories();
    }
  }

  async function navigateStory(delta: number) {
    if (!viewingGroup) return;
    const nextIdx = viewingIndex + delta;
    if (nextIdx < 0 || nextIdx >= viewingGroup.length) {
      setViewingGroup(null);
      return;
    }
    setViewingIndex(nextIdx);
    setShowViewersDrawer(false);
    const target = viewingGroup[nextIdx];
    if (target && target.userId !== currentUser.id) {
      await apiRequest(`/api/stories/${target.id}/view`, { method: 'POST', token }).catch(() => {});
      onRefreshStories();
    }
  }

  async function handleDeleteStory(storyId: string) {
    await apiRequest(`/api/stories/${storyId}`, { method: 'DELETE', token }).catch(() => {});
    setViewingGroup(null);
    onRefreshStories();
  }

  async function handleMuteAuthor(authorId: string, mute: boolean) {
    const res = await apiRequest<{ user: UserProfile }>(`/api/users/${authorId}/mute-status`, {
      method: 'POST',
      token,
      body: { mute },
    });
    onUserUpdated(res.user);
    setViewingGroup(null);
  }

  async function handleReactStory(storyId: string, emoji: string) {
    await apiRequest(`/api/stories/${storyId}/react`, {
      method: 'POST',
      token,
      body: { emoji },
    });
    setStatusFeedback(`Reacted with ${emoji}`);
    setTimeout(() => setStatusFeedback(null), 1800);
    onRefreshStories();
  }

  async function handleShareStory(story: StoryItem) {
    const summary =
      story.type === 'text'
        ? story.text || 'Status update'
        : story.caption || `${story.type} status from ${story.author?.name || 'Mishkat Wire Chat'}`;
    if (navigator.share) {
      await navigator.share({ title: 'Mishkat Wire Status', text: summary }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(summary).catch(() => {});
      setStatusFeedback('Status copied to clipboard for sharing.');
      setTimeout(() => setStatusFeedback(null), 1800);
    }
  }

  function toggleSelectedContact(contactUserId: string) {
    setSelectedContactIds((prev) =>
      prev.includes(contactUserId)
        ? prev.filter((id) => id !== contactUserId)
        : [...prev, contactUserId],
    );
  }

  const activeViewingStory = viewingGroup ? viewingGroup[viewingIndex] : null;
  const latestMine = myStories[0];
  const privacySummaryText =
    audienceScope === 'everyone'
      ? 'Everyone on Mishkat Wire'
      : audienceScope === 'selected'
        ? `Only ${selectedContactIds.length} selected`
        : 'Only visible to your contacts';

  return (
    <div className="relative h-full overflow-y-auto mw-cosmic-bg text-slate-100 pb-28">
      <div className="max-w-2xl mx-auto px-4 pt-3 space-y-4">
        {/* Top Header matching 5-step Status Mockup */}
        <div className="flex items-center justify-between gap-2 relative">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-full p-[2px] bg-gradient-to-tr from-fuchsia-500 via-violet-500 to-cyan-400 shadow-[0_0_16px_rgba(139,92,246,0.55)] shrink-0">
              <div className="rounded-full bg-[#060818] p-[2px]">
                <BrandMark skin={appSkin} className="w-10 h-10 rounded-full" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-extrabold text-[1.125rem] text-white tracking-wide truncate">
                  Miskat Wire
                </span>
                <BadgeCheck className="w-4.5 h-4.5 text-sky-500 shrink-0 fill-sky-500/20" />
              </div>
              <div className="text-[0.75rem] text-slate-300/90 truncate">
                Play • Compete • Achieve
              </div>
            </div>
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Status menu"
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-12 z-40 w-48 mw-neon-card rounded-2xl shadow-2xl py-1.5 text-xs text-slate-100 backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowPrivacyModal(true);
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-white/10 cursor-pointer flex items-center gap-2"
                  >
                    <Lock className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Status privacy</span>
                  </button>
                  {onOpenChannels && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenChannels();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-white/10 cursor-pointer flex items-center gap-2"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
                      <span>Browse channels</span>
                    </button>
                  )}
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenSettings();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-white/10 cursor-pointer flex items-center gap-2"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-300" />
                      <span>Settings</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* 3-Pill Segmented Tab Bar: Chats | Status | Calls */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onSelectTab?.('chats')}
            className="py-2.5 rounded-full bg-[#141432]/90 border border-white/10 text-xs font-semibold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Chats</span>
            {totalUnreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-violet-500 text-white text-[10px] font-bold">
                {totalUnreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className="py-2.5 rounded-full bg-gradient-to-r from-violet-600 to-purple-500 border border-purple-300/60 shadow-[0_0_20px_rgba(147,51,234,0.65)] text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CircleDot className="w-4 h-4" />
            <span>Status</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab?.('calls')}
            className="py-2.5 rounded-full bg-[#141432]/90 border border-white/10 text-xs font-semibold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Phone className="w-4 h-4" />
            <span>Calls</span>
          </button>
        </div>

        {/* Featured My Status Card with Purple Circular Camera Button */}
        <div className="rounded-3xl px-3.5 py-3 bg-[#10122A]/90 border border-violet-500/35 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (myStories.length > 0) {
                openStoryGroup(myStories, 0);
              } else {
                setShowAddChooser(true);
              }
            }}
            className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="relative shrink-0">
              <div className="rounded-full p-[2px] bg-gradient-to-tr from-fuchsia-500 via-violet-500 to-cyan-400">
                <div className="rounded-full bg-[#060818] p-[2px]">
                  <Avatar
                    name={currentUser.name}
                    avatarUrl={currentUser.avatarUrl}
                    size="lg"
                    ring={isGoldSkin ? 'gold' : 'none'}
                  />
                </div>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[1rem] font-bold text-white truncate">
                My Status
              </div>
              <div className="text-[0.8125rem] text-slate-300/90 truncate mt-0.5">
                {latestMine
                  ? `${formatStatusRelativeTime(latestMine.createdAt)} · ${latestMine.viewers.length} view${latestMine.viewers.length === 1 ? '' : 's'}`
                  : 'Tap to add status'}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {latestMine && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    openStoryGroup(myStories, 0);
                    setShowViewersDrawer(true);
                  }}
                  title="Viewers"
                  className="px-2.5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-cyan-300 flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>{latestMine.viewers.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteStory(latestMine.id)}
                  title="Delete latest status"
                  className="w-9 h-9 rounded-full bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowAddChooser(true)}
              title="Add Status (Camera / Gallery / Text)"
              aria-label="Add Status"
              className="w-12 h-12 rounded-full bg-gradient-to-tr from-violet-600 to-purple-500 border border-purple-300/50 text-white shadow-[0_0_20px_rgba(147,51,234,0.65)] hover:scale-105 flex items-center justify-center cursor-pointer transition-transform"
            >
              <Camera className="w-5.5 h-5.5" />
            </button>
          </div>
        </div>

        {/* Status Sent Toast Confirmation */}
        {statusFeedback && (
          <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[60] px-5 py-2.5 rounded-full bg-[#130E2E]/95 border border-emerald-400/65 text-white text-sm font-bold shadow-[0_0_24px_rgba(52,211,153,0.45)] flex items-center gap-2">
            <span>{statusFeedback}</span>
          </div>
        )}

        {/* Recent Updates Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[0.9375rem] font-bold text-purple-400">
              Recent Updates
            </span>
            {statusSearch && (
              <button
                type="button"
                onClick={() => setStatusSearch('')}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Clear search
              </button>
            )}
          </div>

          {groupedRecent.length === 0 ? (
            <div className="rounded-3xl bg-[#10122A]/80 border border-white/10 p-5 text-center text-xs text-slate-300">
              No recent unviewed updates from contacts.
            </div>
          ) : (
            <div className="space-y-2">
              {groupedRecent.map((group) => {
                const latest = group[0];
                const author = latest.author;
                return (
                  <div
                    key={latest.userId}
                    className="rounded-3xl px-3.5 py-2.5 bg-[#0E1027]/85 border border-violet-500/25 flex items-center justify-between gap-3 hover:border-purple-400/55 transition"
                  >
                    <button
                      type="button"
                      onClick={() => openStoryGroup(group, 0)}
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <Avatar
                        name={author?.name || 'User'}
                        avatarUrl={author?.avatarUrl}
                        size="md"
                        ring={isGoldSkin ? 'gold' : 'neon'}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[0.96875rem] font-bold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{author?.name || 'Contact'}</span>
                        </div>
                        <div className="text-[0.78125rem] text-slate-300/85 mt-0.5">
                          {formatStatusRelativeTime(latest.createdAt)}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMuteAuthor(latest.userId, true)}
                        title="Mute updates"
                        aria-label="More options"
                        className="w-9 h-9 rounded-full hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <MoreVertical className="w-4.5 h-4.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Viewed & Muted updates */}
          {extraGroupsCount > 0 && (
            <div className="pt-1 space-y-2">
              <button
                type="button"
                onClick={() => setShowMoreUpdates((v) => !v)}
                className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-between text-xs font-semibold text-slate-300 cursor-pointer"
              >
                <span>
                  {showMoreUpdates ? 'Hide viewed updates' : `Viewed & muted updates (${extraGroupsCount})`}
                </span>
                {showMoreUpdates ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showMoreUpdates && (
                <div className="space-y-2">
                  {groupedViewed.map((group) => {
                    const latest = group[0];
                    const author = latest.author;
                    return (
                      <div
                        key={latest.userId}
                        className="mw-neon-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 opacity-80"
                      >
                        <button
                          type="button"
                          onClick={() => openStoryGroup(group, 0)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <Avatar
                            name={author?.name || 'User'}
                            avatarUrl={author?.avatarUrl}
                            size="md"
                            ring="muted"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[0.9375rem] font-semibold text-slate-100 truncate">
                              {author?.name || 'Contact'}
                            </div>
                            <div className="text-xs text-slate-400">
                              {formatStatusRelativeTime(latest.createdAt)}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => openStoryGroup(group, 0)}
                          className="w-8 h-8 rounded-full bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}

                  {groupedMuted.map((group) => {
                    const latest = group[0];
                    return (
                      <div
                        key={latest.userId}
                        className="mw-neon-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 opacity-70"
                      >
                        <button
                          type="button"
                          onClick={() => openStoryGroup(group, 0)}
                          className="flex items-center gap-3 text-left cursor-pointer"
                        >
                          <Avatar
                            name={latest.author?.name || 'User'}
                            avatarUrl={latest.author?.avatarUrl}
                            size="md"
                            ring="muted"
                          />
                          <div>
                            <div className="text-sm font-semibold text-white">
                              {latest.author?.name || 'Contact'}
                            </div>
                            <div className="text-xs text-slate-400">Muted</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMuteAuthor(latest.userId, false)}
                          className="px-3 py-1 rounded-full border border-violet-400/40 text-xs text-cyan-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Unmute</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bottom-Right Quick Compose Buttons */}
      <div className="fixed bottom-24 right-4 lg:bottom-6 lg:right-6 z-20 flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={() => openStatusStudio('text')}
          title="Write / Design Status"
          aria-label="Text status"
          className="w-11 h-11 rounded-2xl mw-neon-card text-cyan-300 hover:text-white shadow-lg flex items-center justify-center cursor-pointer hover:scale-105 transition-transform"
        >
          <Pencil className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setShowAddChooser(true)}
          title="Add status"
          aria-label="Add status"
          className="w-13 h-13 rounded-full bg-gradient-to-tr from-violet-600 to-purple-500 border border-purple-300/50 text-white shadow-[0_0_24px_rgba(147,51,234,0.65)] flex items-center justify-center cursor-pointer hover:scale-105 transition-transform"
        >
          <Camera className="w-6 h-6" />
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,audio/*"
        onChange={handleMediaUpload}
        className="hidden"
      />
      <input
        ref={cameraCaptureInputRef}
        type="file"
        accept="image/*,video/*"
        capture="environment"
        onChange={handleMediaUpload}
        className="hidden"
      />

      {/* Step 3: Add Status Chooser Sheet (Camera, Gallery, Text) */}
      {showAddChooser && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowAddChooser(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[#0C0B23] border-t sm:border border-violet-500/45 rounded-t-3xl sm:rounded-3xl p-5 pb-8 sm:pb-6 space-y-6 text-white shadow-2xl"
          >
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setShowAddChooser(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-lg font-bold">Add Status</h3>
            </div>

            <div className="grid grid-cols-3 gap-4 text-center pb-2">
              <button
                type="button"
                onClick={openCameraForStatus}
                className="flex flex-col items-center gap-2.5 group cursor-pointer"
              >
                <span className="w-16 h-16 rounded-full bg-[#1C1B38] border border-purple-400/50 group-hover:bg-purple-600/40 flex items-center justify-center transition shadow-[0_0_18px_rgba(147,51,234,0.28)]">
                  <Camera className="w-7 h-7 text-white" />
                </span>
                <span className="text-xs font-semibold text-white leading-tight">
                  Camera
                  <span className="block text-[11px] font-normal text-slate-300">
                    (ছবি/ভিডিও)
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={openGalleryForStatus}
                className="flex flex-col items-center gap-2.5 group cursor-pointer"
              >
                <span className="w-16 h-16 rounded-full bg-[#1C1B38] border border-purple-400/50 group-hover:bg-purple-600/40 flex items-center justify-center transition shadow-[0_0_18px_rgba(147,51,234,0.28)]">
                  <ImagePlus className="w-7 h-7 text-white" />
                </span>
                <span className="text-xs font-semibold text-white leading-tight">
                  Gallery
                  <span className="block text-[11px] font-normal text-slate-300">
                    (ছবি/ভিডিও)
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => openStatusStudio('text')}
                className="flex flex-col items-center gap-2.5 group cursor-pointer"
              >
                <span className="w-16 h-16 rounded-full bg-[#1C1B38] border border-purple-400/50 group-hover:bg-purple-600/40 flex items-center justify-center transition shadow-[0_0_18px_rgba(147,51,234,0.28)]">
                  <span className="text-2xl font-bold text-white leading-none">Aa</span>
                </span>
                <span className="text-xs font-semibold text-white leading-tight">
                  Text
                  <span className="block text-[11px] font-normal text-slate-300">
                    (লেখা)
                  </span>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status Privacy Modal */}
      {showPrivacyModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowPrivacyModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md mw-neon-card rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl text-white"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-cyan-300" />
                <h3 className="text-base font-bold">Status Privacy</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">Who can see your status updates</p>
            <div className="space-y-2">
              {(['everyone', 'contacts', 'selected'] as PrivacyScope[]).map((scope) => {
                const active = currentUser.privacy.status.scope === scope;
                return (
                  <button
                    key={scope}
                    type="button"
                    disabled={savingPrivacy}
                    onClick={() => saveDefaultStatusPrivacy(scope)}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between cursor-pointer ${
                      active
                        ? 'mw-neon-btn border-cyan-300/60 text-white'
                        : 'bg-white/5 border-violet-400/25 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold">
                        {scope === 'everyone'
                          ? 'Everyone'
                          : scope === 'contacts'
                            ? 'My contacts'
                            : 'Only share with selected'}
                      </div>
                      <div className="text-xs text-slate-300/90">
                        {scope === 'everyone'
                          ? 'All users on Mishkat Wire can see your status'
                          : scope === 'contacts'
                            ? 'Only saved contacts can view'
                            : 'Hidden from others — only selected people can view'}
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-cyan-200" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Add Status Studio (Right panel of Status Mockup) */}
      {creating && (
        <div className="fixed inset-0 z-50 mw-cosmic-bg text-white flex flex-col overflow-hidden">
          {/* Studio Header matching Step 4 Mockup: X, Crop, Emoji, T, Draw */}
          <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#070A1D]/92 border-b border-violet-500/30 shrink-0">
            <button
              type="button"
              onClick={() => setCreating(false)}
              aria-label="Close Status Editor"
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-5.5 h-5.5" />
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Replace / Select photo or video"
                aria-label="Crop or change media"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
              >
                <Crop className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTool(activeTool === 'emoji' ? 'none' : 'emoji')}
                title="Add Emoji"
                aria-label="Add Emoji"
                className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition ${
                  activeTool === 'emoji'
                    ? 'bg-violet-600 text-white shadow-[0_0_14px_rgba(139,92,246,0.65)]'
                    : 'bg-white/10 hover:bg-white/15 text-white'
                }`}
              >
                <Smile className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTool(activeTool === 'text' ? 'none' : 'text')}
                title="Add Text"
                aria-label="Add Text"
                className={`w-9 h-9 rounded-full flex items-center justify-center font-extrabold text-sm cursor-pointer transition ${
                  activeTool === 'text'
                    ? 'bg-violet-600 text-white shadow-[0_0_14px_rgba(139,92,246,0.65)]'
                    : 'bg-white/10 hover:bg-white/15 text-white'
                }`}
              >
                T
              </button>
              <button
                type="button"
                onClick={() => setActiveTool(activeTool === 'draw' ? 'none' : 'draw')}
                title="Draw"
                aria-label="Draw"
                className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition ${
                  activeTool === 'draw'
                    ? 'bg-violet-600 text-white shadow-[0_0_14px_rgba(139,92,246,0.65)]'
                    : 'bg-white/10 hover:bg-white/15 text-white'
                }`}
              >
                <Pencil className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {error && (
            <div className="mx-4 mt-2 p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200 shrink-0">
              {error}
            </div>
          )}

          {/* Main Interactive Canvas Stage */}
          <div className="relative flex-1 min-h-0 m-3 rounded-3xl overflow-hidden border border-violet-400/45 shadow-[0_0_30px_rgba(139,92,246,0.25)] flex items-center justify-center">
            {/* Stage Background / Uploaded Media */}
            {uploading ? (
              <div className="flex flex-col items-center gap-2 text-cyan-300 text-xs">
                <ImagePlus className="w-8 h-8 animate-pulse" />
                <span>Uploading media...</span>
              </div>
            ) : storyType === 'voice' ? (
              <div className="w-full h-full bg-gradient-to-br from-[#190933] via-[#0B1028] to-[#081F3D] flex flex-col items-center justify-center p-6 gap-4">
                <button
                  type="button"
                  onClick={toggleVoiceRecord}
                  className={`w-20 h-20 rounded-full flex items-center justify-center cursor-pointer shadow-2xl ${
                    recordingVoice ? 'bg-rose-600 animate-pulse' : 'mw-neon-btn border border-cyan-300/40'
                  }`}
                >
                  {recordingVoice ? <Square className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
                </button>
                <span className="text-sm font-semibold text-cyan-200">
                  {recordingVoice
                    ? 'Recording voice status... tap to stop'
                    : mediaUrl
                      ? 'Voice status ready!'
                      : 'Tap mic to record voice status'}
                </span>
                {mediaUrl && <audio src={mediaUrl} controls className="w-full max-w-xs" />}
              </div>
            ) : (storyType === 'image' || storyType === 'video') && mediaUrl ? (
              <div className="w-full h-full bg-black flex items-center justify-center">
                {storyType === 'image' ? (
                  <img
                    src={mediaUrl}
                    alt="Status preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <video src={mediaUrl} controls className="w-full h-full object-contain" />
                )}
              </div>
            ) : (
              <div
                className="w-full h-full relative flex flex-col items-center justify-center p-6 text-center"
                style={{ backgroundColor: selectedPreset.bgColor }}
              >
                {selectedPreset.imageUrl && (
                  <img
                    src={selectedPreset.imageUrl}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover opacity-90"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/65 pointer-events-none" />

                <div className="relative z-10 flex flex-col items-center gap-2 max-w-xs w-full">
                  <BrandMark skin={appSkin} className="w-16 h-16 drop-shadow-2xl" />
                  {overlayEmoji && <div className="text-5xl drop-shadow">{overlayEmoji}</div>}
                  <textarea
                    rows={3}
                    maxLength={320}
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    placeholder="Type status text..."
                    className="w-full bg-transparent text-white placeholder:text-white/60 text-center text-xl font-extrabold font-display drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] focus:outline-none resize-none"
                  />
                  {musicTag && (
                    <div className="px-3 py-1 rounded-full bg-black/60 border border-cyan-300/40 text-xs font-semibold text-cyan-200 flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5" />
                      <span>{musicTag}</span>
                    </div>
                  )}
                </div>

                {overlaySticker && (
                  <div className="relative z-10 mt-4 px-5 py-1.5 rounded-full mw-neon-btn border border-cyan-300/45 text-xs font-extrabold tracking-wide shadow-xl">
                    {overlaySticker}
                  </div>
                )}
              </div>
            )}

            {/* Interactive Freehand Drawing Canvas Overlay */}
            <canvas
              ref={drawCanvasRef}
              width={720}
              height={1080}
              onPointerDown={handleDrawStart}
              onPointerMove={handleDrawMove}
              onPointerUp={handleDrawEnd}
              onPointerLeave={handleDrawEnd}
              className={`absolute inset-0 w-full h-full touch-none ${
                activeTool === 'draw' ? 'cursor-crosshair z-20' : 'pointer-events-none z-10'
              }`}
            />

            {/* Floating Left Vertical Tool Rail matching Add Status Mockup */}
            <div className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-2 p-1.5 rounded-2xl bg-black/55 backdrop-blur-md border border-violet-400/35">
              {(
                [
                  { id: 'text', label: 'Text', glyph: 'Aa' },
                  { id: 'emoji', label: 'Emoji', icon: Smile },
                  { id: 'sticker', label: 'Sticker', icon: Sticker },
                  { id: 'draw', label: 'Draw', icon: Pencil },
                  { id: 'music', label: 'Music', icon: Music },
                ] as const
              ).map((tool) => {
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      if (tool.id === 'music' && activeTool === 'music') {
                        setActiveTool('none');
                      } else {
                        setActiveTool(active ? 'none' : tool.id);
                      }
                    }}
                    className={`w-12 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[0.625rem] font-semibold cursor-pointer transition ${
                      active
                        ? 'mw-neon-btn text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {'glyph' in tool ? (
                      <span className="text-sm font-extrabold leading-none">{tool.glyph}</span>
                    ) : (
                      <tool.icon className="w-4 h-4" />
                    )}
                    <span>{tool.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Tool Sub-Palette */}
            {activeTool !== 'none' && (
              <div className="absolute left-18 right-3 top-3 z-30 mw-neon-card rounded-2xl p-2.5 backdrop-blur-xl space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-cyan-200">
                  <span className="capitalize">{activeTool} Options</span>
                  <button
                    type="button"
                    onClick={() => setActiveTool('none')}
                    className="text-slate-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {activeTool === 'text' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value)}
                      placeholder="Write status text or caption..."
                      className="w-full px-3 py-2 rounded-xl bg-black/45 border border-violet-400/35 text-xs text-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={mentionsText}
                      onChange={(e) => setMentionsText(e.target.value)}
                      placeholder="Mention @username..."
                      className="w-full px-3 py-1.5 rounded-xl bg-black/45 border border-violet-400/25 text-xs text-slate-200 focus:outline-none"
                    />
                  </div>
                )}

                {activeTool === 'emoji' && (
                  <div className="flex flex-wrap gap-1.5">
                    {STUDIO_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setOverlayEmoji(overlayEmoji === em ? null : em)}
                        className={`text-xl p-1 rounded-lg cursor-pointer ${
                          overlayEmoji === em ? 'bg-violet-600/60' : 'hover:bg-white/10'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {activeTool === 'sticker' && (
                  <div className="flex flex-wrap gap-1.5">
                    {STUDIO_STICKERS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setOverlaySticker(overlaySticker === st ? '' : st)}
                        className={`px-2.5 py-1 rounded-full text-[0.7rem] font-bold cursor-pointer ${
                          overlaySticker === st
                            ? 'mw-neon-btn text-white'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}

                {activeTool === 'draw' && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {DRAW_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setDrawColor(c)}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            drawColor === c ? 'border-white scale-110' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={clearDrawingCanvas}
                      className="px-2.5 py-1 rounded-lg bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  </div>
                )}

                {activeTool === 'music' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {STUDIO_MUSIC_TRACKS.map((tr) => (
                        <button
                          key={tr}
                          type="button"
                          onClick={() => setMusicTag(musicTag === tr ? null : tr)}
                          className={`px-2.5 py-1 rounded-full text-[0.7rem] font-semibold cursor-pointer ${
                            musicTag === tr ? 'mw-neon-btn text-white' : 'bg-white/10 text-slate-200'
                          }`}
                        >
                          🎵 {tr}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setStoryType(storyType === 'voice' ? 'text' : 'voice')}
                      className="w-full py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5 text-cyan-300" />
                      <span>{storyType === 'voice' ? 'Back to Visual Status' : 'Record Voice Status Instead'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Controls: Preset Thumbnails + Privacy Bar + Share Status CTA */}
          <div className="px-3 pb-4 pt-1 space-y-2.5 bg-[#070A1D]/90 border-t border-violet-500/25 shrink-0">
            {/* Horizontal Preset Templates + Gallery Upload */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {STUDIO_PRESETS.map((preset) => {
                const selected = storyType === 'text' && activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setStoryType('text');
                      setMediaUrl(null);
                      setActivePresetId(preset.id);
                    }}
                    title={preset.label}
                    className={`w-14 h-14 rounded-xl overflow-hidden shrink-0 border-2 cursor-pointer transition ${
                      selected
                        ? 'border-cyan-300 scale-105 shadow-[0_0_12px_rgba(34,211,238,0.65)]'
                        : 'border-violet-400/35 opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: preset.bgColor }}
                  >
                    {preset.imageUrl ? (
                      <img src={preset.imageUrl} alt={preset.label} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[0.625rem] font-bold text-white px-1 text-center">
                        {preset.label}
                      </div>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload Photo or Video"
                className="w-14 h-14 rounded-xl mw-neon-card border-cyan-400/50 shrink-0 flex flex-col items-center justify-center gap-0.5 text-[0.625rem] font-semibold text-cyan-300 cursor-pointer"
              >
                <ImagePlus className="w-5 h-5" />
                <span>Gallery</span>
              </button>
            </div>

            {/* Privacy Selector Row */}
            <button
              type="button"
              onClick={() => setShowAudienceSheet((v) => !v)}
              className="w-full px-3.5 py-2.5 rounded-2xl mw-neon-card flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4 text-cyan-300" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">My Status</div>
                  <div className="text-[0.6875rem] text-slate-300 truncate">
                    {privacySummaryText}
                  </div>
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />
            </button>

            {showAudienceSheet && (
              <div className="mw-neon-card rounded-2xl p-3 space-y-2">
                <div className="grid grid-cols-3 gap-1.5">
                  {(['everyone', 'contacts', 'selected'] as PrivacyScope[]).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setAudienceScope(scope)}
                      className={`py-1.5 px-2 rounded-xl text-[0.7rem] font-semibold cursor-pointer ${
                        audienceScope === scope
                          ? 'mw-neon-btn text-white'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {scope === 'contacts'
                        ? 'My Contacts'
                        : scope === 'selected'
                          ? 'Selected Only'
                          : 'Everyone'}
                    </button>
                  ))}
                </div>
                {audienceScope === 'selected' && (
                  <div className="max-h-28 overflow-y-auto space-y-1 pt-1">
                    {selectablePeople.length === 0 ? (
                      <p className="text-[0.7rem] text-slate-400">Add a contact first to select specific people.</p>
                    ) : (
                      selectablePeople.map((person) => (
                        <label
                          key={person.userId}
                          className="flex items-center justify-between text-xs py-1 px-2 rounded-lg hover:bg-white/5 cursor-pointer"
                        >
                          <span>{person.name}</span>
                          <input
                            type="checkbox"
                            checked={selectedContactIds.includes(person.userId)}
                            onChange={() => toggleSelectedContact(person.userId)}
                            className="accent-cyan-400"
                          />
                        </label>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Bottom Caption Input Pill + Glowing Purple Send Button (Matches Step 4 Mockup) */}
            <div className="flex items-center gap-2 pt-1">
              <div className="flex-1 min-w-0 flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#131530] border border-violet-500/40">
                <button
                  type="button"
                  onClick={() => setActiveTool(activeTool === 'emoji' ? 'none' : 'emoji')}
                  aria-label="Emoji"
                  className="text-slate-300 hover:text-white cursor-pointer shrink-0"
                >
                  <Smile className="w-5 h-5" />
                </button>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add a caption..."
                  className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={submitting || uploading}
                onClick={() => void handleCreateStory()}
                aria-label="Send Status"
                className="w-12 h-12 rounded-full bg-gradient-to-tr from-violet-600 to-purple-500 border border-purple-300/60 text-white shadow-[0_0_22px_rgba(147,51,234,0.7)] flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0 hover:scale-105 transition-transform"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Story Viewer */}
      {activeViewingStory && viewingGroup && (
        <div className="fixed inset-0 z-50 bg-[#050611] text-white flex flex-col">
          <div className="px-4 pt-4 flex items-center gap-1.5">
            {viewingGroup.map((item, idx) => (
              <div key={item.id} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
                <div
                  className={`h-full bg-gradient-to-r from-fuchsia-400 to-cyan-300 transition-all ${idx <= viewingIndex ? 'w-full' : 'w-0'}`}
                />
              </div>
            ))}
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Avatar
                name={
                  activeViewingStory.userId === currentUser.id
                    ? currentUser.name
                    : activeViewingStory.author?.name || 'User'
                }
                avatarUrl={
                  activeViewingStory.userId === currentUser.id
                    ? currentUser.avatarUrl
                    : activeViewingStory.author?.avatarUrl
                }
                size="sm"
                ring={isGoldSkin ? 'gold' : 'neon'}
              />
              <div>
                <div className="text-sm font-semibold">
                  {activeViewingStory.userId === currentUser.id
                    ? 'My Status'
                    : activeViewingStory.author?.name}
                </div>
                <div className="text-xs text-slate-300 flex items-center gap-1.5">
                  <span className="font-mono-tabular">
                    {formatTimeShort(activeViewingStory.createdAt)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <Clock className="w-3 h-3 text-cyan-300" />
                  <span>{formatRemainingHours(activeViewingStory.expiresAt)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleShareStory(activeViewingStory)}
                className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                title="Share status"
              >
                <Share2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewingGroup(null)}
                className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 relative flex items-center justify-center px-6 overflow-hidden">
            {viewingIndex > 0 && (
              <button
                type="button"
                onClick={() => navigateStory(-1)}
                aria-label="Previous story"
                className="absolute left-3 z-10 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {activeViewingStory.type === 'text' ? (
              <div
                className="max-w-lg w-full rounded-3xl p-10 min-h-[320px] flex flex-col items-center justify-center text-center gap-3 border border-violet-400/40 shadow-2xl"
                style={{ backgroundColor: activeViewingStory.bgColor || '#3B0764' }}
              >
                <p className="text-2xl font-bold leading-relaxed whitespace-pre-wrap">
                  {activeViewingStory.text}
                </p>
                {activeViewingStory.mentions && activeViewingStory.mentions.length > 0 && (
                  <p className="text-xs text-cyan-200 font-medium">
                    Mentions: {activeViewingStory.mentions.join(' ')}
                  </p>
                )}
              </div>
            ) : activeViewingStory.type === 'image' && activeViewingStory.mediaUrl ? (
              <img
                src={activeViewingStory.mediaUrl}
                alt="Story"
                referrerPolicy="no-referrer"
                className="max-h-[70vh] max-w-full object-contain rounded-2xl"
              />
            ) : activeViewingStory.type === 'voice' && activeViewingStory.mediaUrl ? (
              <div className="p-8 rounded-3xl mw-neon-card max-w-md w-full flex flex-col items-center gap-4">
                <Mic className="w-10 h-10 text-cyan-300" />
                <p className="text-sm font-semibold">Voice Status</p>
                <audio src={activeViewingStory.mediaUrl} controls autoPlay className="w-full" />
              </div>
            ) : activeViewingStory.mediaUrl ? (
              <video
                src={activeViewingStory.mediaUrl}
                controls
                autoPlay
                className="max-h-[70vh] max-w-full rounded-2xl"
              />
            ) : null}

            {viewingIndex < viewingGroup.length - 1 && (
              <button
                type="button"
                onClick={() => navigateStory(1)}
                aria-label="Next story"
                className="absolute right-3 z-10 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="p-4 flex flex-col items-center gap-3">
            {activeViewingStory.caption && (
              <p className="text-sm text-center max-w-lg text-slate-100">
                {activeViewingStory.caption}
              </p>
            )}
            {statusFeedback && (
              <p className="text-xs text-cyan-300 font-semibold">{statusFeedback}</p>
            )}

            {activeViewingStory.userId === currentUser.id ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowViewersDrawer((v) => !v)}
                  className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-cyan-300" />
                  <span>
                    Viewed by {activeViewingStory.viewers.length} ·{' '}
                    {activeViewingStory.reactions?.length || 0} reactions
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteStory(activeViewingStory.id)}
                  className="p-2 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="w-full max-w-lg space-y-2.5">
                <div className="flex items-center justify-center gap-2">
                  {STORY_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleReactStory(activeViewingStory.id, emoji)}
                      className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-lg flex items-center justify-center cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!replyText.trim()) return;
                    const preview =
                      activeViewingStory.text || activeViewingStory.caption || 'Status update';
                    onReplyStoryDm(activeViewingStory.userId, preview, replyText.trim());
                    setReplyText('');
                    setStatusFeedback('Reply sent to DM!');
                    setTimeout(() => setStatusFeedback(null), 1800);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Reply to status..."
                    className="flex-1 px-4 py-2 rounded-full mw-neon-card text-sm text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-full mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Reply</span>
                  </button>
                </form>
              </div>
            )}
          </div>

          {showViewersDrawer && activeViewingStory.userId === currentUser.id && (
            <div className="mw-neon-card text-slate-100 rounded-t-3xl p-5 max-h-64 overflow-y-auto border-t border-violet-500/35">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Users className="w-4 h-4 text-cyan-300" />
                  <span>Viewed by ({activeViewingStory.viewers.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowViewersDrawer(false)}
                  className="text-xs text-slate-300 cursor-pointer"
                >
                  Close
                </button>
              </div>
              {activeViewingStory.viewers.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">No views yet.</p>
              ) : (
                <div className="divide-y divide-white/10">
                  {activeViewingStory.viewers.map((v) => (
                    <div key={v.userId} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={v.name} avatarUrl={v.avatarUrl} size="sm" ring="neon" />
                        <div>
                          <div className="text-sm font-semibold">{v.name}</div>
                          <div className="text-xs font-mono-tabular text-slate-400">
                            {formatBDPhoneDisplay(v.phone)}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-mono-tabular text-slate-400">
                        {formatTimeShort(v.viewedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
