import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Ban,
  CalendarPlus,
  Camera,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronRight,
  Copy,
  Crown,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileText,
  Film,
  Flag,
  Forward,
  Gem,
  Gift,
  Headphones,
  Image as ImageIcon,
  Info,
  Languages,
  ListChecks,
  Lock,
  MailCheck,
  MapPin,
  Mic,
  MoreVertical,
  Music,
  Palette,
  Paperclip,
  Pause,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Pin,
  Play,
  Plus,
  Reply,
  Search,
  Send,
  Settings,
  Smile,
  Sparkles,
  Star,
  Sticker,
  Timer,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatUserPref,
  ContactEntry,
  ConversationSummary,
  CustomSticker,
  GroupChat,
  MessageAttachment,
  PublicUserView,
  UserProfile,
} from '../types/chat';
import { apiRequest, uploadAttachment } from '../utils/api';
import { renderFormattedMessageText } from '../utils/formatText';
import {
  compressImageForLowData,
  getVoiceAudioConstraints,
  getVoiceRecorderOptions,
  isUltraLowDataPreferred,
} from '../utils/lowData';
import {
  formatBDPhoneDisplay,
  formatDuration,
  formatFileSize,
  formatRelativeLastSeen,
  formatTimeShort,
} from '../utils/phone';
import { Avatar } from './BrandMark';
import { WALLPAPER_ASSETS, resolveAppSkin } from '../utils/themeSkin';
import {
  ContactCardModal,
  EventCreatorModal,
  ForwardModal,
  GroupSettingsDrawer,
  MessageInfoModal,
  PollCreatorModal,
  StickerCreatorModal,
} from './ChatModals';
import { PeerProfileModal } from './PeerProfileModal';
import { SaveContactModal } from './SaveContactModal';
import { VoiceNoteBubble } from './VoiceNoteBubble';
import { WhatsAppCameraModal } from './WhatsAppCameraModal';

interface ChatPaneProps {
  currentUser: UserProfile;
  token: string;
  peer?: PublicUserView | null;
  group?: GroupChat | null;
  messages: ChatMessage[];
  conversations: ConversationSummary[];
  groups: GroupChat[];
  contacts: ContactEntry[];
  isPeerTyping: boolean;
  typingUserNames?: string[];
  onBack?: () => void;
  onSendPayload: (payload: {
    text: string;
    attachment?: MessageAttachment;
    location?: ChatMessage['location'];
    contactCard?: ChatMessage['contactCard'];
    sticker?: ChatMessage['sticker'];
    gif?: ChatMessage['gif'];
    poll?: ChatMessage['poll'];
    event?: ChatMessage['event'];
    replyTo?: ChatMessage['replyTo'];
    forwarded?: boolean;
    mentions?: string[];
    viewOnce?: boolean;
  }) => void;
  onForwardMessagesTo: (
    target: { type: 'dm'; id: string } | { type: 'group'; id: string },
    msgs: ChatMessage[],
  ) => void;
  onTypingChange: (isTyping: boolean) => void;
  onStartCall: (peer: PublicUserView, type: 'audio' | 'video') => void;
  onStartGroupCall: (group: GroupChat, type: 'audio' | 'video') => void;
  onQuickAddContact: (peer: PublicUserView) => void;
  onReplyPrivately: (senderId: string, msg: ChatMessage) => void;
  onMessagesMutated: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onGroupUpdated: (group: GroupChat) => void;
  onOpenNewGroup?: () => void;
  onContactSaved?: (contact: ContactEntry) => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

const EMOJI_CATALOG = [
  { char: '😀', name: 'smile grin happy' },
  { char: '😂', name: 'laugh joy lol' },
  { char: '😍', name: 'love heart eyes' },
  { char: '🥰', name: 'warm love' },
  { char: '😎', name: 'cool sunglasses' },
  { char: '😭', name: 'cry sad' },
  { char: '🙏', name: 'thanks pray please' },
  { char: '👍', name: 'thumbs up like ok' },
  { char: '❤️', name: 'heart red love' },
  { char: '🔥', name: 'fire lit hot' },
  { char: '🎉', name: 'party celebrate' },
  { char: '👏', name: 'clap bravo' },
  { char: '🤝', name: 'handshake deal' },
  { char: '✅', name: 'check done yes' },
  { char: '⚡', name: 'fast bolt' },
  { char: '🇧🇩', name: 'bangladesh bd flag' },
];

const GIF_CATALOG = [
  { id: 'gif-hi', title: 'Salam / Wave Hi', emoji: '👋', accent: '#065F46' },
  { id: 'gif-cheers', title: 'Party Celebration', emoji: '🎉', accent: '#7C2D12' },
  { id: 'gif-tea', title: 'Cha Break', emoji: '☕', accent: '#78350F' },
  { id: 'gif-rocket', title: 'On My Way!', emoji: '🚀', accent: '#1E3A8A' },
  { id: 'gif-love', title: 'Sending Love', emoji: '💚', accent: '#047857' },
  { id: 'gif-ok', title: '100% Agreed', emoji: '💯', accent: '#4C1D95' },
];

const WALLPAPER_CLASSES: Record<string, string> = {
  default: 'mw-cosmic-bg',
  'purple-blue': 'mw-cosmic-bg',
  'black-gold': 'bg-[#070605]',
  emerald: 'bg-gradient-to-b from-emerald-950/90 to-[#060916]',
  midnight: 'bg-gradient-to-b from-slate-950 to-[#050611]',
  warm: 'bg-gradient-to-b from-amber-950/50 to-[#090812]',
  ocean: 'bg-gradient-to-b from-sky-950/75 to-[#060918]',
};

const BUBBLE_THEME: Record<string, string> = {
  'purple-blue':
    'bg-gradient-to-br from-[#5b21b6] via-[#4f46e5] to-[#1d4ed8] text-white shadow-[0_2px_10px_rgba(79,70,229,0.28)]',
  'black-gold':
    'bg-gradient-to-br from-[#92400e] via-[#b45309] to-[#78350f] text-white shadow-md',
  emerald:
    'bg-gradient-to-br from-[#5b21b6] via-[#4f46e5] to-[#1d4ed8] text-white shadow-[0_2px_10px_rgba(79,70,229,0.28)]',
  ocean: 'bg-gradient-to-br from-sky-700 to-cyan-600 text-white shadow-md',
  indigo: 'bg-gradient-to-br from-indigo-700 to-violet-700 text-white shadow-md',
  sunset: 'bg-gradient-to-br from-rose-700 to-amber-600 text-white shadow-md',
  slate: 'bg-[#2a2d45] text-white shadow-md',
};

const WA_DOODLE_BG_URL =
  `url("data:image/svg+xml,%3Csvg width='220' height='220' viewBox='0 0 220 220' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%238b5cf6' stroke-opacity='0.09' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M24 30h24a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H34l-8 7v-7h-2a6 6 0 0 1-6-6V36a6 6 0 0 1 6-6z'/%3E%3Ccircle cx='104' cy='34' r='11'/%3E%3Cpath d='M99 36c2 3 8 3 10 0M100 31h.01M108 31h.01'/%3E%3Cpath d='M168 24l3 7h8l-6 5 2 8-7-5-7 5 2-8-6-5h8z'/%3E%3Cpath d='M36 106c-6-6-16 0-12 9 3 6 12 11 12 11s9-5 12-11c4-9-6-15-12-9z'/%3E%3Crect x='92' y='96' width='26' height='18' rx='4'/%3E%3Ccircle cx='105' cy='105' r='4'/%3E%3Cpath d='M166 112v-16l18-5v16'/%3E%3Ccircle cx='162' cy='112' r='4'/%3E%3Ccircle cx='180' cy='107' r='4'/%3E%3Cpath d='M28 176l10-12 10 12M38 164v22'/%3E%3Ccircle cx='108' cy='174' r='12'/%3E%3Cpath d='M108 168v6l4 3'/%3E%3Cpath d='M162 178h24a5 5 0 0 0 0-10 8 8 0 0 0-15-2 6 6 0 0 0-9 12z'/%3E%3C/g%3E%3C/svg%3E")`;

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const REACTION_EMOJI_EXTENDED = [
  '👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '👏',
  '😍', '🥰', '😘', '😊', '🤣', '😅', '😭', '😤',
  '😡', '🤯', '🤔', '🤗', '🥳', '😎', '🤩', '😇',
  '🤝', '🙌', '👌', '✌️', '💪', '🫶', '💯', '✨',
  '🎉', '🎊', '🌹', '💐', '⭐', '🌟', '⚡', '💥',
  '💔', '🤍', '💜', '💙', '💚', '🖤', '👑', '✅',
];

function MessageTicks({ status }: { status: ChatMessage['status'] }) {
  if (status === 'sent') {
    return <Check className="w-3.5 h-3.5 opacity-60" aria-label="Sent" />;
  }
  if (status === 'delivered') {
    return <CheckCheck className="w-3.5 h-3.5 opacity-70" aria-label="Delivered" />;
  }
  return <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" aria-label="Seen" />;
}

export function ChatPane({
  currentUser,
  token,
  peer,
  group,
  messages,
  conversations,
  groups,
  contacts,
  isPeerTyping,
  typingUserNames = [],
  onBack,
  onSendPayload,
  onForwardMessagesTo,
  onTypingChange,
  onStartCall,
  onStartGroupCall,
  onQuickAddContact,
  onReplyPrivately,
  onMessagesMutated,
  onUserUpdated,
  onGroupUpdated,
  onOpenNewGroup,
  onContactSaved,
  onRegisterBackHandler,
}: ChatPaneProps) {
  const chatKey = group ? `group:${group.id}` : peer?.id || '';
  const chatPref: ChatUserPref = currentUser.chatPrefs[chatKey] || {};

  const [draft, setDraft] = useState(chatPref.draft || '');
  const [pendingAttachment, setPendingAttachment] = useState<MessageAttachment | null>(null);
  const [hdMedia, setHdMedia] = useState(false);
  const [viewOnceMode, setViewOnceMode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [failedVoiceUpload, setFailedVoiceUpload] = useState<{
    blob: Blob;
    filename: string;
    duration: number;
    viewOnce: boolean;
    replyTo?: ChatMessage['replyTo'];
  } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Rich messaging UI state
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [msgSearch, setMsgSearch] = useState('');
  const [showStarredOnly, setShowStarredOnly] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPage, setMenuPage] = useState<'main' | 'more' | 'mute' | 'disappearing' | 'theme'>('main');
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [trayTab, setTrayTab] = useState<'none' | 'emoji' | 'gif' | 'sticker'>('none');
  const [traySearch, setTraySearch] = useState('');
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);

  // Modals
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null);
  const [forwardMessages, setForwardMessages] = useState<ChatMessage[] | null>(null);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [showContactCardModal, setShowContactCardModal] = useState(false);
  const [showStickerCreator, setShowStickerCreator] = useState(false);
  const [showGroupDrawer, setShowGroupDrawer] = useState(false);
  const [showPeerProfile, setShowPeerProfile] = useState(false);
  const [peerProfileInitialMedia, setPeerProfileInitialMedia] = useState(false);
  const [showSaveContactModal, setShowSaveContactModal] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [deletePromptMsgs, setDeletePromptMsgs] = useState<ChatMessage[] | null>(null);
  const [viewOnceMedia, setViewOnceMedia] = useState<ChatMessage | null>(null);

  // Voice Recording (Waveform + Pause/Resume + 1-View)
  const [recordingType, setRecordingType] = useState<'voice' | 'video' | null>(null);
  const [voicePaused, setVoicePaused] = useState(false);
  const [voiceViewOnce, setVoiceViewOnce] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [waveBars, setWaveBars] = useState<number[]>(() => new Array(28).fill(4));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const waveIntervalRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const voicePausedRef = useRef<boolean>(false);
  const voiceViewOnceRef = useRef<boolean>(false);
  const cancelVoiceRef = useRef<boolean>(false);

  // Live Location Tracking (#79)
  const liveWatchRef = useRef<number | null>(null);

  // Swipe-to-Reply & Quick Reaction Bar state (#19, #24–#26)
  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [swipingMsgId, setSwipingMsgId] = useState<string | null>(null);
  const [swipeDeltaX, setSwipeDeltaX] = useState(0);
  const lastTypingEmitRef = useRef<number>(0);
  const [renderLimit, setRenderLimit] = useState<number>(80);
  const [reactionBarMsgId, setReactionBarMsgId] = useState<string | null>(null);
  const [reactionEmojiPickerMsgId, setReactionEmojiPickerMsgId] = useState<string | null>(null);
  const [reactionDetailsMsgId, setReactionDetailsMsgId] = useState<string | null>(null);
  const [reactionDetailsFilter, setReactionDetailsFilter] = useState<string>('ALL');
  const [mediaPreviewOpen, setMediaPreviewOpen] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const draftSyncTimerRef = useRef<number | null>(null);
  const draftEpochRef = useRef<number>(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    draftEpochRef.current += 1;
    if (draftSyncTimerRef.current) {
      window.clearTimeout(draftSyncTimerRef.current);
      draftSyncTimerRef.current = null;
    }
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    let storedDraft = '';
    try {
      storedDraft = localStorage.getItem(`mw_draft_${chatKey}`) || '';
    } catch {
      storedDraft = '';
    }
    setDraft(storedDraft || currentUser.chatPrefs[chatKey]?.draft || '');
    setRenderLimit(80);
    setSelectedIds([]);
    setReplyTarget(null);
    setEditingMsg(null);
    setSearchOpen(false);
    setMsgSearch('');
    setShowStarredOnly(false);
    setMenuOpen(false);
    setMenuPage('main');
    setShowPeerProfile(false);
    setPeerProfileInitialMedia(false);
    setShowSaveContactModal(false);
    return () => {
      if (draftSyncTimerRef.current) {
        window.clearTimeout(draftSyncTimerRef.current);
        draftSyncTimerRef.current = null;
      }
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    };
  }, [chatKey]);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const handler = (): boolean => {
      if (showSaveContactModal) {
        setShowSaveContactModal(false);
        return true;
      }
      if (showPeerProfile) {
        setShowPeerProfile(false);
        setPeerProfileInitialMedia(false);
        return true;
      }
      if (showGroupDrawer) {
        setShowGroupDrawer(false);
        return true;
      }
      if (showCameraModal) {
        setShowCameraModal(false);
        return true;
      }
      if (showPollModal) {
        setShowPollModal(false);
        return true;
      }
      if (showEventModal) {
        setShowEventModal(false);
        return true;
      }
      if (showContactCardModal) {
        setShowContactCardModal(false);
        return true;
      }
      if (showStickerCreator) {
        setShowStickerCreator(false);
        return true;
      }
      if (forwardMessages) {
        setForwardMessages(null);
        return true;
      }
      if (infoMessage) {
        setInfoMessage(null);
        return true;
      }
      if (deletePromptMsgs) {
        setDeletePromptMsgs(null);
        return true;
      }
      if (viewOnceMedia) {
        setViewOnceMedia(null);
        return true;
      }
      if (lightboxUrl) {
        setLightboxUrl(null);
        return true;
      }
      if (menuOpen) {
        if (menuPage !== 'main') {
          setMenuPage('main');
        } else {
          setMenuOpen(false);
        }
        return true;
      }
      if (attachMenuOpen) {
        setAttachMenuOpen(false);
        return true;
      }
      if (trayTab !== 'none') {
        setTrayTab('none');
        return true;
      }
      if (searchOpen) {
        setSearchOpen(false);
        setMsgSearch('');
        return true;
      }
      if (reactionDetailsMsgId) {
        setReactionDetailsMsgId(null);
        return true;
      }
      if (reactionEmojiPickerMsgId) {
        setReactionEmojiPickerMsgId(null);
        return true;
      }
      if (reactionBarMsgId) {
        setReactionBarMsgId(null);
        return true;
      }
      if (selectedIds.length > 0) {
        setSelectedIds([]);
        return true;
      }
      return false;
    };
    onRegisterBackHandler(handler);
    return () => onRegisterBackHandler(null);
  }, [
    onRegisterBackHandler,
    showSaveContactModal,
    showPeerProfile,
    showGroupDrawer,
    showCameraModal,
    showPollModal,
    showEventModal,
    showContactCardModal,
    showStickerCreator,
    forwardMessages,
    infoMessage,
    deletePromptMsgs,
    viewOnceMedia,
    lightboxUrl,
    menuOpen,
    menuPage,
    attachMenuOpen,
    trayTab,
    searchOpen,
    reactionDetailsMsgId,
    reactionEmojiPickerMsgId,
    reactionBarMsgId,
    selectedIds.length,
  ]);

  useEffect(() => {
    if (!uploadError || failedVoiceUpload) return;
    const t = window.setTimeout(() => setUploadError(null), 4500);
    return () => window.clearTimeout(t);
  }, [uploadError, failedVoiceUpload]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [messages.length, chatKey]);

  useEffect(() => {
    return () => {
      if (liveWatchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(liveWatchRef.current);
      }
    };
  }, []);

  async function updatePref(patch: Partial<ChatUserPref>, epochGuard?: number) {
    const res = await apiRequest<{ user: UserProfile }>('/api/me/chat-prefs', {
      method: 'PATCH',
      token,
      body: { chatKey, patch },
    });
    if (epochGuard !== undefined && epochGuard !== draftEpochRef.current) {
      return;
    }
    onUserUpdated(res.user);
  }

  function clearDraftNow() {
    draftEpochRef.current += 1;
    if (draftSyncTimerRef.current) {
      window.clearTimeout(draftSyncTimerRef.current);
      draftSyncTimerRef.current = null;
    }
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    lastTypingEmitRef.current = 0;
    setDraft('');
    onTypingChange(false);
    try {
      localStorage.removeItem(`mw_draft_${chatKey}`);
    } catch {
      // ignore
    }
  }

  function handleDraftChange(val: string) {
    setDraft(val);
    const now = Date.now();
    if (now - lastTypingEmitRef.current > 2500) {
      lastTypingEmitRef.current = now;
      onTypingChange(true);
    }
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      lastTypingEmitRef.current = 0;
      onTypingChange(false);
    }, 1800);

    try {
      if (val) {
        localStorage.setItem(`mw_draft_${chatKey}`, val);
      } else {
        localStorage.removeItem(`mw_draft_${chatKey}`);
      }
    } catch {
      // ignore
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setFailedVoiceUpload(null);
    setUploading(true);
    try {
      const ultraLow = isUltraLowDataPreferred(currentUser);
      const prepared = await compressImageForLowData(file, {
        isHd: hdMedia,
        ultraLowData: ultraLow,
      });
      const attachment = await uploadAttachment(prepared.blob, token, {
        filename: prepared.filename,
        isHd: hdMedia,
      });
      setPendingAttachment(attachment);
      setMediaPreviewOpen(true);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function retryVoiceUpload() {
    if (!failedVoiceUpload || uploading) return;
    const item = failedVoiceUpload;
    setUploadError(null);
    setUploading(true);
    try {
      const att = await uploadAttachment(item.blob, token, {
        filename: item.filename,
        isVoiceNote: true,
        isHd: hdMedia,
        durationSeconds: Math.max(1, item.duration),
      });
      onSendPayload({
        text: '',
        attachment: att,
        viewOnce: item.viewOnce,
        replyTo: item.replyTo,
      });
      setFailedVoiceUpload(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Recording upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editingMsg) {
      if (!draft.trim()) return;
      await apiRequest(`/api/messages/${editingMsg.id}`, {
        method: 'PATCH',
        token,
        body: { text: draft.trim() },
      });
      setEditingMsg(null);
      clearDraftNow();
      onMessagesMutated();
      return;
    }

    if (!draft.trim() && !pendingAttachment) return;
    const mentions = Array.from(draft.matchAll(/@([a-zA-Z0-9_.\u0980-\u09FF]+)/g)).map(
      (m) => `@${m[1]}`,
    );

    onSendPayload({
      text: draft.trim(),
      attachment: pendingAttachment || undefined,
      replyTo: replyTarget
        ? {
            id: replyTarget.id,
            senderId: replyTarget.senderId,
            senderName: replyTarget.senderName || peer?.name || 'User',
            text: replyTarget.text || replyTarget.attachment?.originalName || 'Media',
            attachmentKind: replyTarget.attachment?.kind,
          }
        : undefined,
      mentions: mentions.length > 0 ? mentions : undefined,
      viewOnce: viewOnceMode && Boolean(pendingAttachment),
    });

    setPendingAttachment(null);
    setReplyTarget(null);
    setViewOnceMode(false);
    clearDraftNow();
    textareaRef.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
    });
  }

  async function startRecording(type: 'voice' | 'video') {
    if (type === 'video') {
      setShowCameraModal(true);
      return;
    }
    if (recordingType) {
      cancelVoiceRef.current = false;
      recorderRef.current?.stop();
      return;
    }
    setUploadError(null);
    cancelVoiceRef.current = false;
    voicePausedRef.current = false;
    voiceViewOnceRef.current = false;
    setVoicePaused(false);
    setVoiceViewOnce(false);
    setWaveBars(new Array(28).fill(4));

    try {
      const ultraLow = isUltraLowDataPreferred(currentUser);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: getVoiceAudioConstraints(),
      });
      recStreamRef.current = stream;

      // Live audio waveform analyzer
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        waveIntervalRef.current = window.setInterval(() => {
          if (voicePausedRef.current) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) sum += data[i];
          const avg = sum / Math.max(1, data.length);
          const height = Math.max(3, Math.min(26, Math.round((avg / 140) * 24) + 3));
          setWaveBars((prev) => [...prev.slice(1), height]);
        }, 75);
      } catch {
        waveIntervalRef.current = window.setInterval(() => {
          if (voicePausedRef.current) return;
          setWaveBars((prev) => [...prev.slice(1), 6 + Math.floor(Math.random() * 14)]);
        }, 120);
      }

      const preferredAudioTypes = [
        'audio/webm;codecs=opus',
        'audio/ogg;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const supportedMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredAudioTypes.find((t) => MediaRecorder.isTypeSupported(t)) || ''
          : '';
      const recOptions = getVoiceRecorderOptions(supportedMime, ultraLow);
      let rec: MediaRecorder;
      try {
        rec = Object.keys(recOptions).length > 0
          ? new MediaRecorder(stream, recOptions)
          : new MediaRecorder(stream);
      } catch {
        rec = supportedMime
          ? new MediaRecorder(stream, { mimeType: supportedMime })
          : new MediaRecorder(stream);
      }
      recChunksRef.current = [];
      let duration = 0;
      setRecSeconds(0);
      recTimerRef.current = window.setInterval(() => {
        if (voicePausedRef.current) return;
        duration += 1;
        setRecSeconds(duration);
      }, 1000);

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        if (recTimerRef.current) window.clearInterval(recTimerRef.current);
        if (waveIntervalRef.current) window.clearInterval(waveIntervalRef.current);
        audioCtxRef.current?.close().catch(() => {});
        audioCtxRef.current = null;
        stream.getTracks().forEach((t) => t.stop());
        recStreamRef.current = null;
        setRecordingType(null);
        setVoicePaused(false);
        voicePausedRef.current = false;

        if (cancelVoiceRef.current) {
          cancelVoiceRef.current = false;
          setVoiceViewOnce(false);
          voiceViewOnceRef.current = false;
          return;
        }

        const isViewOnceVoice = voiceViewOnceRef.current;
        setVoiceViewOnce(false);
        voiceViewOnceRef.current = false;

        const actualMime =
          (rec.mimeType && rec.mimeType.startsWith('audio/') ? rec.mimeType : '') ||
          (supportedMime && supportedMime.startsWith('audio/') ? supportedMime : '') ||
          'audio/webm';
        const ext = actualMime.includes('ogg')
          ? 'ogg'
          : actualMime.includes('mp4')
            ? 'm4a'
            : 'webm';
        const blob = new Blob(recChunksRef.current, { type: actualMime });
        if (blob.size < 100) return;
        const voiceFilename = `voice-note.${ext}`;
        const voiceReplyTo = replyTarget
          ? {
              id: replyTarget.id,
              senderId: replyTarget.senderId,
              senderName: replyTarget.senderName || peer?.name || 'User',
              text: replyTarget.text || replyTarget.attachment?.originalName || 'Media',
              attachmentKind: replyTarget.attachment?.kind,
            }
          : undefined;
        setFailedVoiceUpload(null);
        setUploading(true);
        try {
          const att = await uploadAttachment(blob, token, {
            filename: voiceFilename,
            isVoiceNote: true,
            isHd: hdMedia,
            durationSeconds: Math.max(1, duration),
          });
          onSendPayload({
            text: '',
            attachment: att,
            viewOnce: isViewOnceVoice,
            replyTo: voiceReplyTo,
          });
          setReplyTarget(null);
        } catch (err) {
          setFailedVoiceUpload({
            blob,
            filename: voiceFilename,
            duration: Math.max(1, duration),
            viewOnce: isViewOnceVoice,
            replyTo: voiceReplyTo,
          });
          setUploadError(err instanceof Error ? err.message : 'Recording upload failed.');
        } finally {
          setUploading(false);
        }
      };

      recorderRef.current = rec;
      rec.start(150);
      setRecordingType('voice');
    } catch {
      setUploadError('Allow microphone permission.');
    }
  }

  function togglePauseVoiceRecording() {
    const rec = recorderRef.current;
    if (!rec) return;
    if (voicePausedRef.current) {
      if (rec.state === 'paused') rec.resume();
      voicePausedRef.current = false;
      setVoicePaused(false);
    } else {
      if (rec.state === 'recording') rec.pause();
      voicePausedRef.current = true;
      setVoicePaused(true);
    }
  }

  async function executeDeleteMessages(msgs: ChatMessage[], mode: 'me' | 'everyone') {
    for (const m of msgs) {
      await apiRequest(`/api/messages/${m.id}?mode=${mode}`, { method: 'DELETE', token });
    }
    setDeletePromptMsgs(null);
    setReactionBarMsgId(null);
    setSelectedIds([]);
    onMessagesMutated();
  }

  function handleSendLocation(isLive: boolean) {
    setAttachMenuOpen(false);
    if (!navigator.geolocation) {
      onSendPayload({
        text: isLive ? 'Live Location Shared' : 'Location Shared',
        location: {
          lat: 23.8103,
          lng: 90.4125,
          label: 'Dhaka, Bangladesh',
          isLive,
          liveExpiresAt: isLive ? Date.now() + 3600000 : undefined,
        },
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onSendPayload({
          text: isLive ? 'Live Location (60m)' : 'Current Location',
          location: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: isLive ? 'Live GPS Location' : 'Pinned Location',
            isLive,
            liveExpiresAt: isLive ? Date.now() + 3600000 : undefined,
          },
        });
      },
      () => {
        onSendPayload({
          text: 'Location Shared',
          location: { lat: 23.8103, lng: 90.4125, label: 'Dhaka, Bangladesh', isLive },
        });
      },
    );
  }

  async function handleTranslate(msg: ChatMessage) {
    if (!msg.text) return;
    setTranslatingId(msg.id);
    try {
      const res = await apiRequest<{ translated: string }>('/api/ai/translate', {
        method: 'POST',
        token,
        body: { text: msg.text, targetLanguage: 'Bengali / English' },
      });
      setTranslatedMap((p) => ({ ...p, [msg.id]: res.translated }));
    } catch {
      setTranslatedMap((p) => ({ ...p, [msg.id]: 'Translation unavailable (check AI key).' }));
    } finally {
      setTranslatingId(null);
    }
  }

  function handleExportChat(format: 'txt' | 'json') {
    const title = group ? group.name : peer?.name || 'chat';
    const content =
      format === 'json'
        ? JSON.stringify(messages, null, 2)
        : messages
            .map(
              (m) =>
                `[${new Date(m.createdAt).toLocaleString()}] ${m.senderName || m.senderId}: ${
                  m.text || m.attachment?.originalName || ''
                }`,
            )
            .join('\n');
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/\s+/g, '_')}_export.${format}`;
    a.click();
    setMenuOpen(false);
  }

  const pinnedMessages = useMemo(() => messages.filter((m) => m.pinned && !m.deletedForEveryone), [messages]);
  const visibleMessages = useMemo(() => {
    let list = messages;
    if (showStarredOnly) {
      list = list.filter((m) => m.starredBy?.includes(currentUser.id));
    }
    if (msgSearch.trim()) {
      const q = msgSearch.toLowerCase();
      list = list.filter(
        (m) =>
          m.text.toLowerCase().includes(q) ||
          m.attachment?.originalName.toLowerCase().includes(q),
      );
    }
    return list;
  }, [messages, showStarredOnly, msgSearch, currentUser.id]);

  const mentionMatches = useMemo(() => {
    const match = draft.match(/@([a-zA-Z0-9_]*)$/);
    if (!match) return [];
    const q = match[1].toLowerCase();
    const candidates = group?.members || (peer ? [peer] : []);
    return candidates
      .filter((u) => u.name.toLowerCase().includes(q) || (u.username || '').toLowerCase().includes(q))
      .slice(0, 5);
  }, [draft, group, peer]);

  const title = group ? group.name : peer?.name || '';
  const avatarUrl = group ? group.avatarUrl : peer?.avatarUrl;
  const subtitle = group
    ? typingUserNames.length > 0
      ? `${typingUserNames.join(', ')} typing...`
      : `${group.memberIds.length} members${group.announcementOnly ? ' · Announcements' : ''}`
    : isPeerTyping
      ? 'typing...'
      : peer?.canViewOnline && peer.isOnline
        ? 'online'
        : peer?.canViewLastSeen && peer.lastSeen
          ? formatRelativeLastSeen(peer.lastSeen)
          : peer
            ? formatBDPhoneDisplay(peer.phone)
            : '';

  const appSkin = resolveAppSkin(currentUser.chatTheme);
  const isGoldSkin = appSkin === 'black-gold';
  const wallpaperKey = chatPref.wallpaper || currentUser.globalWallpaper || 'default';
  const isCustomImageWallpaper =
    wallpaperKey.startsWith('/api/') ||
    wallpaperKey.startsWith('http') ||
    wallpaperKey.startsWith('data:');
  const resolvedWallpaperImageUrl = isCustomImageWallpaper
    ? wallpaperKey
    : wallpaperKey === 'black-gold' || (wallpaperKey === 'default' && isGoldSkin)
      ? WALLPAPER_ASSETS['black-gold']
      : wallpaperKey === 'default' || wallpaperKey === 'purple-blue'
        ? WALLPAPER_ASSETS['purple-blue']
        : null;
  const wallpaperClass = WALLPAPER_CLASSES[wallpaperKey] || WALLPAPER_CLASSES.default;
  const myBubbleClass =
    BUBBLE_THEME[
      currentUser.chatTheme === 'emerald' ? appSkin : currentUser.chatTheme
    ] || BUBBLE_THEME[appSkin];
  const isBlocked = Boolean(peer && currentUser.blockedUserIds.includes(peer.id));
  const groupCanSend =
    !group ||
    group.permissions.sendMessages === 'all' ||
    group.adminIds.includes(currentUser.id);

  async function toggleReaction(messageId: string, emoji: string) {
    setReactionBarMsgId(null);
    setReactionEmojiPickerMsgId(null);
    try {
      await apiRequest(`/api/messages/${messageId}/react`, {
        method: 'POST',
        token,
        body: { emoji },
      });
      onMessagesMutated();
    } catch {
      // Keep UI responsive; websocket syncs authoritative state
    }
  }

  function resolveReactorProfile(userId: string): {
    id: string;
    name: string;
    avatarUrl: string | null;
    isMe: boolean;
  } {
    if (userId === currentUser.id) {
      return { id: userId, name: 'You', avatarUrl: currentUser.avatarUrl, isMe: true };
    }
    if (peer && peer.id === userId) {
      return {
        id: userId,
        name: peer.savedName || peer.name,
        avatarUrl: peer.avatarUrl,
        isMe: false,
      };
    }
    const groupMember = group?.members?.find((m) => m.id === userId);
    if (groupMember) {
      return {
        id: userId,
        name: groupMember.savedName || groupMember.name,
        avatarUrl: groupMember.avatarUrl,
        isMe: false,
      };
    }
    const contact = contacts.find((c) => c.contactUserId === userId);
    if (contact) {
      return {
        id: userId,
        name: contact.savedName || contact.user?.name || contact.phone,
        avatarUrl: contact.user?.avatarUrl || null,
        isMe: false,
      };
    }
    return { id: userId, name: 'MISKAT WIRE User', avatarUrl: null, isMe: false };
  }

  const reactionDetailsMsg = reactionDetailsMsgId
    ? messages.find((m) => m.id === reactionDetailsMsgId) || null
    : null;

  return (
    <div
      className="relative flex flex-col h-full w-full max-w-full min-w-0 overflow-hidden text-slate-100 bg-[#090b1a]"
      style={
        resolvedWallpaperImageUrl
          ? {
              backgroundImage: `linear-gradient(rgba(7, 9, 24, 0.72), rgba(7, 9, 24, 0.8)), url(${resolvedWallpaperImageUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : {
              backgroundColor: '#090b1a',
              backgroundImage: `${WA_DOODLE_BG_URL}, radial-gradient(60% 45% at 50% 0%, rgba(124,58,237,0.16) 0%, transparent 70%)`,
              backgroundRepeat: 'repeat, no-repeat',
              backgroundSize: '220px 220px, cover',
            }
      }
    >
      {/* WhatsApp-Style Chat Header */}
      <header className="h-[62px] px-2 sm:px-4 w-full max-w-full min-w-0 bg-[#0e1024] border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0 relative z-20">
        <div
          onClick={() => (group ? setShowGroupDrawer(true) : peer && setShowPeerProfile(true))}
          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
        >
          {onBack && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBack();
              }}
              aria-label="Back to chats"
              className="lg:hidden min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5.5 h-5.5" />
            </button>
          )}
          <Avatar
            name={title}
            avatarUrl={avatarUrl}
            isOnline={false}
            ring="none"
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[1.03125rem] font-semibold text-white truncate leading-tight">
                {title}
              </h2>
              {chatPref.disappearingMs ? <Timer className="w-3.5 h-3.5 text-cyan-400 shrink-0" /> : null}
            </div>
            <p
              className={`text-[0.8125rem] leading-tight whitespace-nowrap truncate mt-0.5 ${
                isPeerTyping || typingUserNames.length > 0 || (peer?.canViewOnline && peer.isOnline)
                  ? 'text-[#38bdf8] font-medium'
                  : 'text-[#a7a9c4]'
              }`}
            >
              {peer?.canViewOnline && peer.isOnline && !isPeerTyping ? 'online' : subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {group ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  const joined = group.voiceChatActiveIds.includes(currentUser.id);
                  const res = await apiRequest<{ group: GroupChat }>(
                    `/api/groups/${group.id}/voice-chat`,
                    { method: 'POST', token, body: { join: !joined } },
                  );
                  onGroupUpdated(res.group);
                }}
                title="Group Voice Chat"
                className={`min-h-[38px] px-2 rounded-full flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                  group.voiceChatActiveIds.includes(currentUser.id)
                    ? 'mw-neon-btn text-white'
                    : 'text-white hover:bg-white/10'
                }`}
              >
                <Headphones className="w-4.5 h-4.5" />
                {group.voiceChatActiveIds.length > 0 && <span>{group.voiceChatActiveIds.length}</span>}
              </button>
              <button
                type="button"
                onClick={() => onStartGroupCall(group, 'video')}
                title="Group Video Call"
                className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer"
              >
                <Video className="w-5.5 h-5.5 stroke-[1.8]" />
              </button>
              <button
                type="button"
                onClick={() => onStartGroupCall(group, 'audio')}
                title="Group Voice Call"
                className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer"
              >
                <Phone className="w-5 h-5 stroke-[1.8]" />
              </button>
            </>
          ) : peer ? (
            <>
              <button
                type="button"
                onClick={() => onStartCall(peer, 'video')}
                title="Video Call"
                className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer"
              >
                <Video className="w-5.5 h-5.5 stroke-[1.8]" />
              </button>
              <button
                type="button"
                onClick={() => onStartCall(peer, 'audio')}
                title="Voice Call"
                className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer"
              >
                <Phone className="w-5 h-5 stroke-[1.8]" />
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setMenuPage('main');
              setMenuOpen((m) => !m);
            }}
            title="More options"
            aria-label="More options"
            className="w-9 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 cursor-pointer"
          >
            <MoreVertical className="w-5 h-5 stroke-[1.9]" />
          </button>
        </div>

        {/* WhatsApp-Style Three-Dot Overflow Menu */}
        {menuOpen && (
          <>
            <div
              onClick={() => {
                setMenuOpen(false);
                setMenuPage('main');
              }}
              className="fixed inset-0 z-30"
              aria-hidden="true"
            />
            <div className="absolute right-2 top-[56px] z-40 w-[238px] max-h-[78dvh] overflow-y-auto bg-[#1b1f27] border border-white/[0.08] text-[#e9edef] rounded-2xl shadow-[0_14px_38px_rgba(0,0,0,0.62)] py-2 text-[0.95rem]">
              {menuPage === 'main' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuPage('main');
                      onOpenNewGroup?.();
                    }}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>New group</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuPage('main');
                      if (group) {
                        setShowGroupDrawer(true);
                      } else if (peer) {
                        setPeerProfileInitialMedia(false);
                        setShowPeerProfile(true);
                      }
                    }}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>{group ? 'Group info' : 'View contact'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuPage('main');
                      setSearchOpen(true);
                    }}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>Search</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuPage('main');
                      if (group) {
                        setShowGroupDrawer(true);
                      } else if (peer) {
                        setPeerProfileInitialMedia(true);
                        setShowPeerProfile(true);
                      }
                    }}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>Media, links and docs</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMenuPage('mute')}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>
                      {chatPref.mutedUntil && chatPref.mutedUntil > Date.now()
                        ? 'Unmute notifications'
                        : 'Mute notifications'}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#8696a0]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setMenuPage('disappearing')}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>Disappearing messages</span>
                    <ChevronRight className="w-4 h-4 text-[#8696a0]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setMenuPage('theme')}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>Chat theme</span>
                    <ChevronRight className="w-4 h-4 text-[#8696a0]" />
                  </button>

                  <div className="my-1 border-t border-white/[0.08]" />

                  <button
                    type="button"
                    onClick={() => setMenuPage('more')}
                    className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left cursor-pointer"
                  >
                    <span>More</span>
                    <ChevronRight className="w-4 h-4 text-[#8696a0]" />
                  </button>
                </>
              ) : menuPage === 'mute' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setMenuPage('main')}
                    className="w-full px-4 py-2.5 border-b border-white/[0.08] flex items-center gap-2 text-xs font-semibold text-[#8696a0] hover:bg-white/[0.05] cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Mute notifications</span>
                  </button>
                  {[
                    { label: '8 hours', ms: 8 * 3600 * 1000 },
                    { label: '1 week', ms: 7 * 24 * 3600 * 1000 },
                    { label: 'Always', ms: 365 * 24 * 3600 * 1000 },
                    { label: 'Unmute (Notifications On)', ms: 0 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        updatePref({ mutedUntil: opt.ms > 0 ? Date.now() + opt.ms : null });
                        setMenuOpen(false);
                        setMenuPage('main');
                      }}
                      className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left text-sm cursor-pointer"
                    >
                      <span>{opt.label}</span>
                      {opt.ms === 0 && !(chatPref.mutedUntil && chatPref.mutedUntil > Date.now()) && (
                        <Check className="w-4 h-4 text-[#00a884]" />
                      )}
                    </button>
                  ))}
                </>
              ) : menuPage === 'disappearing' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setMenuPage('main')}
                    className="w-full px-4 py-2.5 border-b border-white/[0.08] flex items-center gap-2 text-xs font-semibold text-[#8696a0] hover:bg-white/[0.05] cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Disappearing messages</span>
                  </button>
                  {[
                    { label: 'Off', ms: 0 },
                    { label: '24 hours', ms: 86400000 },
                    { label: '7 days', ms: 604800000 },
                    { label: '90 days', ms: 7776000000 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        updatePref({ disappearingMs: opt.ms });
                        setMenuOpen(false);
                        setMenuPage('main');
                      }}
                      className="w-full px-5 py-3 hover:bg-white/[0.07] flex items-center justify-between text-left text-sm cursor-pointer"
                    >
                      <span>{opt.label}</span>
                      {(chatPref.disappearingMs || 0) === opt.ms && (
                        <Check className="w-4 h-4 text-[#00a884]" />
                      )}
                    </button>
                  ))}
                </>
              ) : menuPage === 'theme' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setMenuPage('main')}
                    className="w-full px-4 py-2.5 border-b border-white/[0.08] flex items-center gap-2 text-xs font-semibold text-[#8696a0] hover:bg-white/[0.05] cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Chat theme</span>
                  </button>
                  <div className="p-2.5 grid grid-cols-2 gap-2">
                    {[
                      { id: 'default', label: 'Default', swatch: 'from-violet-700 to-cyan-600' },
                      { id: 'purple-blue', label: 'Cosmic', swatch: 'from-fuchsia-600 to-blue-600' },
                      { id: 'black-gold', label: 'Gold', swatch: 'from-amber-600 to-yellow-400' },
                      { id: 'emerald', label: 'Emerald', swatch: 'from-emerald-700 to-teal-500' },
                      { id: 'ocean', label: 'Ocean', swatch: 'from-sky-700 to-cyan-500' },
                      { id: 'warm', label: 'Amber', swatch: 'from-orange-800 to-amber-500' },
                      { id: 'midnight', label: 'Midnight', swatch: 'from-slate-900 to-indigo-900' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          updatePref({ wallpaper: t.id });
                          setMenuOpen(false);
                          setMenuPage('main');
                        }}
                        className={`p-2 rounded-xl border text-left text-xs font-semibold cursor-pointer ${
                          wallpaperKey === t.id
                            ? 'border-[#00a884] bg-white/10'
                            : 'border-white/10 hover:bg-white/5'
                        }`}
                      >
                        <div className={`h-8 rounded-lg bg-gradient-to-br ${t.swatch} mb-1.5`} />
                        <span>{t.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setMenuPage('main')}
                    className="w-full px-4 py-2.5 border-b border-white/[0.08] flex items-center gap-2 text-xs font-semibold text-[#8696a0] hover:bg-white/[0.05] cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>More options</span>
                  </button>

                  {peer && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setMenuPage('main');
                        setShowSaveContactModal(true);
                      }}
                      className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm text-cyan-300 font-semibold cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{peer.isContact ? 'Edit contact' : 'Save contact'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowStarredOnly((s) => !s);
                      setMenuOpen(false);
                      setMenuPage('main');
                    }}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Star className="w-4 h-4 text-amber-400" />
                    <span>{showStarredOnly ? 'Show All Messages' : 'Starred messages'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      updatePref({ pinned: !chatPref.pinned });
                      setMenuOpen(false);
                      setMenuPage('main');
                    }}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Pin className="w-4 h-4 text-[#8696a0]" />
                    <span>{chatPref.pinned ? 'Unpin chat' : 'Pin chat'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      updatePref({ favorite: !chatPref.favorite });
                      setMenuOpen(false);
                      setMenuPage('main');
                    }}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Star className="w-4 h-4 text-[#8696a0]" />
                    <span>{chatPref.favorite ? 'Remove favorite' : 'Add to favorites'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      updatePref({ archived: !chatPref.archived });
                      setMenuOpen(false);
                      setMenuPage('main');
                    }}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Archive className="w-4 h-4 text-[#8696a0]" />
                    <span>{chatPref.archived ? 'Unarchive chat' : 'Archive chat'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      updatePref({ locked: !chatPref.locked });
                      setMenuOpen(false);
                      setMenuPage('main');
                    }}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Lock className="w-4 h-4 text-[#8696a0]" />
                    <span>{chatPref.locked ? 'Unlock chat' : 'Lock chat'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      updatePref({ markedUnread: !chatPref.markedUnread });
                      setMenuOpen(false);
                      setMenuPage('main');
                    }}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <MailCheck className="w-4 h-4 text-[#8696a0]" />
                    <span>Mark as unread</span>
                  </button>

                  <div className="px-4 py-2 flex items-center justify-between text-xs border-t border-white/[0.06] mt-1">
                    <span className="text-[#8696a0]">Custom Tone</span>
                    <select
                      value={chatPref.customTone || 'default'}
                      onChange={(e) =>
                        updatePref({ customTone: e.target.value as ChatUserPref['customTone'] })
                      }
                      className="px-2 py-1 rounded-lg border border-white/15 bg-[#0e1218] text-white text-xs"
                    >
                      <option value="default">Default</option>
                      <option value="classic">Classic</option>
                      <option value="chime">Chime</option>
                      <option value="pulse">Pulse</option>
                      <option value="soft">Soft</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuPage('main');
                      handleExportChat('txt');
                    }}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.07] flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#8696a0]" />
                    <span>Export chat (.txt)</span>
                  </button>

                  <div className="my-1 border-t border-white/[0.08]" />

                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(
                        `/api/chats/${encodeURIComponent(group ? group.id : peer!.id)}/clear`,
                        { method: 'POST', token, body: { isGroup: Boolean(group) } },
                      );
                      setMenuOpen(false);
                      setMenuPage('main');
                      onMessagesMutated();
                    }}
                    className="w-full px-4 py-2.5 hover:bg-rose-500/15 text-rose-400 flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Clear chat</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiRequest<{ user?: UserProfile }>(
                        `/api/chats/${encodeURIComponent(group ? group.id : peer!.id)}?isGroup=${Boolean(group)}`,
                        { method: 'DELETE', token },
                      );
                      if (res.user) onUserUpdated(res.user);
                      setMenuOpen(false);
                      setMenuPage('main');
                      onMessagesMutated();
                      onBack?.();
                    }}
                    className="w-full px-4 py-2.5 hover:bg-rose-500/15 text-rose-400 flex items-center gap-2.5 text-left text-sm cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete chat</span>
                  </button>

                  {peer && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await apiRequest<{ user: UserProfile }>(
                            `/api/users/${peer.id}/block`,
                            { method: 'POST', token, body: { block: !isBlocked } },
                          );
                          onUserUpdated(res.user);
                          setMenuOpen(false);
                          setMenuPage('main');
                        }}
                        className="w-full px-4 py-2.5 hover:bg-amber-500/15 text-amber-400 flex items-center gap-2.5 text-left text-sm cursor-pointer"
                      >
                        <Ban className="w-4 h-4" />
                        <span>{isBlocked ? 'Unblock contact' : 'Block contact'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/users/${peer.id}/report`, {
                            method: 'POST',
                            token,
                            body: { reason: 'Spam or abuse reported from chat' },
                          });
                          setMenuOpen(false);
                          setMenuPage('main');
                        }}
                        className="w-full px-4 py-2.5 hover:bg-orange-500/15 text-orange-400 flex items-center gap-2.5 text-left text-sm cursor-pointer"
                      >
                        <Flag className="w-4 h-4" />
                        <span>Report contact</span>
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </header>

      {/* Search Bar (#38) */}
      {searchOpen && (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={msgSearch}
            onChange={(e) => setMsgSearch(e.target.value)}
            placeholder="Search messages in this chat..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
          />
          <button type="button" onClick={() => setSearchOpen(false)} className="cursor-pointer">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      )}

      {/* Multi-Select Action Bar (#50–#53) */}
      {selectedIds.length > 0 && (
        <div className="px-4 py-2.5 bg-emerald-800 text-white flex items-center justify-between text-xs font-semibold shrink-0">
          <span>{selectedIds.length} selected</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const text = messages
                  .filter((m) => selectedIds.includes(m.id))
                  .map((m) => m.text)
                  .filter(Boolean)
                  .join('\n');
                navigator.clipboard?.writeText(text);
                setSelectedIds([]);
              }}
              className="px-2.5 py-1 rounded-lg bg-white/15 flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setForwardMessages(messages.filter((m) => selectedIds.includes(m.id)))
              }
              className="px-2.5 py-1 rounded-lg bg-white/15 flex items-center gap-1 cursor-pointer"
            >
              <Forward className="w-3.5 h-3.5" />
              <span>Forward</span>
            </button>
            <button
              type="button"
              onClick={() => setDeletePromptMsgs(messages.filter((m) => selectedIds.includes(m.id)))}
              className="px-2.5 py-1 rounded-lg bg-red-600 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Pinned Important Message Banner (#23, #54) */}
      {pinnedMessages.length > 0 && (
        <div className="px-4 py-2 bg-white/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span className="truncate font-medium">
              {pinnedMessages[pinnedMessages.length - 1].text || 'Pinned media message'}
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              await apiRequest(
                `/api/messages/${pinnedMessages[pinnedMessages.length - 1].id}/pin`,
                { method: 'POST', token, body: { pinned: false } },
              );
              onMessagesMutated();
            }}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            Unpin
          </button>
        </div>
      )}

      {/* Messages Timeline */}
      <div
        onClick={() => reactionBarMsgId && setReactionBarMsgId(null)}
        className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-2.5 sm:px-6 py-3 space-y-3 touch-pan-y overscroll-contain"
      >
        {/* Top Encryption Notice Banner */}
        <div className="mx-auto max-w-md mw-neon-card rounded-2xl px-3.5 py-2 flex items-center justify-center gap-2.5 text-center">
          <span className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center shrink-0">
            <Crown className={`w-4 h-4 ${isGoldSkin ? 'text-amber-400' : 'text-cyan-300'}`} />
          </span>
          <div className="text-left min-w-0">
            <div className="text-[0.75rem] font-bold text-amber-300 flex items-center gap-1">
              <span>Our Chat is Encrypted</span>
              <Lock className="w-3 h-3 text-amber-300 inline" />
            </div>
            <div className="text-[0.6875rem] text-slate-300 truncate">
              Only you and {title} can read this chat
            </div>
          </div>
        </div>

        {visibleMessages.length > renderLimit && (
          <div className="flex justify-center py-1">
            <button
              type="button"
              onClick={() => setRenderLimit((prev) => prev + 80)}
              className="px-4 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-cyan-200 cursor-pointer"
            >
              Load older messages ({visibleMessages.length - renderLimit})
            </button>
          </div>
        )}

        {visibleMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center max-w-sm mx-auto py-12">
            <Avatar name={title} avatarUrl={avatarUrl} size="xl" ring={isGoldSkin ? 'gold' : 'neon'} />
            <h3 className="mt-4 text-base font-bold text-white">{title}</h3>
            <p className="mt-2 text-xs text-slate-300 mw-neon-card px-4 py-2.5 rounded-xl">
              Drag any message right to reply, or long-press / click the smile icon to react.
            </p>
          </div>
        ) : (
          visibleMessages.slice(-renderLimit).map((msg) => {
            const isMine = msg.senderId === currentUser.id;
            const isSelected = selectedIds.includes(msg.id);
            const isStarred = Boolean(msg.starredBy?.includes(currentUser.id));
            const viewOnceOpened = Boolean(msg.viewOnceOpenedBy?.includes(currentUser.id));
            const isSwipingThis = swipingMsgId === msg.id;
            const senderDisplayName = isMine
              ? currentUser.name
              : msg.senderName || peer?.name || 'User';
            const senderDisplayAvatar = isMine
              ? currentUser.avatarUrl
              : group
                ? group.members?.find((u) => u.id === msg.senderId)?.avatarUrl
                : peer?.avatarUrl;
            const slideClass = isSwipingThis
              ? swipeDeltaX >= 46
                ? 'translate-x-12'
                : swipeDeltaX >= 22
                  ? 'translate-x-6'
                  : swipeDeltaX >= 8
                    ? 'translate-x-2'
                    : 'translate-x-0'
              : 'translate-x-0';

            if (msg.callLog) {
              const isMissed = msg.callLog.status === 'missed' || msg.callLog.status === 'rejected';
              return (
                <div key={msg.id} className="w-full max-w-full min-w-0 flex justify-center my-2">
                  <div className="max-w-full px-4 py-1.5 rounded-full bg-white/95 dark:bg-[#202C33] border border-slate-200/80 dark:border-slate-700/60 shadow-xs flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                    {isMissed ? (
                      <PhoneMissed className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    ) : isMine ? (
                      <PhoneOutgoing className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <PhoneIncoming className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    )}
                    <span className="font-medium">{msg.text}</span>
                    {msg.callLog.durationSeconds ? (
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                        · {formatDuration(msg.callLog.durationSeconds)}
                      </span>
                    ) : null}
                    <span className="font-mono-tabular text-slate-400">
                      · {formatTimeShort(msg.createdAt)}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 68px' }}
                onPointerDown={(e) => {
                  swipeStartXRef.current = e.clientX;
                  swipeStartYRef.current = e.clientY;
                  if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = window.setTimeout(() => {
                    if (!msg.deletedForEveryone) {
                      try {
                        navigator.vibrate?.(18);
                      } catch {
                        // Ignore unsupported vibrate
                      }
                      setReactionBarMsgId(msg.id);
                    }
                  }, 420);
                }}
                onPointerMove={(e) => {
                  if (swipeStartXRef.current === null || swipeStartYRef.current === null) return;
                  const dx = e.clientX - swipeStartXRef.current;
                  const dy = Math.abs(e.clientY - swipeStartYRef.current);
                  if (dy > 16 || Math.abs(dx) > 10) {
                    if (longPressTimerRef.current) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }
                  if (dx > 14 && dy < 24) {
                    const step = dx >= 46 ? 48 : dx >= 24 ? 26 : 12;
                    if (swipingMsgId !== msg.id) setSwipingMsgId(msg.id);
                    if (swipeDeltaX !== step) setSwipeDeltaX(step);
                  } else if (dy >= 24 && swipingMsgId === msg.id) {
                    setSwipingMsgId(null);
                    setSwipeDeltaX(0);
                  }
                }}
                onPointerUp={(e) => {
                  if (longPressTimerRef.current) {
                    window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                  if (
                    swipeStartXRef.current !== null &&
                    swipeStartYRef.current !== null &&
                    e.clientX - swipeStartXRef.current >= 46 &&
                    Math.abs(e.clientY - swipeStartYRef.current) < 48
                  ) {
                    setReplyTarget(msg);
                    window.setTimeout(() => textareaRef.current?.focus(), 40);
                  }
                  swipeStartXRef.current = null;
                  swipeStartYRef.current = null;
                  setSwipingMsgId(null);
                  setSwipeDeltaX(0);
                }}
                onPointerCancel={() => {
                  if (longPressTimerRef.current) {
                    window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                  swipeStartXRef.current = null;
                  swipeStartYRef.current = null;
                  setSwipingMsgId(null);
                  setSwipeDeltaX(0);
                }}
                onContextMenu={(e) => {
                  if (msg.deletedForEveryone) return;
                  e.preventDefault();
                  setReactionBarMsgId(msg.id);
                }}
                className={`relative group w-full max-w-full min-w-0 flex items-end gap-1.5 select-none sm:select-text ${
                  isMine ? 'justify-end' : 'justify-start'
                } ${isSelected ? 'bg-emerald-500/15 rounded-xl p-1' : ''}`}
              >
                {/* Swipe-to-Reply Visual Spring Badge */}
                {isSwipingThis && swipeDeltaX >= 12 && (
                  <div className="absolute left-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-emerald-700 text-white flex items-center justify-center shadow-md z-10">
                    <Reply className="w-4 h-4" />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds((prev) =>
                      prev.includes(msg.id) ? prev.filter((id) => id !== msg.id) : [...prev, msg.id],
                    )
                  }
                  className={`p-1 rounded text-slate-400 hover:text-emerald-600 cursor-pointer shrink-0 ${
                    isSelected
                      ? 'flex opacity-100 text-emerald-600'
                      : selectedIds.length > 0
                        ? 'flex opacity-70'
                        : 'hidden sm:flex opacity-0 group-hover:opacity-100'
                  }`}
                  title="Select message"
                >
                  <CheckSquare className="w-4 h-4" />
                </button>

                {!isMine && group && (
                  <div className="shrink-0 mb-0.5">
                    <Avatar
                      name={senderDisplayName}
                      avatarUrl={senderDisplayAvatar}
                      size="xs"
                      ring="none"
                    />
                  </div>
                )}

                <div
                  className={`relative max-w-[84%] sm:max-w-[68%] min-w-0 rounded-2xl transition-transform duration-150 ${slideClass} ${
                    !msg.attachment?.isVoiceNote &&
                    (msg.attachment?.kind === 'image' || msg.attachment?.kind === 'video')
                      ? 'p-1.5'
                      : msg.attachment?.kind === 'audio' || msg.attachment?.isVoiceNote
                        ? 'px-2.5 py-2'
                        : 'px-3 py-1.5'
                  } ${
                    isMine
                      ? `${myBubbleClass} rounded-tr-[4px]`
                      : 'bg-[#171a33] text-slate-100 shadow-[0_1px_6px_rgba(0,0,0,0.35)] rounded-tl-[4px]'
                  }`}
                >
                  {/* Floating WhatsApp Quick Reaction Pill + Action Bar (long-press mobile & right-click desktop) */}
                  {reactionBarMsgId === msg.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{ maxWidth: 'calc(100vw - 24px)' }}
                      className={`absolute -top-[88px] ${
                        isMine ? 'right-0' : 'left-0'
                      } z-40 flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1.5 select-none`}
                    >
                      {!msg.deletedForEveryone && (
                        <div className="flex items-center gap-0.5 sm:gap-1 px-2.5 py-1.5 rounded-full bg-[#1f242c]/98 border border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.6)] backdrop-blur-md">
                          {QUICK_REACTIONS.map((em) => {
                            const selected = Boolean(msg.reactions?.[em]?.includes(currentUser.id));
                            return (
                              <button
                                key={em}
                                type="button"
                                onClick={() => toggleReaction(msg.id, em)}
                                aria-label={`React ${em}`}
                                className={`w-9 h-9 rounded-full flex items-center justify-center text-[22px] leading-none transition-transform active:scale-90 hover:scale-120 cursor-pointer ${
                                  selected ? 'bg-white/18 ring-1 ring-emerald-400/70' : 'hover:bg-white/10'
                                }`}
                              >
                                {em}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setReactionBarMsgId(null);
                              setReactionEmojiPickerMsgId(msg.id);
                            }}
                            aria-label="More reactions"
                            title="More emojis"
                            className="w-8 h-8 ml-0.5 rounded-full bg-white/12 hover:bg-white/22 text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Plus className="w-4.5 h-4.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-white dark:bg-[#233138] border border-slate-200 dark:border-slate-700 shadow-xl text-slate-700 dark:text-slate-100 text-xs">
                        {!msg.deletedForEveryone && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTarget(msg);
                                setReactionBarMsgId(null);
                                window.setTimeout(() => textareaRef.current?.focus(), 40);
                              }}
                              title="Reply"
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Reply className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(msg.text || '');
                                setReactionBarMsgId(null);
                              }}
                              title="Copy"
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setForwardMessages([msg]);
                                setReactionBarMsgId(null);
                              }}
                              title="Forward"
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Forward className="w-4 h-4" />
                            </button>
                            {isMine && msg.text && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsg(msg);
                                  setDraft(msg.text);
                                  setReactionBarMsgId(null);
                                }}
                                title="Edit"
                                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/messages/${msg.id}/star`, {
                                  method: 'POST',
                                  token,
                                });
                                setReactionBarMsgId(null);
                                onMessagesMutated();
                              }}
                              title="Star"
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Star className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setDeletePromptMsgs([msg]);
                            setReactionBarMsgId(null);
                          }}
                          title="Delete"
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Group Sender Label */}
                  {group && !isMine && (
                    <div className="text-xs font-bold text-[#008069] dark:text-[#00A884] px-1.5 pt-0.5 mb-0.5">
                      {msg.senderName || 'Member'}
                    </div>
                  )}

                  {msg.forwarded && (
                    <div className="text-xs italic opacity-75 flex items-center gap-1 px-1 mb-0.5">
                      <Forward className="w-3 h-3" /> Forwarded
                    </div>
                  )}

                  {/* Reply Preview (WhatsApp Quoted Box) */}
                  {msg.replyTo && (
                    <div
                      className={`mb-1 px-2.5 py-1.5 rounded-lg border-l-[3px] text-[0.8125rem] ${
                        isMine
                          ? 'bg-black/25 border-[#38bdf8]'
                          : 'bg-black/30 border-[#a855f7]'
                      }`}
                    >
                      <div
                        className={`font-bold text-xs ${
                          isMine ? 'text-[#7dd3fc]' : 'text-[#c084fc]'
                        }`}
                      >
                        {msg.replyTo.senderName}
                      </div>
                      <div className="truncate opacity-85">{msg.replyTo.text}</div>
                    </div>
                  )}

                  {msg.deletedForEveryone ? (
                    <p className="text-xs italic opacity-75 px-1">This message was deleted.</p>
                  ) : (
                    <>
                      {/* View Once Shield (#87–#89) */}
                      {msg.viewOnce && msg.attachment ? (
                        viewOnceOpened ? (
                          <div className="px-3 py-2 rounded-xl bg-black/10 dark:bg-black/25 text-xs italic flex items-center gap-2 opacity-75">
                            <span className="w-5 h-5 rounded-full border border-dashed border-current flex items-center justify-center text-[0.625rem] font-bold">
                              1
                            </span>
                            <span>Opened</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              setViewOnceMedia(msg);
                              await apiRequest(`/api/messages/${msg.id}/open-view-once`, {
                                method: 'POST',
                                token,
                              }).catch(() => {});
                              onMessagesMutated();
                            }}
                            className="px-3 py-2 rounded-xl bg-black/15 hover:bg-black/25 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                          >
                            <span className="w-5 h-5 rounded-full border-2 border-[#00A884] text-[#00A884] flex items-center justify-center text-[0.625rem] font-bold">
                              1
                            </span>
                            <span>
                              {msg.attachment.isVoiceNote
                                ? 'Voice message'
                                : msg.attachment.kind === 'image'
                                  ? 'Photo'
                                  : msg.attachment.kind === 'video'
                                    ? 'Video'
                                    : 'Audio'}
                            </span>
                          </button>
                        )
                      ) : (
                        <>
                          {/* Media Attachment (#70–#76, #85, #86) */}
                          {msg.attachment && (() => {
                            const isVoiceOrAudio =
                              msg.attachment.kind === 'audio' || Boolean(msg.attachment.isVoiceNote);
                            return (
                              <div className={`${isVoiceOrAudio && !msg.text ? 'mb-0' : 'mb-2'} space-y-1`}>
                                {isVoiceOrAudio ? (
                                  <VoiceNoteBubble
                                    msg={msg}
                                    isMine={isMine}
                                    isGroup={Boolean(group)}
                                    senderName={
                                      isMine
                                        ? currentUser.name
                                        : msg.senderName || peer?.name || 'User'
                                    }
                                    senderAvatarUrl={
                                      isMine
                                        ? currentUser.avatarUrl
                                        : group
                                          ? group.members?.find((u) => u.id === msg.senderId)?.avatarUrl
                                          : peer?.avatarUrl
                                    }
                                  />
                                ) : msg.attachment.kind === 'image' ? (
                                  <div className="relative">
                                    <button
                                      type="button"
                                      onClick={() => setLightboxUrl(msg.attachment!.url)}
                                      className="block rounded-xl overflow-hidden max-w-full sm:max-w-xs cursor-pointer"
                                    >
                                      <img
                                        src={msg.attachment.url}
                                        alt={msg.attachment.originalName}
                                        referrerPolicy="no-referrer"
                                        className="max-h-72 max-w-full w-auto object-cover rounded-xl"
                                      />
                                    </button>
                                    {msg.attachment.isHd && (
                                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/65 text-white text-[0.75rem] font-bold">
                                        HD
                                      </span>
                                    )}
                                  </div>
                                ) : msg.attachment.kind === 'video' ? (
                                  <video
                                    src={msg.attachment.url}
                                    controls
                                    className="max-h-72 w-full rounded-xl bg-black"
                                  />
                                ) : msg.attachment.kind === 'document' ? (
                                  <a
                                    href={`${msg.attachment.url}?download=1`}
                                    download={msg.attachment.originalName}
                                    className="flex items-center gap-3 p-2.5 rounded-xl bg-black/10 hover:bg-black/15 transition-colors"
                                  >
                                    {msg.attachment.originalName.toLowerCase().endsWith('.zip') ? (
                                      <FileArchive className="w-5 h-5 shrink-0" />
                                    ) : (
                                      <FileText className="w-5 h-5 shrink-0" />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="text-sm font-semibold truncate">
                                        {msg.attachment.originalName}
                                      </div>
                                      <div className="text-xs font-mono-tabular opacity-75">
                                        {formatFileSize(msg.attachment.size)}
                                      </div>
                                    </div>
                                    <Download className="w-4 h-4 shrink-0" />
                                  </a>
                                ) : null}
                              </div>
                            );
                          })()}

                          {/* Sticker (#81) */}
                          {msg.sticker && (
                            <img
                              src={msg.sticker.dataUrl}
                              alt={msg.sticker.label}
                              className="w-28 h-28 object-contain my-1"
                            />
                          )}

                          {/* GIF Card (#80) */}
                          {msg.gif && (
                            <div
                              className="p-4 rounded-xl text-white flex flex-col items-center justify-center my-1 min-w-[160px]"
                              style={{ backgroundColor: msg.gif.accent }}
                            >
                              <span className="text-4xl animate-bounce">{msg.gif.emoji}</span>
                              <span className="text-xs font-bold mt-1">{msg.gif.title}</span>
                            </div>
                          )}

                          {/* Location / Live Location (#78, #79) */}
                          {msg.location && (
                            <a
                              href={`https://maps.google.com/?q=${msg.location.lat},${msg.location.lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="block p-3 rounded-xl bg-black/15 space-y-1 my-1 text-xs"
                            >
                              <div className="font-bold flex items-center gap-1.5">
                                <MapPin className="w-4 h-4 text-rose-400" />
                                <span>{msg.location.label || 'Shared Location'}</span>
                              </div>
                              <div className="font-mono-tabular text-xs opacity-85">
                                {msg.location.lat.toFixed(4)}, {msg.location.lng.toFixed(4)}
                              </div>
                              {msg.location.isLive && (
                                <div className="text-xs text-emerald-300 font-semibold">
                                  Live Location Active
                                </div>
                              )}
                            </a>
                          )}

                          {/* Contact Card (#77) */}
                          {msg.contactCard && (
                            <div className="p-3 rounded-xl bg-black/15 flex items-center gap-3 my-1 text-xs">
                              <UserCheck className="w-5 h-5 shrink-0" />
                              <div>
                                <div className="font-bold">{msg.contactCard.name}</div>
                                <div className="font-mono-tabular opacity-85">
                                  {formatBDPhoneDisplay(msg.contactCard.phone)}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Poll (#113) */}
                          {msg.poll && (
                            <div className="my-1 space-y-2 w-full max-w-[260px] min-w-0">
                              <div className="text-xs font-bold">{msg.poll.question}</div>
                              {msg.poll.options.map((opt) => {
                                const voted = opt.voterIds.includes(currentUser.id);
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={async () => {
                                      await apiRequest(`/api/messages/${msg.id}/poll-vote`, {
                                        method: 'POST',
                                        token,
                                        body: { optionId: opt.id },
                                      });
                                      onMessagesMutated();
                                    }}
                                    className={`w-full px-3 py-1.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer ${
                                      voted ? 'border-emerald-300 bg-black/25 font-bold' : 'border-white/25 bg-black/10'
                                    }`}
                                  >
                                    <span>{opt.text}</span>
                                    <span className="font-mono-tabular">{opt.voterIds.length}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Event (#114) */}
                          {msg.event && (
                            <div className="my-1 p-3 rounded-xl bg-black/15 space-y-2 w-full max-w-[260px] min-w-0 text-[0.8125rem]">
                              <div className="font-bold">{msg.event.title}</div>
                              <div className="text-xs opacity-85">
                                {new Date(msg.event.startsAt).toLocaleString()}
                                {msg.event.location ? ` · ${msg.event.location}` : ''}
                              </div>
                              <div className="flex gap-1.5">
                                {(['going', 'maybe', 'declined'] as const).map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={async () => {
                                      await apiRequest(`/api/messages/${msg.id}/rsvp`, {
                                        method: 'POST',
                                        token,
                                        body: { status: st },
                                      });
                                      onMessagesMutated();
                                    }}
                                    className="px-2 py-1 rounded bg-black/25 hover:bg-black/40 capitalize cursor-pointer text-xs"
                                  >
                                    {st} (
                                    {st === 'going'
                                      ? msg.event!.goingIds.length
                                      : st === 'maybe'
                                        ? msg.event!.maybeIds.length
                                        : msg.event!.declinedIds.length}
                                    )
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Formatted Text (#28–#31, #27) */}
                          {msg.text && (
                            <p className="text-[1.0625rem] sm:text-[1.09375rem] whitespace-pre-wrap break-words leading-[1.4]">
                              {renderFormattedMessageText(msg.text)}
                            </p>
                          )}

                          {/* Inline AI Translation (#181) */}
                          {translatedMap[msg.id] && (
                            <div className="mt-1.5 pt-1.5 border-t border-white/20 text-xs opacity-90 italic">
                              {translatedMap[msg.id]}
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}

                  {/* WhatsApp-style Reaction Summary Chips (tap to see who reacted & manage yours) */}
                  {msg.reactions && Object.keys(msg.reactions).length > 0 && (() => {
                    const reactionEntries = Object.entries(msg.reactions).filter(([, ids]) => ids.length > 0);
                    if (reactionEntries.length === 0) return null;
                    const totalReactions = reactionEntries.reduce((sum, [, ids]) => sum + ids.length, 0);
                    const iReactedAny = reactionEntries.some(([, ids]) => ids.includes(currentUser.id));
                    return (
                      <div className={`mt-1 flex flex-wrap gap-1 px-0.5 ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReactionDetailsFilter('ALL');
                            setReactionDetailsMsgId(msg.id);
                          }}
                          title="See who reacted"
                          className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 shadow-md border cursor-pointer transition-colors ${
                            iReactedAny
                              ? 'bg-[#1e293b] border-violet-400/60 text-white'
                              : 'bg-[#171b24]/95 border-white/15 text-slate-100'
                          }`}
                        >
                          <span className="flex items-center -space-x-0.5 leading-none text-sm">
                            {reactionEntries.slice(0, 3).map(([emoji]) => (
                              <span key={emoji}>{emoji}</span>
                            ))}
                          </span>
                          {totalReactions > 1 && (
                            <span className="text-[11px] font-semibold font-mono-tabular text-slate-200 pl-0.5">
                              {totalReactions}
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  })()}

                  {/* Footer Meta (VoiceNoteBubble already embeds timestamp + ticks when standalone) */}
                  {!(
                    !msg.deletedForEveryone &&
                    !msg.viewOnce &&
                    (msg.attachment?.kind === 'audio' || msg.attachment?.isVoiceNote) &&
                    !msg.text
                  ) && (
                    <div className="mt-1 px-0.5 flex items-center justify-between gap-2 text-[0.75rem] font-mono-tabular opacity-75">
                      <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        {!msg.deletedForEveryone && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReactionBarMsgId((cur) => (cur === msg.id ? null : msg.id));
                              }}
                              title="React"
                              className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                            >
                              <Smile className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTarget(msg);
                                window.setTimeout(() => textareaRef.current?.focus(), 40);
                              }}
                              title="Reply"
                              className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 ml-auto">
                        {isStarred && <Star className="w-3 h-3 fill-amber-400 text-amber-400" />}
                        {msg.pinned && <Pin className="w-3 h-3" />}
                        {msg.editedAt && <span>edited</span>}
                        <span>{formatTimeShort(msg.createdAt)}</span>
                        {isMine && !group && <MessageTicks status={msg.status} />}
                      </div>
                    </div>
                  )}

                  {/* Quick Hover Toolbar (#16–#26, #48, #55, #181) */}
                  {!msg.deletedForEveryone && (
                    <div
                      className={`hidden group-hover:flex items-center gap-0.5 mt-1 pt-1 px-1 border-t ${
                        isMine ? 'border-black/10 dark:border-white/15' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {['❤️', '😂', '👍'].map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => toggleReaction(msg.id, em)}
                          className="px-1 text-xs cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setReplyTarget(msg)}
                        title="Reply"
                        className="p-1 cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {group && !isMine && (
                        <button
                          type="button"
                          onClick={() => onReplyPrivately(msg.senderId, msg)}
                          title="Reply Privately"
                          className="p-1 cursor-pointer text-xs font-semibold"
                        >
                          DM
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setForwardMessages([msg])}
                        title="Forward"
                        className="p-1 cursor-pointer"
                      >
                        <Forward className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(msg.text || '')}
                        title="Copy"
                        className="p-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/messages/${msg.id}/star`, { method: 'POST', token });
                          onMessagesMutated();
                        }}
                        title="Star"
                        className="p-1 cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/messages/${msg.id}/pin`, {
                            method: 'POST',
                            token,
                            body: { pinned: !msg.pinned },
                          });
                          onMessagesMutated();
                        }}
                        title="Pin"
                        className="p-1 cursor-pointer"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      {msg.text && (
                        <button
                          type="button"
                          onClick={() => handleTranslate(msg)}
                          title="AI Translate"
                          className="p-1 cursor-pointer"
                        >
                          <Languages
                            className={`w-3.5 h-3.5 ${translatingId === msg.id ? 'animate-spin' : ''}`}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setInfoMessage(msg)}
                        title="Message Info"
                        className="p-1 cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                      {isMine && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsg(msg);
                            setDraft(msg.text);
                          }}
                          title="Edit"
                          className="p-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeletePromptMsgs([msg])}
                        title="Delete message"
                        className="p-1 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Emoji / GIF / Sticker Drawer (#80–#82, #174–#177) */}
      {trayTab !== 'none' && (
        <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-3 space-y-2.5 max-h-60 overflow-y-auto shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['emoji', 'gif', 'sticker'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTrayTab(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    trayTab === t
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t}s
                </button>
              ))}
            </div>
            <input
              type="text"
              value={traySearch}
              onChange={(e) => setTraySearch(e.target.value)}
              placeholder={`Search ${trayTab}s...`}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
            <button type="button" onClick={() => setTrayTab('none')} className="cursor-pointer">
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>

          {trayTab === 'emoji' && (
            <div className="flex flex-wrap gap-2">
              {EMOJI_CATALOG.filter((e) => e.name.includes(traySearch.toLowerCase())).map((e) => (
                <button
                  key={e.char}
                  type="button"
                  onClick={() => handleDraftChange(`${draft}${e.char}`)}
                  className="text-2xl p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {e.char}
                </button>
              ))}
            </div>
          )}

          {trayTab === 'gif' && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {GIF_CATALOG.filter((g) => g.title.toLowerCase().includes(traySearch.toLowerCase())).map(
                (g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      onSendPayload({ text: g.title, gif: g });
                      setTrayTab('none');
                    }}
                    className="p-2.5 rounded-xl text-white text-center cursor-pointer"
                    style={{ backgroundColor: g.accent }}
                  >
                    <div className="text-2xl">{g.emoji}</div>
                    <div className="text-xs font-semibold truncate mt-1">{g.title}</div>
                  </button>
                ),
              )}
            </div>
          )}

          {trayTab === 'sticker' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowStickerCreator(true)}
                className="w-20 h-20 rounded-2xl border-2 border-dashed border-emerald-600 text-emerald-700 dark:text-emerald-400 flex flex-col items-center justify-center text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-5 h-5" />
                <span>Create</span>
              </button>
              {(currentUser.stickers || [])
                .filter(
                  (s) =>
                    !traySearch.trim() ||
                    s.label.toLowerCase().includes(traySearch.toLowerCase()) ||
                    s.tags.some((t) => t.includes(traySearch.toLowerCase())),
                )
                .map((st: CustomSticker) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onSendPayload({
                        text: '',
                        sticker: { id: st.id, label: st.label, dataUrl: st.dataUrl },
                      });
                      setTrayTab('none');
                    }}
                    className="w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    <img src={st.dataUrl} alt={st.label} className="w-full h-full object-contain" />
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Mention Autocomplete (#27, #115) */}
      {mentionMatches.length > 0 && (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
          {mentionMatches.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => {
                const handle = u.username || u.name.replace(/\s+/g, '');
                handleDraftChange(draft.replace(/@([a-zA-Z0-9_]*)$/, `@${handle} `));
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer shrink-0"
            >
              @{u.username || u.name}
            </button>
          ))}
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyTarget || editingMsg) && (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs shrink-0">
          <div className="min-w-0">
            <span className="font-bold text-emerald-700 dark:text-emerald-400">
              {editingMsg ? 'Editing message: ' : `Replying to ${replyTarget?.senderName || 'message'}: `}
            </span>
            <span className="text-slate-600 dark:text-slate-400 truncate">
              {editingMsg?.text || replyTarget?.text || 'Attachment'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTarget(null);
              setEditingMsg(null);
              if (editingMsg) setDraft('');
            }}
            className="cursor-pointer text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Attachment Preview Bar (when closed from full-screen preview) */}
      {(pendingAttachment && !mediaPreviewOpen) || uploadError || uploading ? (
        <div className="px-4 py-2.5 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {uploading ? (
            <span className="text-xs text-slate-600 dark:text-slate-300">Uploading media...</span>
          ) : uploadError ? (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className="text-xs text-red-600 dark:text-red-400 truncate">{uploadError}</span>
              {failedVoiceUpload && (
                <button
                  type="button"
                  onClick={retryVoiceUpload}
                  className="px-3 py-1 rounded-lg bg-[#008069] hover:bg-[#006e5a] text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Retry Voice
                </button>
              )}
            </div>
          ) : pendingAttachment ? (
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMediaPreviewOpen(true)}
                className="text-xs font-semibold text-[#008069] dark:text-[#00A884] hover:underline flex items-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-[200px]">{pendingAttachment.originalName}</span>
                <span className="font-mono-tabular text-slate-500">
                  ({formatFileSize(pendingAttachment.size)}{pendingAttachment.isHd ? ' · HD' : ''})
                </span>
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setPendingAttachment(null);
              setMediaPreviewOpen(false);
              setUploadError(null);
              setFailedVoiceUpload(null);
              setViewOnceMode(false);
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* WhatsApp-Style Colorful Circular Attach Sheet (#70–#84, #113, #114) */}
      {attachMenuOpen && (
        <div className="px-4 py-4 bg-white dark:bg-[#202C33] border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 sm:grid-cols-5 gap-3 text-xs shrink-0 shadow-lg">
          {[
            {
              label: 'Gallery',
              icon: ImageIcon,
              color: 'bg-purple-600',
              onClick: () => {
                setHdMedia(!isUltraLowDataPreferred(currentUser));
                setAttachMenuOpen(false);
                mediaInputRef.current?.click();
              },
            },
            {
              label: 'Camera',
              icon: Camera,
              color: 'bg-rose-600',
              onClick: () => {
                setAttachMenuOpen(false);
                startRecording('video');
              },
            },
            {
              label: 'Document',
              icon: FileText,
              color: 'bg-indigo-600',
              onClick: () => {
                setHdMedia(false);
                setAttachMenuOpen(false);
                fileInputRef.current?.click();
              },
            },
            {
              label: 'Audio',
              icon: Headphones,
              color: 'bg-orange-500',
              onClick: () => {
                setHdMedia(false);
                setAttachMenuOpen(false);
                audioInputRef.current?.click();
              },
            },
            {
              label: 'Location',
              icon: MapPin,
              color: 'bg-emerald-600',
              onClick: () => handleSendLocation(false),
            },
            {
              label: 'Live GPS',
              icon: MapPin,
              color: 'bg-teal-600',
              onClick: () => handleSendLocation(true),
            },
            {
              label: 'Contact',
              icon: Users,
              color: 'bg-sky-600',
              onClick: () => {
                setAttachMenuOpen(false);
                setShowContactCardModal(true);
              },
            },
            {
              label: 'Poll',
              icon: ListChecks,
              color: 'bg-amber-600',
              onClick: () => {
                setAttachMenuOpen(false);
                setShowPollModal(true);
              },
            },
            {
              label: 'Event',
              icon: CalendarPlus,
              color: 'bg-cyan-600',
              onClick: () => {
                setAttachMenuOpen(false);
                setShowEventModal(true);
              },
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center gap-1.5 py-1 hover:scale-105 transition-transform cursor-pointer"
              >
                <span className={`w-12 h-12 rounded-full ${item.color} text-white flex items-center justify-center shadow-md`}>
                  <Icon className="w-5 h-5" />
                </span>
                <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Cosmic Quick Actions + Composer */}
      {isBlocked ? (
        <div className="p-3.5 bg-[#080B1D]/90 border-t border-violet-500/30 text-center text-sm text-slate-300 shrink-0">
          You blocked this contact.
        </div>
      ) : !groupCanSend ? (
        <div className="p-3.5 bg-[#080B1D]/90 border-t border-violet-500/30 text-center text-sm text-slate-300 shrink-0">
          Only admins can send messages.
        </div>
      ) : recordingType === 'voice' ? (
        <div className="w-full max-w-full min-w-0 overflow-hidden bg-[#0A0E26]/98 rounded-t-3xl border-t border-violet-400/40 px-3.5 sm:px-4 pt-3 pb-3.5 shadow-2xl space-y-3 shrink-0">
          {/* Row 1: Timer | Live Scrolling Waveform | (1) View-Once Toggle */}
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-sm font-mono-tabular font-medium text-cyan-300 shrink-0">
              {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}
            </span>

            <div className="flex-1 min-w-0 flex items-center justify-center gap-[2px] h-7 overflow-hidden">
              {waveBars.map((h, i) => (
                <span
                  key={i}
                  className="w-[2.5px] shrink-0 rounded-full bg-gradient-to-t from-violet-400 to-cyan-300 transition-all duration-75"
                  style={{ height: `${h}px` }}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !voiceViewOnceRef.current;
                voiceViewOnceRef.current = next;
                setVoiceViewOnce(next);
              }}
              title={voiceViewOnce ? 'View Once ON' : 'Send as View Once (1)'}
              aria-label="Toggle View Once voice"
              className={`w-7 h-7 rounded-full border-2 text-xs font-bold flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                voiceViewOnce
                  ? 'mw-neon-btn border-cyan-300 text-white'
                  : 'border-violet-400/60 text-slate-200'
              }`}
            >
              1
            </button>
          </div>

          {/* Row 2: Trash | Pause / Resume Pill | Send */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                cancelVoiceRef.current = true;
                recorderRef.current?.stop();
              }}
              aria-label="Delete voice recording"
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-300 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
            >
              <Trash2 className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={togglePauseVoiceRecording}
              className="px-4 py-1.5 rounded-full mw-neon-card text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
            >
              {voicePaused ? (
                <>
                  <Play className="w-4 h-4 fill-current text-rose-400" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="w-4 h-4 fill-current text-cyan-300" />
                  <span>Pause</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                cancelVoiceRef.current = false;
                recorderRef.current?.stop();
              }}
              aria-label="Send voice message"
              className="w-11 h-11 rounded-full mw-neon-btn text-white border border-cyan-300/40 flex items-center justify-center shadow-lg cursor-pointer"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-full min-w-0 shrink-0 px-2 pb-2 pt-1 bg-transparent">
          <form onSubmit={handleSubmit} className="w-full max-w-full min-w-0 flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileSelect}
              accept=".pdf,.zip,.rar,.7z,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*,video/*,audio/*"
              className="hidden"
            />
            <input
              ref={mediaInputRef}
              type="file"
              onChange={handleFileSelect}
              accept="image/*,video/*"
              className="hidden"
            />
            <input
              ref={audioInputRef}
              type="file"
              onChange={handleFileSelect}
              accept="audio/*"
              className="hidden"
            />

            {/* Single WhatsApp-Style Rounded Pill Composer: Emoji | Message | Attach | Camera */}
            <div className="flex-1 min-w-0 flex items-end gap-0.5 bg-[#171a33] rounded-full px-1.5 py-0.5 shadow-[0_2px_10px_rgba(0,0,0,0.35)]">
              <button
                type="button"
                onClick={() => setTrayTab((t) => (t === 'emoji' ? 'none' : 'emoji'))}
                title="Emoji, GIF & Stickers"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#b4b7d1] hover:text-white cursor-pointer shrink-0"
              >
                <Smile className="w-5.5 h-5.5 stroke-[1.8]" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                enterKeyHint="send"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder={editingMsg ? 'Edit message' : 'Message'}
                className="flex-1 min-w-0 w-full max-h-32 px-1 py-2.5 bg-transparent text-[1rem] text-white placeholder:text-[#989bb8] focus:outline-none resize-none leading-snug"
              />

              <button
                type="button"
                onClick={() => setAttachMenuOpen((a) => !a)}
                title="Attach"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#b4b7d1] hover:text-white cursor-pointer shrink-0"
              >
                <Paperclip className="w-5.5 h-5.5 stroke-[1.8] -rotate-45" />
              </button>

              {!draft.trim() && (
                <button
                  type="button"
                  onClick={() => setShowCameraModal(true)}
                  title="Camera"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#b4b7d1] hover:text-white cursor-pointer shrink-0"
                >
                  <Camera className="w-5.5 h-5.5 stroke-[1.8]" />
                </button>
              )}
            </div>

            {draft.trim() || pendingAttachment || editingMsg ? (
              <button
                type="submit"
                disabled={uploading && Boolean(pendingAttachment)}
                onPointerDown={(e) => {
                  // Prevent losing textarea focus so mobile keyboard stays open across rapid messages
                  e.preventDefault();
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                aria-label="Send message"
                className={`w-12 h-12 rounded-full flex items-center justify-center shadow-lg cursor-pointer shrink-0 hover:brightness-110 transition ${
                  isGoldSkin
                    ? 'bg-gradient-to-tr from-amber-500 to-yellow-300 text-black'
                    : 'bg-gradient-to-tr from-[#7c2ae8] via-[#6366f1] to-[#0ea5e9] text-white'
                }`}
              >
                <Send className="w-5 h-5 ml-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startRecording('voice')}
                title="Voice message"
                aria-label="Voice message"
                className={`w-12 h-12 rounded-full flex items-center justify-center shadow-lg cursor-pointer shrink-0 hover:brightness-110 transition ${
                  isGoldSkin
                    ? 'bg-gradient-to-tr from-amber-500 to-yellow-300 text-black'
                    : 'bg-gradient-to-tr from-[#7c2ae8] via-[#6366f1] to-[#0ea5e9] text-white'
                }`}
              >
                <Mic className="w-5.5 h-5.5" />
              </button>
            )}
          </form>
        </div>
      )}

      {/* WhatsApp Camera & Gallery Modal (Front/Back Flip + Proper Mirror + HD + 1-View) */}
      {showCameraModal && (
        <WhatsAppCameraModal
          token={token}
          targetTitle={title}
          ultraLowData={isUltraLowDataPreferred(currentUser)}
          onClose={() => setShowCameraModal(false)}
          onSendDirect={({ attachment, caption, viewOnce }) => {
            onSendPayload({
              text: caption,
              attachment,
              viewOnce,
              replyTo: replyTarget
                ? {
                    id: replyTarget.id,
                    senderId: replyTarget.senderId,
                    senderName: replyTarget.senderName || peer?.name || 'User',
                    text: replyTarget.text || replyTarget.attachment?.originalName || 'Media',
                    attachmentKind: replyTarget.attachment?.kind,
                  }
                : undefined,
            });
            setReplyTarget(null);
          }}
        />
      )}

      {/* Delete Message Confirmation Modal (Delete for me / Delete for everyone) */}
      {deletePromptMsgs && deletePromptMsgs.length > 0 && (
        <div
          onClick={() => setDeletePromptMsgs(null)}
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-white dark:bg-[#233138] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-[#E9EDEF]">
              {deletePromptMsgs.length > 1
                ? `Delete ${deletePromptMsgs.length} messages?`
                : 'Delete message?'}
            </h3>
            <div className="flex flex-col items-end gap-1.5 text-sm font-semibold">
              {deletePromptMsgs.every(
                (m) => m.senderId === currentUser.id && !m.deletedForEveryone,
              ) && (
                <button
                  type="button"
                  onClick={() => executeDeleteMessages(deletePromptMsgs, 'everyone')}
                  className="px-3 py-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  Delete for everyone
                </button>
              )}
              <button
                type="button"
                onClick={() => executeDeleteMessages(deletePromptMsgs, 'me')}
                className="px-3 py-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                Delete for me
              </button>
              <button
                type="button"
                onClick={() => setDeletePromptMsgs(null)}
                className="px-3 py-2 rounded-lg text-[#008069] dark:text-[#00A884] hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View-Once Media & Voice Player Modal */}
      {viewOnceMedia && viewOnceMedia.attachment && (
        <div
          onClick={() => setViewOnceMedia(null)}
          className="fixed inset-0 z-50 bg-black/95 text-white flex flex-col"
        >
          <div className="h-16 px-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span className="w-6 h-6 rounded-full border-2 border-[#00A884] text-[#00A884] flex items-center justify-center text-xs font-bold">
                1
              </span>
              <span>View once</span>
            </div>
            <button
              type="button"
              onClick={() => setViewOnceMedia(null)}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 flex flex-col items-center justify-center p-6 gap-4"
          >
            {viewOnceMedia.attachment.isVoiceNote || viewOnceMedia.attachment.kind === 'audio' ? (
              <div className="w-full max-w-sm bg-[#202C33] rounded-2xl p-6 space-y-4 text-center">
                <Headphones className="w-12 h-12 text-[#25D366] mx-auto" />
                <div className="text-base font-semibold">View-Once Voice Message</div>
                <VoiceNoteBubble
                  msg={viewOnceMedia}
                  isMine={viewOnceMedia.senderId === currentUser.id}
                  isGroup={Boolean(group)}
                  senderName={
                    viewOnceMedia.senderId === currentUser.id
                      ? currentUser.name
                      : viewOnceMedia.senderName || peer?.name || 'User'
                  }
                  senderAvatarUrl={
                    viewOnceMedia.senderId === currentUser.id
                      ? currentUser.avatarUrl
                      : group
                        ? group.members?.find((u) => u.id === viewOnceMedia.senderId)?.avatarUrl
                        : peer?.avatarUrl
                  }
                />
              </div>
            ) : viewOnceMedia.attachment.kind === 'image' ? (
              <img
                src={viewOnceMedia.attachment.url}
                alt="View once"
                className="max-h-[75vh] max-w-full object-contain rounded-xl"
              />
            ) : (
              <video
                src={viewOnceMedia.attachment.url}
                controls
                autoPlay
                playsInline
                className="max-h-[75vh] max-w-full rounded-xl bg-black"
              />
            )}
            {viewOnceMedia.text && (
              <p className="text-sm text-slate-200 text-center max-w-md">{viewOnceMedia.text}</p>
            )}
          </div>
        </div>
      )}

      {/* Photo Lightbox (#85, #86) */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <a
              href={`${lightboxUrl}?download=1`}
              download
              onClick={(e) => e.stopPropagation()}
              className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
            >
              <Download className="w-5 h-5" />
            </a>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={lightboxUrl}
            alt="Full preview"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[90vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* WhatsApp-Style Full-Screen Media Send Preview Sheet */}
      {mediaPreviewOpen && pendingAttachment && (
        <div className="fixed inset-0 z-50 bg-[#0B141A] text-white flex flex-col">
          {/* Top Bar */}
          <div className="h-16 px-4 flex items-center justify-between gap-3 bg-black/40 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMediaPreviewOpen(false);
                setPendingAttachment(null);
                setViewOnceMode(false);
              }}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2">
              {(pendingAttachment.kind === 'image' || pendingAttachment.kind === 'video') && (
                <button
                  type="button"
                  onClick={() => {
                    const nextHd = !pendingAttachment.isHd;
                    setPendingAttachment({ ...pendingAttachment, isHd: nextHd });
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${
                    pendingAttachment.isHd
                      ? 'bg-white text-slate-900 border-white'
                      : 'bg-white/10 text-white border-white/30'
                  }`}
                >
                  HD
                </button>
              )}

              {(pendingAttachment.kind === 'image' ||
                pendingAttachment.kind === 'video' ||
                pendingAttachment.kind === 'audio') && (
                <button
                  type="button"
                  onClick={() => setViewOnceMode((v) => !v)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                    viewOnceMode
                      ? 'bg-[#00A884] text-white border-[#00A884]'
                      : 'bg-white/10 text-white border-white/30'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{viewOnceMode ? 'View Once ON' : 'View Once'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Center Media Stage */}
          <div className="flex-1 flex flex-col items-center justify-center p-4 overflow-hidden">
            {pendingAttachment.isVoiceNote || pendingAttachment.kind === 'audio' ? (
              <div className="w-full max-w-md bg-[#202C33] rounded-2xl p-6 space-y-4 text-center">
                <Headphones className="w-12 h-12 text-[#00A884] mx-auto" />
                <div className="text-sm font-semibold truncate">{pendingAttachment.originalName}</div>
                <audio src={pendingAttachment.url} controls className="w-full" />
              </div>
            ) : pendingAttachment.kind === 'image' ? (
              <img
                src={pendingAttachment.url}
                alt={pendingAttachment.originalName}
                className="max-h-full max-w-full object-contain rounded-xl shadow-2xl"
              />
            ) : pendingAttachment.kind === 'video' ? (
              <video
                src={pendingAttachment.url}
                controls
                className="max-h-full max-w-full rounded-xl bg-black"
              />
            ) : (
              <div className="w-full max-w-md bg-[#202C33] rounded-2xl p-6 space-y-3 text-center">
                <FileText className="w-14 h-14 text-indigo-400 mx-auto" />
                <div className="text-base font-bold break-all">{pendingAttachment.originalName}</div>
                <div className="text-xs text-slate-400 font-mono-tabular">
                  {formatFileSize(pendingAttachment.size)}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Caption + Send Bar */}
          <form
            onSubmit={(e) => {
              setMediaPreviewOpen(false);
              handleSubmit(e);
            }}
            className="p-4 bg-black/50 space-y-2.5 shrink-0"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Add a caption..."
                className="flex-1 px-4 py-3 rounded-full bg-[#2A3942] text-sm text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                className="w-12 h-12 rounded-full bg-[#00A884] hover:bg-[#008069] text-white flex items-center justify-center shadow-lg cursor-pointer shrink-0"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400 px-2">
              <span>Sending to {title}</span>
              <span>{formatFileSize(pendingAttachment.size)}</span>
            </div>
          </form>
        </div>
      )}

      {/* Sub-Modals */}
      {infoMessage && (
        <MessageInfoModal message={infoMessage} group={group} onClose={() => setInfoMessage(null)} />
      )}
      {forwardMessages && (
        <ForwardModal
          count={forwardMessages.length}
          conversations={conversations}
          groups={groups}
          contacts={contacts}
          onSelectTarget={(target) => {
            onForwardMessagesTo(target, forwardMessages);
            setForwardMessages(null);
            setSelectedIds([]);
          }}
          onClose={() => setForwardMessages(null)}
        />
      )}
      {showPollModal && (
        <PollCreatorModal
          onCreatePoll={(poll) => onSendPayload({ text: `Poll: ${poll.question}`, poll })}
          onClose={() => setShowPollModal(false)}
        />
      )}
      {showEventModal && (
        <EventCreatorModal
          onCreateEvent={(eventObj) =>
            onSendPayload({ text: `Event: ${eventObj.title}`, event: eventObj })
          }
          onClose={() => setShowEventModal(false)}
        />
      )}
      {showContactCardModal && (
        <ContactCardModal
          contacts={contacts}
          onSelectContact={(card) =>
            onSendPayload({ text: `Contact: ${card.name}`, contactCard: card })
          }
          onClose={() => setShowContactCardModal(false)}
        />
      )}
      {showStickerCreator && (
        <StickerCreatorModal
          token={token}
          onCreated={() => {
            apiRequest<{ user: UserProfile }>('/api/me', { token }).then((r) => onUserUpdated(r.user));
          }}
          onClose={() => setShowStickerCreator(false)}
        />
      )}
      {showGroupDrawer && group && (
        <GroupSettingsDrawer
          token={token}
          group={group}
          currentUserId={currentUser.id}
          contacts={contacts}
          onUpdated={(g) => onGroupUpdated(g)}
          onClose={() => setShowGroupDrawer(false)}
        />
      )}
      {showPeerProfile && peer && (
        <PeerProfileModal
          token={token}
          peer={peer}
          currentUser={currentUser}
          initialMessages={messages}
          initialOpenAllMedia={peerProfileInitialMedia}
          onClose={() => {
            setShowPeerProfile(false);
            setPeerProfileInitialMedia(false);
          }}
          onStartCall={onStartCall}
          onSearchInChat={() => setSearchOpen(true)}
          onUserUpdated={onUserUpdated}
          onQuickAddContact={() => {
            setShowPeerProfile(false);
            setPeerProfileInitialMedia(false);
            setShowSaveContactModal(true);
          }}
        />
      )}
      {showSaveContactModal && peer && (
        <SaveContactModal
          token={token}
          peer={peer}
          mode={peer.isContact ? 'edit' : 'save'}
          onClose={() => setShowSaveContactModal(false)}
          onSaved={(saved) => {
            setShowSaveContactModal(false);
            onContactSaved?.(saved);
          }}
        />
      )}

      {/* Expanded Emoji Reaction Picker (+ button on WhatsApp reaction bar) */}
      {reactionEmojiPickerMsgId && (
        <div
          onClick={() => setReactionEmojiPickerMsgId(null)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#181c24] border border-white/12 p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-white">Choose Reaction</h3>
              <button
                type="button"
                onClick={() => setReactionEmojiPickerMsgId(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-8 gap-1.5 max-h-64 overflow-y-auto pb-2">
              {REACTION_EMOJI_EXTENDED.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => toggleReaction(reactionEmojiPickerMsgId, em)}
                  className="h-10 rounded-xl hover:bg-white/12 active:scale-90 flex items-center justify-center text-2xl transition-transform cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Who Reacted Bottom Sheet / Modal */}
      {reactionDetailsMsg && reactionDetailsMsg.reactions && (() => {
        const entries = Object.entries(reactionDetailsMsg.reactions).filter(([, ids]) => ids.length > 0);
        const allRows = entries.flatMap(([emoji, ids]) =>
          ids.map((uid) => ({ emoji, ...resolveReactorProfile(uid) })),
        );
        const visibleRows =
          reactionDetailsFilter === 'ALL'
            ? allRows
            : allRows.filter((r) => r.emoji === reactionDetailsFilter);
        return (
          <div
            onClick={() => setReactionDetailsMsgId(null)}
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#181c24] border border-white/12 p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-white">
                  {allRows.length} {allRows.length === 1 ? 'Reaction' : 'Reactions'}
                </h3>
                <button
                  type="button"
                  onClick={() => setReactionDetailsMsgId(null)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 border-b border-white/10">
                <button
                  type="button"
                  onClick={() => setReactionDetailsFilter('ALL')}
                  className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 ${
                    reactionDetailsFilter === 'ALL'
                      ? 'bg-violet-600 text-white'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  All {allRows.length}
                </button>
                {entries.map(([emoji, ids]) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setReactionDetailsFilter(emoji)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                      reactionDetailsFilter === emoji
                        ? 'bg-violet-600 text-white'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    <span className="text-sm">{emoji}</span>
                    <span>{ids.length}</span>
                  </button>
                ))}
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {visibleRows.map((row) => (
                  <button
                    key={`${row.id}-${row.emoji}`}
                    type="button"
                    onClick={() => {
                      if (row.isMe) {
                        void toggleReaction(reactionDetailsMsg.id, row.emoji);
                        setReactionDetailsMsgId(null);
                      }
                    }}
                    className={`w-full flex items-center gap-3 px-2 py-2 rounded-xl text-left ${
                      row.isMe ? 'hover:bg-white/10 cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <Avatar name={row.name} avatarUrl={row.avatarUrl} size="sm" ring="none" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">{row.name}</div>
                      {row.isMe && (
                        <div className="text-[11px] text-slate-400">Tap to remove</div>
                      )}
                    </div>
                    <span className="text-2xl leading-none shrink-0">{row.emoji}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
