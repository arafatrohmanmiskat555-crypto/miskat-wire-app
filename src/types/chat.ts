export type PrivacyScope = 'everyone' | 'contacts' | 'nobody' | 'selected';

export interface PrivacyRule {
  scope: PrivacyScope;
  selectedIds: string[];
}

export interface PrivacySettings {
  onlineStatus: PrivacyRule;
  lastSeen: PrivacyRule;
  profilePhoto: PrivacyRule;
  about: PrivacyRule;
  status: PrivacyRule;
  readReceipts: boolean;
  silenceUnknownCallers: boolean;
  securityNotifications: boolean;
}

export interface NotificationSettings {
  messageNotifications: boolean;
  groupNotifications: boolean;
  callNotifications: boolean;
  ringtone: 'classic' | 'chime' | 'pulse' | 'soft' | 'marimba' | 'silent';
  customRingtoneUrl?: string | null;
  customRingtoneName?: string | null;
  vibration: boolean;
  preview: boolean;
}

export interface MediaStorageSettings {
  autoDownloadWifi: {
    photos: boolean;
    audio: boolean;
    videos: boolean;
    documents: boolean;
  };
  autoDownloadCellular: {
    photos: boolean;
    audio: boolean;
    videos: boolean;
    documents: boolean;
  };
  lowDataCalls: boolean;
}

export interface ChatUserPref {
  archived?: boolean;
  pinned?: boolean;
  favorite?: boolean;
  locked?: boolean;
  markedUnread?: boolean;
  mutedUntil?: number | null;
  customTone?: 'default' | 'classic' | 'chime' | 'pulse' | 'soft';
  disappearingMs?: number; // 0 = off, 86400000 = 24h, 604800000 = 7d, 7776000000 = 90d
  wallpaper?: string;
  draft?: string;
}

export interface CustomSticker {
  id: string;
  label: string;
  dataUrl: string;
  tags: string[];
  createdAt: number;
}

export interface PasskeyCredentialInfo {
  id: string;
  label: string;
  createdAt: number;
}

export interface NetworkUsageStats {
  messagesSent: number;
  messagesReceived: number;
  mediaBytesSent: number;
  mediaBytesReceived: number;
  callSeconds: number;
}

export interface UserProfile {
  id: string;
  phone: string;
  name: string;
  username: string;
  about: string;
  links?: string[];
  avatarUrl: string | null;
  lastSeen: number | null;
  isOnline: boolean;
  privacy: PrivacySettings;
  notificationPrefs: NotificationSettings;
  mediaPrefs: MediaStorageSettings;
  chatTheme: 'purple-blue' | 'black-gold' | 'emerald' | 'ocean' | 'indigo' | 'sunset' | 'slate';
  globalWallpaper: string;
  twoStepEnabled: boolean;
  appLockEnabled: boolean;
  fingerprintLockEnabled: boolean;
  passkeys: PasskeyCredentialInfo[];
  blockedUserIds: string[];
  mutedStatusUserIds: string[];
  chatPrefs: Record<string, ChatUserPref>;
  stickers: CustomSticker[];
  networkStats: NetworkUsageStats;
  securityKeyFingerprint: string;
  hasPersonalKey?: boolean;
  createdAt: number;
}

export interface AdminKeyResetRequestItem {
  id: string;
  userId: string;
  phone: string;
  userName: string;
  otpCode: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface AdminLoginOtpRequestItem {
  id: string;
  phone: string;
  userName: string;
  isNewUser: boolean;
  otpCode: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface DailyBackupSummary {
  dateKey: string;
  savedAt: number;
  messageCount: number;
  contactCount: number;
  groupCount: number;
  hasAvatar: boolean;
}

export interface PublicUserView {
  id: string;
  phone: string;
  name: string;
  username?: string;
  about: string;
  links?: string[];
  avatarUrl: string | null;
  lastSeen: number | null;
  isOnline: boolean;
  canViewLastSeen: boolean;
  canViewOnline: boolean;
  canViewPhoto: boolean;
  canViewAbout: boolean;
  isContact?: boolean;
  isBlocked?: boolean;
  savedName?: string;
  securityKeyFingerprint?: string;
}

export interface ContactEntry {
  id: string;
  ownerId: string;
  contactUserId: string;
  phone: string;
  savedName: string;
  createdAt: number;
  user?: PublicUserView;
}

export type MessageStatus = 'sent' | 'delivered' | 'seen';

export interface MessageAttachment {
  id: string;
  url: string;
  originalName: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video' | 'audio' | 'document';
  isHd?: boolean;
  isVoiceNote?: boolean;
  isVideoNote?: boolean;
  durationSeconds?: number;
}

export interface CallLogSummary {
  callId: string;
  type: 'audio' | 'video';
  status: 'completed' | 'missed' | 'rejected' | 'cancelled';
  durationSeconds?: number;
}

export interface MessageLocation {
  lat: number;
  lng: number;
  label?: string;
  isLive?: boolean;
  liveExpiresAt?: number;
}

export interface MessageContactCard {
  name: string;
  phone: string;
  userId?: string;
}

export interface MessagePollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface MessagePoll {
  question: string;
  allowMultiple: boolean;
  options: MessagePollOption[];
}

export interface MessageEvent {
  title: string;
  description?: string;
  startsAt: number;
  location?: string;
  goingIds: string[];
  maybeIds: string[];
  declinedIds: string[];
}

export interface MessageReplyPreview {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  attachmentKind?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName?: string;
  receiverId: string; // peer userId for DM, or '' when groupId is set
  groupId?: string;
  text: string;
  attachment?: MessageAttachment;
  callLog?: CallLogSummary;
  location?: MessageLocation;
  contactCard?: MessageContactCard;
  sticker?: { id: string; label: string; dataUrl: string };
  gif?: { id: string; title: string; emoji: string; accent: string };
  poll?: MessagePoll;
  event?: MessageEvent;
  replyTo?: MessageReplyPreview;
  forwarded?: boolean;
  mentions?: string[];
  reactions?: Record<string, string[]>;
  starredBy?: string[];
  pinned?: boolean;
  editedAt?: number;
  deletedForEveryone?: boolean;
  deletedForUsers?: string[];
  viewOnce?: boolean;
  viewOnceOpenedBy?: string[];
  expiresAt?: number;
  status: MessageStatus;
  deliveredTo?: Record<string, number>;
  seenBy?: Record<string, number>;
  createdAt: number;
  deliveredAt?: number;
  seenAt?: number;
}

export interface ConversationSummary {
  peer: PublicUserView;
  lastMessage: ChatMessage | null;
  unreadCount: number;
  pref?: ChatUserPref;
}

export interface GroupPermissions {
  editInfo: 'admins' | 'all';
  sendMessages: 'admins' | 'all';
  addMembers: 'admins' | 'all';
  approveNewMembers: boolean;
}

export interface GroupChat {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  creatorId: string;
  adminIds: string[];
  memberIds: string[];
  pendingMemberIds: string[];
  inviteCode: string;
  announcementOnly: boolean;
  permissions: GroupPermissions;
  communityId?: string;
  voiceChatActiveIds: string[];
  disappearingMs: number;
  createdAt: number;
  lastMessage?: ChatMessage | null;
  unreadCount?: number;
  pref?: ChatUserPref;
  members?: PublicUserView[];
  pendingMembers?: PublicUserView[];
}

export interface Community {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  adminIds: string[];
  memberIds: string[];
  groupIds: string[];
  announcementGroupId: string;
  mutedByIds: string[];
  createdAt: number;
}

export interface ChannelPost {
  id: string;
  channelId: string;
  authorId: string;
  text: string;
  attachment?: MessageAttachment;
  poll?: MessagePoll;
  reactions: Record<string, string[]>;
  views: number;
  createdAt: number;
}

export interface Channel {
  id: string;
  name: string;
  handle: string;
  description: string;
  avatarUrl: string | null;
  ownerId: string;
  adminIds: string[];
  followerIds: string[];
  posts: ChannelPost[];
  createdAt: number;
}

export interface BroadcastList {
  id: string;
  ownerId: string;
  name: string;
  recipientIds: string[];
  createdAt: number;
}

export interface CallRecord {
  id: string;
  callerId: string;
  receiverId: string;
  groupId?: string;
  participantIds?: string[];
  type: 'audio' | 'video';
  status: 'completed' | 'missed' | 'rejected' | 'cancelled';
  startedAt: number;
  answeredAt?: number;
  endedAt?: number;
  durationSeconds?: number;
  seenByReceiver?: boolean;
  peer?: PublicUserView;
  groupName?: string;
  direction?: 'incoming' | 'outgoing';
}

export interface CallLink {
  id: string;
  code: string;
  creatorId: string;
  creatorName: string;
  callType: 'audio' | 'video';
  activeUserIds: string[];
  createdAt: number;
}

export interface StoryViewer {
  userId: string;
  name: string;
  phone: string;
  avatarUrl: string | null;
  viewedAt: number;
}

export interface StoryReaction {
  userId: string;
  name: string;
  emoji: string;
  createdAt: number;
}

export interface StoryItem {
  id: string;
  userId: string;
  type: 'text' | 'image' | 'video' | 'voice';
  text?: string;
  bgColor?: string;
  mediaUrl?: string;
  caption?: string;
  mentions?: string[];
  privacy: PrivacyRule;
  createdAt: number;
  expiresAt: number;
  viewers: StoryViewer[];
  reactions?: StoryReaction[];
  viewerCount?: number;
  hasViewed?: boolean;
  author?: PublicUserView;
}

export interface LinkedDevice {
  id: string;
  deviceLabel: string;
  deviceType: 'mobile' | 'web' | 'desktop';
  createdAt: number;
  lastActiveAt: number;
  isCurrent: boolean;
}

export interface AccountSummary {
  id: string;
  name: string;
  phone: string;
  username: string;
  avatarUrl: string | null;
  isCurrent: boolean;
}

export type AppTab =
  | 'chats'
  | 'status'
  | 'communities'
  | 'channels'
  | 'calls'
  | 'contacts'
  | 'ai'
  | 'settings';

export type CallPhase =
  | 'idle'
  | 'calling'
  | 'ringing'
  | 'incoming'
  | 'connected';
