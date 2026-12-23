import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Bell,
  Building2,
  Camera,
  Check,
  CheckCheck,
  CircleDot,
  Copy,
  Crown,
  ExternalLink,
  Gamepad2,
  Gem,
  Heart,
  KeyRound,
  Lock,
  MailCheck,
  Megaphone,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  MoreVertical,
  Phone,
  PhoneMissed,
  Pin,
  Plus,
  QrCode,
  Radio,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import { AiAssistantPane } from './components/AiAssistantPane';
import { AiTutorialVideoModal } from './components/AiTutorialVideoModal';
import { AuthScreen } from './components/AuthScreen';
import { Avatar, BrandMark } from './components/BrandMark';
import { CallOverlay } from './components/CallOverlay';
import { CallsView } from './components/CallsView';
import { ChannelsView } from './components/ChannelsView';
import { QrScannerModal } from './components/ChatModals';
import { ChatPane } from './components/ChatPane';
import { ContactsView } from './components/ContactsView';
import { GroupsCommunitiesView } from './components/GroupsCommunitiesView';
import { LockScreenOverlay } from './components/LockScreenOverlay';
import { NewChatModal } from './components/NewChatModal';
import { PermissionsOnboarding } from './components/PermissionsOnboarding';
import { PersonalKeySetupScreen } from './components/PersonalKeySetupScreen';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PeerProfileModal } from './components/PeerProfileModal';
import { SaveContactModal } from './components/SaveContactModal';
import { SettingsView, type SettingsSubTab } from './components/SettingsView';
import { StatusView } from './components/StatusView';
import { WhatsAppCameraModal } from './components/WhatsAppCameraModal';
import { initNativeAndroidPush } from './utils/nativePush';
import type {
  AccountSummary,
  AdminKeyResetRequestItem,
  AdminLoginOtpRequestItem,
  AppTab,
  BroadcastList,
  CallLink,
  CallPhase,
  CallRecord,
  Channel,
  ChatMessage,
  ChatUserPref,
  Community,
  ContactEntry,
  ConversationSummary,
  GroupChat,
  MessageAttachment,
  PublicUserView,
  StoryItem,
  UserProfile,
} from './types/chat';
import { ApiError, apiRequest } from './utils/api';
import {
  buildLocalBundleFromState,
  clearActiveSessionVault,
  getOrCreateDeviceKeyInfo,
  loadActiveSessionVault,
  loadLiveMirror,
  loadProtectedBackup,
  saveActiveSessionVault,
  saveLiveMirror,
  saveProtectedBackup,
  signWithDeviceKey,
  type AccountEnrollmentProof,
  type ActiveSessionVault,
} from './utils/localVault';
import { isUltraLowDataPreferred } from './utils/lowData';
import { formatBDPhoneDisplay, formatTimeShort } from './utils/phone';
import {
  clearPushAuthToken,
  ensureWebPushSubscribed,
  fetchPushSubscriptionCount,
  getStandaloneShareUrl,
  isEmbeddedPreviewIframe,
  isRestrictedMobileWebView,
  syncPushAuthToken,
  unsubscribeWebPush,
  type WebPushSubscribeStatus,
} from './utils/push';
import { soundController } from './utils/ringtone';
import {
  APP_ICON_ASSETS,
  WALLPAPER_ASSETS,
  applyFontScale,
  applySkinDataset,
  getShortMwId,
  getStoredFontScale,
  resolveAppSkin,
} from './utils/themeSkin';

const RTC_ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

type ChatFilter = 'all' | 'unread' | 'groups' | 'favorites' | 'archived' | 'starred';

type UnifiedChatRow =
  | {
      kind: 'dm';
      key: string;
      updatedAt: number;
      unreadCount: number;
      pinned: boolean;
      favorite: boolean;
      archived: boolean;
      locked: boolean;
      markedUnread: boolean;
      mutedUntil?: number | null;
      draft: string;
      conv: ConversationSummary;
    }
  | {
      kind: 'group';
      key: string;
      updatedAt: number;
      unreadCount: number;
      pinned: boolean;
      favorite: boolean;
      archived: boolean;
      locked: boolean;
      markedUnread: boolean;
      mutedUntil?: number | null;
      draft: string;
      group: GroupChat;
    };

interface OutboxMessagePayload {
  id: string;
  receiverId: string;
  groupId?: string;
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
  queuedAt?: number;
}

function getOutboxStorageKey(userId: string): string {
  return `mw_outbox_v1_${userId}`;
}

function readOutboxQueue(userId: string): OutboxMessagePayload[] {
  try {
    const raw = localStorage.getItem(getOutboxStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OutboxMessagePayload[]) : [];
  } catch {
    return [];
  }
}

function writeOutboxQueue(userId: string, queue: OutboxMessagePayload[]): void {
  try {
    if (queue.length === 0) {
      localStorage.removeItem(getOutboxStorageKey(userId));
    } else {
      localStorage.setItem(getOutboxStorageKey(userId), JSON.stringify(queue.slice(0, 100)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  // Persistent Cookie Session & Account State
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionRetryError, setSessionRetryError] = useState(false);
  const [sessionRetryTick, setSessionRetryTick] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [addingAccount, setAddingAccount] = useState(false);
  const [needsPermissionsStep, setNeedsPermissionsStep] = useState(false);
  const [showAiGuideModal, setShowAiGuideModal] = useState(false);
  const [pendingNewUserGuide, setPendingNewUserGuide] = useState(false);
  const [adminResetAlert, setAdminResetAlert] = useState<AdminKeyResetRequestItem | null>(null);
  const [adminLoginOtpAlert, setAdminLoginOtpAlert] = useState<AdminLoginOtpRequestItem | null>(null);
  const refreshAllDebounceRef = useRef<number | null>(null);
  const groupPendingIceRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('mw_dark_mode');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [mwHubOpen, setMwHubOpen] = useState(false);

  // Navigation, Search & Modals
  const [activeTab, setActiveTab] = useState<AppTab>('chats');
  const [chatFilter, setChatFilter] = useState<ChatFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [showListCamera, setShowListCamera] = useState(false);
  const [profilePeer, setProfilePeer] = useState<PublicUserView | null>(null);
  const [saveContactPeer, setSaveContactPeer] = useState<PublicUserView | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [chatsCornerMenuOpen, setChatsCornerMenuOpen] = useState(false);
  const [showSwitchAccountSheet, setShowSwitchAccountSheet] = useState(false);
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null);
  const [chatFolder, setChatFolder] = useState<'none' | 'locked' | 'archived'>('none');
  const [updatesSection, setUpdatesSection] = useState<'status' | 'channels'>('status');
  const [updatesMenuOpen, setUpdatesMenuOpen] = useState(false);
  const [settingsInitialSubTab, setSettingsInitialSubTab] = useState<SettingsSubTab>('menu');
  const [remoteSearchUsers, setRemoteSearchUsers] = useState<PublicUserView[]>([]);
  const [searchingRemoteUsers, setSearchingRemoteUsers] = useState(false);
  const [selectedRowMenu, setSelectedRowMenu] = useState<UnifiedChatRow | null>(null);
  const [confirmDeleteChatRow, setConfirmDeleteChatRow] = useState<UnifiedChatRow | null>(null);
  const [bannerAlert, setBannerAlert] = useState<string | null>(null);
  const chatBackHandlerRef = useRef<(() => boolean) | null>(null);
  const settingsBackHandlerRef = useRef<(() => boolean) | null>(null);
  const [headsUpNotif, setHeadsUpNotif] = useState<{
    id: string;
    title: string;
    body: string;
    peerId?: string;
    groupId?: string;
    avatarUrl?: string | null;
  } | null>(null);
  const [headsUpReply, setHeadsUpReply] = useState('');
  const [headsUpReplyExpanded, setHeadsUpReplyExpanded] = useState(false);
  const [sendingHeadsUpReply, setSendingHeadsUpReply] = useState(false);
  const [notifPermState, setNotifPermState] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const [serverPushSubCount, setServerPushSubCount] = useState<number | null>(null);
  const [pushDiagnostic, setPushDiagnostic] = useState<WebPushSubscribeStatus | null>(null);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(() =>
    isEmbeddedPreviewIframe() || isRestrictedMobileWebView(),
  );
  const [activatingPush, setActivatingPush] = useState(false);
  const [copiedPushUrl, setCopiedPushUrl] = useState(false);

  // Locked chat unlock prompt (#33)
  const [unlockedChatKeys, setUnlockedChatKeys] = useState<Record<string, boolean>>({});
  const [lockPromptTarget, setLockPromptTarget] = useState<
    { kind: 'dm'; peer: PublicUserView } | { kind: 'group'; group: GroupChat } | null
  >(null);
  const [lockPromptPin, setLockPromptPin] = useState('');
  const [lockPromptError, setLockPromptError] = useState<string | null>(null);

  // Core Data
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastList[]>([]);
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [callLinks, setCallLinks] = useState<CallLink[]>([]);
  const [starredMessages, setStarredMessages] = useState<ChatMessage[]>([]);
  const [missedCallAlert, setMissedCallAlert] = useState<CallRecord | null>(null);

  // Active Chat Viewport (either DM peer OR Group)
  const [activePeer, setActivePeer] = useState<PublicUserView | null>(null);
  const [activeGroup, setActiveGroup] = useState<GroupChat | null>(null);
  const [activeMessages, setActiveMessages] = useState<ChatMessage[]>([]);
  const [typingPeers, setTypingPeers] = useState<Record<string, boolean>>({});
  const [groupTypingUsers, setGroupTypingUsers] = useState<Record<string, Record<string, boolean>>>({});

  // WebRTC Call State (1:1 + Group + Call Waiting + Camera Switch + Screen Share)
  const [callPhase, setCallPhase] = useState<CallPhase>('idle');
  const [callType, setCallType] = useState<'audio' | 'video'>('audio');
  const [callPeer, setCallPeer] = useState<PublicUserView | null>(null);
  const [callGroupTitle, setCallGroupTitle] = useState<string | null>(null);
  const [groupCallParticipants, setGroupCallParticipants] = useState<string[]>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isRemoteScreenSharing, setIsRemoteScreenSharing] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isCallMinimized, setIsCallMinimized] = useState(false);
  const [waitingCall, setWaitingCall] = useState<{
    callId: string;
    callType: 'audio' | 'video';
    fromUser: PublicUserView;
  } | null>(null);
  const [callMediaError, setCallMediaError] = useState<string | null>(null);

  // Refs for stable WS & WebRTC access
  const wsRef = useRef<WebSocket | null>(null);
  const activePeerRef = useRef<PublicUserView | null>(null);
  const activeGroupRef = useRef<GroupChat | null>(null);
  const currentUserRef = useRef<UserProfile | null>(null);
  const callIdRef = useRef<string | null>(null);
  const callPeerRef = useRef<PublicUserView | null>(null);
  const callPhaseRef = useRef<CallPhase>('idle');
  const callTypeRef = useRef<'audio' | 'video'>('audio');
  const isGroupCallRef = useRef<boolean>(false);
  const isCameraOffRef = useRef<boolean>(false);
  const isScreenSharingRef = useRef<boolean>(false);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const isCallMinimizedRef = useRef<boolean>(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const groupPeerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callTimeoutRef = useRef<number | null>(null);
  const iceRestartTimerRef = useRef<number | null>(null);
  const headsUpTimerRef = useRef<number | null>(null);
  const conversationsRef = useRef<ConversationSummary[]>([]);
  const groupsRef = useRef<GroupChat[]>([]);
  const notifiedMsgIdsRef = useRef<Set<string>>(new Set());
  const initialSyncDoneRef = useRef<boolean>(false);
  const rowLongPressTimerRef = useRef<number | null>(null);
  const rowLongPressTriggeredRef = useRef<boolean>(false);
  const outboxRetryTimerRef = useRef<number | null>(null);
  const flushingOutboxRef = useRef<boolean>(false);
  const tokenRef = useRef<string | null>(token);
  const accountsRef = useRef<AccountSummary[]>(accounts);
  const handleIncomingCallSignalRef = useRef<
    (payload: { callId: string; callType: 'audio' | 'video'; fromUser: PublicUserView }) => void
  >(() => {});
  const flushOutboxRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    accountsRef.current = accounts;
  }, [accounts]);

  useEffect(() => {
    activePeerRef.current = activePeer;
  }, [activePeer]);

  useEffect(() => {
    activeGroupRef.current = activeGroup;
  }, [activeGroup]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    callPhaseRef.current = callPhase;
  }, [callPhase]);

  useEffect(() => {
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

  useEffect(() => {
    isScreenSharingRef.current = isScreenSharing;
  }, [isScreenSharing]);

  useEffect(() => {
    facingModeRef.current = facingMode;
  }, [facingMode]);

  useEffect(() => {
    isCallMinimizedRef.current = isCallMinimized;
  }, [isCallMinimized]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.dataset.mwTheme = darkMode ? 'dark' : 'light';
    try {
      localStorage.setItem('mw_dark_mode', darkMode ? '1' : '0');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  useEffect(() => {
    applyFontScale(getStoredFontScale());
  }, []);

  const appSkin = resolveAppSkin(currentUser?.chatTheme);

  useEffect(() => {
    applySkinDataset(appSkin);
  }, [appSkin]);

  useEffect(() => {
    if (!bannerAlert) return;
    const t = window.setTimeout(() => setBannerAlert(null), 4000);
    return () => window.clearTimeout(t);
  }, [bannerAlert]);

  useEffect(() => {
    if (!missedCallAlert) return;
    const t = window.setTimeout(() => setMissedCallAlert(null), 5000);
    return () => window.clearTimeout(t);
  }, [missedCallAlert]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!token || q.length < 3) {
      setRemoteSearchUsers([]);
      setSearchingRemoteUsers(false);
      return;
    }
    let cancelled = false;
    setSearchingRemoteUsers(true);
    const timer = window.setTimeout(() => {
      apiRequest<{ users: PublicUserView[] }>(`/api/users/search?q=${encodeURIComponent(q)}`, {
        token,
      })
        .then((res) => {
          if (!cancelled) setRemoteSearchUsers(res.users || []);
        })
        .catch(() => {
          if (!cancelled) setRemoteSearchUsers([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingRemoteUsers(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, token]);

  useEffect(() => {
    if (!callMediaError) return;
    const t = window.setTimeout(() => setCallMediaError(null), 4500);
    return () => window.clearTimeout(t);
  }, [callMediaError]);

  useEffect(() => {
    if (
      token &&
      currentUser &&
      currentUser.hasPersonalKey &&
      !needsPermissionsStep &&
      !isAppLocked &&
      pendingNewUserGuide
    ) {
      setShowAiGuideModal(true);
      setPendingNewUserGuide(false);
      try {
        localStorage.setItem(`mw_seen_ai_guide_${currentUser.id}`, '1');
      } catch {
        // Ignore storage error
      }
    }
  }, [token, currentUser, needsPermissionsStep, isAppLocked, pendingNewUserGuide]);

  const accountProofsRef = useRef<Record<string, AccountEnrollmentProof>>({});
  const accountPinTokensRef = useRef<Record<string, string>>({});
  const activeMessagesRef = useRef<ChatMessage[]>([]);
  const contactsRef = useRef<ContactEntry[]>([]);

  useEffect(() => {
    activeMessagesRef.current = activeMessages;
  }, [activeMessages]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  // Persistent Session Bootstrap on Mount (hydrates immediately from IndexedDB + auto-resumes via ECDSA device key)
  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | null = null;

    async function enrollCurrentSession(authToken: string, user: UserProfile, accs: AccountSummary[]) {
      try {
        const keyInfo = await getOrCreateDeviceKeyInfo();
        if (!keyInfo) return;
        const isMobile = typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent);
        const enrolled = await apiRequest<{
          ok: boolean;
          enrollmentProof?: string;
          accountProofs?: Record<string, AccountEnrollmentProof>;
        }>('/api/auth/register-device-key', {
          method: 'POST',
          token: authToken,
          body: {
            devicePublicKey: keyInfo.publicJwk,
            deviceLabel: isMobile ? 'Mobile Browser / PWA' : 'Desktop Web Browser',
          },
        });
        const mergedProofs = {
          ...accountProofsRef.current,
          ...(enrolled.accountProofs || {}),
        };
        if (enrolled.enrollmentProof) {
          mergedProofs[user.id] = {
            userId: user.id,
            phone: user.phone,
            name: user.name,
            proof: enrolled.enrollmentProof,
          };
        }
        accountProofsRef.current = mergedProofs;
        await saveActiveSessionVault({
          token: authToken,
          userId: user.id,
          phone: user.phone,
          user,
          accounts: accs,
          enrollmentProof: mergedProofs[user.id]?.proof || enrolled.enrollmentProof,
          accountProofs: mergedProofs,
          pinCredentialToken: accountPinTokensRef.current[user.id],
          accountPinTokens: accountPinTokensRef.current,
          updatedAt: Date.now(),
        });
      } catch {
        // Non-fatal
      }
    }

    async function resumeFromVault(vault: ActiveSessionVault): Promise<boolean> {
      try {
        const proof = vault.enrollmentProof || vault.accountProofs?.[vault.userId]?.proof;
        if (!proof) return false;
        const challengeRes = await apiRequest<{ challenge: string }>('/api/auth/challenge');
        const signed = await signWithDeviceKey(
          `${challengeRes.challenge}:${vault.phone}:${(await getOrCreateDeviceKeyInfo())?.keyThumbprint || ''}`,
        );
        if (!signed) return false;
        const mirror =
          (await loadLiveMirror(vault.userId)) ||
          (await loadProtectedBackup(vault.userId, vault.phone));
        const isMobile = typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent);
        const resumed = await apiRequest<{
          authenticated: boolean;
          token: string;
          user: UserProfile;
          accounts: AccountSummary[];
          appLockRequired?: boolean;
          enrollmentProof?: string;
          accountProofs?: Record<string, AccountEnrollmentProof>;
          pinCredentialToken?: string;
          accountPinTokens?: Record<string, string>;
        }>('/api/auth/resume-device', {
          method: 'POST',
          body: {
            challenge: challengeRes.challenge,
            signature: signed.signature,
            devicePublicKey: signed.publicJwk,
            keyThumbprint: signed.keyThumbprint,
            enrollmentProof: proof,
            pinCredentialToken: vault.pinCredentialToken || vault.accountPinTokens?.[vault.userId],
            accountPinTokens: vault.accountPinTokens || accountPinTokensRef.current,
            userSnapshot: vault.user,
            linkedAccounts: Object.values(vault.accountProofs || {}),
            backupBundle: mirror,
            deviceLabel: isMobile ? 'Mobile Browser / PWA' : 'Desktop Web Browser',
            deviceType: isMobile ? 'mobile' : 'web',
          },
        });
        if (cancelled) return true;
        if (resumed.authenticated && resumed.token && resumed.user) {
          const mergedProofs = {
            ...(vault.accountProofs || {}),
            ...(resumed.accountProofs || {}),
          };
          const mergedPinTokens = {
            ...(vault.accountPinTokens || {}),
            ...(resumed.accountPinTokens || {}),
          };
          if (resumed.pinCredentialToken) {
            mergedPinTokens[resumed.user.id] = resumed.pinCredentialToken;
          }
          accountProofsRef.current = mergedProofs;
          accountPinTokensRef.current = mergedPinTokens;
          setToken(resumed.token);
          setCurrentUser(resumed.user);
          setAccounts(resumed.accounts || []);
          setIsAppLocked(Boolean(resumed.appLockRequired));
          setNeedsPermissionsStep(false);
          setSessionRetryError(false);
          await saveActiveSessionVault({
            token: resumed.token,
            userId: resumed.user.id,
            phone: resumed.user.phone,
            user: resumed.user,
            accounts: resumed.accounts || [],
            enrollmentProof: resumed.enrollmentProof || mergedProofs[resumed.user.id]?.proof,
            accountProofs: mergedProofs,
            pinCredentialToken: mergedPinTokens[resumed.user.id],
            accountPinTokens: mergedPinTokens,
            updatedAt: Date.now(),
          });
          return true;
        }
      } catch {
        // Fall through
      }
      return false;
    }

    async function verifySession(attempt = 0) {
      if (cancelled) return;
      const vault = await loadActiveSessionVault();
      if (cancelled) return;

      if (vault && vault.user) {
        accountProofsRef.current = vault.accountProofs || {};
        const restoredPinTokens: Record<string, string> = { ...(vault.accountPinTokens || {}) };
        if (vault.pinCredentialToken) {
          restoredPinTokens[vault.userId] = vault.pinCredentialToken;
        }
        accountPinTokensRef.current = restoredPinTokens;
        setToken((prev) => prev || vault.token);
        setCurrentUser((prev) => prev || vault.user);
        setAccounts((prev) => (prev.length > 0 ? prev : vault.accounts || []));
        setCheckingSession(false);

        const mirror =
          (await loadLiveMirror(vault.userId)) ||
          (await loadProtectedBackup(vault.userId, vault.phone));
        if (!cancelled && mirror) {
          if (mirror.conversations && mirror.conversations.length > 0) {
            setConversations((prev) =>
              prev.length > 0
                ? prev
                : (mirror.conversations || []).map((c) => ({
                    ...c,
                    peer: { ...c.peer, isOnline: false },
                  })),
            );
          }
          if (mirror.groups && mirror.groups.length > 0) {
            setGroups((prev) => (prev.length > 0 ? prev : mirror.groups || []));
          }
          if (mirror.starredMessages && mirror.starredMessages.length > 0) {
            setStarredMessages((prev) => (prev.length > 0 ? prev : mirror.starredMessages || []));
          }
        }
      }

      try {
        const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
        if (vault?.token) {
          headers['Authorization'] = `Bearer ${vault.token}`;
        }
        const res = await fetch('/api/auth/session', {
          method: 'GET',
          headers,
          credentials: 'include',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          authenticated: boolean;
          token?: string;
          user?: UserProfile;
          accounts?: AccountSummary[];
          appLockRequired?: boolean;
          pinCredentialToken?: string;
          accountPinTokens?: Record<string, string>;
        };
        if (cancelled) return;
        setSessionRetryError(false);

        if (data.authenticated && data.token && data.user) {
          let resolvedUser = data.user;
          const mergedPinTokens: Record<string, string> = {
            ...accountPinTokensRef.current,
            ...(vault?.accountPinTokens || {}),
            ...(data.accountPinTokens || {}),
          };
          if (vault?.pinCredentialToken && !mergedPinTokens[resolvedUser.id]) {
            mergedPinTokens[resolvedUser.id] = vault.pinCredentialToken;
          }
          if (data.pinCredentialToken) {
            mergedPinTokens[resolvedUser.id] = data.pinCredentialToken;
          }

          // If server restarted and lost PIN hash while client has a server-signed credential token,
          // restore it transparently before updating state so user never sees "Create new PIN" again.
          if (!resolvedUser.hasPersonalKey && mergedPinTokens[resolvedUser.id]) {
            try {
              const synced = await apiRequest<{
                ok: boolean;
                user?: UserProfile;
                pinCredentialToken?: string;
                accountPinTokens?: Record<string, string>;
              }>('/api/auth/sync-credential', {
                method: 'POST',
                token: data.token,
                body: {
                  pinCredentialToken: mergedPinTokens[resolvedUser.id],
                  accountPinTokens: mergedPinTokens,
                },
              });
              if (synced.user) resolvedUser = synced.user;
              if (synced.accountPinTokens) Object.assign(mergedPinTokens, synced.accountPinTokens);
              if (synced.pinCredentialToken) mergedPinTokens[resolvedUser.id] = synced.pinCredentialToken;
            } catch {
              // Non-fatal
            }
          }
          if (cancelled) return;

          accountPinTokensRef.current = mergedPinTokens;
          setToken(data.token);
          setCurrentUser(resolvedUser);
          setAccounts(data.accounts || []);
          setIsAppLocked(Boolean(data.appLockRequired));
          setNeedsPermissionsStep(false);

          const hasProof = Boolean(vault?.enrollmentProof || accountProofsRef.current[resolvedUser.id]?.proof);
          if (!hasProof) {
            void enrollCurrentSession(data.token, resolvedUser, data.accounts || []);
          } else {
            await saveActiveSessionVault({
              token: data.token,
              userId: resolvedUser.id,
              phone: resolvedUser.phone,
              user: resolvedUser,
              accounts: data.accounts || [],
              enrollmentProof:
                vault?.enrollmentProof || accountProofsRef.current[resolvedUser.id]?.proof,
              accountProofs: accountProofsRef.current,
              pinCredentialToken: mergedPinTokens[resolvedUser.id],
              accountPinTokens: mergedPinTokens,
              updatedAt: Date.now(),
            });
          }

          // If server restarted with empty chats while device has local mirror, auto-sync back up
          const mirror = await loadLiveMirror(data.user.id);
          if (mirror && mirror.messages.length > 0) {
            void apiRequest('/api/backup/auto-sync', {
              method: 'POST',
              token: data.token,
              body: { bundle: mirror },
            }).catch(() => {});
          }
          setCheckingSession(false);
          return;
        }

        if (vault) {
          const resumedOk = await resumeFromVault(vault);
          if (resumedOk) {
            setCheckingSession(false);
            return;
          }
        }

        setCheckingSession(false);
      } catch {
        if (cancelled) return;
        if (attempt < 3) {
          retryTimer = window.setTimeout(() => verifySession(attempt + 1), 700 * (attempt + 1));
        } else {
          if (!vault) {
            setSessionRetryError(true);
          }
          setCheckingSession(false);
        }
      }
    }

    setCheckingSession(true);
    setSessionRetryError(false);
    verifySession(0);

    const onOnlineRetry = () => {
      if (!currentUserRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        verifySession(0);
      }
    };
    window.addEventListener('online', onOnlineRetry);

    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      window.removeEventListener('online', onOnlineRetry);
    };
  }, [sessionRetryTick]);

  const showBrowserNotification = useCallback(
    (
      title: string,
      body: string,
      opts?: {
        peerId?: string;
        groupId?: string;
        avatarUrl?: string | null;
        isMessage?: boolean;
        msgId?: string;
        isCall?: boolean;
      },
    ) => {
      const user = currentUserRef.current;
      if (user && !opts?.isCall && !user.notificationPrefs.messageNotifications) return;
      const previewBody = user?.notificationPrefs.preview === false ? 'New message received' : body;

      if (opts?.isMessage) {
        if (headsUpTimerRef.current) {
          window.clearTimeout(headsUpTimerRef.current);
        }
        setHeadsUpReplyExpanded(false);
        setHeadsUpReply('');
        setHeadsUpNotif({
          id: `${Date.now()}`,
          title,
          body: previewBody,
          peerId: opts.peerId,
          groupId: opts.groupId,
          avatarUrl: opts.avatarUrl,
        });
        headsUpTimerRef.current = window.setTimeout(() => {
          setHeadsUpNotif((prev) => (prev ? null : prev));
        }, 5500);
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const resolveIconUrl = (raw?: string | null) => {
          const chosen = raw && raw.trim() ? raw.trim() : '/pwa-192x192.png';
          if (chosen.startsWith('data:')) return chosen;
          try {
            return new URL(chosen, window.location.origin).href;
          } catch {
            return '/pwa-192x192.png';
          }
        };
        const resolvedIcon = resolveIconUrl(opts?.avatarUrl);
        const resolvedBadge = resolveIconUrl('/pwa-192x192.png');
        const baseTag = opts?.groupId
          ? `group:${opts.groupId}`
          : opts?.peerId
            ? `dm:${opts.peerId}`
            : 'mishkat-wire';
        const resolvedTag = opts?.msgId ? `${baseTag}:${opts.msgId}` : baseTag;

        const basicOptions: NotificationOptions = {
          body: previewBody,
          icon: resolvedIcon,
          badge: resolvedBadge,
          tag: resolvedTag,
          silent: false,
          data: { peerId: opts?.peerId, groupId: opts?.groupId },
        };

        const notifOptions: NotificationOptions & {
          actions?: Array<{ action: string; title: string; type?: string; placeholder?: string }>;
          renotify?: boolean;
          silent?: boolean | null;
          timestamp?: number;
        } = {
          ...basicOptions,
          silent: false,
          renotify: Boolean(opts?.isCall),
          timestamp: Date.now(),
          actions:
            !opts?.isCall && (opts?.peerId || opts?.groupId)
              ? [
                  { action: 'mark_read', title: 'Mark as read' },
                  {
                    action: 'reply',
                    type: 'text',
                    title: 'Reply',
                    placeholder: 'Type a reply...',
                  },
                ]
              : undefined,
        };

        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.ready
            .then((reg) =>
              reg.showNotification(title, notifOptions).catch(() =>
                reg.showNotification(title, basicOptions),
              ),
            )
            .catch(() => {
              try {
                new Notification(title, {
                  body: previewBody,
                  icon: resolvedIcon,
                  tag: resolvedTag,
                  silent: false,
                });
              } catch {
                // Ignore in restricted iframe
              }
            });
        } else {
          try {
            new Notification(title, {
              body: previewBody,
              icon: resolvedIcon,
              tag: resolvedTag,
              silent: false,
            });
          } catch {
            // Ignore in restricted iframe
          }
        }
      }
    },
    [],
  );

  const refreshAllData = useCallback(
    async (authToken: string) => {
      try {
        const [
          chatsRes,
          groupsRes,
          commRes,
          chanRes,
          broadRes,
          contactsRes,
          storiesRes,
          callsRes,
          meRes,
        ] = await Promise.all([
          apiRequest<{ conversations: ConversationSummary[] }>('/api/chats', { token: authToken }),
          apiRequest<{ groups: GroupChat[] }>('/api/groups', { token: authToken }),
          apiRequest<{ communities: Community[] }>('/api/communities', { token: authToken }),
          apiRequest<{ channels: Channel[] }>('/api/channels', { token: authToken }),
          apiRequest<{ broadcasts: BroadcastList[] }>('/api/broadcasts', { token: authToken }),
          apiRequest<{ contacts: ContactEntry[] }>('/api/contacts', { token: authToken }),
          apiRequest<{ stories: StoryItem[] }>('/api/stories', { token: authToken }),
          apiRequest<{ calls: CallRecord[]; callLinks?: CallLink[] }>('/api/calls', {
            token: authToken,
          }),
          apiRequest<{
            activeIncomingCalls?: Array<{
              callId: string;
              callType: 'audio' | 'video';
              fromUser: PublicUserView;
            }>;
          }>('/api/me', { token: authToken }).catch(() => ({ activeIncomingCalls: [] })),
        ]);

        const activeIncoming = meRes?.activeIncomingCalls || [];
        if (activeIncoming.length > 0) {
          handleIncomingCallSignalRef.current(activeIncoming[0]);
        }

        const me = currentUserRef.current;
        if (me) {
          if (!initialSyncDoneRef.current) {
            initialSyncDoneRef.current = true;
            for (const c of chatsRes.conversations) {
              if (c.lastMessage?.id) notifiedMsgIdsRef.current.add(c.lastMessage.id);
            }
            for (const g of groupsRes.groups) {
              if (g.lastMessage?.id) notifiedMsgIdsRef.current.add(g.lastMessage.id);
            }
          } else {
            // Fallback notification trigger for messages caught via HTTP sync after Wi-Fi/Data resume
            for (const c of chatsRes.conversations) {
              const lm = c.lastMessage;
              if (
                lm &&
                !notifiedMsgIdsRef.current.has(lm.id) &&
                lm.senderId !== me.id &&
                !lm.callLog &&
                c.unreadCount > 0 &&
                activePeerRef.current?.id !== c.peer.id
              ) {
                notifiedMsgIdsRef.current.add(lm.id);
                const pref = me.chatPrefs[c.peer.id];
                const isMutedChat = pref?.mutedUntil && pref.mutedUntil > Date.now();
                if (!isMutedChat && me.notificationPrefs.messageNotifications) {
                  const preview =
                    lm.text ||
                    (lm.attachment
                      ? `📎 ${lm.attachment.originalName || lm.attachment.kind}`
                      : 'Sent a message');
                  showBrowserNotification(c.peer.name, preview, {
                    peerId: c.peer.id,
                    avatarUrl: c.peer.avatarUrl,
                    isMessage: true,
                    msgId: lm.id,
                  });
                }
              }
            }
            for (const g of groupsRes.groups) {
              const lm = g.lastMessage;
              if (
                lm &&
                !notifiedMsgIdsRef.current.has(lm.id) &&
                lm.senderId !== me.id &&
                (g.unreadCount || 0) > 0 &&
                activeGroupRef.current?.id !== g.id
              ) {
                notifiedMsgIdsRef.current.add(lm.id);
                const pref = me.chatPrefs[`group:${g.id}`];
                const isMutedChat = pref?.mutedUntil && pref.mutedUntil > Date.now();
                if (!isMutedChat && me.notificationPrefs.groupNotifications) {
                  const preview = `${lm.senderName || 'Member'}: ${lm.text || 'Sent media'}`;
                  showBrowserNotification(g.name, preview, {
                    groupId: g.id,
                    avatarUrl: g.avatarUrl,
                    isMessage: true,
                    msgId: lm.id,
                  });
                }
              }
            }
          }
        }

        setConversations(chatsRes.conversations);
        setGroups(groupsRes.groups);
        setCommunities(commRes.communities);
        setChannels(chanRes.channels);
        setBroadcasts(broadRes.broadcasts);
        setContacts(contactsRes.contacts);
        setStories(storiesRes.stories);
        setCalls(callsRes.calls);
        setCallLinks(callsRes.callLinks || []);

        // Keep open peer & profile modal presence/lastSeen synchronized
        setActivePeer((prev) => {
          if (!prev) return prev;
          const updatedConv = chatsRes.conversations.find((c) => c.peer.id === prev.id);
          if (updatedConv) return updatedConv.peer;
          const updatedContact = contactsRes.contacts.find((c) => c.contactUserId === prev.id)?.user;
          return updatedContact || prev;
        });
        setProfilePeer((prev) => {
          if (!prev) return prev;
          const updatedConv = chatsRes.conversations.find((c) => c.peer.id === prev.id);
          if (updatedConv) return updatedConv.peer;
          const updatedContact = contactsRes.contacts.find((c) => c.contactUserId === prev.id)?.user;
          return updatedContact || prev;
        });

        if (activeGroupRef.current) {
          const updatedGroup = groupsRes.groups.find((g) => g.id === activeGroupRef.current?.id);
          if (updatedGroup) setActiveGroup(updatedGroup);
        }
      } catch {
        // Ignore transient errors
      }
    },
    [showBrowserNotification],
  );

  const refreshActiveThread = useCallback(async () => {
    if (!token) return;
    if (activePeerRef.current) {
      const res = await apiRequest<{ peer: PublicUserView; messages: ChatMessage[] }>(
        `/api/chats/${activePeerRef.current.id}/messages`,
        { token },
      ).catch(() => null);
      if (res) {
        setActivePeer(res.peer);
        setActiveMessages(res.messages);
      }
    } else if (activeGroupRef.current) {
      const res = await apiRequest<{ group: GroupChat; messages: ChatMessage[] }>(
        `/api/groups/${activeGroupRef.current.id}/messages`,
        { token },
      ).catch(() => null);
      if (res) {
        setActiveGroup(res.group);
        setActiveMessages(res.messages);
      }
    }
    refreshAllData(token);
  }, [token, refreshAllData]);

  useEffect(() => {
    if (chatFilter === 'starred' && token) {
      apiRequest<{ messages: ChatMessage[] }>('/api/messages/starred', { token })
        .then((r) => setStarredMessages(r.messages))
        .catch(() => {});
    }
  }, [chatFilter, token]);

  const cleanupCallResources = useCallback(() => {
    soundController.stopRingtone();
    if (callTimeoutRef.current) {
      window.clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
    if (iceRestartTimerRef.current) {
      window.clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.ontrack = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    for (const pc of groupPeerConnectionsRef.current.values()) {
      pc.close();
    }
    groupPeerConnectionsRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
    groupPendingIceRef.current = {};
    callIdRef.current = null;
    callPeerRef.current = null;
    isGroupCallRef.current = false;
    setLocalStream(null);
    setRemoteStream(null);
    setCallPhase('idle');
    setCallPeer(null);
    setCallGroupTitle(null);
    setGroupCallParticipants([]);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsScreenSharing(false);
    setIsRemoteScreenSharing(false);
    setIsCallMinimized(false);
    setWaitingCall(null);
    setCallMediaError(null);
  }, []);

  const triggerIceRestart = useCallback(
    async (pc: RTCPeerConnection, targetUserId: string, activeCallId: string) => {
      if (callPhaseRef.current !== 'connected') return;
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      try {
        if (typeof pc.restartIce === 'function') {
          pc.restartIce();
        }
        const offer = await pc.createOffer({ iceRestart: true });
        await pc.setLocalDescription(offer);
        wsRef.current.send(
          JSON.stringify({
            type: isGroupCallRef.current ? 'group-call:offer' : 'call:offer',
            callId: activeCallId,
            toUserId: targetUserId,
            payload: offer,
          }),
        );
      } catch {
        // Ignore transient renegotiation failure; next resume/WS reconnect retries
      }
    },
    [],
  );

  const createPeerConnection = useCallback(
    (targetUserId: string, activeCallId: string) => {
      const pc = new RTCPeerConnection(RTC_ICE_SERVERS);
      const remote = new MediaStream();
      setRemoteStream(remote);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : event.track
              ? [event.track]
              : [];
        let changed = false;
        incomingTracks.forEach((track) => {
          if (!remote.getTracks().some((existing) => existing.id === track.id)) {
            remote.addTrack(track);
            changed = true;
          }
        });
        if (changed || incomingTracks.length > 0) {
          setRemoteStream(new MediaStream(remote.getTracks()));
        }
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const candidateJson = event.candidate.toJSON();
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: isGroupCallRef.current ? 'group-call:ice' : 'call:ice',
              callId: activeCallId,
              toUserId: targetUserId,
              payload: candidateJson,
            }),
          );
        } else if (!isGroupCallRef.current && tokenRef.current) {
          void apiRequest(`/api/calls/${encodeURIComponent(activeCallId)}/signal`, {
            method: 'POST',
            token: tokenRef.current,
            body: { type: 'call:ice', toUserId: targetUserId, payload: candidateJson },
          }).catch(() => {});
        }
      };

      const scheduleRecovery = () => {
        if (callPhaseRef.current !== 'connected') return;
        const state = pc.iceConnectionState;
        if (state === 'disconnected' || state === 'failed') {
          if (iceRestartTimerRef.current) window.clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = window.setTimeout(() => {
            if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
              void triggerIceRestart(pc, targetUserId, activeCallId);
            }
          }, 1800);
        } else if (state === 'connected' || state === 'completed') {
          if (iceRestartTimerRef.current) {
            window.clearTimeout(iceRestartTimerRef.current);
            iceRestartTimerRef.current = null;
          }
        }
      };

      pc.oniceconnectionstatechange = scheduleRecovery;
      pc.onconnectionstatechange = scheduleRecovery;

      if (isGroupCallRef.current) {
        groupPeerConnectionsRef.current.set(targetUserId, pc);
      } else {
        pcRef.current = pc;
      }
      return pc;
    },
    [triggerIceRestart],
  );

  const persistUpdatedUserState = useCallback(
    (updated: UserProfile, nextAccounts?: AccountSummary[], newPinCredentialToken?: string) => {
      setCurrentUser(updated);
      if (newPinCredentialToken) {
        accountPinTokensRef.current = {
          ...accountPinTokensRef.current,
          [updated.id]: newPinCredentialToken,
        };
      }
      const authToken = tokenRef.current;
      if (!authToken) return;
      const mergedAccounts = (nextAccounts || accountsRef.current).map((a) =>
        a.id === updated.id
          ? {
              ...a,
              name: updated.name,
              username: updated.username,
              avatarUrl: updated.avatarUrl,
            }
          : a,
      );
      void saveActiveSessionVault({
        token: authToken,
        userId: updated.id,
        phone: updated.phone,
        user: updated,
        accounts: mergedAccounts,
        enrollmentProof: accountProofsRef.current[updated.id]?.proof,
        accountProofs: accountProofsRef.current,
        pinCredentialToken: accountPinTokensRef.current[updated.id],
        accountPinTokens: accountPinTokensRef.current,
        updatedAt: Date.now(),
      });
    },
    [],
  );

  const handleIncomingCallSignal = useCallback(
    (payload: { callId: string; callType: 'audio' | 'video'; fromUser: PublicUserView }) => {
      const incomingCallId = String(payload.callId || '');
      if (!incomingCallId) return;
      if (callIdRef.current === incomingCallId || waitingCall?.callId === incomingCallId) {
        return;
      }
      const incomingType = payload.callType === 'video' ? 'video' : 'audio';
      const fromUser = payload.fromUser;
      const me = currentUserRef.current;

      if (callPhaseRef.current !== 'idle') {
        setWaitingCall({ callId: incomingCallId, callType: incomingType, fromUser });
        soundController.playMessagePing(me?.notificationPrefs.ringtone || 'classic', true);
        return;
      }

      isGroupCallRef.current = false;
      callIdRef.current = incomingCallId;
      callPeerRef.current = fromUser;
      callTypeRef.current = incomingType;
      setCallPeer(fromUser);
      setCallGroupTitle(null);
      setCallType(incomingType);
      setCallPhase('incoming');
      if (me?.notificationPrefs.callNotifications !== false) {
        soundController.startRingtone(
          'incoming',
          me?.notificationPrefs.ringtone || 'classic',
          me?.notificationPrefs.vibration ?? true,
          me?.notificationPrefs.customRingtoneUrl,
        );
      }
      showBrowserNotification(
        `Incoming ${incomingType === 'video' ? 'Video' : 'Audio'} Call`,
        `${fromUser.name} (${formatBDPhoneDisplay(fromUser.phone)}) is calling...`,
        { peerId: fromUser.id, avatarUrl: fromUser.avatarUrl, isCall: true, msgId: incomingCallId },
      );
    },
    [showBrowserNotification, waitingCall?.callId],
  );

  useEffect(() => {
    handleIncomingCallSignalRef.current = handleIncomingCallSignal;
  }, [handleIncomingCallSignal]);

  const sendWs = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const openConversationWithPeer = useCallback(
    async (peer: PublicUserView, skipLockCheck = false) => {
      if (!token) return;
      const isLocked = Boolean(currentUserRef.current?.chatPrefs[peer.id]?.locked);
      if (isLocked && !skipLockCheck && !unlockedChatKeys[peer.id]) {
        setLockPromptTarget({ kind: 'dm', peer });
        setLockPromptPin('');
        setLockPromptError(null);
        return;
      }
      setActiveTab('chats');
      setActiveGroup(null);
      setActivePeer(peer);
      try {
        const res = await apiRequest<{ peer: PublicUserView; messages: ChatMessage[] }>(
          `/api/chats/${peer.id}/messages`,
          { token },
        );
        setActivePeer(res.peer);
        setActiveMessages(res.messages);
        sendWs({ type: 'chat:seen', peerId: peer.id });
        if (currentUserRef.current?.chatPrefs[peer.id]?.markedUnread) {
          apiRequest<{ user: UserProfile }>('/api/me/chat-prefs', {
            method: 'PATCH',
            token,
            body: { chatKey: peer.id, patch: { markedUnread: false } },
          })
            .then((u) => setCurrentUser(u.user))
            .catch(() => {});
        }
        setConversations((prev) =>
          prev.map((c) => (c.peer.id === peer.id ? { ...c, unreadCount: 0 } : c)),
        );
      } catch {
        const meId = currentUserRef.current?.id;
        const mirror = meId ? await loadLiveMirror(meId) : null;
        if (mirror) {
          setActiveMessages(
            mirror.messages.filter(
              (m) =>
                !m.groupId &&
                ((m.senderId === meId && m.receiverId === peer.id) ||
                  (m.senderId === peer.id && m.receiverId === meId)),
            ),
          );
        } else {
          setActiveMessages([]);
        }
      }
    },
    [token, sendWs, unlockedChatKeys],
  );

  const openGroupConversation = useCallback(
    async (group: GroupChat, skipLockCheck = false) => {
      if (!token) return;
      const key = `group:${group.id}`;
      const isLocked = Boolean(currentUserRef.current?.chatPrefs[key]?.locked);
      if (isLocked && !skipLockCheck && !unlockedChatKeys[key]) {
        setLockPromptTarget({ kind: 'group', group });
        setLockPromptPin('');
        setLockPromptError(null);
        return;
      }
      setActiveTab('chats');
      setActivePeer(null);
      setActiveGroup(group);
      try {
        const res = await apiRequest<{ group: GroupChat; messages: ChatMessage[] }>(
          `/api/groups/${group.id}/messages`,
          { token },
        );
        setActiveGroup(res.group);
        setActiveMessages(res.messages);
        sendWs({ type: 'group:seen', groupId: group.id });
        setGroups((prev) =>
          prev.map((g) => (g.id === group.id ? { ...res.group, unreadCount: 0 } : g)),
        );
      } catch {
        const meId = currentUserRef.current?.id;
        const mirror = meId ? await loadLiveMirror(meId) : null;
        if (mirror) {
          setActiveMessages(mirror.messages.filter((m) => m.groupId === group.id));
        } else {
          setActiveMessages([]);
        }
      }
    },
    [token, sendWs, unlockedChatKeys],
  );

  const refreshActiveThreadRef = useRef(refreshActiveThread);
  useEffect(() => {
    refreshActiveThreadRef.current = refreshActiveThread;
  }, [refreshActiveThread]);

  // Listen to Service Worker notification clicks & incoming background push events
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      const data = event.data as { type?: string; peerId?: string; groupId?: string } | null;
      if (data?.type === 'PUSH_RECEIVED') {
        refreshActiveThreadRef.current();
        return;
      }
      if (data?.type !== 'OPEN_CHAT_FROM_NOTIF') return;
      if (data.groupId) {
        const grp = groupsRef.current.find((g) => g.id === data.groupId);
        if (grp) openGroupConversation(grp);
      } else if (data.peerId) {
        const conv = conversationsRef.current.find((c) => c.peer.id === data.peerId);
        if (conv) openConversationWithPeer(conv.peer);
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, [openConversationWithPeer, openGroupConversation]);

  const currentUserId = currentUser?.id ?? null;

  // Deep link handler when app opens cold from an outside-app push notification tap
  useEffect(() => {
    if (!token || !currentUserId || needsPermissionsStep || isAppLocked) return;
    if (conversations.length === 0 && groups.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const openPeerId = params.get('openPeer');
    const openGroupId = params.get('openGroup');
    const openCallId = params.get('openCall');
    if (!openPeerId && !openGroupId && !openCallId) return;

    window.history.replaceState({}, '', window.location.pathname);
    if (openGroupId) {
      const grp = groups.find((g) => g.id === openGroupId);
      if (grp) openGroupConversation(grp);
    } else if (openPeerId) {
      const conv = conversations.find((c) => c.peer.id === openPeerId);
      if (conv) openConversationWithPeer(conv.peer);
    }
  }, [
    token,
    currentUserId,
    needsPermissionsStep,
    isAppLocked,
    conversations,
    groups,
    openConversationWithPeer,
    openGroupConversation,
  ]);

  // Native Android APK (Capacitor) FCM registration & notification tap deep-link
  useEffect(() => {
    if (!token || !currentUserId) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void initNativeAndroidPush(token, ({ peerId, groupId }) => {
      if (groupId) {
        const grp = groupsRef.current.find((g) => g.id === groupId);
        if (grp) openGroupConversation(grp);
      } else if (peerId) {
        const conv = conversationsRef.current.find((c) => c.peer.id === peerId);
        if (conv) openConversationWithPeer(conv.peer);
      }
    }).then((cleanup) => {
      if (cancelled) {
        cleanup();
      } else {
        dispose = cleanup;
      }
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [token, currentUserId, openConversationWithPeer, openGroupConversation]);

  // Register EVERY user & EVERY device for background Web Push whenever logged in & keep subscription synced
  useEffect(() => {
    if (!token || !currentUserId) return;
    let active = true;
    const retryTimers: number[] = [];
    const syncPush = async () => {
      await syncPushAuthToken(token);
      if (isAppLocked) return;
      let status: WebPushSubscribeStatus = 'default';
      if (typeof Notification !== 'undefined') {
        if (active) setNotifPermState(Notification.permission);
        if (Notification.permission === 'granted') {
          status = await ensureWebPushSubscribed(token).catch(
            () => 'error' as WebPushSubscribeStatus,
          );
          if (active) setPushDiagnostic(status);
        } else {
          status = isEmbeddedPreviewIframe()
            ? 'iframe-blocked'
            : Notification.permission === 'denied'
              ? 'denied'
              : 'default';
          if (active) setPushDiagnostic(status);
        }
      } else if (active) {
        status = isEmbeddedPreviewIframe() ? 'iframe-blocked' : 'unsupported';
        setPushDiagnostic(status);
      }
      const subCount = await fetchPushSubscriptionCount(token);
      if (active && subCount >= 0) {
        setServerPushSubCount(subCount);
      }
      return { status, subCount };
    };

    void syncPush().then((res) => {
      if (!active || !res) return;
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        (res.status !== 'subscribed' || res.subCount === 0)
      ) {
        retryTimers.push(window.setTimeout(() => void syncPush(), 4000));
        retryTimers.push(window.setTimeout(() => void syncPush(), 12000));
      }
    });

    const onVis = () => {
      if (document.visibilityState === 'visible') void syncPush();
    };
    const onFocus = () => void syncPush();
    const onOnline = () => void syncPush();
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onOnline);
    }
    const pushSyncInterval = window.setInterval(() => void syncPush(), 3 * 60 * 1000);
    return () => {
      active = false;
      retryTimers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', onOnline);
      }
      window.clearInterval(pushSyncInterval);
    };
  }, [token, currentUserId, needsPermissionsStep, isAppLocked, notifPermState]);

  // Continuous Automatic Local Vault Mirror + Daily Server Backup Sync (throttled to avoid lag & battery drain)
  useEffect(() => {
    if (!token || !currentUser) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const timer = window.setTimeout(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const existingMirror = await loadLiveMirror(currentUser.id);
        const nextBundle = buildLocalBundleFromState({
          user: currentUser,
          conversations,
          groups,
          contacts,
          existingBundle: existingMirror,
          extraMessages: activeMessages,
          starredMessages,
        });
        await saveLiveMirror(currentUser.id, nextBundle);

        const prevProtected = await loadProtectedBackup(currentUser.id, currentUser.phone);
        const shouldRefreshProtected =
          !prevProtected ||
          (nextBundle.messages.length >= prevProtected.messages.length &&
            Date.now() - prevProtected.exportedAt > 6 * 60 * 60 * 1000);
        if (shouldRefreshProtected && nextBundle.messages.length > 0) {
          await saveProtectedBackup(currentUser.id, currentUser.phone, nextBundle);
        }

        const todayKey = new Date().toISOString().slice(0, 10);
        const lastServerSyncKey = `mw_daily_sync_${currentUser.id}`;
        const prevSynced = sessionStorage.getItem(lastServerSyncKey);
        if (prevSynced !== todayKey) {
          sessionStorage.setItem(lastServerSyncKey, todayKey);
          void apiRequest('/api/backup/daily-run', {
            method: 'POST',
            token,
            body: { force: false },
          }).catch(() => {});
        }
      } catch {
        // Ignore background mirror errors
      }
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [token, currentUser, conversations, groups, contacts, activeMessages, starredMessages]);

  // WebSocket lifecycle + Always-On Wi-Fi / Mobile Data Heartbeat & Reconnect
  useEffect(() => {
    if (!token || !currentUserId || needsPermissionsStep || isAppLocked) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let syncTimer: number | null = null;
    let lastPongAt = Date.now();

    function connect() {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        lastPongAt = Date.now();
        const isVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
        ws.send(JSON.stringify({ type: 'auth', token, visible: isVisible }));
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = String(msg.type || '');
        const me = currentUserRef.current;

        if (type === 'pong') {
          lastPongAt = Date.now();
          return;
        }

        if (type === 'auth:ok') {
          lastPongAt = Date.now();
          refreshAllData(token!);
          refreshActiveThreadRef.current();
          void flushOutboxRef.current();
          const unseen = (msg.unseenMissedCalls as CallRecord[]) || [];
          if (unseen.length > 0) {
            setMissedCallAlert(unseen[0]);
            showBrowserNotification(
              'Missed Call',
              `You missed a ${unseen[0].type} call from ${unseen[0].peer?.name || 'a contact'}.`,
            );
          }
          return;
        }

        if (type === 'message:new') {
          const incoming = msg.message as ChatMessage;
          const wsSenderAvatar =
            typeof msg.senderAvatarUrl === 'string' ? msg.senderAvatarUrl : null;
          notifiedMsgIdsRef.current.add(incoming.id);
          const isIncomingFromOther = incoming.senderId !== me?.id;
          if (isIncomingFromOther && !incoming.groupId) {
            try {
              ws.send(JSON.stringify({ type: 'message:ack', messageId: incoming.id }));
            } catch {
              // Ignore transient ack failure
            }
          }
          const openPeer = activePeerRef.current;
          const openGroup = activeGroupRef.current;
          const previewText =
            incoming.text ||
            (incoming.attachment
              ? `📎 ${incoming.attachment.originalName || incoming.attachment.kind}`
              : incoming.location
                ? '📍 Shared location'
                : incoming.contactCard
                  ? `👤 Contact: ${incoming.contactCard.name}`
                  : incoming.poll
                    ? `📊 Poll: ${incoming.poll.question}`
                    : 'Sent a message');

          if (incoming.groupId) {
            const grp = groupsRef.current.find((g) => g.id === incoming.groupId);
            const senderLabel = incoming.senderName || 'Member';
            if (openGroup && openGroup.id === incoming.groupId) {
              setActiveMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
              );
              if (isIncomingFromOther) {
                ws.send(JSON.stringify({ type: 'group:seen', groupId: incoming.groupId }));
              }
            } else if (isIncomingFromOther && me?.notificationPrefs.groupNotifications) {
              const pref = me.chatPrefs[`group:${incoming.groupId}`];
              const isMutedChat = pref?.mutedUntil && pref.mutedUntil > Date.now();
              if (!isMutedChat) {
                showBrowserNotification(
                  grp ? `${grp.name}` : 'Group Message',
                  `${senderLabel}: ${previewText}`,
                  {
                    groupId: incoming.groupId,
                    avatarUrl: wsSenderAvatar || grp?.avatarUrl || null,
                    isMessage: true,
                    msgId: incoming.id,
                  },
                );
              }
            }
          } else {
            const peerId = isIncomingFromOther ? incoming.senderId : incoming.receiverId;
            const conv = conversationsRef.current.find((c) => c.peer.id === peerId);
            const senderTitle = conv?.peer.name || incoming.senderName || 'New Message';
            if (openPeer && openPeer.id === peerId) {
              setActiveMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
              );
              if (isIncomingFromOther) {
                ws.send(JSON.stringify({ type: 'chat:seen', peerId }));
              }
            } else if (isIncomingFromOther && !incoming.callLog && me?.notificationPrefs.messageNotifications) {
              const pref = me.chatPrefs[peerId];
              const isMutedChat = pref?.mutedUntil && pref.mutedUntil > Date.now();
              if (!isMutedChat) {
                const contactAvatar =
                  contactsRef.current.find((c) => c.contactUserId === peerId)?.user?.avatarUrl || null;
                showBrowserNotification(senderTitle, previewText, {
                  peerId,
                  avatarUrl: wsSenderAvatar || conv?.peer.avatarUrl || contactAvatar,
                  isMessage: true,
                  msgId: incoming.id,
                });
              }
            }
          }

          if (refreshAllDebounceRef.current) window.clearTimeout(refreshAllDebounceRef.current);
          refreshAllDebounceRef.current = window.setTimeout(() => {
            refreshAllData(token!);
          }, 1200);
          return;
        }

        if (type === 'message:updated') {
          const updated = msg.message as ChatMessage;
          setActiveMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          if (refreshAllDebounceRef.current) window.clearTimeout(refreshAllDebounceRef.current);
          refreshAllDebounceRef.current = window.setTimeout(() => {
            refreshAllData(token!);
          }, 1200);
          return;
        }

        if (type === 'message:status') {
          const messageId = String(msg.messageId || '');
          const status = msg.status as ChatMessage['status'];
          const deliveredAt = msg.deliveredAt as number | undefined;
          setActiveMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, status, deliveredAt } : m)),
          );
          setConversations((prev) =>
            prev.map((c) =>
              c.lastMessage?.id === messageId
                ? { ...c, lastMessage: { ...c.lastMessage, status, deliveredAt } }
                : c,
            ),
          );
          return;
        }

        if (type === 'message:status_bulk') {
          const messageIds = (msg.messageIds as string[]) || [];
          const status = msg.status as ChatMessage['status'];
          const seenAt = msg.seenAt as number | undefined;
          const idSet = new Set(messageIds);
          setActiveMessages((prev) =>
            prev.map((m) => (idSet.has(m.id) ? { ...m, status, seenAt } : m)),
          );
          setConversations((prev) =>
            prev.map((c) =>
              c.lastMessage && idSet.has(c.lastMessage.id)
                ? { ...c, lastMessage: { ...c.lastMessage, status, seenAt } }
                : c,
            ),
          );
          return;
        }

        if (type === 'group:updated') {
          refreshAllData(token!);
          if (activeGroupRef.current && String(msg.groupId) === activeGroupRef.current.id) {
            apiRequest<{ group: GroupChat; messages: ChatMessage[] }>(
              `/api/groups/${activeGroupRef.current.id}/messages`,
              { token: token! },
            )
              .then((r) => {
                setActiveGroup(r.group);
                setActiveMessages(r.messages);
              })
              .catch(() => {});
          }
          return;
        }

        if (type === 'presence:update') {
          const userId = String(msg.userId || '');
          const isOnline = Boolean(msg.isOnline);
          const lastSeen = (msg.lastSeen as number | null) ?? null;
          const avatarUrl = (msg.avatarUrl as string | null) ?? null;

          setConversations((prev) =>
            prev.map((c) =>
              c.peer.id === userId
                ? { ...c, peer: { ...c.peer, isOnline, lastSeen, avatarUrl } }
                : c,
            ),
          );
          setActivePeer((prev) =>
            prev && prev.id === userId ? { ...prev, isOnline, lastSeen, avatarUrl } : prev,
          );
          setProfilePeer((prev) =>
            prev && prev.id === userId ? { ...prev, isOnline, lastSeen, avatarUrl } : prev,
          );
          setContacts((prev) =>
            prev.map((c) =>
              c.contactUserId === userId && c.user
                ? { ...c, user: { ...c.user, isOnline, lastSeen, avatarUrl } }
                : c,
            ),
          );
          return;
        }

        if (type === 'typing:start' || type === 'typing:stop') {
          const fromUserId = String(msg.fromUserId || '');
          const groupId = typeof msg.groupId === 'string' ? msg.groupId : '';
          if (groupId) {
            setGroupTypingUsers((prev) => ({
              ...prev,
              [groupId]: {
                ...(prev[groupId] || {}),
                [fromUserId]: type === 'typing:start',
              },
            }));
          } else {
            setTypingPeers((prev) => ({
              ...prev,
              [fromUserId]: type === 'typing:start',
            }));
          }
          return;
        }

        if (type === 'story:updated') {
          apiRequest<{ stories: StoryItem[] }>('/api/stories', { token: token! })
            .then((r) => setStories(r.stories))
            .catch(() => {});
          return;
        }

        if (type === 'call:missed') {
          const missed = msg.call as CallRecord;
          setMissedCallAlert(missed);
          showBrowserNotification(
            'Missed Call',
            `Missed ${missed.type} call from ${missed.peer?.name || 'Unknown'}.`,
            {
              peerId: missed.peer?.id,
              avatarUrl: missed.peer?.avatarUrl,
              msgId: missed.id,
            },
          );
          refreshAllData(token!);
          return;
        }

        if (type === 'admin:key_reset_request') {
          if (me?.phone === '+8801618071324' && msg.request) {
            const reqItem = msg.request as AdminKeyResetRequestItem;
            setAdminResetAlert(reqItem);
            soundController.playMessagePing(me.notificationPrefs.ringtone || 'classic', true);
            showBrowserNotification(
              `Key Reset OTP: ${reqItem.otpCode}`,
              `${reqItem.userName || 'User'} (${reqItem.phone}) ভুলে যাওয়া কী রিসেট করার OTP চেয়েছে।`,
              { peerId: reqItem.userId, msgId: reqItem.id },
            );
          }
          return;
        }

        if (type === 'admin:key_reset_completed') {
          const uid = String(msg.userId || '');
          setAdminResetAlert((prev) => (prev && prev.userId === uid ? null : prev));
          return;
        }

        if (type === 'admin:login_otp_request') {
          if (me?.phone === '+8801618071324' && msg.request) {
            const reqItem = msg.request as AdminLoginOtpRequestItem;
            setAdminLoginOtpAlert(reqItem);
            soundController.playMessagePing(me.notificationPrefs.ringtone || 'classic', true);
            showBrowserNotification(
              `Login OTP: ${reqItem.otpCode}`,
              `${reqItem.userName || 'User'} (${reqItem.phone}) লগইন করার জন্য OTP চেয়েছে।`,
              { peerId: me.id, msgId: reqItem.id },
            );
          }
          return;
        }

        if (type === 'admin:login_otp_completed') {
          const donePhone = String(msg.phone || '');
          setAdminLoginOtpAlert((prev) => (prev && prev.phone === donePhone ? null : prev));
          return;
        }

        // --- 1:1 WebRTC Signaling ---
        if (type === 'call:state') {
          const state = msg.state === 'ringing' ? 'ringing' : 'calling';
          setCallPhase(state);
          if (state === 'ringing' && !soundController.isRinging()) {
            soundController.startRingtone('outgoing');
          }
          return;
        }

        if (type === 'call:incoming') {
          const incomingCallId = String(msg.callId || '');
          const incomingType = msg.callType === 'video' ? 'video' : 'audio';
          const fromUser = msg.fromUser as PublicUserView;
          handleIncomingCallSignalRef.current({
            callId: incomingCallId,
            callType: incomingType,
            fromUser,
          });
          return;
        }

        if (type === 'call:accepted') {
          soundController.stopRingtone();
          if (callTimeoutRef.current) {
            window.clearTimeout(callTimeoutRef.current);
            callTimeoutRef.current = null;
          }
          setCallPhase('connected');

          const peerId = callPeerRef.current?.id;
          const activeCallId = callIdRef.current;
          if (!peerId || !activeCallId) return;

          const pc = createPeerConnection(peerId, activeCallId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: 'call:offer',
                callId: activeCallId,
                toUserId: peerId,
                payload: offer,
              }),
            );
          } else if (tokenRef.current) {
            void apiRequest(`/api/calls/${encodeURIComponent(activeCallId)}/signal`, {
              method: 'POST',
              token: tokenRef.current,
              body: { type: 'call:offer', toUserId: peerId, payload: offer },
            }).catch(() => {});
          }
          return;
        }

        if (type === 'call:offer') {
          const activeCallId = String(msg.callId || '');
          const fromUserId = String(msg.fromUserId || '');
          const offer = msg.payload as RTCSessionDescriptionInit;

          const pc = pcRef.current || createPeerConnection(fromUserId, activeCallId);
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          for (const candidate of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          }
          pendingIceRef.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: 'call:answer',
                callId: activeCallId,
                toUserId: fromUserId,
                payload: answer,
              }),
            );
          } else if (tokenRef.current) {
            void apiRequest(`/api/calls/${encodeURIComponent(activeCallId)}/signal`, {
              method: 'POST',
              token: tokenRef.current,
              body: { type: 'call:answer', toUserId: fromUserId, payload: answer },
            }).catch(() => {});
          }
          setCallPhase('connected');
          return;
        }

        if (type === 'call:answer') {
          const answer = msg.payload as RTCSessionDescriptionInit;
          if (pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
            for (const candidate of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            }
            pendingIceRef.current = [];
          }
          return;
        }

        if (type === 'call:ice') {
          const candidate = msg.payload as RTCIceCandidateInit;
          if (pcRef.current && pcRef.current.remoteDescription) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(candidate);
          }
          return;
        }

        if (type === 'call:screen_share') {
          setIsRemoteScreenSharing(Boolean(msg.sharing));
          return;
        }

        if (type === 'call:blocked') {
          cleanupCallResources();
          setBannerAlert(
            typeof msg.error === 'string' && msg.error
              ? msg.error
              : 'Cannot call a blocked contact.',
          );
          return;
        }

        if (type === 'error') {
          if (typeof msg.error === 'string' && msg.error) {
            setBannerAlert(msg.error);
          }
          return;
        }

        if (type === 'call:rejected' || type === 'call:ended') {
          cleanupCallResources();
          refreshAllData(token!);
          return;
        }

        if (type === 'call:active_sync') {
          const syncedCallId = String(msg.callId || '');
          const syncedPeerId = String(msg.peerId || '');
          if (
            callPhaseRef.current === 'connected' &&
            callIdRef.current === syncedCallId &&
            pcRef.current &&
            (pcRef.current.iceConnectionState === 'disconnected' ||
              pcRef.current.iceConnectionState === 'failed')
          ) {
            void triggerIceRestart(pcRef.current, syncedPeerId, syncedCallId);
          }
          return;
        }

        // --- Group Voice & Video Calls (#60, #61) ---
        if (type === 'group-call:incoming') {
          if (callPhaseRef.current !== 'idle') return;
          const incomingCallId = String(msg.callId || '');
          const groupName = String(msg.groupName || 'Group Call');
          const gCallType = msg.callType === 'video' ? 'video' : 'audio';
          const fromUser = msg.fromUser as PublicUserView;

          isGroupCallRef.current = true;
          callIdRef.current = incomingCallId;
          callPeerRef.current = fromUser;
          callTypeRef.current = gCallType;
          setCallPeer(fromUser);
          setCallGroupTitle(groupName);
          setGroupCallParticipants([fromUser.name]);
          setCallType(gCallType);
          setCallPhase('incoming');
          soundController.startRingtone(
            'incoming',
            me?.notificationPrefs.ringtone || 'classic',
            me?.notificationPrefs.vibration ?? true,
            me?.notificationPrefs.customRingtoneUrl,
          );
          return;
        }

        if (type === 'group-call:peer-joined') {
          soundController.stopRingtone();
          const activeCallId = String(msg.callId || '');
          const peerUserId = String(msg.userId || '');
          if (activeCallId !== callIdRef.current || !peerUserId) return;
          setGroupCallParticipants((prev) =>
            prev.includes(peerUserId) ? prev : [...prev, peerUserId],
          );
          const pc = createPeerConnection(peerUserId, activeCallId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(
            JSON.stringify({
              type: 'group-call:offer',
              callId: activeCallId,
              toUserId: peerUserId,
              payload: offer,
            }),
          );
          return;
        }

        if (type === 'group-call:offer') {
          const activeCallId = String(msg.callId || '');
          const fromUserId = String(msg.fromUserId || '');
          const offer = msg.payload as RTCSessionDescriptionInit;
          const pc =
            groupPeerConnectionsRef.current.get(fromUserId) ||
            createPeerConnection(fromUserId, activeCallId);
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          const queuedOfferIce = groupPendingIceRef.current[fromUserId] || [];
          for (const candidate of queuedOfferIce) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          }
          delete groupPendingIceRef.current[fromUserId];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(
            JSON.stringify({
              type: 'group-call:answer',
              callId: activeCallId,
              toUserId: fromUserId,
              payload: answer,
            }),
          );
          return;
        }

        if (type === 'group-call:answer') {
          const fromUserId = String(msg.fromUserId || '');
          const answer = msg.payload as RTCSessionDescriptionInit;
          const pc = groupPeerConnectionsRef.current.get(fromUserId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
            const queuedAnswerIce = groupPendingIceRef.current[fromUserId] || [];
            for (const candidate of queuedAnswerIce) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            }
            delete groupPendingIceRef.current[fromUserId];
          }
          return;
        }

        if (type === 'group-call:ice') {
          const fromUserId = String(msg.fromUserId || '');
          const candidate = msg.payload as RTCIceCandidateInit;
          const pc = groupPeerConnectionsRef.current.get(fromUserId);
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            if (!groupPendingIceRef.current[fromUserId]) {
              groupPendingIceRef.current[fromUserId] = [];
            }
            groupPendingIceRef.current[fromUserId].push(candidate);
          }
          return;
        }

        if (type === 'group-call:peer-left') {
          const peerUserId = String(msg.userId || '');
          const pc = groupPeerConnectionsRef.current.get(peerUserId);
          if (pc) {
            pc.close();
            groupPeerConnectionsRef.current.delete(peerUserId);
          }
          setGroupCallParticipants((prev) => prev.filter((p) => p !== peerUserId));
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          if (reconnectTimer) window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    }

    function ensureConnectedAndSync() {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        if (reconnectTimer) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connect();
      } else if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'ping' }));
        } catch {
          ws.close();
        }
      }
      refreshActiveThreadRef.current();
    }

    connect();

    // Heartbeat to detect silent mobile-data / Wi-Fi NAT drops without draining battery
    heartbeatTimer = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastPongAt > 50000) {
        ws.close();
        return;
      }
      try {
        ws.send(JSON.stringify({ type: 'ping' }));
      } catch {
        ws.close();
      }
    }, 20000);

    // Lightweight safety sync only when visible (WS handles real-time delivery)
    syncTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        ensureConnectedAndSync();
      }
    }, 20000);

    const recoverCallMediaOnResume = async () => {
      if (callPhaseRef.current !== 'connected') return;
      if (
        pcRef.current &&
        callPeerRef.current &&
        callIdRef.current &&
        (pcRef.current.iceConnectionState === 'disconnected' ||
          pcRef.current.iceConnectionState === 'failed')
      ) {
        void triggerIceRestart(pcRef.current, callPeerRef.current.id, callIdRef.current);
      }
      if (
        callTypeRef.current === 'video' &&
        !isCameraOffRef.current &&
        !isScreenSharingRef.current &&
        localStreamRef.current
      ) {
        const currentVid = localStreamRef.current.getVideoTracks()[0];
        if (!currentVid || currentVid.readyState === 'ended') {
          try {
            const cam = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: facingModeRef.current },
            });
            const newTrack = cam.getVideoTracks()[0];
            if (newTrack && localStreamRef.current) {
              if (currentVid) localStreamRef.current.removeTrack(currentVid);
              localStreamRef.current.addTrack(newTrack);
              setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
              const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
              if (sender) await sender.replaceTrack(newTrack);
              for (const pc of groupPeerConnectionsRef.current.values()) {
                const gSender = pc.getSenders().find((s) => s.track?.kind === 'video');
                if (gSender) await gSender.replaceTrack(newTrack);
              }
            }
          } catch {
            // Ignore camera re-acquire failure
          }
        }
      }
    };

    const reportPresenceAway = () => {
      const ts = Date.now();
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'presence:away', ts }));
        } catch {
          // Fallback to keepalive HTTP below
        }
      }
      if (token) {
        fetch('/api/presence/away', {
          method: 'POST',
          keepalive: true,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ ts }),
        }).catch(() => {});
      }
    };

    const reportPresenceActive = () => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'presence:active' }));
        } catch {
          // Ignore
        }
      }
      if (token) {
        fetch('/api/presence/active', {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        }).catch(() => {});
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        reportPresenceActive();
        ensureConnectedAndSync();
        void recoverCallMediaOnResume();
        void flushOutboxRef.current();
      } else {
        reportPresenceAway();
      }
    };
    const handleOnline = () => {
      if (document.visibilityState === 'visible') {
        reportPresenceActive();
      }
      ensureConnectedAndSync();
      void recoverCallMediaOnResume();
      void flushOutboxRef.current();
    };
    const netInfo = (navigator as unknown as { connection?: EventTarget }).connection;

    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleOnline);
    window.addEventListener('pagehide', reportPresenceAway);
    window.addEventListener('beforeunload', reportPresenceAway);
    document.addEventListener('visibilitychange', handleVisibility);
    netInfo?.addEventListener?.('change', handleOnline);

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (syncTimer) window.clearInterval(syncTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleOnline);
      window.removeEventListener('pagehide', reportPresenceAway);
      window.removeEventListener('beforeunload', reportPresenceAway);
      document.removeEventListener('visibilitychange', handleVisibility);
      netInfo?.removeEventListener?.('change', handleOnline);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [
    token,
    currentUserId,
    needsPermissionsStep,
    isAppLocked,
    refreshAllData,
    cleanupCallResources,
    createPeerConnection,
    triggerIceRestart,
    showBrowserNotification,
  ]);

  // --- Call Actions ---
  async function handleStartCall(peer: PublicUserView, type: 'audio' | 'video') {
    if (callPhaseRef.current !== 'idle') return;
    // Unlock audio context & start audible ringback sound immediately on tap
    soundController.startRingtone('outgoing');
    isGroupCallRef.current = false;
    const newCallId = crypto.randomUUID();
    callIdRef.current = newCallId;
    callPeerRef.current = peer;
    callTypeRef.current = type;
    setCallPeer(peer);
    setCallGroupTitle(null);
    setCallType(type);
    setCallPhase('calling');
    setCallMediaError(null);

    try {
      const lowData = currentUser?.mediaPrefs.lowDataCalls;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video:
          type === 'video'
            ? { facingMode, width: lowData ? 480 : 1280, height: lowData ? 360 : 720 }
            : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
    } catch {
      setCallMediaError('Camera/microphone permission unavailable.');
    }

    sendWs({
      type: 'call:start',
      callId: newCallId,
      toUserId: peer.id,
      callType: type,
    });

    if (token) {
      apiRequest<{ ok: boolean; callId: string; state: 'ringing' | 'calling' }>('/api/calls/start', {
        method: 'POST',
        token,
        body: { callId: newCallId, toUserId: peer.id, callType: type },
      })
        .then((res) => {
          if (callIdRef.current === newCallId && res.state === 'ringing' && callPhaseRef.current === 'calling') {
            setCallPhase('ringing');
          }
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
            if (callIdRef.current === newCallId) {
              cleanupCallResources();
            }
            setBannerAlert(err.message);
          }
        });
    }

    callTimeoutRef.current = window.setTimeout(() => {
      if (callPhaseRef.current === 'calling' || callPhaseRef.current === 'ringing') {
        sendWs({
          type: 'call:hangup',
          callId: newCallId,
          toUserId: peer.id,
          reason: 'missed',
        });
        if (token) {
          apiRequest(`/api/calls/${encodeURIComponent(newCallId)}/hangup`, {
            method: 'POST',
            token,
            body: { reason: 'missed' },
          }).catch(() => {});
        }
        cleanupCallResources();
        if (token) refreshAllData(token);
      }
    }, 45000);
  }

  async function handleStartGroupCall(group: GroupChat, type: 'audio' | 'video') {
    if (callPhaseRef.current !== 'idle') return;
    soundController.startRingtone('outgoing');
    window.setTimeout(() => {
      if (isGroupCallRef.current && callPhaseRef.current === 'connected') {
        soundController.stopRingtone();
      }
    }, 10000);
    isGroupCallRef.current = true;
    const newCallId = crypto.randomUUID();
    callIdRef.current = newCallId;
    callTypeRef.current = type;
    setCallPeer(null);
    setCallGroupTitle(group.name);
    setGroupCallParticipants([currentUser?.name || 'You']);
    setCallType(type);
    setCallPhase('connected');
    setCallMediaError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
    } catch {
      setCallMediaError('Microphone/camera permission unavailable.');
    }

    sendWs({
      type: 'group-call:start',
      callId: newCallId,
      groupId: group.id,
      callType: type,
    });
  }

  async function handleAcceptCall() {
    const activeCallId = callIdRef.current;
    const peer = callPeerRef.current;
    if (!activeCallId) return;

    soundController.stopRingtone();
    try {
      const lowData = currentUser?.mediaPrefs.lowDataCalls;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video:
          callTypeRef.current === 'video'
            ? { facingMode, width: lowData ? 480 : 1280, height: lowData ? 360 : 720 }
            : false,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
    } catch {
      setCallMediaError('Could not access microphone/camera.');
    }

    if (isGroupCallRef.current) {
      setCallPhase('connected');
      sendWs({ type: 'group-call:join', callId: activeCallId });
      return;
    }

    if (!peer) return;
    createPeerConnection(peer.id, activeCallId);
    setCallPhase('connected');
    sendWs({ type: 'call:accept', callId: activeCallId, toUserId: peer.id });
    if (token) {
      apiRequest(`/api/calls/${encodeURIComponent(activeCallId)}/accept`, {
        method: 'POST',
        token,
      }).catch(() => {});
    }
  }

  function handleRejectCall() {
    const activeCallId = callIdRef.current;
    const peer = callPeerRef.current;
    if (activeCallId && !isGroupCallRef.current && peer) {
      sendWs({ type: 'call:reject', callId: activeCallId, toUserId: peer.id });
      if (token) {
        apiRequest(`/api/calls/${encodeURIComponent(activeCallId)}/reject`, {
          method: 'POST',
          token,
        }).catch(() => {});
      }
    }
    cleanupCallResources();
    if (token) refreshAllData(token);
  }

  function handleHangupCall() {
    const activeCallId = callIdRef.current;
    const peer = callPeerRef.current;
    const wasUnanswered = callPhaseRef.current === 'calling' || callPhaseRef.current === 'ringing';
    if (activeCallId) {
      if (isGroupCallRef.current) {
        sendWs({ type: 'group-call:leave', callId: activeCallId });
      } else if (peer) {
        sendWs({ type: 'call:hangup', callId: activeCallId, toUserId: peer.id });
        if (token) {
          apiRequest(`/api/calls/${encodeURIComponent(activeCallId)}/hangup`, {
            method: 'POST',
            token,
            body: { reason: wasUnanswered ? 'missed' : 'completed' },
          }).catch(() => {});
        }
      }
    }
    cleanupCallResources();
    if (token) refreshAllData(token);
  }

  function handleToggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  }

  function handleToggleCamera() {
    const next = !isCameraOff;
    setIsCameraOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  }

  async function handleSwitchCamera() {
    const prevMode = facingMode;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    setCallMediaError(null);
    const oldTrack = localStreamRef.current?.getVideoTracks()[0];
    if (oldTrack && localStreamRef.current) {
      localStreamRef.current.removeTrack(oldTrack);
      oldTrack.stop();
    }
    await new Promise((r) => window.setTimeout(r, 90));
    try {
      let newCamStream: MediaStream;
      try {
        newCamStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: nextMode } },
        });
      } catch {
        newCamStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: nextMode },
        });
      }
      const newTrack = newCamStream.getVideoTracks()[0];
      if (!newTrack) return;
      localStreamRef.current?.addTrack(newTrack);
      setLocalStream(localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : newCamStream);
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(newTrack);
      for (const pc of groupPeerConnectionsRef.current.values()) {
        const gSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (gSender) await gSender.replaceTrack(newTrack);
      }
    } catch {
      setFacingMode(prevMode);
      setCallMediaError('Secondary camera is not available on this device.');
    }
  }

  async function stopScreenShareRestoreCamera() {
    const old = localStreamRef.current?.getVideoTracks()[0];
    if (old && localStreamRef.current) {
      localStreamRef.current.removeTrack(old);
      old.stop();
    }
    try {
      if (callTypeRef.current === 'video') {
        const cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode } });
        const camTrack = cam.getVideoTracks()[0];
        if (camTrack && localStreamRef.current) {
          localStreamRef.current.addTrack(camTrack);
          const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) await sender.replaceTrack(camTrack);
          for (const pc of groupPeerConnectionsRef.current.values()) {
            const gSender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (gSender) await gSender.replaceTrack(camTrack);
          }
        }
      }
      setLocalStream(localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : null);
    } catch {
      setLocalStream(localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : null);
    }
    setIsScreenSharing(false);
    if (callPeerRef.current && callIdRef.current) {
      sendWs({
        type: 'call:screen_share',
        callId: callIdRef.current,
        toUserId: callPeerRef.current.id,
        sharing: false,
      });
    }
  }

  async function handleToggleScreenShare() {
    setCallMediaError(null);
    if (isScreenSharing) {
      await stopScreenShareRestoreCamera();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCallMediaError('Screen sharing requires Chrome/Edge desktop or a browser supporting screen capture.');
      return;
    }

    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = display.getVideoTracks()[0];
      if (!screenTrack) return;
      const old = localStreamRef.current?.getVideoTracks()[0];
      if (old && localStreamRef.current) {
        localStreamRef.current.removeTrack(old);
        old.stop();
      }
      if (localStreamRef.current) {
        localStreamRef.current.addTrack(screenTrack);
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      } else {
        localStreamRef.current = display;
        setLocalStream(display);
      }

      if (pcRef.current) {
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else if (localStreamRef.current && callPeerRef.current && callIdRef.current) {
          pcRef.current.addTrack(screenTrack, localStreamRef.current);
          const offer = await pcRef.current.createOffer();
          await pcRef.current.setLocalDescription(offer);
          sendWs({
            type: 'call:offer',
            callId: callIdRef.current,
            toUserId: callPeerRef.current.id,
            payload: offer,
          });
        }
      }
      for (const pc of groupPeerConnectionsRef.current.values()) {
        const gSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (gSender) await gSender.replaceTrack(screenTrack);
      }

      if (callPeerRef.current && callIdRef.current) {
        sendWs({
          type: 'call:screen_share',
          callId: callIdRef.current,
          toUserId: callPeerRef.current.id,
          sharing: true,
        });
      }

      screenTrack.onended = () => {
        stopScreenShareRestoreCamera().catch(() => {});
      };
      setIsScreenSharing(true);
    } catch {
      setCallMediaError('Screen sharing was cancelled or blocked by browser permissions.');
    }
  }

  function handleAcceptWaitingCall() {
    if (!waitingCall) return;
    const next = waitingCall;
    // End current call first
    const oldCallId = callIdRef.current;
    const oldPeer = callPeerRef.current;
    if (oldCallId && oldPeer) {
      sendWs({ type: 'call:hangup', callId: oldCallId, toUserId: oldPeer.id });
    }
    cleanupCallResources();
    isGroupCallRef.current = false;
    callIdRef.current = next.callId;
    callPeerRef.current = next.fromUser;
    callTypeRef.current = next.callType;
    setCallPeer(next.fromUser);
    setCallType(next.callType);
    handleAcceptCall();
  }

  function handleDeclineWaitingCall() {
    if (!waitingCall) return;
    sendWs({
      type: 'call:reject',
      callId: waitingCall.callId,
      toUserId: waitingCall.fromUser.id,
    });
    setWaitingCall(null);
  }

  // --- Messaging Actions (Guaranteed HTTP POST + Persistent Outbox Retry + Real-Time WS + Background Push) ---
  const deliverQueuedMessage = useCallback(
    async (
      body: OutboxMessagePayload,
      authToken: string,
      meId: string,
    ): Promise<'sent' | 'terminal_error' | 'retry'> => {
      try {
        const res = await apiRequest<{ message: ChatMessage }>('/api/messages', {
          method: 'POST',
          token: authToken,
          body,
        });
        const created = res.message;
        const remaining = readOutboxQueue(meId).filter((item) => item.id !== body.id);
        writeOutboxQueue(meId, remaining);

        const sentChatKey = created.groupId ? `group:${created.groupId}` : created.receiverId;
        if (sentChatKey) {
          setCurrentUser((prev) => {
            if (!prev || !prev.chatPrefs[sentChatKey]?.draft) return prev;
            return {
              ...prev,
              chatPrefs: {
                ...prev.chatPrefs,
                [sentChatKey]: {
                  ...prev.chatPrefs[sentChatKey],
                  draft: '',
                },
              },
            };
          });
        }
        const openGroup = activeGroupRef.current;
        const openPeer = activePeerRef.current;
        if (
          (created.groupId && openGroup?.id === created.groupId) ||
          (!created.groupId && openPeer?.id === created.receiverId)
        ) {
          setActiveMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === created.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = created;
              return next;
            }
            return [...prev, created];
          });
        }
        refreshAllData(authToken);
        return 'sent';
      } catch (err) {
        const isTerminalClientError =
          err instanceof ApiError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 408 &&
          err.status !== 429;
        if (isTerminalClientError) {
          const remaining = readOutboxQueue(meId).filter((item) => item.id !== body.id);
          writeOutboxQueue(meId, remaining);
          setActiveMessages((prev) => prev.filter((m) => m.id !== body.id));
          setBannerAlert(err.message);
          return 'terminal_error';
        }
        return 'retry';
      }
    },
    [refreshAllData],
  );

  const flushOutbox = useCallback(async () => {
    const authToken = tokenRef.current;
    const me = currentUserRef.current;
    if (!authToken || !me || flushingOutboxRef.current) return;
    const queue = readOutboxQueue(me.id);
    if (queue.length === 0) return;

    flushingOutboxRef.current = true;
    let needsRetry = false;
    try {
      for (const item of queue) {
        const outcome = await deliverQueuedMessage(item, authToken, me.id);
        if (outcome === 'retry') {
          needsRetry = true;
          break;
        }
      }
    } finally {
      flushingOutboxRef.current = false;
    }

    if (needsRetry) {
      if (outboxRetryTimerRef.current) window.clearTimeout(outboxRetryTimerRef.current);
      outboxRetryTimerRef.current = window.setTimeout(() => {
        void flushOutboxRef.current();
      }, 3000);
    }
  }, [deliverQueuedMessage]);

  useEffect(() => {
    flushOutboxRef.current = flushOutbox;
  }, [flushOutbox]);

  useEffect(() => {
    if (token && currentUserId) {
      void flushOutbox();
    }
    return () => {
      if (outboxRetryTimerRef.current) {
        window.clearTimeout(outboxRetryTimerRef.current);
        outboxRetryTimerRef.current = null;
      }
    };
  }, [token, currentUserId, flushOutbox]);

  async function sendPayloadReliably(body: OutboxMessagePayload) {
    const authToken = tokenRef.current;
    const me = currentUserRef.current;
    if (!authToken || !me) return;

    const queuedItem: OutboxMessagePayload = { ...body, queuedAt: body.queuedAt || Date.now() };
    const prevQueue = readOutboxQueue(me.id);
    if (!prevQueue.some((m) => m.id === queuedItem.id)) {
      writeOutboxQueue(me.id, [...prevQueue, queuedItem]);
    }

    const openGroup = activeGroupRef.current;
    const openPeer = activePeerRef.current;
    if (
      (queuedItem.groupId && openGroup?.id === queuedItem.groupId) ||
      (!queuedItem.groupId && openPeer?.id === queuedItem.receiverId)
    ) {
      const optimisticMsg: ChatMessage = {
        id: queuedItem.id,
        senderId: me.id,
        senderName: me.name,
        receiverId: queuedItem.receiverId || '',
        groupId: queuedItem.groupId,
        text: queuedItem.text,
        createdAt: queuedItem.queuedAt || Date.now(),
        status: 'sent',
        attachment: queuedItem.attachment,
        location: queuedItem.location,
        contactCard: queuedItem.contactCard,
        sticker: queuedItem.sticker,
        gif: queuedItem.gif,
        poll: queuedItem.poll,
        event: queuedItem.event,
        replyTo: queuedItem.replyTo,
        forwarded: queuedItem.forwarded,
        mentions: queuedItem.mentions,
        viewOnce: queuedItem.viewOnce,
      };
      setActiveMessages((prev) =>
        prev.some((m) => m.id === optimisticMsg.id) ? prev : [...prev, optimisticMsg],
      );
    }

    const outcome = await deliverQueuedMessage(queuedItem, authToken, me.id);
    if (outcome === 'retry') {
      if (outboxRetryTimerRef.current) window.clearTimeout(outboxRetryTimerRef.current);
      outboxRetryTimerRef.current = window.setTimeout(() => {
        void flushOutboxRef.current();
      }, 3000);
      setBannerAlert('Message queued — will deliver automatically as soon as connection stabilizes.');
    }
  }

  function handleSendPayload(payload: {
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
  }) {
    if (!currentUser || !token) return;
    if (activeGroup) {
      void sendPayloadReliably({
        id: crypto.randomUUID(),
        receiverId: '',
        groupId: activeGroup.id,
        ...payload,
      });
    } else if (activePeer) {
      void sendPayloadReliably({
        id: crypto.randomUUID(),
        receiverId: activePeer.id,
        ...payload,
      });
    }
  }

  async function handleForwardMessagesTo(
    target: { type: 'dm'; id: string } | { type: 'group'; id: string },
    msgs: ChatMessage[],
  ) {
    if (!token) return;
    for (const m of msgs) {
      await sendPayloadReliably({
        id: crypto.randomUUID(),
        receiverId: target.type === 'dm' ? target.id : '',
        groupId: target.type === 'group' ? target.id : undefined,
        text: m.text,
        attachment: m.attachment,
        location: m.location,
        contactCard: m.contactCard,
        sticker: m.sticker,
        gif: m.gif,
        forwarded: true,
      });
    }
    setBannerAlert(`Forwarded ${msgs.length} message(s).`);
  }

  async function handleQuickAddContact(peer: PublicUserView) {
    if (!token) return;
    try {
      const res = await apiRequest<{ contact: ContactEntry }>('/api/contacts', {
        method: 'POST',
        token,
        body: { phone: peer.phone },
      });
      if (res.contact?.user) {
        setActivePeer((prev) => (prev && prev.id === peer.id ? res.contact.user! : prev));
      } else {
        setActivePeer((prev) => (prev && prev.id === peer.id ? { ...prev, isContact: true } : prev));
      }
      refreshAllData(token);
      setBannerAlert(`Saved ${res.contact?.savedName || peer.phone} to contacts.`);
    } catch {
      // Ignore duplicate
    }
  }

  async function handleReplyPrivately(senderId: string, msg: ChatMessage) {
    if (!token) return;
    const existingConv = conversations.find((c) => c.peer.id === senderId);
    if (existingConv) {
      await openConversationWithPeer(existingConv.peer);
      return;
    }
    const member = activeGroup?.members?.find((m) => m.id === senderId);
    if (member) {
      await openConversationWithPeer(member);
      return;
    }
    const lookup = await apiRequest<{ peer: PublicUserView }>(
      `/api/chats/${senderId}/messages`,
      { token },
    ).catch(() => null);
    if (lookup?.peer) {
      await openConversationWithPeer(lookup.peer);
      setBannerAlert(`Replying privately to ${msg.senderName || lookup.peer.name}`);
    }
  }

  async function handleReplyStoryDm(authorId: string, storyPreview: string, replyText: string) {
    if (!token) return;
    await sendPayloadReliably({
      id: crypto.randomUUID(),
      receiverId: authorId,
      text: replyText,
      replyTo: {
        id: 'story',
        senderId: authorId,
        senderName: 'Status',
        text: storyPreview,
      },
    });
    setBannerAlert('Status reply sent to direct chat.');
  }

  async function handleQrDetected(rawValue: string) {
    setShowQrScanner(false);
    if (!token) return;
    const val = rawValue.trim();
    if (val.startsWith('mw-group:')) {
      const code = val.slice('mw-group:'.length).trim();
      try {
        const res = await apiRequest<{ status: string; group: GroupChat }>(
          `/api/groups/join/${code}`,
          { method: 'POST', token },
        );
        await refreshAllData(token);
        if (res.status === 'joined') {
          openGroupConversation(res.group);
        } else {
          setBannerAlert(`Join request sent to ${res.group.name} admins.`);
        }
      } catch (err) {
        setBannerAlert(err instanceof Error ? err.message : 'Invalid group QR code.');
      }
      return;
    }

    try {
      const lookup = await apiRequest<{ registered: boolean; user?: PublicUserView }>(
        `/api/users/lookup?query=${encodeURIComponent(val)}`,
        { token },
      );
      if (lookup.registered && lookup.user) {
        openConversationWithPeer(lookup.user);
      } else {
        setBannerAlert(`No Mishkat Wire Chat account found for "${val}".`);
      }
    } catch (err) {
      setBannerAlert(err instanceof Error ? err.message : 'Could not resolve QR code.');
    }
  }

  async function handleUnlockChatSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!lockPromptTarget || !token || !currentUser) return;
    setLockPromptError(null);
    if (currentUser.appLockEnabled) {
      try {
        await apiRequest('/api/me/app-lock/verify', {
          method: 'POST',
          token,
          body: { pin: lockPromptPin.trim() },
        });
      } catch (err) {
        setLockPromptError(err instanceof Error ? err.message : 'Incorrect PIN.');
        return;
      }
    }
    const key =
      lockPromptTarget.kind === 'dm'
        ? lockPromptTarget.peer.id
        : `group:${lockPromptTarget.group.id}`;
    setUnlockedChatKeys((prev) => ({ ...prev, [key]: true }));
    const target = lockPromptTarget;
    setLockPromptTarget(null);
    if (target.kind === 'dm') {
      openConversationWithPeer(target.peer, true);
    } else {
      openGroupConversation(target.group, true);
    }
  }

  async function handleSendHeadsUpReply(e: React.FormEvent) {
    e.preventDefault();
    if (!headsUpNotif || !token || !headsUpReply.trim() || sendingHeadsUpReply) return;
    setSendingHeadsUpReply(true);
    try {
      await apiRequest('/api/messages/quick-reply', {
        method: 'POST',
        token,
        body: {
          peerId: headsUpNotif.peerId,
          groupId: headsUpNotif.groupId,
          text: headsUpReply.trim(),
        },
      });
      setHeadsUpReply('');
      setHeadsUpNotif(null);
      refreshAllData(token);
      setBannerAlert('Quick reply sent.');
    } catch (err) {
      setBannerAlert(err instanceof Error ? err.message : 'Could not send quick reply.');
    } finally {
      setSendingHeadsUpReply(false);
    }
  }

  async function handleLogout() {
    await clearActiveSessionVault();
    await clearPushAuthToken();
    accountProofsRef.current = {};
    accountPinTokensRef.current = {};
    if (token) {
      await unsubscribeWebPush(token);
      await apiRequest('/api/auth/logout', { method: 'POST', token }).catch(() => {});
    }
    cleanupCallResources();
    wsRef.current?.close();
    wsRef.current = null;
    notifiedMsgIdsRef.current.clear();
    initialSyncDoneRef.current = false;
    setToken(null);
    setCurrentUser(null);
    setAccounts([]);
    setIsAppLocked(false);
    setActivePeer(null);
    setActiveGroup(null);
    setActiveMessages([]);
    setConversations([]);
    setGroups([]);
    setCommunities([]);
    setChannels([]);
    setBroadcasts([]);
    setContacts([]);
    setStories([]);
    setCalls([]);
  }

  // Android / Browser Hardware Back Button Support (pops overlays, subpages, tabs, then asks Exit confirmation)
  const navStateSnapshot = useMemo(
    () => ({
      hasExitConfirm: exitConfirmOpen,
      hasRowMenu: Boolean(selectedRowMenu),
      hasDeleteConfirm: Boolean(confirmDeleteChatRow),
      hasNewChat: showNewChatModal,
      hasQr: showQrScanner,
      hasListCamera: showListCamera,
      hasProfilePeer: Boolean(profilePeer),
      hasSaveContactPeer: Boolean(saveContactPeer),
      hasSwitchSheet: showSwitchAccountSheet,
      hasChatsMenu: chatsCornerMenuOpen,
      hasMwHub: mwHubOpen,
      hasAiGuide: showAiGuideModal,
      hasUpdatesMenu: updatesMenuOpen,
      hasUpdatesChannels: activeTab === 'status' && updatesSection === 'channels',
      hasLockPrompt: Boolean(lockPromptTarget),
      hasThread: Boolean(activePeer || activeGroup),
      hasFolder: chatFolder !== 'none',
      hasNonHomeTab: activeTab !== 'chats',
    }),
    [
      exitConfirmOpen,
      selectedRowMenu,
      confirmDeleteChatRow,
      showNewChatModal,
      showQrScanner,
      showListCamera,
      profilePeer,
      saveContactPeer,
      showSwitchAccountSheet,
      chatsCornerMenuOpen,
      mwHubOpen,
      showAiGuideModal,
      updatesMenuOpen,
      updatesSection,
      lockPromptTarget,
      activePeer,
      activeGroup,
      chatFolder,
      activeTab,
    ],
  );

  const navSnapshotRef = useRef(navStateSnapshot);
  useEffect(() => {
    navSnapshotRef.current = navStateSnapshot;
  }, [navStateSnapshot]);

  const handleHardwareBack = useCallback((): boolean => {
    if (callPhaseRef.current === 'connected' && !isCallMinimizedRef.current) {
      setIsCallMinimized(true);
      return true;
    }
    const s = navSnapshotRef.current;
    if (s.hasExitConfirm) {
      setExitConfirmOpen(false);
      return true;
    }
    if (s.hasDeleteConfirm) {
      setConfirmDeleteChatRow(null);
      return true;
    }
    if (s.hasRowMenu) {
      setSelectedRowMenu(null);
      return true;
    }
    if (s.hasSaveContactPeer) {
      setSaveContactPeer(null);
      return true;
    }
    if (s.hasProfilePeer) {
      setProfilePeer(null);
      return true;
    }
    if (s.hasSwitchSheet) {
      setShowSwitchAccountSheet(false);
      return true;
    }
    if (s.hasChatsMenu) {
      setChatsCornerMenuOpen(false);
      return true;
    }
    if (s.hasMwHub) {
      setMwHubOpen(false);
      return true;
    }
    if (s.hasAiGuide) {
      setShowAiGuideModal(false);
      return true;
    }
    if (s.hasUpdatesMenu) {
      setUpdatesMenuOpen(false);
      return true;
    }
    if (s.hasLockPrompt) {
      setLockPromptTarget(null);
      return true;
    }
    if (s.hasListCamera) {
      setShowListCamera(false);
      return true;
    }
    if (s.hasNewChat) {
      setShowNewChatModal(false);
      return true;
    }
    if (s.hasQr) {
      setShowQrScanner(false);
      return true;
    }
    if (s.hasThread) {
      if (chatBackHandlerRef.current && chatBackHandlerRef.current()) {
        return true;
      }
      setActivePeer(null);
      setActiveGroup(null);
      return true;
    }
    if (s.hasNonHomeTab && settingsBackHandlerRef.current && settingsBackHandlerRef.current()) {
      return true;
    }
    if (s.hasUpdatesChannels) {
      setUpdatesSection('status');
      return true;
    }
    if (s.hasFolder) {
      setChatFolder('none');
      return true;
    }
    if (s.hasNonHomeTab) {
      setActiveTab('chats');
      return true;
    }
    setExitConfirmOpen(true);
    return false;
  }, []);

  useEffect(() => {
    try {
      window.history.pushState({ mwGuard: true }, '');
    } catch {
      // Ignore
    }
    const onPopState = () => {
      handleHardwareBack();
      try {
        window.history.pushState({ mwGuard: true }, '');
      } catch {
        // Ignore
      }
    };
    window.addEventListener('popstate', onPopState);

    let capHandle: { remove?: () => void } | null = null;
    try {
      const capApp = (
        window as unknown as {
          Capacitor?: {
            Plugins?: {
              App?: {
                addListener?: (
                  event: string,
                  cb: () => void,
                ) => Promise<{ remove: () => void }> | { remove: () => void };
                exitApp?: () => void;
              };
            };
          };
        }
      ).Capacitor?.Plugins?.App;
      if (capApp?.addListener) {
        const res = capApp.addListener('backButton', () => {
          handleHardwareBack();
        });
        if (res && typeof (res as Promise<{ remove: () => void }>).then === 'function') {
          void (res as Promise<{ remove: () => void }>).then((h) => {
            capHandle = h;
          });
        } else {
          capHandle = res as { remove?: () => void };
        }
      }
    } catch {
      // Ignore non-Capacitor environments
    }

    return () => {
      window.removeEventListener('popstate', onPopState);
      capHandle?.remove?.();
    };
  }, [handleHardwareBack]);

  async function handleUpdateRowPref(row: UnifiedChatRow, patch: Partial<ChatUserPref>) {
    if (!token) return;
    const res = await apiRequest<{ user: UserProfile }>('/api/me/chat-prefs', {
      method: 'PATCH',
      token,
      body: { chatKey: row.key, patch },
    });
    setCurrentUser(res.user);
    setSelectedRowMenu(null);
  }

  async function handleDeleteChatRow(row: UnifiedChatRow) {
    if (!token) return;
    const chatKey = row.kind === 'dm' ? row.conv.peer.id : row.group.id;
    const res = await apiRequest<{ user?: UserProfile }>(
      `/api/chats/${encodeURIComponent(chatKey)}?isGroup=${row.kind === 'group'}`,
      { method: 'DELETE', token },
    );
    if (res.user) setCurrentUser(res.user);
    if (row.kind === 'dm' && activePeer?.id === chatKey) setActivePeer(null);
    if (row.kind === 'group' && activeGroup?.id === chatKey) setActiveGroup(null);
    setConfirmDeleteChatRow(null);
    setSelectedRowMenu(null);
    refreshAllData(token);
  }

  async function handleMarkHeadsUpRead() {
    if (!headsUpNotif || !token) return;
    const n = headsUpNotif;
    setHeadsUpNotif(null);
    const targetKey = n.groupId || n.peerId;
    if (!targetKey) return;
    await apiRequest(`/api/chats/${encodeURIComponent(targetKey)}/mark-read`, {
      method: 'POST',
      token,
      body: { isGroup: Boolean(n.groupId) },
    }).catch(() => {});
    refreshAllData(token);
  }

  // Unified Chats List (DM + Group, Pinned, Favorite, Archived, Locked, Draft, Unread)
  const { unifiedChats, lockedCount, archivedCount, filterCounts } = useMemo(() => {
    if (!currentUser) {
      return {
        unifiedChats: [] as UnifiedChatRow[],
        lockedCount: 0,
        archivedCount: 0,
        filterCounts: { all: 0, groups: 0, unread: 0, favorites: 0 },
      };
    }
    const rows: UnifiedChatRow[] = [];

    for (const conv of conversations) {
      const pref = currentUser.chatPrefs[conv.peer.id] || conv.pref || {};
      rows.push({
        kind: 'dm',
        key: conv.peer.id,
        updatedAt: conv.lastMessage?.createdAt || 0,
        unreadCount: conv.unreadCount + (pref.markedUnread && conv.unreadCount === 0 ? 1 : 0),
        pinned: Boolean(pref.pinned),
        favorite: Boolean(pref.favorite),
        archived: Boolean(pref.archived),
        locked: Boolean(pref.locked),
        markedUnread: Boolean(pref.markedUnread),
        mutedUntil: pref.mutedUntil ?? null,
        draft: pref.draft || '',
        conv,
      });
    }

    for (const grp of groups) {
      const key = `group:${grp.id}`;
      const pref = currentUser.chatPrefs[key] || grp.pref || {};
      rows.push({
        kind: 'group',
        key,
        updatedAt: grp.lastMessage?.createdAt || grp.createdAt,
        unreadCount: (grp.unreadCount || 0) + (pref.markedUnread && !grp.unreadCount ? 1 : 0),
        pinned: Boolean(pref.pinned),
        favorite: Boolean(pref.favorite),
        archived: Boolean(pref.archived),
        locked: Boolean(pref.locked),
        markedUnread: Boolean(pref.markedUnread),
        mutedUntil: pref.mutedUntil ?? null,
        draft: pref.draft || '',
        group: grp,
      });
    }

    const lCount = rows.filter((r) => r.locked).length;
    const aCount = rows.filter((r) => r.archived && !r.locked).length;

    const q = searchQuery.trim().toLowerCase();
    const filtered = rows
      .filter((r) => {
        if (chatFolder === 'locked') return r.locked;
        if (chatFolder === 'archived') return r.archived && !r.locked;
        if (r.locked) return false;
        if (chatFilter === 'archived') return r.archived;
        if (r.archived) return false;
        if (chatFilter === 'unread') return r.unreadCount > 0 || r.markedUnread;
        if (chatFilter === 'groups') return r.kind === 'group';
        if (chatFilter === 'favorites') return r.favorite;
        return true;
      })
      .filter((r) => {
        if (!q) return true;
        if (r.kind === 'group') return r.group.name.toLowerCase().includes(q);
        return (
          r.conv.peer.name.toLowerCase().includes(q) ||
          r.conv.peer.phone.includes(q) ||
          (r.conv.peer.username || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });

    const nonLocked = rows.filter((r) => !r.locked && !r.archived);
    const totalAllCount = nonLocked.length;
    const totalGroupsCount = nonLocked.filter((r) => r.kind === 'group').length;
    const totalUnreadThreadsCount = nonLocked.filter((r) => r.unreadCount > 0 || r.markedUnread).length;
    const totalFavoritesCount = nonLocked.filter((r) => r.favorite).length;

    return {
      unifiedChats: filtered,
      lockedCount: lCount,
      archivedCount: aCount,
      filterCounts: {
        all: totalAllCount,
        groups: totalGroupsCount,
        unread: totalUnreadThreadsCount,
        favorites: totalFavoritesCount,
      },
    };
  }, [conversations, groups, currentUser, searchQuery, chatFilter, chatFolder]);

  const totalUnreadMessages = useMemo(
    () =>
      conversations.reduce((acc, c) => acc + c.unreadCount, 0) +
      groups.reduce((acc, g) => acc + (g.unreadCount || 0), 0),
    [conversations, groups],
  );

  const unseenMissedCount = useMemo(
    () =>
      calls.filter(
        (c) =>
          currentUser &&
          c.receiverId === currentUser.id &&
          c.status === 'missed' &&
          !c.seenByReceiver,
      ).length,
    [calls, currentUser],
  );

  // 0. Session Bootstrap Splash (Exact 100% Match to Panel 1 of Login Screenshot)
  if (checkingSession) {
    return (
      <div
        className="fixed inset-0 h-[100dvh] w-full text-white flex flex-col items-center justify-center p-6 text-center overflow-hidden"
        style={{
          backgroundColor: '#05041a',
          backgroundImage: `radial-gradient(68% 46% at 15% 18%, rgba(168, 38, 245, 0.45) 0%, transparent 66%), radial-gradient(65% 48% at 88% 22%, rgba(0, 140, 255, 0.38) 0%, transparent 68%), radial-gradient(60% 42% at 20% 88%, rgba(124, 58, 237, 0.34) 0%, transparent 70%), radial-gradient(60% 42% at 88% 84%, rgba(14, 165, 233, 0.32) 0%, transparent 68%), linear-gradient(rgba(5, 4, 24, 0.68), rgba(5, 4, 24, 0.8)), url(${WALLPAPER_ASSETS['purple-blue']})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="rounded-full p-[3.5px] bg-gradient-to-tr from-[#a826f5] via-[#d946ef] to-[#38bdf8] shadow-[0_0_40px_rgba(168,85,247,0.8)]">
          <div className="rounded-full bg-[#060618] p-[4px]">
            <BrandMark className="w-[128px] h-[128px] rounded-full" />
          </div>
        </div>

        <h1 className="mt-5 font-display italic font-extrabold text-[2.375rem] leading-tight tracking-wide text-white drop-shadow-[0_2px_20px_rgba(168,85,247,0.65)]">
          Miskat Wire
        </h1>
        <p className="mt-1 text-[1rem] font-semibold italic text-[#f43fbb] tracking-wide">
          Play • Compete • Achieve
        </p>

        <div className="mt-7 flex items-center justify-center">
          <Gamepad2
            className="w-20 h-20 text-cyan-300 drop-shadow-[0_0_22px_rgba(56,189,248,0.95)]"
            strokeWidth={1.6}
          />
        </div>

        <div className="mt-5 space-y-0.5">
          <p className="text-[0.9375rem] text-slate-100/90 font-medium">Welcome to</p>
          <p className="font-display font-extrabold text-[1.375rem] text-white tracking-wide">
            Miskat Wire
          </p>
        </div>

        <div className="mt-5 flex items-center justify-center gap-3">
          <span className="w-8 h-8 rounded-full border-[3px] border-white/20 border-t-purple-400 border-r-cyan-400 animate-spin" />
          <span className="text-[0.9375rem] font-medium text-slate-100">Loading...</span>
        </div>
      </div>
    );
  }

  if (sessionRetryError && !token) {
    return (
      <div
        className="fixed inset-0 h-[100dvh] w-full text-white flex flex-col items-center justify-center gap-4 px-6 text-center"
        style={{
          backgroundColor: '#05041a',
          backgroundImage: `radial-gradient(68% 46% at 15% 18%, rgba(168, 38, 245, 0.42) 0%, transparent 66%), radial-gradient(65% 48% at 88% 22%, rgba(0, 140, 255, 0.36) 0%, transparent 68%), linear-gradient(rgba(5, 4, 24, 0.72), rgba(5, 4, 24, 0.84)), url(${WALLPAPER_ASSETS['purple-blue']})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="rounded-full p-[3px] bg-gradient-to-tr from-[#a826f5] via-[#d946ef] to-[#38bdf8] shadow-[0_0_28px_rgba(168,85,247,0.7)]">
          <div className="rounded-full bg-[#060618] p-[3px]">
            <BrandMark className="w-24 h-24 rounded-full" />
          </div>
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-display italic font-extrabold text-white">Miskat Wire</h1>
          <p className="text-xs font-semibold italic text-[#f43fbb]">Play • Compete • Achieve</p>
        </div>
        <button
          type="button"
          onClick={() => setSessionRetryTick((t) => t + 1)}
          className="min-h-[46px] px-8 py-2.5 rounded-full bg-gradient-to-r from-[#a826f5] via-[#6d4aff] to-[#00b4ff] text-white text-sm font-bold shadow-[0_0_22px_rgba(139,92,246,0.55)] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  // 1. Auth Screen or Add Another Account Screen
  if (!token || !currentUser || addingAccount) {
    return (
      <AuthScreen
        addAccountMode={addingAccount}
        existingAccounts={accounts}
        activeAccountId={currentUser?.id}
        onCancelAddAccount={() => setAddingAccount(false)}
        onSelectExistingAccount={(targetId) => {
          if (!token) return;
          void apiRequest<{ user: UserProfile; accounts: AccountSummary[] }>(
            '/api/auth/switch-account',
            { method: 'POST', token, body: { targetUserId: targetId } },
          )
            .then((res) => {
              notifiedMsgIdsRef.current.clear();
              initialSyncDoneRef.current = false;
              setCurrentUser(res.user);
              setAccounts(res.accounts);
              setAddingAccount(false);
              setActivePeer(null);
              setActiveGroup(null);
              setActiveMessages([]);
              refreshAllData(token);
            })
            .catch(() => {});
        }}
        onAuthenticated={(newToken, user, isNew, nextAccounts, authMeta) => {
          notifiedMsgIdsRef.current.clear();
          initialSyncDoneRef.current = false;
          const mergedProofs = {
            ...accountProofsRef.current,
            ...(authMeta?.accountProofs || {}),
          };
          if (authMeta?.enrollmentProof) {
            mergedProofs[user.id] = {
              userId: user.id,
              phone: user.phone,
              name: user.name,
              proof: authMeta.enrollmentProof,
            };
          }
          accountProofsRef.current = mergedProofs;
          const mergedPinTokens = {
            ...accountPinTokensRef.current,
            ...(authMeta?.accountPinTokens || {}),
          };
          if (authMeta?.pinCredentialToken) {
            mergedPinTokens[user.id] = authMeta.pinCredentialToken;
          }
          accountPinTokensRef.current = mergedPinTokens;
          void saveActiveSessionVault({
            token: newToken,
            userId: user.id,
            phone: user.phone,
            user,
            accounts: nextAccounts || accounts,
            enrollmentProof: mergedProofs[user.id]?.proof || authMeta?.enrollmentProof,
            accountProofs: mergedProofs,
            pinCredentialToken: mergedPinTokens[user.id],
            accountPinTokens: mergedPinTokens,
            updatedAt: Date.now(),
          });

          setToken(newToken);
          setCurrentUser(user);
          if (nextAccounts) setAccounts(nextAccounts);
          setAddingAccount(false);
          setIsAppLocked(false);
          setActivePeer(null);
          setActiveGroup(null);
          setActiveMessages([]);
          setUnlockedChatKeys({});
          setStarredMessages([]);
          setServerPushSubCount(null);
          setPushBannerDismissed(false);
          void syncPushAuthToken(newToken);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            ensureWebPushSubscribed(newToken).then((st) => {
              setPushDiagnostic(st);
              if (st === 'subscribed') setServerPushSubCount((c) => Math.max(1, c || 1));
            }).catch(() => {});
          }
          const needsDeviceNotifPrompt =
            typeof Notification !== 'undefined' &&
            Notification.permission === 'default' &&
            !isEmbeddedPreviewIframe() &&
            !isRestrictedMobileWebView() &&
            !localStorage.getItem(`mw_perm_prompted_${user.id}`);
          let seenGuide = false;
          try {
            seenGuide = localStorage.getItem(`mw_seen_ai_guide_${user.id}`) === '1';
          } catch {
            seenGuide = false;
          }
          if (isNew || !seenGuide) {
            setPendingNewUserGuide(true);
          }
          if (isNew || needsDeviceNotifPrompt) {
            setNeedsPermissionsStep(true);
          } else if (user.hasPersonalKey) {
            refreshAllData(newToken);
          }
        }}
      />
    );
  }

  // 1b. Personal Key / PIN Setup strictly for Admin (+8801618071324) only — OTP users never hit this screen
  if (currentUser.phone === '+8801618071324' && !currentUser.hasPersonalKey) {
    return (
      <PersonalKeySetupScreen
        token={token}
        user={currentUser}
        onComplete={(updatedUser, newPinCred) => {
          persistUpdatedUserState(updatedUser, undefined, newPinCred);
          if (!needsPermissionsStep) {
            refreshAllData(token);
          }
        }}
        onSessionExpired={() => {
          void handleLogout();
        }}
      />
    );
  }

  // 2. Post-Login Permissions Onboarding (new account or first time on this phone)
  if (needsPermissionsStep) {
    return (
      <PermissionsOnboarding
        userName={currentUser.name}
        token={token}
        onComplete={() => {
          try {
            localStorage.setItem(`mw_perm_prompted_${currentUser.id}`, '1');
          } catch {
            // Ignore storage errors
          }
          setNeedsPermissionsStep(false);
          refreshAllData(token);
        }}
      />
    );
  }

  // 3. App Lock Overlay (#145, #146)
  if (isAppLocked) {
    return (
      <LockScreenOverlay
        token={token}
        user={currentUser}
        onUnlocked={() => setIsAppLocked(false)}
        onLogout={handleLogout}
      />
    );
  }

  const isGoldSkin = appSkin === 'black-gold';

  const desktopNavItems: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: totalUnreadMessages },
    { id: 'status', label: 'Status', icon: CircleDot },
    { id: 'communities', label: 'Communities', icon: Building2 },
    { id: 'calls', label: 'Calls', icon: Phone, badge: unseenMissedCount },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'ai', label: 'Wire AI', icon: Sparkles },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  function handleSelectTab(tab: AppTab) {
    setMwHubOpen(false);
    setActiveTab(tab);
    if (tab === 'calls' && token && unseenMissedCount > 0) {
      apiRequest('/api/calls/seen', { method: 'POST', token })
        .then(() => refreshAllData(token))
        .catch(() => {});
      setMissedCallAlert(null);
    }
  }

  const activeThreadOpen = Boolean(activePeer || activeGroup);
  const activeGroupTypingNames = activeGroup
    ? Object.entries(groupTypingUsers[activeGroup.id] || {})
        .filter(([, isTyp]) => isTyp)
        .map(([uid]) => activeGroup.members?.find((m) => m.id === uid)?.name || 'Someone')
    : [];

  return (
    <div className="h-[100dvh] w-full max-w-full flex flex-col lg:flex-row mw-cosmic-bg text-slate-100 overflow-hidden overflow-x-hidden select-none">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex w-20 flex-col items-center justify-between py-4 bg-[#070918]/90 backdrop-blur-xl border-r border-violet-500/25 shrink-0 overflow-y-auto">
        <div className="flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => handleSelectTab('chats')}
            title="Mishkat Wire Chat"
            className="cursor-pointer hover:scale-105 transition-transform"
          >
            <BrandMark skin={appSkin} variant="icon" className="w-11 h-11 rounded-2xl border border-violet-400/40" />
          </button>

          <nav className="flex flex-col items-center gap-1.5">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'settings') {
                      setSettingsInitialSubTab('menu');
                    }
                    handleSelectTab(item.id);
                  }}
                  title={item.label}
                  className={`relative w-14 py-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                    active
                      ? 'mw-neon-btn text-white'
                      : 'text-slate-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[0.75rem] font-semibold leading-tight">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute top-0.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-fuchsia-500 to-cyan-400 text-white text-[0.75rem] font-bold font-mono-tabular flex items-center justify-center shadow">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => {
            setSettingsInitialSubTab('profile');
            handleSelectTab('settings');
          }}
          title={`My Profile (${currentUser.name})`}
          className="cursor-pointer mt-2"
        >
          <Avatar
            name={currentUser.name}
            avatarUrl={currentUser.avatarUrl}
            size="md"
            ring={isGoldSkin ? 'gold' : 'neon'}
            isOnline
          />
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 max-w-full overflow-hidden">
        {bannerAlert && (
          <div
            role="status"
            onClick={() => setBannerAlert(null)}
            className={`${
              /blocked|cannot|could not|invalid|error|no mishkat/i.test(bannerAlert)
                ? 'bg-red-600'
                : 'bg-[#008069]'
            } text-white px-4 py-2 flex items-center justify-between gap-3 text-xs font-medium shrink-0 cursor-pointer transition-colors`}
          >
            <span className="truncate">{bannerAlert}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setBannerAlert(null);
              }}
              aria-label="Dismiss alert"
              className="cursor-pointer shrink-0 p-0.5 rounded hover:bg-white/15"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {adminResetAlert && currentUser.phone === '+8801618071324' && (
          <div className="bg-gradient-to-r from-amber-950/95 via-violet-950/95 to-indigo-950/95 border-b border-amber-400/50 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                <KeyRound className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="font-bold text-amber-200 truncate">
                  {adminResetAlert.userName} ({formatBDPhoneDisplay(adminResetAlert.phone)}) কী রিসেট OTP চেয়েছে
                </div>
                <div className="text-[12px] text-slate-200">
                  Recovery OTP:{' '}
                  <strong className="font-mono-tabular text-sm tracking-widest text-amber-300">
                    {adminResetAlert.otpCode}
                  </strong>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(adminResetAlert.otpCode).then(() => {
                    setBannerAlert(`OTP ${adminResetAlert.otpCode} কপি করা হয়েছে।`);
                  });
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/25 border border-amber-400/60 text-amber-100 font-semibold flex items-center gap-1 cursor-pointer hover:bg-amber-500/35"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy OTP</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsInitialSubTab('admin-recovery');
                  handleSelectTab('settings');
                }}
                className="px-2.5 py-1.5 rounded-lg mw-neon-btn text-white font-semibold flex items-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Control Panel</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminResetAlert(null)}
                aria-label="Dismiss OTP alert"
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {adminLoginOtpAlert && currentUser.phone === '+8801618071324' && (
          <div className="bg-gradient-to-r from-emerald-950/95 via-cyan-950/95 to-indigo-950/95 border-b border-emerald-400/50 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="font-bold text-emerald-200 truncate">
                  {adminLoginOtpAlert.userName} ({formatBDPhoneDisplay(adminLoginOtpAlert.phone)}) লগইন OTP চেয়েছে
                </div>
                <div className="text-[12px] text-slate-200">
                  Login OTP:{' '}
                  <strong className="font-mono-tabular text-sm tracking-widest text-emerald-300">
                    {adminLoginOtpAlert.otpCode}
                  </strong>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(adminLoginOtpAlert.otpCode).then(() => {
                    setBannerAlert(`Login OTP ${adminLoginOtpAlert.otpCode} কপি করা হয়েছে।`);
                  });
                }}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/25 border border-emerald-400/60 text-emerald-100 font-semibold flex items-center gap-1 cursor-pointer hover:bg-emerald-500/35"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy OTP</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsInitialSubTab('admin-recovery');
                  handleSelectTab('settings');
                }}
                className="px-2.5 py-1.5 rounded-lg mw-neon-btn text-white font-semibold flex items-center gap-1 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Panel</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminLoginOtpAlert(null)}
                aria-label="Dismiss login OTP alert"
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {missedCallAlert && (
          <div className="bg-red-600 text-white px-4 py-2 flex items-center justify-between gap-3 text-xs font-medium shrink-0">
            <div className="flex items-center gap-2">
              <PhoneMissed className="w-4 h-4 shrink-0" />
              <span>
                Missed {missedCallAlert.type} call from{' '}
                <strong>{missedCallAlert.peer?.name || 'contact'}</strong> (
                {formatTimeShort(missedCallAlert.startedAt)})
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleSelectTab('calls')}
                className="underline font-semibold cursor-pointer"
              >
                Calls
              </button>
              <button
                type="button"
                onClick={() => setMissedCallAlert(null)}
                aria-label="Dismiss"
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Background Notification Banner (hidden inside APK WebView / iframe so no Open-in-Chrome popup appears) */}
        {!pushBannerDismissed &&
          !isEmbeddedPreviewIframe() &&
          !isRestrictedMobileWebView() &&
          (notifPermState !== 'granted' || serverPushSubCount === 0) &&
          (() => {
            const inIframe = pushDiagnostic === 'iframe-blocked';
            const inRestrictedWebView = pushDiagnostic === 'unsupported';
            if (inIframe || inRestrictedWebView) return null;
            const shareUrl = getStandaloneShareUrl();
            const isDenied = notifPermState === 'denied';

            const handleActivatePush = async () => {
              if (!token || activatingPush) return;
              setActivatingPush(true);
              try {
                if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
                  const perm = await Notification.requestPermission().catch(
                    () => 'denied' as NotificationPermission,
                  );
                  setNotifPermState(perm);
                }
                const status = await ensureWebPushSubscribed(token);
                setPushDiagnostic(status);
                const cnt = await fetchPushSubscriptionCount(token);
                if (cnt >= 0) setServerPushSubCount(cnt);
                if (status === 'subscribed') {
                  setBannerAlert('Outside-app messages & call alerts are now active on this phone.');
                } else if (status === 'iframe-blocked') {
                  setBannerAlert(
                    'Preview iframe blocks alerts. Copy or open the link directly in Chrome / Safari.',
                  );
                } else if (status === 'unsupported') {
                  setBannerAlert(
                    'In-app browser blocks notifications. Copy link and open directly in Chrome or Safari.',
                  );
                } else if (status === 'denied') {
                  setBannerAlert(
                    'Notifications are blocked in browser settings. Enable Notifications for this site.',
                  );
                } else {
                  setBannerAlert(
                    'Could not register push yet — try opening in Chrome/Safari and tapping Allow.',
                  );
                }
              } finally {
                setActivatingPush(false);
              }
            };

            return (
              <div className="bg-[#E7FCEB] dark:bg-[#0A332C] border-b border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-[0.8125rem] text-emerald-950 dark:text-emerald-100 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-8 h-8 rounded-full bg-[#008069] text-white flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold leading-snug">
                      {inIframe || inRestrictedWebView
                        ? 'Open directly in Chrome / Safari for closed-app notifications'
                        : isDenied
                          ? 'Notifications blocked on this phone'
                          : 'Turn on outside-app messages & call alerts'}
                    </div>
                    <div className="text-[0.75rem] text-emerald-800/85 dark:text-emerald-200/85 leading-snug">
                      {inIframe || inRestrictedWebView
                        ? 'অ্যাপ বন্ধ থাকলেও মেসেজ ও কল পেতে লিংকটি কপি করে Chrome বা Safari ব্রাউজারে খুলুন।'
                        : isDenied
                          ? 'ব্রাউজার সেটিংস থেকে Notification Allow দিন, তাহলে অ্যাপ বন্ধ থাকলেও মেসেজ পাবেন।'
                          : 'অ্যাপ বন্ধ বা ব্যাকগ্রাউন্ডে থাকলেও সাথে সাথে মেসেজ ও কল পাবেন।'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(inIframe || inRestrictedWebView) && shareUrl ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(shareUrl).then(() => {
                            setCopiedPushUrl(true);
                            window.setTimeout(() => setCopiedPushUrl(false), 2000);
                          });
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#202C33] border border-emerald-300 dark:border-emerald-700 text-[#008069] dark:text-[#25D366] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedPushUrl ? 'Copied' : 'Copy Link'}</span>
                      </button>
                      <a
                        href={shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#008069] hover:bg-[#006e5a] text-white font-semibold text-xs flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Chrome</span>
                      </a>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={activatingPush}
                      onClick={handleActivatePush}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#008069] hover:bg-[#006e5a] text-white font-semibold text-[0.8125rem] cursor-pointer disabled:opacity-60"
                    >
                      {activatingPush
                        ? 'Enabling...'
                        : isDenied
                          ? 'Retry Allow'
                          : 'Allow Now'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPushBannerDismissed(true)}
                    aria-label="Dismiss notification banner"
                    className="w-8 h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}

        <div className="flex-1 flex min-w-0 min-h-0 max-w-full overflow-hidden">
          {activeTab === 'chats' ? (
            <>
              {/* Chat List Sidebar (Exact 100% Match to Attached Screenshot) */}
              <section
                className={`${
                  activeThreadOpen ? 'hidden lg:flex' : 'flex'
                } relative w-full lg:w-[23.5rem] xl:w-[25rem] flex-col bg-[#060618] border-r border-violet-500/20 min-w-0 min-h-0 max-w-full overflow-hidden shrink-0`}
                style={{
                  backgroundImage: isGoldSkin
                    ? 'radial-gradient(65% 38% at 15% 0%, rgba(245,158,11,0.16) 0%, transparent 65%)'
                    : 'radial-gradient(65% 38% at 12% 0%, rgba(124,58,237,0.22) 0%, transparent 68%), radial-gradient(50% 30% at 90% 90%, rgba(109,40,217,0.14) 0%, transparent 70%)',
                }}
              >
                {/* Top Header OR Contextual Long-Press Action Bar */}
                {selectedRowMenu ? (
                  <div className="h-14 px-3 mw-neon-btn text-white flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedRowMenu(null)}
                        aria-label="Cancel selection"
                        className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowLeft className="w-5 h-5" />
                      </button>
                      <span className="text-base font-bold truncate">
                        {selectedRowMenu.kind === 'dm'
                          ? selectedRowMenu.conv.peer.name
                          : selectedRowMenu.group.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRowPref(selectedRowMenu, { pinned: !selectedRowMenu.pinned })
                        }
                        title={selectedRowMenu.pinned ? 'Unpin' : 'Pin'}
                        className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <Pin className="w-4.5 h-4.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteChatRow(selectedRowMenu)}
                        title="Delete chat"
                        className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4.5 h-4.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRowPref(selectedRowMenu, {
                            locked: !selectedRowMenu.locked,
                          })
                        }
                        title={selectedRowMenu.locked ? 'Unlock chat' : 'Lock chat'}
                        className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <Lock className="w-4.5 h-4.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRowPref(selectedRowMenu, {
                            archived: !selectedRowMenu.archived,
                          })
                        }
                        title={selectedRowMenu.archived ? 'Unarchive' : 'Archive'}
                        className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <Archive className="w-4.5 h-4.5" />
                      </button>
                    </div>
                  </div>
                ) : chatFolder !== 'none' ? (
                  <div className="h-14 px-3 bg-[#090D22]/90 border-b border-violet-500/30 text-white flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setChatFolder('none')}
                      aria-label="Back to chats"
                      className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <h1 className="text-lg font-semibold font-display">
                      {chatFolder === 'locked' ? 'Locked chats' : 'Archived'}
                    </h1>
                  </div>
                ) : (
                  <div className="px-4 pt-3 pb-2 shrink-0 space-y-3 bg-[#090b1a]">
                    {/* Top Brand Header: MISKAT WIRE + Camera + Three-Dot Menu (WhatsApp Layout) */}
                    <div className="flex items-center justify-between gap-2 relative">
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsInitialSubTab('profile');
                          handleSelectTab('settings');
                        }}
                        className="flex items-center gap-2 min-w-0 cursor-pointer"
                        title="MISKAT WIRE"
                      >
                        <h1
                          className={`font-display text-[1.45rem] font-extrabold tracking-tight leading-none truncate ${
                            isGoldSkin
                              ? 'text-amber-300'
                              : 'bg-gradient-to-r from-[#c084fc] via-[#818cf8] to-[#38bdf8] bg-clip-text text-transparent'
                          }`}
                        >
                          MISKAT WIRE
                        </h1>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowListCamera(true)}
                          aria-label="Camera"
                          title="Camera"
                          className="w-10 h-10 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer transition"
                        >
                          <Camera className="w-5.5 h-5.5 stroke-[1.9]" />
                        </button>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setChatsCornerMenuOpen((v) => !v)}
                            aria-label="More options"
                            title="More options"
                            className="w-10 h-10 -mr-1.5 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer transition"
                          >
                            <MoreVertical className="w-5.5 h-5.5 stroke-[1.9]" />
                          </button>

                          {chatsCornerMenuOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={() => setChatsCornerMenuOpen(false)}
                              />
                              <div className="absolute right-0 top-11 z-40 w-[224px] bg-[#15172c] border border-violet-500/30 text-white rounded-2xl shadow-[0_14px_40px_rgba(0,0,0,0.65)] py-2 text-[0.9375rem]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    handleSelectTab('communities');
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] transition cursor-pointer"
                                >
                                  New group
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    handleSelectTab('communities');
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] transition cursor-pointer"
                                >
                                  Broadcast lists
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    setSettingsInitialSubTab('account');
                                    handleSelectTab('settings');
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] transition cursor-pointer"
                                >
                                  Linked devices
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    setChatFilter('starred');
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] transition cursor-pointer"
                                >
                                  Starred
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    if (!token) return;
                                    const unreadDmKeys = conversations
                                      .filter((c) => c.unreadCount > 0 || currentUser?.chatPrefs[c.peer.id]?.markedUnread)
                                      .map((c) => ({ key: c.peer.id, isGroup: false }));
                                    const unreadGrpKeys = groups
                                      .filter((g) => (g.unreadCount || 0) > 0 || currentUser?.chatPrefs[`group:${g.id}`]?.markedUnread)
                                      .map((g) => ({ key: g.id, isGroup: true }));
                                    const allUnread = [...unreadDmKeys, ...unreadGrpKeys];
                                    if (allUnread.length === 0) {
                                      setBannerAlert('সব মেসেজ আগেই পড়া হয়ে গেছে।');
                                      return;
                                    }
                                    void Promise.all(
                                      allUnread.map((item) =>
                                        apiRequest(`/api/chats/${encodeURIComponent(item.key)}/mark-read`, {
                                          method: 'POST',
                                          token,
                                          body: { isGroup: item.isGroup },
                                        }).catch(() => {}),
                                      ),
                                    ).then(() => {
                                      refreshAllData(token);
                                      setBannerAlert('সব চ্যাট Read হিসেবে চিহ্নিত হয়েছে।');
                                    });
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] transition cursor-pointer"
                                >
                                  Read all
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    setShowAiGuideModal(true);
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] transition cursor-pointer"
                                >
                                  Events
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    setSettingsInitialSubTab('menu');
                                    handleSelectTab('settings');
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] flex items-center gap-2.5 transition cursor-pointer"
                                >
                                  <span>Settings</span>
                                  <span
                                    className={`w-2 h-2 rounded-full ${
                                      isGoldSkin ? 'bg-amber-400' : 'bg-gradient-to-tr from-[#a855f7] to-[#38bdf8]'
                                    }`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChatsCornerMenuOpen(false);
                                    setShowSwitchAccountSheet(true);
                                  }}
                                  className="w-full px-5 py-3 text-left hover:bg-white/[0.07] flex items-center gap-2.5 transition cursor-pointer"
                                >
                                  <span>Switch account</span>
                                  <span
                                    className={`w-2 h-2 rounded-full ${
                                      isGoldSkin ? 'bg-amber-400' : 'bg-gradient-to-tr from-[#a855f7] to-[#38bdf8]'
                                    }`}
                                  />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* WhatsApp-Style Full-Width Rounded Search Pill */}
                    <div className="flex items-center gap-2.5 h-[44px] px-4 rounded-full bg-[#171a33] border border-violet-500/20 focus-within:border-violet-400/60 transition">
                      <Search className="w-4.5 h-4.5 text-[#a7a9c4] shrink-0" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Ask Wire AI or Search"
                        className="w-full bg-transparent text-[0.95rem] text-white placeholder:text-[#989bb8] focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="text-slate-400 hover:text-white cursor-pointer"
                          aria-label="Clear search"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Filter Chips Row: All | Unread | Favorites | Groups */}
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'unread', label: filterCounts.unread > 0 ? `Unread ${filterCounts.unread}` : 'Unread' },
                          { id: 'favorites', label: 'Favorites' },
                          { id: 'groups', label: 'Groups' },
                        ] as Array<{ id: ChatFilter; label: string }>
                      ).map((chip) => {
                        const active = chatFilter === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setChatFilter(chip.id)}
                            className={`h-[32px] px-3.5 rounded-full text-[0.8125rem] font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
                              active
                                ? isGoldSkin
                                  ? 'bg-amber-500/25 text-amber-200 border border-amber-400/60'
                                  : 'bg-gradient-to-r from-[#7c2ae8]/40 to-[#2563eb]/40 text-[#e0d4ff] border border-[#8b5cf6]/65'
                                : 'bg-transparent text-[#a7a9c4] border border-white/15 hover:bg-white/[0.06]'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Starred Messages List (#56) OR Conversations */}
                {chatFilter === 'starred' ? (
                  <div className="flex-1 overflow-y-auto divide-y divide-violet-500/20">
                    <div className="px-4 py-2 flex items-center justify-between bg-[#0C1028]/90">
                      <span className="text-xs font-semibold text-amber-300">
                        Starred messages
                      </span>
                      <button
                        type="button"
                        onClick={() => setChatFilter('all')}
                        className="text-xs font-semibold text-cyan-300 cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                    {starredMessages.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        No starred messages yet.
                      </div>
                    ) : (
                      starredMessages.map((sm) => (
                        <button
                          key={sm.id}
                          type="button"
                          onClick={() => {
                            if (sm.groupId) {
                              const grp = groups.find((g) => g.id === sm.groupId);
                              if (grp) openGroupConversation(grp);
                            } else {
                              const otherId =
                                sm.senderId === currentUser.id ? sm.receiverId : sm.senderId;
                              const conv = conversations.find((c) => c.peer.id === otherId);
                              if (conv) openConversationWithPeer(conv.peer);
                            }
                          }}
                          className="w-full p-3.5 text-left hover:bg-white/5 space-y-1 cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs text-amber-400 font-semibold">
                            <span className="flex items-center gap-1">
                              <Star className="w-3.5 h-3.5 fill-current" />
                              {sm.senderName || 'Message'}
                            </span>
                            <span className="text-slate-400">{formatTimeShort(sm.createdAt)}</span>
                          </div>
                          <p className="text-[0.8125rem] text-slate-300 line-clamp-2">
                            {sm.text || sm.attachment?.originalName || 'Media'}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto overflow-x-hidden pb-24 divide-y divide-white/[0.06]">
                    {/* Locked Chats & Archived Rows (WhatsApp Flat List Style) */}
                    {chatFolder === 'none' && chatFilter === 'all' && !searchQuery.trim() && (
                      <div>
                        {lockedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setChatFolder('locked')}
                            className="w-full px-5 py-3 flex items-center justify-between hover:bg-white/[0.04] cursor-pointer transition"
                          >
                            <div className="flex items-center gap-4">
                              <span className="w-10 h-6 flex items-center justify-center text-[#b4b7d1]">
                                <Lock className="w-5 h-5" />
                              </span>
                              <span className="text-[0.96875rem] font-semibold text-white">
                                Locked chats
                              </span>
                            </div>
                            <span className="text-xs font-mono-tabular font-semibold text-violet-300">
                              {lockedCount}
                            </span>
                          </button>
                        )}
                        {archivedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setChatFolder('archived')}
                            className="w-full px-5 py-3 flex items-center justify-between hover:bg-white/[0.04] cursor-pointer transition"
                          >
                            <div className="flex items-center gap-4">
                              <span className="w-10 h-6 flex items-center justify-center text-[#b4b7d1]">
                                <Archive className="w-5 h-5" />
                              </span>
                              <span className="text-[0.96875rem] font-semibold text-white">
                                Archived
                              </span>
                            </div>
                            <span className="text-xs font-mono-tabular font-semibold text-violet-300">
                              {archivedCount}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {unifiedChats.length === 0 &&
                    (!searchQuery.trim() || remoteSearchUsers.length === 0) ? (
                      <div className="p-8 text-center space-y-3">
                        <p className="text-sm text-slate-400">
                          {searchQuery.trim()
                            ? searchingRemoteUsers
                              ? 'Searching accounts...'
                              : 'No matching chats or accounts found'
                            : 'No chats yet'}
                        </p>
                        {!searchQuery.trim() && (
                          <button
                            type="button"
                            onClick={() => setShowNewChatModal(true)}
                            className="px-5 py-2.5 rounded-full mw-neon-btn text-white text-xs font-semibold cursor-pointer"
                          >
                            Start a chat
                          </button>
                        )}
                      </div>
                    ) : (
                      unifiedChats.map((row) => {
                        const isSelected =
                          selectedRowMenu?.key === row.key ||
                          (row.kind === 'dm'
                            ? activePeer?.id === row.conv.peer.id
                            : activeGroup?.id === row.group.id);
                        const lastMsg =
                          row.kind === 'dm' ? row.conv.lastMessage : row.group.lastMessage;
                        const isTyping =
                          row.kind === 'dm'
                            ? Boolean(typingPeers[row.conv.peer.id])
                            : Object.values(groupTypingUsers[row.group.id] || {}).some(Boolean);
                        const title = row.kind === 'dm' ? row.conv.peer.name : row.group.name;
                        const avatarUrl =
                          row.kind === 'dm' ? row.conv.peer.avatarUrl : row.group.avatarUrl;
                        const isOnline =
                          row.kind === 'dm' &&
                          row.conv.peer.canViewOnline &&
                          row.conv.peer.isOnline;

                        const previewText = lastMsg?.deletedForEveryone
                          ? 'This message was deleted'
                          : lastMsg?.text
                            ? lastMsg.text
                            : lastMsg?.attachment?.isVoiceNote
                              ? `Voice message${lastMsg.attachment.durationSeconds ? ` (${Math.floor(lastMsg.attachment.durationSeconds / 60)}:${String(lastMsg.attachment.durationSeconds % 60).padStart(2, '0')})` : ''}`
                              : lastMsg?.attachment?.kind === 'image'
                                ? 'Photo'
                                : lastMsg?.attachment?.kind === 'video'
                                  ? 'Video'
                                  : lastMsg?.attachment
                                    ? lastMsg.attachment.originalName
                                    : row.kind === 'dm'
                                      ? formatBDPhoneDisplay(row.conv.peer.phone)
                                      : `${row.group.memberIds.length} members`;

                        return (
                          <div
                            key={row.key}
                            onPointerDown={() => {
                              rowLongPressTriggeredRef.current = false;
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                              }
                              rowLongPressTimerRef.current = window.setTimeout(() => {
                                rowLongPressTriggeredRef.current = true;
                                setSelectedRowMenu(row);
                              }, 420);
                            }}
                            onPointerUp={() => {
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                                rowLongPressTimerRef.current = null;
                              }
                            }}
                            onPointerMove={() => {
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                                rowLongPressTimerRef.current = null;
                              }
                            }}
                            onPointerCancel={() => {
                              if (rowLongPressTimerRef.current) {
                                window.clearTimeout(rowLongPressTimerRef.current);
                                rowLongPressTimerRef.current = null;
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setSelectedRowMenu(row);
                            }}
                            onClick={() => {
                              if (rowLongPressTriggeredRef.current) {
                                rowLongPressTriggeredRef.current = false;
                                return;
                              }
                              if (selectedRowMenu) {
                                setSelectedRowMenu(null);
                                return;
                              }
                              if (row.kind === 'dm') {
                                openConversationWithPeer(row.conv.peer);
                              } else {
                                openGroupConversation(row.group);
                              }
                            }}
                            className={`w-full px-4 py-3 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-violet-600/18'
                                : 'hover:bg-white/[0.04]'
                            }`}
                          >
                            {/* Avatar with Clean Thin Purple Ring & Online Dot */}
                            <button
                              type="button"
                              onClick={(e) => {
                                if (row.kind === 'dm') {
                                  e.stopPropagation();
                                  setProfilePeer(row.conv.peer);
                                }
                              }}
                              className="relative shrink-0 rounded-full cursor-pointer"
                              title={row.kind === 'dm' ? 'View profile' : undefined}
                            >
                              <Avatar
                                name={title}
                                avatarUrl={avatarUrl}
                                isOnline={isOnline}
                                ring={isGoldSkin ? 'gold' : 'neon'}
                                size="md"
                              />
                              {row.favorite && (
                                <span className="absolute -top-0.5 -left-0.5 w-4 h-4 rounded-full bg-indigo-950 border border-violet-400/70 text-amber-300 flex items-center justify-center shadow">
                                  <Star className="w-2.5 h-2.5 fill-current" />
                                </span>
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[1.03125rem] font-bold text-white truncate flex items-center gap-1.5">
                                  <span className="truncate">{title}</span>
                                  {row.kind === 'group' && (
                                    <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${isGoldSkin ? 'bg-amber-400 text-black' : 'bg-sky-500 text-white'}`}>
                                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                                    </span>
                                  )}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {lastMsg && (
                                    <span
                                      className={`text-[0.8125rem] font-mono-tabular ${
                                        row.unreadCount > 0
                                          ? 'text-[#c4b5fd] font-medium'
                                          : 'text-[#a7a3bd]'
                                      }`}
                                    >
                                      {formatTimeShort(lastMsg.createdAt)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 mt-1">
                                <div className="flex items-center gap-1.5 min-w-0 text-[0.9375rem] text-[#b4b0c9]">
                                  {isTyping ? (
                                    <span className="text-emerald-400 font-semibold">typing...</span>
                                  ) : row.draft ? (
                                    <span className="truncate text-purple-300">
                                      Draft: <span className="text-[#b4b0c9]">{row.draft}</span>
                                    </span>
                                  ) : row.locked && !unlockedChatKeys[row.key] ? (
                                    <span className="italic flex items-center gap-1 text-amber-300">
                                      <Lock className="w-3.5 h-3.5" /> Locked chat
                                    </span>
                                  ) : (
                                    <>
                                      {row.pinned && (
                                        <Pin className="w-3.5 h-3.5 text-[#c4bedb] shrink-0 rotate-45" />
                                      )}
                                      {lastMsg && lastMsg.senderId === currentUser.id && (
                                        <span className="shrink-0">
                                          {lastMsg.status === 'sent' ? (
                                            <Check className="w-3.5 h-3.5 text-slate-400" />
                                          ) : lastMsg.status === 'delivered' ? (
                                            <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                                          ) : (
                                            <CheckCheck className="w-3.5 h-3.5 text-sky-400" />
                                          )}
                                        </span>
                                      )}
                                      <span className="truncate">{previewText}</span>
                                    </>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {row.mutedUntil && row.mutedUntil > Date.now() ? (
                                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                                  ) : null}
                                  {row.unreadCount > 0 ? (
                                    <span className={`min-w-[24px] h-[24px] px-1.5 rounded-full text-[0.75rem] font-bold font-mono-tabular flex items-center justify-center ${
                                      isGoldSkin
                                        ? 'bg-gradient-to-tr from-amber-500 to-yellow-300 text-black'
                                        : 'bg-gradient-to-tr from-[#7c2ae8] to-[#a855f7] text-white shadow-[0_0_12px_rgba(147,51,234,0.6)]'
                                    }`}>
                                      {row.unreadCount}
                                    </span>
                                  ) : lastMsg && lastMsg.senderId === currentUser.id ? (
                                    <span className="shrink-0">
                                      {lastMsg.status === 'sent' ? (
                                        <Check className="w-3.5 h-3.5 text-slate-400" />
                                      ) : lastMsg.status === 'delivered' ? (
                                        <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                                      ) : (
                                        <CheckCheck className="w-3.5 h-3.5 text-slate-300" />
                                      )}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}

                    {/* Global Registered User Search Matches from Chat List Search Bar */}
                    {searchQuery.trim().length >= 3 && (
                      (() => {
                        const existingPeerIds = new Set(
                          unifiedChats.flatMap((r) => (r.kind === 'dm' ? [r.conv.peer.id] : [])),
                        );
                        const extraUsers = remoteSearchUsers.filter(
                          (u) => !existingPeerIds.has(u.id),
                        );
                        if (!searchingRemoteUsers && extraUsers.length === 0) return null;
                        return (
                          <div className="border-t border-violet-500/25 pt-2.5 space-y-1.5">
                            <div className="px-1 text-xs font-semibold text-cyan-300">
                              {searchingRemoteUsers
                                ? 'Searching registered numbers...'
                                : 'Accounts on Mishkat Wire'}
                            </div>
                            {extraUsers.map((u) => (
                              <div
                                key={u.id}
                                onClick={() => openConversationWithPeer(u)}
                                className="px-3 py-2.5 rounded-2xl mw-neon-card flex items-center gap-3 cursor-pointer hover:brightness-110"
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setProfilePeer(u);
                                  }}
                                  className="shrink-0 cursor-pointer rounded-full"
                                >
                                  <Avatar
                                    name={u.name}
                                    avatarUrl={u.avatarUrl}
                                    isOnline={u.canViewOnline && u.isOnline}
                                    ring={isGoldSkin ? 'gold' : 'neon'}
                                    size="md"
                                  />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="text-[0.95rem] font-semibold text-white truncate">
                                    {u.id === currentUser.id ? `${u.name} (You)` : u.name}
                                  </div>
                                  <div className="text-[0.78rem] font-mono-tabular text-slate-300 truncate">
                                    {formatBDPhoneDisplay(u.phone)}
                                    {u.username ? ` · @${u.username}` : ''}
                                  </div>
                                </div>
                                <span className="px-3 py-1 rounded-full mw-neon-btn text-white text-xs font-semibold shrink-0">
                                  Chat
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}

                {/* Floating Action Buttons: Wire AI + Rounded-Square New Chat (WhatsApp Layout) */}
                {!activeThreadOpen && (
                  <div className="fixed lg:absolute bottom-22 right-4 lg:bottom-5 lg:right-5 z-20 flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelectTab('ai')}
                      title="Ask Miskat AI"
                      aria-label="Ask Miskat AI"
                      className="w-11 h-11 p-[3px] rounded-full bg-[conic-gradient(from_140deg,#0064e0,#00c6ff,#c084fc,#ec4899,#0064e0)] shadow-[0_6px_20px_rgba(56,189,248,0.45)] flex items-center justify-center cursor-pointer hover:scale-105 transition-transform"
                    >
                      <span className="w-full h-full rounded-full bg-[#090d1f] flex items-center justify-center">
                        <span className="w-4 h-4 rounded-full bg-gradient-to-tr from-[#38bdf8] via-[#a855f7] to-[#ec4899]" />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewChatModal(true)}
                      title="New Chat"
                      aria-label="New Chat"
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center cursor-pointer hover:scale-105 transition-transform ${
                        isGoldSkin
                          ? 'bg-gradient-to-tr from-amber-500 to-yellow-300 text-black shadow-[0_8px_24px_rgba(245,158,11,0.45)]'
                          : 'bg-gradient-to-tr from-[#7c2ae8] via-[#6366f1] to-[#0ea5e9] text-white shadow-[0_8px_24px_rgba(99,102,241,0.55)]'
                      }`}
                    >
                      <MessageSquarePlus className="w-6 h-6" />
                    </button>
                  </div>
                )}
              </section>

              {/* Main Chat Viewport */}
              <main
                className={`${activeThreadOpen ? 'flex' : 'hidden lg:flex'} flex-1 flex-col min-w-0 min-h-0 max-w-full overflow-hidden`}
              >
                {activeThreadOpen ? (
                  <ChatPane
                    currentUser={currentUser}
                    token={token}
                    peer={activePeer}
                    group={activeGroup}
                    messages={activeMessages}
                    conversations={conversations}
                    groups={groups}
                    contacts={contacts}
                    isPeerTyping={activePeer ? Boolean(typingPeers[activePeer.id]) : false}
                    typingUserNames={activeGroupTypingNames}
                    onBack={() => {
                      setActivePeer(null);
                      setActiveGroup(null);
                    }}
                    onSendPayload={handleSendPayload}
                    onForwardMessagesTo={handleForwardMessagesTo}
                    onTypingChange={(isTyping) => {
                      if (activeGroup) {
                        sendWs({
                          type: isTyping ? 'typing:start' : 'typing:stop',
                          groupId: activeGroup.id,
                        });
                      } else if (activePeer) {
                        sendWs({
                          type: isTyping ? 'typing:start' : 'typing:stop',
                          toUserId: activePeer.id,
                        });
                      }
                    }}
                    onStartCall={handleStartCall}
                    onStartGroupCall={handleStartGroupCall}
                    onQuickAddContact={(p) => setSaveContactPeer(p)}
                    onReplyPrivately={handleReplyPrivately}
                    onMessagesMutated={refreshActiveThread}
                    onUserUpdated={(u) => setCurrentUser(u)}
                    onGroupUpdated={(g) => {
                      setActiveGroup(g);
                      setGroups((prev) => prev.map((x) => (x.id === g.id ? g : x)));
                    }}
                    onOpenNewGroup={() => handleSelectTab('communities')}
                    onContactSaved={(saved) => {
                      if (saved.user) {
                        setActivePeer((prev) => (prev && prev.id === saved.contactUserId ? saved.user! : prev));
                      }
                      refreshAllData(token);
                      setBannerAlert(`Saved ${saved.savedName} to contacts.`);
                    }}
                    onRegisterBackHandler={(fn) => {
                      chatBackHandlerRef.current = fn;
                    }}
                  />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center mw-cosmic-bg">
                    <div className="max-w-sm space-y-4 mw-neon-card rounded-3xl p-7">
                      <img
                        src={APP_ICON_ASSETS[appSkin]}
                        alt="Mishkat Wire Chat"
                        className="w-24 h-24 mx-auto rounded-3xl object-cover border border-cyan-400/40 shadow-2xl"
                      />
                      <h2 className="text-xl font-extrabold font-display mw-text-brand">
                        MISKAT WIRE CHAT
                      </h2>
                      <p className="text-xs text-slate-300">
                        ∞ Connect • Chat • Stay Together ∞ — Select any chat or start a new conversation.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowNewChatModal(true)}
                        className="min-h-[44px] px-6 py-2.5 rounded-full mw-neon-btn text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <MessageSquarePlus className="w-4 h-4" />
                        <span>New chat</span>
                      </button>
                    </div>
                  </div>
                )}
              </main>
            </>
          ) : activeTab === 'status' ? (
            <main className="flex-1 flex flex-col min-w-0 min-h-0 mw-cosmic-bg">
              {updatesSection === 'channels' ? (
                <>
                  <div className="h-14 px-4 flex items-center justify-between shrink-0 border-b border-violet-500/25 bg-[#080B1C]/80">
                    <h1 className="text-lg font-bold font-display mw-text-brand">Channels</h1>
                    <button
                      type="button"
                      onClick={() => setUpdatesSection('status')}
                      className="px-3.5 py-1.5 rounded-full mw-neon-btn text-white text-xs font-semibold cursor-pointer"
                    >
                      Back to Status
                    </button>
                  </div>
                  <div className="flex-1 min-h-0">
                    <ChannelsView
                      token={token}
                      currentUserId={currentUser.id}
                      channels={channels}
                      onRefresh={() => refreshAllData(token)}
                    />
                  </div>
                </>
              ) : (
                <div className="flex-1 min-h-0">
                  <StatusView
                    token={token}
                    currentUser={currentUser}
                    contacts={contacts}
                    conversations={conversations}
                    stories={stories}
                    totalUnreadCount={totalUnreadMessages + unseenMissedCount}
                    onSelectTab={handleSelectTab}
                    onOpenStatusPrivacy={() => {
                      setSettingsInitialSubTab('privacy');
                      handleSelectTab('settings');
                    }}
                    onOpenChannels={() => setUpdatesSection('channels')}
                    onOpenSettings={() => {
                      setSettingsInitialSubTab('menu');
                      handleSelectTab('settings');
                    }}
                    onRefreshStories={() => refreshAllData(token)}
                    onUserUpdated={(u) => persistUpdatedUserState(u)}
                    onReplyStoryDm={handleReplyStoryDm}
                  />
                </div>
              )}
            </main>
          ) : activeTab === 'communities' ? (
            <main className="flex-1 min-w-0 min-h-0">
              <GroupsCommunitiesView
                token={token}
                currentUserId={currentUser.id}
                groups={groups}
                communities={communities}
                broadcasts={broadcasts}
                contacts={contacts}
                onRefresh={() => refreshAllData(token)}
                onOpenGroup={openGroupConversation}
                onOpenQrScanner={() => setShowQrScanner(true)}
              />
            </main>
          ) : activeTab === 'channels' ? (
            <main className="flex-1 min-w-0 min-h-0">
              <ChannelsView
                token={token}
                currentUserId={currentUser.id}
                channels={channels}
                onRefresh={() => refreshAllData(token)}
              />
            </main>
          ) : activeTab === 'calls' ? (
            <main className="flex-1 min-w-0 min-h-0">
              <CallsView
                token={token}
                calls={calls}
                callLinks={callLinks}
                groups={groups}
                onStartCall={handleStartCall}
                onStartGroupCall={handleStartGroupCall}
                onRefresh={() => refreshAllData(token)}
              />
            </main>
          ) : activeTab === 'contacts' ? (
            <main className="flex-1 min-w-0 min-h-0">
              <ContactsView
                token={token}
                currentUser={currentUser}
                contacts={contacts}
                onRefreshContacts={() => refreshAllData(token)}
                onUserUpdated={(u) => persistUpdatedUserState(u)}
                onStartChat={openConversationWithPeer}
                onStartCall={handleStartCall}
              />
            </main>
          ) : activeTab === 'ai' ? (
            <main className="flex-1 min-w-0 min-h-0">
              <AiAssistantPane token={token} onBack={() => setActiveTab('chats')} />
            </main>
          ) : (
            <main className="flex-1 min-w-0 min-h-0">
              <SettingsView
                token={token}
                user={currentUser}
                accounts={accounts}
                contacts={contacts}
                conversations={conversations}
                groups={groups}
                activeMessages={activeMessages}
                darkMode={darkMode}
                initialSubTab={settingsInitialSubTab}
                onToggleDarkMode={() => setDarkMode((d) => !d)}
                onUserUpdated={(updated, newPinCred) => {
                  persistUpdatedUserState(updated, undefined, newPinCred);
                }}
                onMessageYourself={() => {
                  openConversationWithPeer({
                    id: currentUser.id,
                    phone: currentUser.phone,
                    name: currentUser.name,
                    username: currentUser.username,
                    about: currentUser.about,
                    avatarUrl: currentUser.avatarUrl,
                    lastSeen: currentUser.lastSeen,
                    isOnline: true,
                    canViewLastSeen: true,
                    canViewOnline: true,
                    canViewPhoto: true,
                    canViewAbout: true,
                    isContact: true,
                    securityKeyFingerprint: currentUser.securityKeyFingerprint,
                  });
                  setActiveTab('chats');
                }}
                onAccountSwitched={(switchedUser, nextAccounts) => {
                  notifiedMsgIdsRef.current.clear();
                  initialSyncDoneRef.current = false;
                  void saveActiveSessionVault({
                    token,
                    userId: switchedUser.id,
                    phone: switchedUser.phone,
                    user: switchedUser,
                    accounts: nextAccounts,
                    enrollmentProof: accountProofsRef.current[switchedUser.id]?.proof,
                    accountProofs: accountProofsRef.current,
                    pinCredentialToken: accountPinTokensRef.current[switchedUser.id],
                    accountPinTokens: accountPinTokensRef.current,
                    updatedAt: Date.now(),
                  });
                  setCurrentUser(switchedUser);
                  setAccounts(nextAccounts);
                  setActivePeer(null);
                  setActiveGroup(null);
                  setActiveMessages([]);
                  setUnlockedChatKeys({});
                  setStarredMessages([]);
                  setServerPushSubCount(null);
                  setPushBannerDismissed(false);
                  void syncPushAuthToken(token);
                  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                    ensureWebPushSubscribed(token).then((st) => {
                      setPushDiagnostic(st);
                      if (st === 'subscribed') setServerPushSubCount((c) => Math.max(1, c || 1));
                    }).catch(() => {});
                  }
                  refreshAllData(token);
                }}
                onAddAccount={() => setAddingAccount(true)}
                onOpenQrScanner={() => setShowQrScanner(true)}
                onOpenAiGuide={() => setShowAiGuideModal(true)}
                onBackupRestored={() => {
                  refreshAllData(token);
                  void refreshActiveThread();
                }}
                onLogout={handleLogout}
                onBack={() => setActiveTab('chats')}
                onRegisterBackHandler={(fn) => {
                  settingsBackHandlerRef.current = fn;
                }}
              />
            </main>
          )}
        </div>

        {/* Mobile Bottom Navigation Bar — Exact 4-Tab WhatsApp Layout (Chats | Updates | Communities | Calls) */}
        {!(activeTab === 'chats' && activeThreadOpen) && (
          <nav className="lg:hidden relative min-h-[70px] h-[calc(70px+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] px-1 bg-[#090b1a] border-t border-white/[0.08] flex items-center justify-around shrink-0 z-30">
            {/* Chats */}
            <button
              type="button"
              onClick={() => handleSelectTab('chats')}
              className="flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer"
            >
              <span
                className={`relative w-16 h-8 rounded-full flex items-center justify-center transition ${
                  activeTab === 'chats'
                    ? isGoldSkin
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-gradient-to-r from-[#7c2ae8]/40 to-[#2563eb]/40 text-[#e0d4ff]'
                    : 'text-[#d3d5ea]'
                }`}
              >
                <MessageSquare className="w-5.5 h-5.5" />
                {totalUnreadMessages > 0 && (
                  <span
                    className={`absolute -top-0.5 right-2 min-w-[20px] h-[20px] px-1 rounded-full text-[0.75rem] font-bold font-mono-tabular flex items-center justify-center ${
                      isGoldSkin
                        ? 'bg-amber-400 text-black'
                        : 'bg-gradient-to-tr from-[#8b5cf6] to-[#0ea5e9] text-white'
                    }`}
                  >
                    {totalUnreadMessages}
                  </span>
                )}
              </span>
              <span
                className={`text-[0.8125rem] leading-none ${
                  activeTab === 'chats' ? 'text-white font-bold' : 'text-[#c2c5dc] font-medium'
                }`}
              >
                Chats
              </span>
            </button>

            {/* Updates (Status) */}
            <button
              type="button"
              onClick={() => {
                setUpdatesSection('status');
                handleSelectTab('status');
              }}
              className="flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer"
            >
              <span
                className={`relative w-16 h-8 rounded-full flex items-center justify-center transition ${
                  activeTab === 'status' || activeTab === 'channels'
                    ? isGoldSkin
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-gradient-to-r from-[#7c2ae8]/40 to-[#2563eb]/40 text-[#e0d4ff]'
                    : 'text-[#d3d5ea]'
                }`}
              >
                <CircleDot className="w-5.5 h-5.5" />
              </span>
              <span
                className={`text-[0.8125rem] leading-none ${
                  activeTab === 'status' || activeTab === 'channels'
                    ? 'text-white font-bold'
                    : 'text-[#c2c5dc] font-medium'
                }`}
              >
                Updates
              </span>
            </button>

            {/* Communities (Groups) */}
            <button
              type="button"
              onClick={() => handleSelectTab('communities')}
              className="flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer"
            >
              <span
                className={`relative w-16 h-8 rounded-full flex items-center justify-center transition ${
                  activeTab === 'communities'
                    ? isGoldSkin
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-gradient-to-r from-[#7c2ae8]/40 to-[#2563eb]/40 text-[#e0d4ff]'
                    : 'text-[#d3d5ea]'
                }`}
              >
                <Users className="w-5.5 h-5.5" />
              </span>
              <span
                className={`text-[0.8125rem] leading-none ${
                  activeTab === 'communities'
                    ? 'text-white font-bold'
                    : 'text-[#c2c5dc] font-medium'
                }`}
              >
                Communities
              </span>
            </button>

            {/* Calls */}
            <button
              type="button"
              onClick={() => handleSelectTab('calls')}
              className="flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer"
            >
              <span
                className={`relative w-16 h-8 rounded-full flex items-center justify-center transition ${
                  activeTab === 'calls'
                    ? isGoldSkin
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-gradient-to-r from-[#7c2ae8]/40 to-[#2563eb]/40 text-[#e0d4ff]'
                    : 'text-[#d3d5ea]'
                }`}
              >
                <Phone className="w-5.5 h-5.5" />
                {unseenMissedCount > 0 && (
                  <span className="absolute -top-0.5 right-2 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white text-[0.75rem] font-bold flex items-center justify-center">
                    {unseenMissedCount}
                  </span>
                )}
              </span>
              <span
                className={`text-[0.8125rem] leading-none ${
                  activeTab === 'calls' ? 'text-white font-bold' : 'text-[#c2c5dc] font-medium'
                }`}
              >
                Calls
              </span>
            </button>
          </nav>
        )}

        {/* MW Center Crown Quick Hub Sheet (Mobile 1-tap access to Calls, Wire AI, Contacts, Channels, New Chat, QR) */}
        {mwHubOpen && (
          <div
            onClick={() => setMwHubOpen(false)}
            className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-end justify-center p-4 pb-24 lg:hidden"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md mw-neon-card rounded-3xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <Crown className={`w-4.5 h-4.5 ${isGoldSkin ? 'text-amber-400' : 'text-cyan-400'}`} />
                  <span className="text-sm font-extrabold font-display mw-text-brand">
                    MISKAT WIRE QUICK HUB
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMwHubOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMwHubOpen(false);
                    setShowNewChatModal(true);
                  }}
                  className="p-3 rounded-2xl mw-neon-card hover:brightness-125 flex flex-col items-center gap-1.5 text-white cursor-pointer"
                >
                  <MessageSquarePlus className="w-5 h-5 text-cyan-300" />
                  <span>New Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('calls')}
                  className="relative p-3 rounded-2xl mw-neon-card hover:brightness-125 flex flex-col items-center gap-1.5 text-white cursor-pointer"
                >
                  <Phone className="w-5 h-5 text-emerald-400" />
                  <span>Calls</span>
                  {unseenMissedCount > 0 && (
                    <span className="absolute top-2 right-2 px-1.5 rounded-full bg-rose-500 text-white text-[0.65rem]">
                      {unseenMissedCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('ai')}
                  className="p-3 rounded-2xl mw-neon-card hover:brightness-125 flex flex-col items-center gap-1.5 text-white cursor-pointer"
                >
                  <Sparkles className="w-5 h-5 text-fuchsia-400" />
                  <span>Wire AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('contacts')}
                  className="p-3 rounded-2xl mw-neon-card hover:brightness-125 flex flex-col items-center gap-1.5 text-white cursor-pointer"
                >
                  <Users className="w-5 h-5 text-sky-300" />
                  <span>Contacts</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('channels')}
                  className="p-3 rounded-2xl mw-neon-card hover:brightness-125 flex flex-col items-center gap-1.5 text-white cursor-pointer"
                >
                  <Megaphone className="w-5 h-5 text-violet-300" />
                  <span>Channels</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMwHubOpen(false);
                    setShowQrScanner(true);
                  }}
                  className="p-3 rounded-2xl mw-neon-card hover:brightness-125 flex flex-col items-center gap-1.5 text-white cursor-pointer"
                >
                  <QrCode className="w-5 h-5 text-amber-300" />
                  <span>QR Scan</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chat List Long-Press Bottom Sheet (Lock, Delete, Archive, Pin, Mute, Mark Unread) */}
      {selectedRowMenu && !confirmDeleteChatRow && (
        <div
          onClick={() => setSelectedRowMenu(null)}
          className="fixed inset-0 z-40 bg-black/35 flex items-end sm:items-center justify-center p-3 lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#233138] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 py-2 text-sm text-slate-800 dark:text-[#E9EDEF]"
          >
            <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-700 font-bold truncate">
              {selectedRowMenu.kind === 'dm'
                ? selectedRowMenu.conv.peer.name
                : selectedRowMenu.group.name}
            </div>
            <button
              type="button"
              onClick={() =>
                handleUpdateRowPref(selectedRowMenu, { locked: !selectedRowMenu.locked })
              }
              className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
            >
              <Lock className="w-4 h-4 text-[#008069] dark:text-[#00A884]" />
              <span>{selectedRowMenu.locked ? 'Unlock chat' : 'Lock chat'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdateRowPref(selectedRowMenu, { pinned: !selectedRowMenu.pinned })
              }
              className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
            >
              <Pin className="w-4 h-4" />
              <span>{selectedRowMenu.pinned ? 'Unpin chat' : 'Pin chat'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdateRowPref(selectedRowMenu, { archived: !selectedRowMenu.archived })
              }
              className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
            >
              <Archive className="w-4 h-4" />
              <span>{selectedRowMenu.archived ? 'Unarchive chat' : 'Archive chat'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdateRowPref(selectedRowMenu, {
                  markedUnread: !selectedRowMenu.markedUnread,
                })
              }
              className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
            >
              <MailCheck className="w-4 h-4" />
              <span>{selectedRowMenu.markedUnread ? 'Mark as read' : 'Mark as unread'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const muted = Boolean(
                  selectedRowMenu.mutedUntil && selectedRowMenu.mutedUntil > Date.now(),
                );
                handleUpdateRowPref(selectedRowMenu, {
                  mutedUntil: muted ? null : Date.now() + 8 * 3600 * 1000,
                });
              }}
              className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#182229] flex items-center gap-3 cursor-pointer"
            >
              <VolumeX className="w-4 h-4" />
              <span>
                {selectedRowMenu.mutedUntil && selectedRowMenu.mutedUntil > Date.now()
                  ? 'Unmute notifications'
                  : 'Mute notifications'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteChatRow(selectedRowMenu)}
              className="w-full px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 flex items-center gap-3 font-semibold cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete chat</span>
            </button>
          </div>
        </div>
      )}

      {/* Delete Chat Confirmation Dialog */}
      {confirmDeleteChatRow && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-white dark:bg-[#233138] rounded-2xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#E9EDEF]">
              Delete this chat?
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8696A0]">
              Messages with{' '}
              <strong>
                {confirmDeleteChatRow.kind === 'dm'
                  ? confirmDeleteChatRow.conv.peer.name
                  : confirmDeleteChatRow.group.name}
              </strong>{' '}
              will be deleted from your chat list.
            </p>
            <div className="flex justify-end gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setConfirmDeleteChatRow(null)}
                className="px-4 py-2 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#182229] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteChatRow(confirmDeleteChatRow)}
                className="px-4 py-2 rounded-full bg-red-600 text-white cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Android/WhatsApp-Style Heads-Up Notification Toast with Mark as Read & Reply */}
      {headsUpNotif && (
        <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.25rem)] max-w-md bg-[#1F2C34] text-white border border-white/10 rounded-2xl shadow-2xl p-3 space-y-2">
          <div className="flex items-start justify-between gap-2.5">
            <button
              type="button"
              onClick={() => {
                const n = headsUpNotif;
                setHeadsUpNotif(null);
                if (n.groupId) {
                  const grp = groupsRef.current.find((g) => g.id === n.groupId);
                  if (grp) openGroupConversation(grp);
                } else if (n.peerId) {
                  const conv = conversationsRef.current.find((c) => c.peer.id === n.peerId);
                  if (conv) openConversationWithPeer(conv.peer);
                }
              }}
              className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer"
            >
              <Avatar name={headsUpNotif.title} avatarUrl={headsUpNotif.avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[#25D366] truncate">
                  {headsUpNotif.title}
                </div>
                <div className="text-xs text-slate-100 line-clamp-2">{headsUpNotif.body}</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setHeadsUpNotif(null)}
              aria-label="Dismiss notification"
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {(headsUpNotif.peerId || headsUpNotif.groupId) && (
            <>
              <div className="flex items-center gap-4 pl-10 text-xs font-semibold text-[#53BDEB]">
                <button
                  type="button"
                  onClick={handleMarkHeadsUpRead}
                  className="hover:underline cursor-pointer"
                >
                  Mark as read
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeadsUpReplyExpanded(true);
                    if (headsUpTimerRef.current) {
                      window.clearTimeout(headsUpTimerRef.current);
                      headsUpTimerRef.current = null;
                    }
                  }}
                  className="hover:underline cursor-pointer"
                >
                  Reply
                </button>
              </div>

              {headsUpReplyExpanded && (
                <form onSubmit={handleSendHeadsUpReply} className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    autoFocus
                    value={headsUpReply}
                    onChange={(e) => setHeadsUpReply(e.target.value)}
                    placeholder="Reply..."
                    className="flex-1 px-3 py-1.5 rounded-full bg-[#2A3942] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#25D366]"
                  />
                  <button
                    type="submit"
                    disabled={!headsUpReply.trim() || sendingHeadsUpReply}
                    className="w-8 h-8 rounded-full bg-[#25D366] text-[#111B21] flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
                    title="Send reply"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}

      {/* New Chat / Select Contact Screen */}
      {showNewChatModal && (
        <NewChatModal
          token={token}
          currentUser={currentUser}
          contacts={contacts}
          onClose={() => setShowNewChatModal(false)}
          onStartChat={(peer) => openConversationWithPeer(peer)}
          onStartCall={handleStartCall}
          onContactSaved={() => refreshAllData(token)}
          onRefreshContacts={() => refreshAllData(token)}
          onOpenGroupCreator={() => handleSelectTab('communities')}
          onOpenCommunity={() => handleSelectTab('communities')}
          onOpenEventCreator={() => handleSelectTab('communities')}
          onOpenQrScanner={() => {
            setShowNewChatModal(false);
            setShowQrScanner(true);
          }}
        />
      )}

      {/* Chat List Camera & Gallery Modal */}
      {showListCamera && (
        <WhatsAppCameraModal
          token={token}
          ultraLowData={isUltraLowDataPreferred(currentUser)}
          conversations={conversations}
          groups={groups}
          onClose={() => setShowListCamera(false)}
          onOpenQrScanner={() => {
            setShowListCamera(false);
            setShowQrScanner(true);
          }}
          onSendToTargets={async (targets, { attachment, caption, viewOnce }) => {
            for (const t of targets) {
              await sendPayloadReliably({
                id: crypto.randomUUID(),
                receiverId: t.kind === 'dm' ? t.id : '',
                groupId: t.kind === 'group' ? t.id : undefined,
                text: caption,
                attachment,
                viewOnce,
              });
            }
            setBannerAlert(`Sent to ${targets.length} chat${targets.length > 1 ? 's' : ''}.`);
          }}
        />
      )}

      {/* QR Code Scanner Modal */}
      {showQrScanner && (
        <QrScannerModal
          onDetectedCode={handleQrDetected}
          onClose={() => setShowQrScanner(false)}
        />
      )}

      {/* Locked Chat Unlock Modal (#33) */}
      {lockPromptTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleUnlockChatSubmit}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Lock className="w-4 h-4 text-amber-600" />
                <span>Chat Locked</span>
              </div>
              <button
                type="button"
                onClick={() => setLockPromptTarget(null)}
                className="text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {currentUser.appLockEnabled
                ? 'Enter your App Lock PIN to open this locked chat.'
                : 'This conversation is marked as Locked. Confirm to unlock and view messages.'}
            </p>
            {lockPromptError && (
              <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {lockPromptError}
              </div>
            )}
            {currentUser.appLockEnabled && (
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoFocus
                value={lockPromptPin}
                onChange={(e) => setLockPromptPin(e.target.value)}
                placeholder="Enter PIN"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono-tabular text-center tracking-widest"
              />
            )}
            <button
              type="submit"
              className="w-full min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              Unlock Chat
            </button>
          </form>
        </div>
      )}

      {/* WebRTC Audio / Video / Group / Call Waiting Overlay */}
      <CallOverlay
        phase={callPhase}
        callType={callType}
        peer={callPeer}
        groupTitle={callGroupTitle}
        groupParticipants={groupCallParticipants}
        localStream={localStream}
        remoteStream={remoteStream}
        isMuted={isMuted}
        isCameraOff={isCameraOff}
        isSpeakerOn={isSpeakerOn}
        isScreenSharing={isScreenSharing}
        isRemoteScreenSharing={isRemoteScreenSharing}
        facingMode={facingMode}
        isMinimized={isCallMinimized}
        onToggleMinimize={() => setIsCallMinimized((v) => !v)}
        waitingCall={waitingCall}
        mediaError={callMediaError}
        onAccept={handleAcceptCall}
        onReject={handleRejectCall}
        onHangup={handleHangupCall}
        onToggleMute={handleToggleMute}
        onToggleCamera={handleToggleCamera}
        onSwitchCamera={handleSwitchCamera}
        onToggleSpeaker={() => setIsSpeakerOn((s) => !s)}
        onToggleScreenShare={handleToggleScreenShare}
        onAcceptWaitingCall={handleAcceptWaitingCall}
        onDeclineWaitingCall={handleDeclineWaitingCall}
        onDismissMediaError={() => setCallMediaError(null)}
      />

      {/* Peer Profile & All Media Modal (from Chat List Avatar click) */}
      {profilePeer && (
        <PeerProfileModal
          token={token}
          peer={profilePeer}
          currentUser={currentUser}
          onClose={() => setProfilePeer(null)}
          onOpenChat={(p) => openConversationWithPeer(p)}
          onStartCall={handleStartCall}
          onUserUpdated={(u) => persistUpdatedUserState(u)}
          onQuickAddContact={(p) => {
            setProfilePeer(null);
            setSaveContactPeer(p);
          }}
        />
      )}

      {saveContactPeer && (
        <SaveContactModal
          token={token}
          peer={saveContactPeer}
          mode={saveContactPeer.isContact ? 'edit' : 'save'}
          onClose={() => setSaveContactPeer(null)}
          onSaved={(saved) => {
            setSaveContactPeer(null);
            if (saved.user) {
              setActivePeer((prev) => (prev && prev.id === saved.contactUserId ? saved.user! : prev));
            }
            refreshAllData(token);
            setBannerAlert(`Saved ${saved.savedName} to contacts.`);
          }}
        />
      )}

      {showAiGuideModal && (
        <AiTutorialVideoModal
          token={token}
          skin={appSkin}
          onClose={() => {
            setShowAiGuideModal(false);
            try {
              localStorage.setItem(`mw_seen_ai_guide_${currentUser.id}`, '1');
            } catch {
              // Ignore storage error
            }
          }}
        />
      )}

      {/* WhatsApp-Style Switch Account Bottom Sheet (Max 2 Accounts) */}
      {showSwitchAccountSheet && (
        <div
          onClick={() => setShowSwitchAccountSheet(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] rounded-t-3xl bg-[#15172c] border-t border-x border-violet-500/30 px-4 pt-3 pb-7 text-white shadow-2xl space-y-2"
          >
            <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mb-3" />
            <div className="px-2 pb-1 flex items-center justify-between">
              <h3 className="text-[1.0625rem] font-bold text-white">Switch account</h3>
              <span className="text-xs text-[#a7a9c4]">{accounts.length}/2 accounts</span>
            </div>

            <div className="space-y-1">
              {accounts.map((acc) => {
                const isActive = acc.id === currentUser.id || acc.isCurrent;
                const isSwitching = switchingAccountId === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={isSwitching}
                    onClick={() => {
                      if (isActive) {
                        setShowSwitchAccountSheet(false);
                        return;
                      }
                      if (!token) return;
                      setSwitchingAccountId(acc.id);
                      void apiRequest<{ user: UserProfile; accounts: AccountSummary[] }>(
                        '/api/auth/switch-account',
                        { method: 'POST', token, body: { targetUserId: acc.id } },
                      )
                        .then((res) => {
                          notifiedMsgIdsRef.current.clear();
                          initialSyncDoneRef.current = false;
                          setCurrentUser(res.user);
                          setAccounts(res.accounts);
                          setActivePeer(null);
                          setActiveGroup(null);
                          setActiveMessages([]);
                          setShowSwitchAccountSheet(false);
                          refreshAllData(token);
                        })
                        .catch((err) => {
                          setBannerAlert(err instanceof Error ? err.message : 'Switch failed.');
                        })
                        .finally(() => setSwitchingAccountId(null));
                    }}
                    className="w-full px-3 py-3 rounded-2xl hover:bg-white/[0.06] flex items-center justify-between gap-3 text-left cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar
                        name={acc.name}
                        avatarUrl={acc.avatarUrl}
                        size="md"
                        ring={isActive ? (isGoldSkin ? 'gold' : 'neon') : 'muted'}
                      />
                      <div className="min-w-0">
                        <div className="text-[0.96875rem] font-bold text-white truncate">
                          {acc.name}
                        </div>
                        <div className="text-[0.8125rem] font-mono-tabular text-[#a7a9c4] truncate">
                          {formatBDPhoneDisplay(acc.phone)}
                        </div>
                      </div>
                    </div>
                    {isActive ? (
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                          isGoldSkin
                            ? 'bg-amber-400 text-black'
                            : 'bg-gradient-to-tr from-[#8b5cf6] to-[#0ea5e9] text-white'
                        }`}
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-cyan-300 shrink-0">
                        {isSwitching ? 'Switching...' : 'Switch'}
                      </span>
                    )}
                  </button>
                );
              })}

              {accounts.length < 2 ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowSwitchAccountSheet(false);
                    setAddingAccount(true);
                  }}
                  className="w-full px-3 py-3 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3.5 text-left cursor-pointer transition"
                >
                  <span className="w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0">
                    <UserPlus className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-[0.96875rem] font-semibold text-white">Add account</div>
                    <div className="text-[0.75rem] text-[#a7a9c4]">
                      Add a second mobile number
                    </div>
                  </div>
                </button>
              ) : (
                <div className="px-3 pt-2 text-center text-xs text-[#a7a9c4]">
                  সর্বোচ্চ ২টি অ্যাকাউন্ট যুক্ত করা হয়েছে
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Android Back Exit Confirmation Dialog */}
      {exitConfirmOpen && (
        <div
          onClick={() => setExitConfirmOpen(false)}
          className="fixed inset-0 z-[90] bg-black/70 flex items-center justify-center p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-2xl bg-[#15192e] border border-white/15 p-5 text-white shadow-2xl space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold">Exit MISKAT WIRE?</h3>
              <p className="text-xs text-slate-300">
                আপনি কি সত্যিই অ্যাপ থেকে বের হতে চান?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setExitConfirmOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitConfirmOpen(false);
                  try {
                    const capApp = (
                      window as unknown as {
                        Capacitor?: { Plugins?: { App?: { exitApp?: () => void } } };
                      }
                    ).Capacitor?.Plugins?.App;
                    if (capApp?.exitApp) {
                      capApp.exitApp();
                      return;
                    }
                  } catch {
                    // Ignore
                  }
                  window.history.go(-2);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
