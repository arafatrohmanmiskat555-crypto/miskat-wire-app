import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountSummary,
  BroadcastList,
  CallLink,
  CallRecord,
  Channel,
  ChannelPost,
  ChatMessage,
  ChatUserPref,
  Community,
  ContactEntry,
  CustomSticker,
  DailyBackupSummary,
  GroupChat,
  GroupPermissions,
  LinkedDevice,
  MediaStorageSettings,
  MessageAttachment,
  MessageContactCard,
  MessageEvent,
  MessageLocation,
  MessagePoll,
  MessageReplyPreview,
  NotificationSettings,
  PrivacyRule,
  PrivacySettings,
  PublicUserView,
  StoryItem,
  UserProfile,
} from '../src/types/chat.ts';
import { formatBDPhoneDisplay, normalizeBDPhone } from '../src/utils/phone.ts';

export interface StoredUpload {
  id: string;
  accessToken: string;
  diskFilename: string;
  originalName: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video' | 'audio' | 'document';
  uploaderId: string;
  createdAt: number;
}

export interface PhoneRateState {
  failedAttempts: number;
  lockedUntil?: number;
}

export interface StoredSession {
  token: string;
  userId: string;
  groupId: string;
  deviceLabel: string;
  deviceType: 'mobile' | 'web' | 'desktop';
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
}

export interface AccountGroup {
  id: string;
  activeUserId: string;
  userIds: string[];
  updatedAt: number;
}

export interface DevicePairCode {
  code: string;
  userId: string;
  expiresAt: number;
}

export interface ChatTransferBundle {
  code: string;
  userId: string;
  expiresAt: number;
}

export interface AbuseReport {
  id: string;
  reporterId: string;
  targetUserId: string;
  reason: string;
  createdAt: number;
}

interface TrustedDeviceKeyRecord {
  publicJwk: Record<string, unknown>;
  label: string;
  addedAt: number;
}

interface InternalUserCredentials {
  twoStepHash?: string;
  twoStepSalt?: string;
  appLockHash?: string;
  appLockSalt?: string;
  personalKeyHash?: string;
  personalKeySalt?: string;
  trustedDeviceKeys?: Record<string, TrustedDeviceKeyRecord>;
}

export interface KeyResetRequest {
  id: string;
  userId: string;
  phone: string;
  userName: string;
  otpHash: string;
  otpSalt: string;
  otpCode: string;
  createdAt: number;
  expiresAt: number;
  attempts: number;
  used: boolean;
}

export interface LoginOtpRequest {
  id: string;
  phone: string;
  userName: string;
  isNewUser: boolean;
  otpHash: string;
  otpSalt: string;
  otpCode: string;
  createdAt: number;
  expiresAt: number;
  attempts: number;
  used: boolean;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  createdAt: number;
}

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

interface DatabaseState {
  users: Record<string, UserProfile>;
  userSecrets: Record<string, InternalUserCredentials>;
  phoneIndex: Record<string, string>;
  usernameIndex: Record<string, string>;
  contacts: Record<string, ContactEntry>;
  messages: ChatMessage[];
  groups: Record<string, GroupChat>;
  communities: Record<string, Community>;
  channels: Record<string, Channel>;
  broadcasts: Record<string, BroadcastList>;
  calls: CallRecord[];
  callLinks: Record<string, CallLink>;
  stories: StoryItem[];
  uploads: Record<string, StoredUpload>;
  sessions: Record<string, StoredSession>;
  accountGroups: Record<string, AccountGroup>;
  pairCodes: Record<string, DevicePairCode>;
  transferBundles: Record<string, ChatTransferBundle>;
  reports: AbuseReport[];
  phoneRates: Record<string, PhoneRateState>;
  keyResetRequests: Record<string, KeyResetRequest>;
  loginOtpRequests?: Record<string, LoginOtpRequest>;
  adminDefaultPinResetV1?: boolean;
  vapidKeys?: VapidKeyPair;
  pushSubscriptions: Record<string, PushSubscriptionRecord[]>;
  fcmTokens?: Record<string, Array<{ token: string; platform: string; updatedAt: number }>>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DAILY_BACKUP_DIR = path.join(DATA_DIR, 'daily_backups');
const DB_PATH = path.join(DATA_DIR, 'mishkat_db.json');

export const ACCESS_KEY_MAX_ATTEMPTS = 5;
export const ACCESS_KEY_LOCKOUT_MS = 60 * 1000;
export const ADMIN_CONTROL_PHONE = '+8801618071324';

const DEFAULT_ACCESS_KEY_SALT = '3ff035d0c6d7a7fb2693a1a91b5cbded';
const DEFAULT_ACCESS_KEY_HASH =
  'dca894fe3916bf4819c72713d9f5812a0d66e067e1b913b82e6c5e2cf37f992ec8e61dbea111bab984c5d524162161809199a69ab2593246c04c23a822756bfb';

function generateSafetyFingerprint(seed: string): string {
  const digest = crypto.createHash('sha256').update(seed).digest();
  const blocks: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const val = ((digest[i] << 8) | digest[i + 12]) % 100000;
    blocks.push(String(val).padStart(5, '0'));
  }
  return blocks.join(' ');
}

export function createDefaultPrivacy(): PrivacySettings {
  return {
    onlineStatus: { scope: 'everyone', selectedIds: [] },
    lastSeen: { scope: 'everyone', selectedIds: [] },
    profilePhoto: { scope: 'everyone', selectedIds: [] },
    about: { scope: 'everyone', selectedIds: [] },
    status: { scope: 'everyone', selectedIds: [] },
    readReceipts: true,
    silenceUnknownCallers: false,
    securityNotifications: true,
  };
}

export const DEFAULT_CALL_RINGTONE_URL =
  '/assets/aistudio/Funny___message_ringtone__Cute_message_notification_tone_M4A_128K__8247dd4c.m4a';
export const DEFAULT_CALL_RINGTONE_NAME = 'Default Call Ringtone';

export function createDefaultNotifications(): NotificationSettings {
  return {
    messageNotifications: true,
    groupNotifications: true,
    callNotifications: true,
    ringtone: 'classic',
    customRingtoneUrl: DEFAULT_CALL_RINGTONE_URL,
    customRingtoneName: DEFAULT_CALL_RINGTONE_NAME,
    vibration: true,
    preview: true,
  };
}

export function createDefaultMediaPrefs(): MediaStorageSettings {
  return {
    autoDownloadWifi: { photos: true, audio: true, videos: true, documents: true },
    autoDownloadCellular: { photos: true, audio: true, videos: false, documents: false },
    lowDataCalls: false,
  };
}

function defaultGroupPermissions(): GroupPermissions {
  return {
    editInfo: 'admins',
    sendMessages: 'all',
    addMembers: 'admins',
    approveNewMembers: false,
  };
}

class ChatStore {
  private state: DatabaseState;
  private writeQueue: Promise<void> = Promise.resolve();
  private stateVersion = 0;
  private lastPersistedVersion = 0;
  private onlineUserCounts: Map<string, number> = new Map();

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.mkdirSync(DAILY_BACKUP_DIR, { recursive: true });
    this.state = this.loadState();
    this.migrateLoadedUsers();
    this.purgeExpiredStoriesAndOtps();
  }

  private loadState(): DatabaseState {
    if (fs.existsSync(DB_PATH)) {
      try {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        return {
          users: parsed.users || {},
          userSecrets: parsed.userSecrets || {},
          phoneIndex: parsed.phoneIndex || {},
          usernameIndex: parsed.usernameIndex || {},
          contacts: parsed.contacts || {},
          messages: parsed.messages || [],
          groups: parsed.groups || {},
          communities: parsed.communities || {},
          channels: parsed.channels || {},
          broadcasts: parsed.broadcasts || {},
          calls: parsed.calls || [],
          callLinks: parsed.callLinks || {},
          stories: parsed.stories || [],
          uploads: parsed.uploads || {},
          sessions: parsed.sessions || {},
          accountGroups: parsed.accountGroups || {},
          pairCodes: parsed.pairCodes || {},
          transferBundles: parsed.transferBundles || {},
          reports: parsed.reports || [],
          phoneRates: parsed.phoneRates || {},
          keyResetRequests: parsed.keyResetRequests || {},
          loginOtpRequests: parsed.loginOtpRequests || {},
          adminDefaultPinResetV1: Boolean(parsed.adminDefaultPinResetV1),
          vapidKeys: parsed.vapidKeys,
          pushSubscriptions: parsed.pushSubscriptions || {},
          fcmTokens: parsed.fcmTokens || {},
        };
      } catch {
        // Fallback to clean state
      }
    }
    return {
      users: {},
      userSecrets: {},
      phoneIndex: {},
      usernameIndex: {},
      contacts: {},
      messages: [],
      groups: {},
      communities: {},
      channels: {},
      broadcasts: {},
      calls: [],
      callLinks: {},
      stories: [],
      uploads: {},
      sessions: {},
      accountGroups: {},
      pairCodes: {},
      transferBundles: {},
      reports: [],
      phoneRates: {},
      keyResetRequests: {},
      loginOtpRequests: {},
      adminDefaultPinResetV1: false,
      pushSubscriptions: {},
      fcmTokens: {},
    };
  }

  private migrateLoadedUsers(): void {
    let changed = false;
    for (const user of Object.values(this.state.users)) {
      // At server startup zero sockets are open; normalize runtime online flag
      // WITHOUT modifying the persisted real lastSeen exit timestamp.
      if (user.isOnline) {
        user.isOnline = false;
        changed = true;
      }
      const p = user.privacy as Partial<PrivacySettings> | undefined;
      if (!p || !p.about || typeof p.readReceipts !== 'boolean') {
        const def = createDefaultPrivacy();
        user.privacy = {
          onlineStatus: p?.onlineStatus || def.onlineStatus,
          lastSeen: p?.lastSeen || def.lastSeen,
          profilePhoto: p?.profilePhoto || def.profilePhoto,
          about: p?.about || def.about,
          status: p?.status || def.status,
          readReceipts: typeof p?.readReceipts === 'boolean' ? p.readReceipts : true,
          silenceUnknownCallers:
            typeof p?.silenceUnknownCallers === 'boolean' ? p.silenceUnknownCallers : false,
          securityNotifications:
            typeof p?.securityNotifications === 'boolean' ? p.securityNotifications : true,
        };
        changed = true;
      }
      if (!user.username) {
        const base = `user${user.phone.slice(-4)}`;
        user.username = this.allocateUniqueUsername(base, user.id);
        changed = true;
      } else if (!this.state.usernameIndex[user.username.toLowerCase()]) {
        this.state.usernameIndex[user.username.toLowerCase()] = user.id;
        changed = true;
      }
      if (!user.notificationPrefs) {
        user.notificationPrefs = createDefaultNotifications();
        changed = true;
      } else if (user.notificationPrefs.customRingtoneUrl === undefined) {
        user.notificationPrefs.customRingtoneUrl = DEFAULT_CALL_RINGTONE_URL;
        user.notificationPrefs.customRingtoneName = DEFAULT_CALL_RINGTONE_NAME;
        changed = true;
      }
      if (!user.mediaPrefs) {
        user.mediaPrefs = createDefaultMediaPrefs();
        changed = true;
      }
      if (!user.chatTheme) {
        user.chatTheme = 'emerald';
        changed = true;
      }
      if (typeof user.globalWallpaper !== 'string') {
        user.globalWallpaper = 'default';
        changed = true;
      }
      if (typeof user.twoStepEnabled !== 'boolean') user.twoStepEnabled = false;
      if (typeof user.appLockEnabled !== 'boolean') user.appLockEnabled = false;
      if (typeof user.fingerprintLockEnabled !== 'boolean') user.fingerprintLockEnabled = false;
      if (!Array.isArray(user.passkeys)) user.passkeys = [];
      if (!Array.isArray(user.blockedUserIds)) user.blockedUserIds = [];
      if (!Array.isArray(user.mutedStatusUserIds)) user.mutedStatusUserIds = [];
      if (!user.chatPrefs) user.chatPrefs = {};
      if (!Array.isArray(user.stickers)) user.stickers = [];
      if (!Array.isArray(user.links)) {
        user.links = [];
        changed = true;
      }
      if (!user.networkStats) {
        user.networkStats = {
          messagesSent: 0,
          messagesReceived: 0,
          mediaBytesSent: 0,
          mediaBytesReceived: 0,
          callSeconds: 0,
        };
      }
      if (!user.securityKeyFingerprint) {
        user.securityKeyFingerprint = generateSafetyFingerprint(`${user.id}:${user.phone}`);
        changed = true;
      }
      const hasPersonal = Boolean(this.state.userSecrets[user.id]?.personalKeyHash);
      if (user.hasPersonalKey !== hasPersonal) {
        user.hasPersonalKey = hasPersonal;
        changed = true;
      }
    }
    // One-time initial Admin PIN recovery seed (uses scrypt hash+salt, never overwrites future user changes)
    if (!this.state.adminDefaultPinResetV1) {
      const adminId = this.state.phoneIndex[ADMIN_CONTROL_PHONE];
      if (adminId && this.state.users[adminId]) {
        this.state.userSecrets[adminId] = {
          ...(this.state.userSecrets[adminId] || {}),
          personalKeyHash: DEFAULT_ACCESS_KEY_HASH,
          personalKeySalt: DEFAULT_ACCESS_KEY_SALT,
        };
        this.state.users[adminId].hasPersonalKey = true;
        delete this.state.phoneRates[ADMIN_CONTROL_PHONE];
      }
      this.state.adminDefaultPinResetV1 = true;
      changed = true;
    }
    for (const sess of Object.values(this.state.sessions)) {
      if (!sess.groupId || !this.state.accountGroups[sess.groupId]) {
        const groupId = sess.groupId || crypto.randomUUID();
        sess.groupId = groupId;
        this.state.accountGroups[groupId] = {
          id: groupId,
          activeUserId: sess.userId,
          userIds: [sess.userId],
          updatedAt: Date.now(),
        };
        changed = true;
      } else if (!this.state.accountGroups[sess.groupId].userIds.includes(sess.userId)) {
        this.state.accountGroups[sess.groupId].userIds.push(sess.userId);
        changed = true;
      }
    }
    if (!this.state.pushSubscriptions) {
      this.state.pushSubscriptions = {};
      changed = true;
    }
    if (!this.state.fcmTokens) {
      this.state.fcmTokens = {};
      changed = true;
    }
    if (changed) {
      this.persistNow();
    }
  }

  private allocateUniqueUsername(candidate: string, ownerId: string): string {
    const clean = candidate.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'wireuser';
    let attempt = clean;
    let suffix = 1;
    while (
      this.state.usernameIndex[attempt] &&
      this.state.usernameIndex[attempt] !== ownerId
    ) {
      attempt = `${clean}${suffix}`;
      suffix += 1;
    }
    this.state.usernameIndex[attempt] = ownerId;
    return attempt;
  }

  private persistNow(): void {
    const targetVersion = ++this.stateVersion;
    try {
      const snapshot = JSON.stringify(this.state);
      const tmpPath = `${DB_PATH}.${process.pid}.sync.tmp`;
      fs.writeFileSync(tmpPath, snapshot, 'utf8');
      fs.renameSync(tmpPath, DB_PATH);
      this.lastPersistedVersion = Math.max(this.lastPersistedVersion, targetVersion);
    } catch {
      // Fallback to queued write if sync rename hits contention
      this.schedulePersist();
    }
  }

  private schedulePersist(): void {
    const targetVersion = ++this.stateVersion;
    const snapshot = JSON.stringify(this.state);
    this.writeQueue = this.writeQueue
      .then(async () => {
        if (this.lastPersistedVersion >= targetVersion) return;
        const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
        await fs.promises.writeFile(tmpPath, snapshot, 'utf8');
        if (this.lastPersistedVersion >= targetVersion) {
          await fs.promises.unlink(tmpPath).catch(() => {});
          return;
        }
        await fs.promises.rename(tmpPath, DB_PATH);
        this.lastPersistedVersion = targetVersion;
      })
      .catch(() => {
        // Ignore transient write errors on shutdown
      });
  }

  public purgeExpiredStoriesAndOtps(): boolean {
    const now = Date.now();
    let changed = false;

    const activeStories = this.state.stories.filter((s) => s.expiresAt > now);
    if (activeStories.length !== this.state.stories.length) {
      this.state.stories = activeStories;
      changed = true;
    }

    const activeMsgs = this.state.messages.filter((m) => !m.expiresAt || m.expiresAt > now);
    if (activeMsgs.length !== this.state.messages.length) {
      this.state.messages = activeMsgs;
      changed = true;
    }

    for (const token of Object.keys(this.state.sessions)) {
      if (this.state.sessions[token].expiresAt <= now) {
        delete this.state.sessions[token];
        changed = true;
      }
    }

    for (const code of Object.keys(this.state.pairCodes)) {
      if (this.state.pairCodes[code].expiresAt <= now) {
        delete this.state.pairCodes[code];
        changed = true;
      }
    }

    for (const code of Object.keys(this.state.transferBundles)) {
      if (this.state.transferBundles[code].expiresAt <= now) {
        delete this.state.transferBundles[code];
        changed = true;
      }
    }

    if (this.state.keyResetRequests) {
      for (const uid of Object.keys(this.state.keyResetRequests)) {
        const req = this.state.keyResetRequests[uid];
        if (req.expiresAt + 60 * 60 * 1000 <= now) {
          delete this.state.keyResetRequests[uid];
          changed = true;
        }
      }
    } else {
      this.state.keyResetRequests = {};
    }

    if (changed) {
      this.schedulePersist();
    }
    return changed;
  }

  // --- Access Key Verification & Brute-Force Protection ---
  private matchesConfiguredAccessKey(candidate: string): boolean {
    const derived = crypto.scryptSync(candidate, DEFAULT_ACCESS_KEY_SALT, 64);
    const stored = Buffer.from(DEFAULT_ACCESS_KEY_HASH, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }

  public hasPersonalKey(userId: string): boolean {
    const sec = this.state.userSecrets[userId];
    return Boolean(sec?.personalKeyHash && sec?.personalKeySalt);
  }

  public verifyUserPersonalKey(userId: string, candidate: string): boolean {
    const sec = this.state.userSecrets[userId];
    if (!sec?.personalKeyHash || !sec.personalKeySalt) return false;
    const derived = crypto.scryptSync(candidate, sec.personalKeySalt, 64);
    const stored = Buffer.from(sec.personalKeyHash, 'hex');
    return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
  }

  public setPersonalKey(userId: string, newKey: string): UserProfile | null {
    const user = this.state.users[userId];
    if (!user) return null;
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(newKey, salt, 64).toString('hex');
    this.state.userSecrets[userId] = {
      ...this.state.userSecrets[userId],
      personalKeyHash: hash,
      personalKeySalt: salt,
    };
    user.hasPersonalKey = true;
    this.persistNow();
    return user;
  }

  public verifyLoginCredential(
    phone: string,
    candidateKey: string,
  ): {
    ok: boolean;
    error?: string;
    statusCode?: number;
    bindPersonalKey?: boolean;
    lockedUntil?: number;
  } {
    const now = Date.now();
    const normalizedCandidate = String(candidateKey || '').trim();
    const rate = this.state.phoneRates[phone];
    if (rate?.lockedUntil && rate.lockedUntil > now) {
      const waitSecs = Math.max(1, Math.ceil((rate.lockedUntil - now) / 1000));
      return {
        ok: false,
        statusCode: 429,
        lockedUntil: rate.lockedUntil,
        error: `পরপর ৫ বার ভুল PIN দেওয়া হয়েছে। ${waitSecs} সেকেন্ড পর আবার চেষ্টা করুন অথবা "Forgot PIN?" ব্যবহার করুন।`,
      };
    }

    const existingUser = this.getUserByPhone(phone);
    const requiresPersonal = Boolean(existingUser && this.hasPersonalKey(existingUser.id));

    if (!requiresPersonal) {
      if (!/^\d{6}$/.test(normalizedCandidate)) {
        return {
          ok: false,
          statusCode: 400,
          error: 'নতুন অ্যাকাউন্টের জন্য অবশ্যই ৬ সংখ্যার PIN দিন (0-9)।',
        };
      }
      if (this.state.phoneRates[phone]) {
        delete this.state.phoneRates[phone];
        this.schedulePersist();
      }
      return { ok: true, bindPersonalKey: true };
    }

    const matched = this.verifyUserPersonalKey(existingUser!.id, normalizedCandidate);
    if (!matched) {
      const nextAttempts = (rate?.failedAttempts || 0) + 1;
      const remaining = ACCESS_KEY_MAX_ATTEMPTS - nextAttempts;
      if (remaining <= 0) {
        const lockedUntil = now + ACCESS_KEY_LOCKOUT_MS;
        this.state.phoneRates[phone] = {
          failedAttempts: 0,
          lockedUntil,
        };
        this.schedulePersist();
        return {
          ok: false,
          statusCode: 429,
          lockedUntil,
          error: 'পরপর ৫ বার ভুল PIN দেওয়া হয়েছে। ১ মিনিট পর আবার চেষ্টা করুন অথবা "Forgot PIN?" ব্যবহার করুন।',
        };
      }
      this.state.phoneRates[phone] = { failedAttempts: nextAttempts };
      this.schedulePersist();
      return {
        ok: false,
        statusCode: 401,
        error: `ভুল PIN! আর ${remaining} বার চেষ্টা করতে পারবেন।`,
      };
    }

    if (this.state.phoneRates[phone]) {
      delete this.state.phoneRates[phone];
      this.schedulePersist();
    }
    return { ok: true, bindPersonalKey: false };
  }

  public requestKeyResetOtp(phone: string): {
    ok: boolean;
    error?: string;
    statusCode?: number;
    request?: KeyResetRequest;
    adminUser?: UserProfile | null;
  } {
    const user = this.getUserByPhone(phone);
    if (!user) {
      return {
        ok: false,
        statusCode: 404,
        error: 'এই নম্বরে কোনো একাউন্ট পাওয়া যায়নি।',
      };
    }

    const now = Date.now();
    if (!this.state.keyResetRequests) {
      this.state.keyResetRequests = {};
    }
    const existing = this.state.keyResetRequests[user.id];
    const adminUser = this.getUserByPhone(ADMIN_CONTROL_PHONE);
    if (existing && !existing.used && existing.expiresAt > now && now - existing.createdAt < 30 * 1000) {
      return { ok: true, request: existing, adminUser };
    }

    const otpCode = String(crypto.randomInt(100000, 999999));
    const otpSalt = crypto.randomBytes(16).toString('hex');
    const otpHash = crypto.scryptSync(otpCode, otpSalt, 64).toString('hex');
    const request: KeyResetRequest = {
      id: crypto.randomUUID(),
      userId: user.id,
      phone: user.phone,
      userName: user.name,
      otpHash,
      otpSalt,
      otpCode,
      createdAt: now,
      expiresAt: now + 15 * 60 * 1000,
      attempts: 0,
      used: false,
    };
    this.state.keyResetRequests[user.id] = request;
    this.persistNow();
    return { ok: true, request, adminUser };
  }

  public verifyKeyResetOtpAndSetKey(
    phone: string,
    otp: string,
    newKey: string,
  ): { ok: boolean; error?: string; statusCode?: number; user?: UserProfile } {
    const user = this.getUserByPhone(phone);
    if (!user) {
      return { ok: false, statusCode: 404, error: 'Account not found.' };
    }
    const entry = this.state.keyResetRequests?.[user.id];
    const now = Date.now();
    if (!entry || entry.used || entry.expiresAt <= now) {
      return {
        ok: false,
        statusCode: 400,
        error: 'OTP মেয়াদ শেষ বা পাওয়া যায়নি। নতুন OTP রিকোয়েস্ট দিন।',
      };
    }
    if (entry.attempts >= 5) {
      entry.used = true;
      this.persistNow();
      return {
        ok: false,
        statusCode: 429,
        error: 'অনেকবার ভুল OTP দেওয়া হয়েছে। আবার নতুন OTP চান।',
      };
    }
    const candidate = crypto.scryptSync(otp, entry.otpSalt, 64);
    const stored = Buffer.from(entry.otpHash, 'hex');
    const valid = candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
    if (!valid) {
      entry.attempts += 1;
      if (entry.attempts >= 5) entry.used = true;
      this.persistNow();
      return {
        ok: false,
        statusCode: 401,
        error: 'ভুল OTP কোড। অ্যাডমিন (01618071324) থেকে সঠিক ৬ সংখ্যার কোড নিন।',
      };
    }

    entry.used = true;
    if (this.state.phoneRates[phone]) {
      delete this.state.phoneRates[phone];
    }
    const updatedUser = this.setPersonalKey(user.id, newKey) || user;
    return { ok: true, user: updatedUser };
  }

  public getAdminKeyResetOverview(): {
    requests: Array<{
      id: string;
      userId: string;
      phone: string;
      userName: string;
      otpCode: string;
      createdAt: number;
      expiresAt: number;
      used: boolean;
    }>;
    lockedPhones: Array<{ phone: string; lockedUntil: number }>;
  } {
    const now = Date.now();
    const requests = Object.values(this.state.keyResetRequests || {})
      .filter((r) => r.expiresAt + 60 * 60 * 1000 > now)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({
        id: r.id,
        userId: r.userId,
        phone: r.phone,
        userName: r.userName,
        otpCode: r.otpCode,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        used: r.used,
      }));
    const lockedPhones = Object.entries(this.state.phoneRates || {})
      .filter(([, st]) => Boolean(st.lockedUntil && st.lockedUntil > now))
      .map(([phone, st]) => ({ phone, lockedUntil: st.lockedUntil! }));
    return { requests, lockedPhones };
  }

  public adminUnlockPhone(phone: string): boolean {
    if (!this.state.phoneRates[phone]) return false;
    delete this.state.phoneRates[phone];
    this.persistNow();
    return true;
  }

  public adminDismissKeyReset(userId: string): boolean {
    if (!this.state.keyResetRequests?.[userId]) return false;
    delete this.state.keyResetRequests[userId];
    this.persistNow();
    return true;
  }

  public requestLoginOtp(phone: string): {
    ok: boolean;
    error?: string;
    statusCode?: number;
    request?: LoginOtpRequest;
    adminUser?: UserProfile | null;
    cooldownRemaining?: number;
  } {
    if (phone === ADMIN_CONTROL_PHONE) {
      return {
        ok: false,
        statusCode: 400,
        error: 'অ্যাডমিন নম্বরে OTP লাগবে না। আপনার পাসওয়ার্ড/PIN দিয়ে লগইন করুন।',
      };
    }

    const now = Date.now();
    if (!this.state.loginOtpRequests) {
      this.state.loginOtpRequests = {};
    }

    const existingUser = this.getUserByPhone(phone);
    const adminUser = this.getUserByPhone(ADMIN_CONTROL_PHONE);
    const existing = this.state.loginOtpRequests[phone];
    if (existing && !existing.used && existing.expiresAt > now && now - existing.createdAt < 25 * 1000) {
      return {
        ok: true,
        request: existing,
        adminUser,
        cooldownRemaining: Math.ceil((25 * 1000 - (now - existing.createdAt)) / 1000),
      };
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpSalt = crypto.randomBytes(16).toString('hex');
    const otpHash = crypto.scryptSync(otpCode, otpSalt, 64).toString('hex');
    const request: LoginOtpRequest = {
      id: crypto.randomUUID(),
      phone,
      userName: existingUser?.name || `New User (${phone.slice(-4)})`,
      isNewUser: !existingUser,
      otpHash,
      otpSalt,
      otpCode,
      createdAt: now,
      expiresAt: now + 15 * 60 * 1000,
      attempts: 0,
      used: false,
    };
    this.state.loginOtpRequests[phone] = request;
    this.persistNow();
    return { ok: true, request, adminUser };
  }

  public verifyLoginOtp(
    phone: string,
    otp: string,
  ): { ok: boolean; error?: string; statusCode?: number } {
    if (phone === ADMIN_CONTROL_PHONE) {
      return {
        ok: false,
        statusCode: 400,
        error: 'অ্যাডমিন নম্বরের জন্য পাসওয়ার্ড/PIN ব্যবহার করুন।',
      };
    }
    const entry = this.state.loginOtpRequests?.[phone];
    const now = Date.now();
    if (!entry || entry.used || entry.expiresAt <= now) {
      return {
        ok: false,
        statusCode: 400,
        error: 'OTP পাওয়া যায়নি বা মেয়াদ শেষ হয়েছে। নতুন করে OTP রিকোয়েস্ট দিন।',
      };
    }
    if (entry.attempts >= 5) {
      entry.used = true;
      this.persistNow();
      return {
        ok: false,
        statusCode: 429,
        error: 'অনেকবার ভুল OTP দেওয়া হয়েছে। আবার নতুন OTP চান।',
      };
    }
    const candidate = crypto.scryptSync(otp, entry.otpSalt, 64);
    const stored = Buffer.from(entry.otpHash, 'hex');
    const valid = candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
    if (!valid) {
      entry.attempts += 1;
      if (entry.attempts >= 5) entry.used = true;
      this.persistNow();
      return {
        ok: false,
        statusCode: 401,
        error: 'ভুল OTP কোড। অ্যাডমিন (01618071324) থেকে সঠিক ৬ সংখ্যার OTP নিন।',
      };
    }
    entry.used = true;
    this.persistNow();
    return { ok: true };
  }

  public getAdminLoginOtps(): Array<{
    id: string;
    phone: string;
    userName: string;
    isNewUser: boolean;
    otpCode: string;
    createdAt: number;
    expiresAt: number;
    used: boolean;
  }> {
    const now = Date.now();
    return Object.values(this.state.loginOtpRequests || {})
      .filter((r) => r.expiresAt + 60 * 60 * 1000 > now)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({
        id: r.id,
        phone: r.phone,
        userName: r.userName,
        isNewUser: r.isNewUser,
        otpCode: r.otpCode,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        used: r.used,
      }));
  }

  public adminDismissLoginOtp(phone: string): boolean {
    if (!this.state.loginOtpRequests?.[phone]) return false;
    delete this.state.loginOtpRequests[phone];
    this.persistNow();
    return true;
  }

  public verifyAccessKey(
    phone: string,
    accessKey: string,
  ): { ok: boolean; error?: string; statusCode?: number; lockedUntil?: number } {
    return this.verifyLoginCredential(phone, accessKey);
  }

  public computeDeviceEnrollmentProof(phone: string, keyThumbprint: string): string {
    const baseSecret =
      process.env.SESSION_SIGNING_SECRET?.trim() || `${DEFAULT_ACCESS_KEY_HASH}:mishkat-device-enrollment-v1`;
    const key = crypto.createHash('sha256').update(baseSecret).digest();
    return crypto
      .createHmac('sha256', key)
      .update(`${phone}:${keyThumbprint}`)
      .digest('hex');
  }

  public verifyDeviceEnrollmentProof(phone: string, keyThumbprint: string, proof: string): boolean {
    if (!phone || !keyThumbprint || !proof) return false;
    const expected = this.computeDeviceEnrollmentProof(phone, keyThumbprint);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(proof, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  private getCredentialSigningKey(): Buffer {
    const baseSecret =
      process.env.SESSION_SIGNING_SECRET?.trim() || `${DEFAULT_ACCESS_KEY_HASH}:mishkat-device-enrollment-v1`;
    return crypto.createHash('sha256').update(`${baseSecret}:pin-cred-v1`).digest();
  }

  public exportPersonalKeyCredentialToken(userId: string): string | null {
    const user = this.state.users[userId];
    const sec = this.state.userSecrets[userId];
    if (!user || !sec?.personalKeyHash || !sec?.personalKeySalt) return null;
    const payload = Buffer.from(
      JSON.stringify({ p: user.phone, h: sec.personalKeyHash, s: sec.personalKeySalt }),
      'utf8',
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getCredentialSigningKey())
      .update(payload)
      .digest('hex');
    return `${payload}.${sig}`;
  }

  public restorePersonalKeyFromCredentialToken(userId: string, credToken: string): boolean {
    const user = this.state.users[userId];
    if (!user || !credToken || typeof credToken !== 'string') return false;
    // Never overwrite a live PIN hash already present on the server
    if (this.hasPersonalKey(userId)) return false;
    const dotIdx = credToken.indexOf('.');
    if (dotIdx <= 0) return false;
    const payloadB64 = credToken.slice(0, dotIdx);
    const sigHex = credToken.slice(dotIdx + 1);
    const expectedSig = crypto
      .createHmac('sha256', this.getCredentialSigningKey())
      .update(payloadB64)
      .digest('hex');
    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(sigHex, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        p?: string;
        h?: string;
        s?: string;
      };
      if (
        parsed.p !== user.phone ||
        typeof parsed.h !== 'string' ||
        parsed.h.length < 64 ||
        typeof parsed.s !== 'string' ||
        parsed.s.length < 16
      ) {
        return false;
      }
      this.state.userSecrets[userId] = {
        ...this.state.userSecrets[userId],
        personalKeyHash: parsed.h,
        personalKeySalt: parsed.s,
      };
      user.hasPersonalKey = true;
      this.persistNow();
      return true;
    } catch {
      return false;
    }
  }

  public registerTrustedDeviceKey(
    userId: string,
    keyThumbprint: string,
    publicJwk: Record<string, unknown>,
    label: string,
  ): void {
    if (!keyThumbprint || !publicJwk) return;
    if (!this.state.userSecrets[userId]) {
      this.state.userSecrets[userId] = {};
    }
    if (!this.state.userSecrets[userId].trustedDeviceKeys) {
      this.state.userSecrets[userId].trustedDeviceKeys = {};
    }
    this.state.userSecrets[userId].trustedDeviceKeys![keyThumbprint] = {
      publicJwk,
      label: label || 'Primary Browser',
      addedAt: Date.now(),
    };
    this.persistNow();
  }

  public getTrustedDeviceKey(userId: string, keyThumbprint: string): TrustedDeviceKeyRecord | null {
    return this.state.userSecrets[userId]?.trustedDeviceKeys?.[keyThumbprint] || null;
  }

  private isMediaUrlMissing(url: string | null | undefined): boolean {
    if (!url || typeof url !== 'string') return true;
    if (url.startsWith('data:image/')) return false;
    const match = url.match(/^\/api\/media\/([^/]+)\//);
    if (!match) return false;
    const upload = this.state.uploads[match[1]];
    if (!upload) return true;
    const diskPath = path.resolve(UPLOAD_DIR, upload.diskFilename);
    return !fs.existsSync(diskPath);
  }

  private getDailyArchivePath(phone: string): string {
    const digits = phone.replace(/\D/g, '') || 'unknown';
    return path.join(DAILY_BACKUP_DIR, `${digits}.json`);
  }

  private loadPhoneDailyArchive(phone: string): {
    phone: string;
    latestDateKey: string;
    updatedAt: number;
    latestBundle: ReturnType<ChatStore['buildBackupBundle']>;
    dailyCheckpoints: Array<{
      dateKey: string;
      savedAt: number;
      bundle: ReturnType<ChatStore['buildBackupBundle']>;
    }>;
  } | null {
    try {
      const archivePath = this.getDailyArchivePath(phone);
      if (!fs.existsSync(archivePath)) return null;
      const raw = fs.readFileSync(archivePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.latestBundle) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  // --- Users, Accounts & Sessions ---
  public findOrCreateUser(
    phone: string,
    name?: string,
    opts?: {
      preferredId?: string;
      username?: string;
      about?: string;
      links?: string[];
      avatarUrl?: string | null;
      privacy?: PrivacySettings;
      notificationPrefs?: NotificationSettings;
      mediaPrefs?: MediaStorageSettings;
      chatTheme?: UserProfile['chatTheme'];
      globalWallpaper?: string;
      chatPrefs?: Record<string, ChatUserPref>;
      stickers?: CustomSticker[];
    },
  ): { user: UserProfile; isNew: boolean } {
    const existingId = this.state.phoneIndex[phone];
    if (existingId && this.state.users[existingId]) {
      const user = this.state.users[existingId];
      let updated = false;
      if (name && name.trim().length > 0 && (user.name === phone || user.name.startsWith('User '))) {
        user.name = name.trim().slice(0, 60);
        updated = true;
      }
      if (
        opts?.avatarUrl &&
        !this.isMediaUrlMissing(opts.avatarUrl) &&
        (!user.avatarUrl || this.isMediaUrlMissing(user.avatarUrl))
      ) {
        user.avatarUrl = opts.avatarUrl;
        updated = true;
      }
      if (!Array.isArray(user.links)) {
        user.links = Array.isArray(opts?.links) ? opts.links : [];
        updated = true;
      }
      if (updated) {
        this.schedulePersist();
      }
      return { user, isNew: false };
    }

    const archive = this.loadPhoneDailyArchive(phone);
    const archivedUser = archive?.latestBundle?.user || null;

    const id =
      opts?.preferredId && !this.state.users[opts.preferredId]
        ? opts.preferredId
        : archivedUser?.id && !this.state.users[archivedUser.id]
          ? archivedUser.id
          : crypto.randomUUID();
    const cleanName = name && name.trim().length > 0 ? name.trim().slice(0, 60) : '';
    const resolvedName = cleanName || archivedUser?.name || `User ${phone.slice(-4)}`;
    const username = this.allocateUniqueUsername(
      opts?.username || archivedUser?.username || cleanName || `user${phone.slice(-4)}`,
      id,
    );
    const archivedAvatar =
      archivedUser?.avatarUrl && !this.isMediaUrlMissing(archivedUser.avatarUrl)
        ? archivedUser.avatarUrl
        : null;
    const optedAvatar =
      opts?.avatarUrl && !this.isMediaUrlMissing(opts.avatarUrl) ? opts.avatarUrl : null;

    const rawPrivacy = archivedUser?.privacy || opts?.privacy || createDefaultPrivacy();
    const clonedPrivacy: PrivacySettings = {
      onlineStatus: {
        scope: rawPrivacy.onlineStatus?.scope || 'everyone',
        selectedIds: [...(rawPrivacy.onlineStatus?.selectedIds || [])],
      },
      lastSeen: {
        scope: rawPrivacy.lastSeen?.scope || 'everyone',
        selectedIds: [...(rawPrivacy.lastSeen?.selectedIds || [])],
      },
      profilePhoto: {
        scope: rawPrivacy.profilePhoto?.scope || 'everyone',
        selectedIds: [...(rawPrivacy.profilePhoto?.selectedIds || [])],
      },
      about: {
        scope: rawPrivacy.about?.scope || 'everyone',
        selectedIds: [...(rawPrivacy.about?.selectedIds || [])],
      },
      status: {
        scope: rawPrivacy.status?.scope || 'everyone',
        selectedIds: [...(rawPrivacy.status?.selectedIds || [])],
      },
      readReceipts: typeof rawPrivacy.readReceipts === 'boolean' ? rawPrivacy.readReceipts : true,
      silenceUnknownCallers: Boolean(rawPrivacy.silenceUnknownCallers),
      securityNotifications:
        typeof rawPrivacy.securityNotifications === 'boolean'
          ? rawPrivacy.securityNotifications
          : true,
    };

    const user: UserProfile = {
      id,
      phone,
      name: resolvedName,
      username,
      about: archivedUser?.about || opts?.about || 'Hey there! I am using Mishkat Wire Chat.',
      links: Array.isArray(archivedUser?.links)
        ? archivedUser.links
        : Array.isArray(opts?.links)
          ? opts.links
          : [],
      avatarUrl: optedAvatar ?? archivedAvatar ?? null,
      lastSeen: typeof archivedUser?.lastSeen === 'number' ? archivedUser.lastSeen : Date.now(),
      isOnline: false,
      privacy: clonedPrivacy,
      notificationPrefs:
        archivedUser?.notificationPrefs || opts?.notificationPrefs || createDefaultNotifications(),
      mediaPrefs: archivedUser?.mediaPrefs || opts?.mediaPrefs || createDefaultMediaPrefs(),
      chatTheme: archivedUser?.chatTheme || opts?.chatTheme || 'emerald',
      globalWallpaper: archivedUser?.globalWallpaper || opts?.globalWallpaper || 'default',
      twoStepEnabled: false,
      appLockEnabled: false,
      fingerprintLockEnabled: false,
      passkeys: [],
      blockedUserIds: Array.isArray(archivedUser?.blockedUserIds)
        ? [...archivedUser.blockedUserIds]
        : [],
      mutedStatusUserIds: Array.isArray(archivedUser?.mutedStatusUserIds)
        ? [...archivedUser.mutedStatusUserIds]
        : [],
      chatPrefs: archivedUser?.chatPrefs || opts?.chatPrefs || {},
      stickers: archivedUser?.stickers || opts?.stickers || [],
      networkStats: {
        messagesSent: 0,
        messagesReceived: 0,
        mediaBytesSent: 0,
        mediaBytesReceived: 0,
        callSeconds: 0,
      },
      securityKeyFingerprint: generateSafetyFingerprint(`${id}:${phone}`),
      hasPersonalKey: Boolean(this.state.userSecrets[id]?.personalKeyHash),
      createdAt: Date.now(),
    };
    this.state.users[id] = user;
    this.state.phoneIndex[phone] = id;
    this.persistNow();
    if (archive?.latestBundle) {
      this.restoreBackupBundle(id, archive.latestBundle, { restoreDeletedForMe: false });
    }
    return { user, isNew: !archivedUser };
  }

  public ensureSessionAccountGroup(token: string): string | undefined {
    const session = this.getSessionByToken(token);
    if (!session) return undefined;
    if (!session.groupId) {
      session.groupId = crypto.randomUUID();
    }
    const existingGroup = this.state.accountGroups[session.groupId];
    if (!existingGroup) {
      this.state.accountGroups[session.groupId] = {
        id: session.groupId,
        activeUserId: session.userId,
        userIds: [session.userId],
        updatedAt: Date.now(),
      };
      this.persistNow();
    } else if (!existingGroup.userIds.includes(session.userId)) {
      existingGroup.userIds.push(session.userId);
      existingGroup.updatedAt = Date.now();
      this.persistNow();
    }
    return session.groupId;
  }

  public createSession(
    userId: string,
    opts?: { groupId?: string; deviceLabel?: string; deviceType?: 'mobile' | 'web' | 'desktop' },
  ): StoredSession {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const groupId = opts?.groupId && this.state.accountGroups[opts.groupId]
      ? opts.groupId
      : crypto.randomUUID();

    if (!this.state.accountGroups[groupId]) {
      this.state.accountGroups[groupId] = {
        id: groupId,
        activeUserId: userId,
        userIds: [userId],
        updatedAt: now,
      };
    } else {
      const grp = this.state.accountGroups[groupId];
      if (!grp.userIds.includes(userId)) {
        grp.userIds.push(userId);
      }
      grp.activeUserId = userId;
      grp.updatedAt = now;
    }

    const session: StoredSession = {
      token,
      userId,
      groupId,
      deviceLabel: opts?.deviceLabel || 'Primary Browser',
      deviceType: opts?.deviceType || 'mobile',
      createdAt: now,
      lastActiveAt: now,
      expiresAt: now + 10 * 365 * 24 * 60 * 60 * 1000, // 10 years until explicit logout
    };
    this.state.sessions[token] = session;
    this.persistNow();
    return session;
  }

  public getSessionByToken(token: string): StoredSession | null {
    const session = this.state.sessions[token];
    if (!session) return null;
    const now = Date.now();
    if (session.expiresAt <= now) {
      delete this.state.sessions[token];
      this.persistNow();
      return null;
    }
    session.lastActiveAt = now;
    session.expiresAt = now + 10 * 365 * 24 * 60 * 60 * 1000;
    return session;
  }

  public getUserBySessionToken(token: string): UserProfile | null {
    const session = this.getSessionByToken(token);
    if (!session) return null;
    return this.state.users[session.userId] || null;
  }

  public switchSessionAccount(token: string, targetUserId: string): UserProfile | null {
    const session = this.getSessionByToken(token);
    if (!session) return null;
    this.ensureSessionAccountGroup(token);
    const grp = this.state.accountGroups[session.groupId];
    if (!grp || !grp.userIds.includes(targetUserId)) return null;
    const targetUser = this.state.users[targetUserId];
    if (!targetUser) return null;
    session.userId = targetUserId;
    session.expiresAt = Date.now() + 10 * 365 * 24 * 60 * 60 * 1000;
    grp.activeUserId = targetUserId;
    grp.updatedAt = Date.now();
    this.persistNow();
    return targetUser;
  }

  public getAccountsForSession(token: string): AccountSummary[] {
    const session = this.getSessionByToken(token);
    if (!session) return [];
    this.ensureSessionAccountGroup(token);
    const grp = this.state.accountGroups[session.groupId];
    const ids = grp ? grp.userIds : [session.userId];
    const list: AccountSummary[] = [];
    for (const uid of ids) {
      const u = this.state.users[uid];
      if (!u) continue;
      list.push({
        id: u.id,
        name: u.name,
        phone: u.phone,
        username: u.username,
        avatarUrl: u.avatarUrl,
        isCurrent: u.id === session.userId,
      });
    }
    return list;
  }

  public deleteSession(token: string): void {
    if (this.state.sessions[token]) {
      delete this.state.sessions[token];
      this.persistNow();
    }
  }

  public getLinkedDevices(userId: string, currentToken?: string): LinkedDevice[] {
    const now = Date.now();
    return Object.values(this.state.sessions)
      .filter((s) => s.userId === userId && s.expiresAt > now)
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
      .map((s) => ({
        id: s.token.slice(0, 12),
        deviceLabel: s.deviceLabel,
        deviceType: s.deviceType,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        isCurrent: s.token === currentToken,
      }));
  }

  public revokeDeviceById(userId: string, deviceIdPrefix: string): boolean {
    for (const [tok, sess] of Object.entries(this.state.sessions)) {
      if (sess.userId === userId && tok.startsWith(deviceIdPrefix)) {
        delete this.state.sessions[tok];
        this.schedulePersist();
        return true;
      }
    }
    return false;
  }

  public createDevicePairCode(userId: string): DevicePairCode {
    const code = String(crypto.randomInt(10000000, 99999999));
    const entry: DevicePairCode = {
      code,
      userId,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
    this.state.pairCodes[code] = entry;
    this.schedulePersist();
    return entry;
  }

  public claimDevicePairCode(
    code: string,
    deviceLabel: string,
    deviceType: 'mobile' | 'web' | 'desktop',
  ): { user: UserProfile; session: StoredSession } | null {
    const clean = code.replace(/\D/g, '');
    const entry = this.state.pairCodes[clean];
    if (!entry || entry.expiresAt <= Date.now()) return null;
    delete this.state.pairCodes[clean];
    const user = this.state.users[entry.userId];
    if (!user) return null;
    const session = this.createSession(user.id, { deviceLabel, deviceType });
    return { user, session };
  }

  // --- Two-Step Verification, App Lock & Passkeys ---
  public setTwoStepPin(userId: string, pin: string | null): UserProfile | null {
    const user = this.state.users[userId];
    if (!user) return null;
    if (!pin) {
      user.twoStepEnabled = false;
      if (this.state.userSecrets[userId]) {
        delete this.state.userSecrets[userId].twoStepHash;
        delete this.state.userSecrets[userId].twoStepSalt;
      }
    } else {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(pin, salt, 64).toString('hex');
      this.state.userSecrets[userId] = {
        ...this.state.userSecrets[userId],
        twoStepHash: hash,
        twoStepSalt: salt,
      };
      user.twoStepEnabled = true;
    }
    this.persistNow();
    return user;
  }

  public verifyTwoStepPin(userId: string, pin: string): boolean {
    const sec = this.state.userSecrets[userId];
    if (!sec?.twoStepHash || !sec.twoStepSalt) return false;
    const candidate = crypto.scryptSync(pin, sec.twoStepSalt, 64);
    const stored = Buffer.from(sec.twoStepHash, 'hex');
    return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
  }

  public setAppLockPin(
    userId: string,
    pin: string | null,
    fingerprintEnabled?: boolean,
  ): UserProfile | null {
    const user = this.state.users[userId];
    if (!user) return null;
    if (pin === null) {
      user.appLockEnabled = false;
      user.fingerprintLockEnabled = false;
      if (this.state.userSecrets[userId]) {
        delete this.state.userSecrets[userId].appLockHash;
        delete this.state.userSecrets[userId].appLockSalt;
      }
    } else {
      if (pin.length > 0) {
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = crypto.scryptSync(pin, salt, 64).toString('hex');
        this.state.userSecrets[userId] = {
          ...this.state.userSecrets[userId],
          appLockHash: hash,
          appLockSalt: salt,
        };
        user.appLockEnabled = true;
      }
      if (typeof fingerprintEnabled === 'boolean') {
        user.fingerprintLockEnabled = fingerprintEnabled;
      }
    }
    this.persistNow();
    return user;
  }

  public verifyAppLockPin(userId: string, pin: string): boolean {
    const sec = this.state.userSecrets[userId];
    if (!sec?.appLockHash || !sec.appLockSalt) return true;
    const candidate = crypto.scryptSync(pin, sec.appLockSalt, 64);
    const stored = Buffer.from(sec.appLockHash, 'hex');
    return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
  }

  public addPasskey(userId: string, label: string, id?: string): UserProfile | null {
    const user = this.state.users[userId];
    if (!user) return null;
    user.passkeys.push({
      id: id || crypto.randomUUID(),
      label: label.trim().slice(0, 60) || 'Device Passkey',
      createdAt: Date.now(),
    });
    this.schedulePersist();
    return user;
  }

  public removePasskey(userId: string, passkeyId: string): UserProfile | null {
    const user = this.state.users[userId];
    if (!user) return null;
    user.passkeys = user.passkeys.filter((p) => p.id !== passkeyId);
    this.schedulePersist();
    return user;
  }

  public changeUserPhone(
    userId: string,
    newPhone: string,
  ): { ok: boolean; user?: UserProfile; error?: string } {
    const user = this.state.users[userId];
    if (!user) return { ok: false, error: 'User not found.' };
    const existingOwner = this.state.phoneIndex[newPhone];
    if (existingOwner && existingOwner !== userId) {
      return { ok: false, error: 'This Bangladeshi number is already registered to another account.' };
    }
    delete this.state.phoneIndex[user.phone];
    user.phone = newPhone;
    user.securityKeyFingerprint = generateSafetyFingerprint(`${user.id}:${newPhone}:${Date.now()}`);
    this.state.phoneIndex[newPhone] = userId;
    this.schedulePersist();
    return { ok: true, user };
  }

  public deleteUserAccount(userId: string): boolean {
    const user = this.state.users[userId];
    if (!user) return false;
    delete this.state.phoneIndex[user.phone];
    if (user.username) {
      delete this.state.usernameIndex[user.username.toLowerCase()];
    }
    delete this.state.users[userId];
    delete this.state.userSecrets[userId];
    for (const [tok, sess] of Object.entries(this.state.sessions)) {
      if (sess.userId === userId) delete this.state.sessions[tok];
    }
    for (const [cid, c] of Object.entries(this.state.contacts)) {
      if (c.ownerId === userId || c.contactUserId === userId) delete this.state.contacts[cid];
    }
    this.state.stories = this.state.stories.filter((s) => s.userId !== userId);
    for (const grp of Object.values(this.state.groups)) {
      grp.memberIds = grp.memberIds.filter((id) => id !== userId);
      grp.adminIds = grp.adminIds.filter((id) => id !== userId);
    }
    this.schedulePersist();
    return true;
  }

  // --- Presence ---
  public setSocketConnected(userId: string): boolean {
    const prev = this.onlineUserCounts.get(userId) || 0;
    this.onlineUserCounts.set(userId, prev + 1);
    const user = this.state.users[userId];
    if (user) {
      user.isOnline = true;
      this.schedulePersist();
    }
    return prev === 0;
  }

  public setSocketDisconnected(userId: string, opts?: { awayTimestamp?: number }): boolean {
    const prev = this.onlineUserCounts.get(userId) || 0;
    const next = Math.max(0, prev - 1);
    if (next === 0) {
      this.onlineUserCounts.delete(userId);
      const user = this.state.users[userId];
      if (user) {
        const wasOnline = user.isOnline;
        user.isOnline = false;
        // Record exit timestamp ONLY if the user was genuinely online in foreground or had no timestamp
        if (wasOnline || !user.lastSeen) {
          const exitTs =
            typeof opts?.awayTimestamp === 'number' &&
            Number.isFinite(opts.awayTimestamp) &&
            opts.awayTimestamp > 0
              ? Math.min(Date.now(), opts.awayTimestamp)
              : Date.now();
          user.lastSeen = exitTs;
        }
        this.persistNow();
      }
      return true;
    }
    this.onlineUserCounts.set(userId, next);
    return false;
  }

  public markUserAwayNow(userId: string, exactTimestamp?: number): boolean {
    this.onlineUserCounts.delete(userId);
    const user = this.state.users[userId];
    if (!user) return false;
    const wasOnline = user.isOnline;
    const exitTs =
      typeof exactTimestamp === 'number' && Number.isFinite(exactTimestamp) && exactTimestamp > 0
        ? Math.min(Date.now(), exactTimestamp)
        : Date.now();
    user.isOnline = false;
    // Never overwrite a real historical lastSeen when the user was already offline
    if (wasOnline || !user.lastSeen) {
      user.lastSeen = exitTs;
    }
    this.persistNow();
    return wasOnline;
  }

  public syncOnlineSocketCount(
    userId: string,
    activeForegroundCount: number,
    exactAwayTimestamp?: number,
  ): boolean {
    const user = this.state.users[userId];
    if (activeForegroundCount > 0) {
      const prev = this.onlineUserCounts.get(userId) || 0;
      this.onlineUserCounts.set(userId, activeForegroundCount);
      if (user) {
        user.isOnline = true;
        this.schedulePersist();
      }
      return prev === 0;
    }
    return this.markUserAwayNow(userId, exactAwayTimestamp);
  }

  public isUserOnline(userId: string): boolean {
    return (this.onlineUserCounts.get(userId) || 0) > 0;
  }

  // --- Users & Privacy ---
  public getUserById(userId: string): UserProfile | undefined {
    return this.state.users[userId];
  }

  public getUserByPhone(phone: string): UserProfile | undefined {
    const id = this.state.phoneIndex[phone];
    return id ? this.state.users[id] : undefined;
  }

  public getUserByUsername(username: string): UserProfile | undefined {
    const clean = username.replace(/^@/, '').toLowerCase().trim();
    const id = this.state.usernameIndex[clean];
    return id ? this.state.users[id] : undefined;
  }

  public searchUsers(rawQuery: string, viewerId: string): PublicUserView[] {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return [];
    const cleanHandle = q.replace(/^@/, '');
    const digits = q.replace(/\D/g, '');
    const normalizedBd = normalizeBDPhone(rawQuery);

    const scored: Array<{ score: number; view: PublicUserView }> = [];
    for (const user of Object.values(this.state.users)) {
      if (user.id !== viewerId && this.isBlockedEitherWay(viewerId, user.id)) continue;

      const phoneDigits = user.phone.replace(/\D/g, '');
      const localDigits = phoneDigits.startsWith('880') ? `0${phoneDigits.slice(3)}` : phoneDigits;
      const usernameLower = (user.username || '').toLowerCase();
      const savedContact = this.getContactRecord(viewerId, user.id);
      const savedNameLower = (savedContact?.savedName || '').toLowerCase();
      const nameLower = user.name.toLowerCase();

      const isSelf = user.id === viewerId;
      let score = 0;
      if (normalizedBd && user.phone === normalizedBd) {
        score = 100;
      } else if (cleanHandle && (isSelf || savedContact) && usernameLower === cleanHandle) {
        score = 95;
      } else if (
        digits.length >= 4 &&
        (phoneDigits.includes(digits) || localDigits.includes(digits))
      ) {
        score = digits.length >= 8 ? 85 : 65;
      } else if (cleanHandle.length >= 2 && (isSelf || savedContact) && usernameLower.includes(cleanHandle)) {
        score = 60;
      } else if (q.length >= 2 && (savedNameLower.includes(q) || (isSelf && nameLower.includes(q)))) {
        score = 50;
      }

      if (score > 0) {
        if (user.id === viewerId) score -= 5;
        scored.push({ score, view: this.buildPublicUserView(user, viewerId) });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.view.name.localeCompare(b.view.name));
    return scored.slice(0, 15).map((item) => item.view);
  }

  public updateUserProfile(
    userId: string,
    patch: {
      name?: string;
      about?: string;
      username?: string;
      links?: string[];
      avatarUrl?: string | null;
      chatTheme?: UserProfile['chatTheme'];
      globalWallpaper?: string;
      notificationPrefs?: NotificationSettings;
      mediaPrefs?: MediaStorageSettings;
    },
  ): { user: UserProfile | null; error?: string } {
    const user = this.state.users[userId];
    if (!user) return { user: null, error: 'User not found.' };
    let shouldSaveDaily = false;
    if (typeof patch.name === 'string' && patch.name.trim()) {
      user.name = patch.name.trim().slice(0, 60);
      shouldSaveDaily = true;
    }
    if (typeof patch.about === 'string') {
      user.about = patch.about.trim().slice(0, 140);
      shouldSaveDaily = true;
    }
    if (Array.isArray(patch.links)) {
      user.links = patch.links
        .map((l) => String(l || '').trim().slice(0, 160))
        .filter(Boolean)
        .slice(0, 5);
      shouldSaveDaily = true;
    }
    if (typeof patch.username === 'string' && patch.username.trim()) {
      const clean = patch.username.replace(/^@/, '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
      if (clean.length < 3) {
        return { user: null, error: 'Username must be at least 3 characters (letters, numbers, underscore).' };
      }
      const takenBy = this.state.usernameIndex[clean];
      if (takenBy && takenBy !== userId) {
        return { user: null, error: 'That username is already taken.' };
      }
      if (user.username) delete this.state.usernameIndex[user.username.toLowerCase()];
      user.username = clean;
      this.state.usernameIndex[clean] = userId;
      shouldSaveDaily = true;
    }
    if (patch.avatarUrl !== undefined) {
      if (patch.avatarUrl === null) {
        user.avatarUrl = null;
        shouldSaveDaily = true;
      } else if (typeof patch.avatarUrl === 'string' && patch.avatarUrl.trim()) {
        const val = patch.avatarUrl.trim();
        if (val.startsWith('data:image/') && val.length > 450_000) {
          return { user: null, error: 'Profile image payload too large. Please pick a smaller image.' };
        }
        user.avatarUrl = val;
        shouldSaveDaily = true;
      }
    }
    if (patch.chatTheme) {
      user.chatTheme = patch.chatTheme;
      shouldSaveDaily = true;
    }
    if (typeof patch.globalWallpaper === 'string') {
      user.globalWallpaper = patch.globalWallpaper;
      shouldSaveDaily = true;
    }
    if (patch.notificationPrefs) {
      user.notificationPrefs = { ...patch.notificationPrefs };
      shouldSaveDaily = true;
    }
    if (patch.mediaPrefs) {
      user.mediaPrefs = { ...patch.mediaPrefs };
      shouldSaveDaily = true;
    }

    this.persistNow();
    if (shouldSaveDaily) {
      this.saveDailyBackupForUser(userId, { force: true });
    }
    return { user };
  }

  public updateUserPrivacy(userId: string, privacy: PrivacySettings): UserProfile | null {
    const user = this.state.users[userId];
    if (!user) return null;
    user.privacy = {
      onlineStatus: {
        scope: privacy.onlineStatus.scope,
        selectedIds: [...(privacy.onlineStatus.selectedIds || [])],
      },
      lastSeen: {
        scope: privacy.lastSeen.scope,
        selectedIds: [...(privacy.lastSeen.selectedIds || [])],
      },
      profilePhoto: {
        scope: privacy.profilePhoto.scope,
        selectedIds: [...(privacy.profilePhoto.selectedIds || [])],
      },
      about: {
        scope: privacy.about.scope,
        selectedIds: [...(privacy.about.selectedIds || [])],
      },
      status: {
        scope: privacy.status.scope,
        selectedIds: [...(privacy.status.selectedIds || [])],
      },
      readReceipts: Boolean(privacy.readReceipts),
      silenceUnknownCallers: Boolean(privacy.silenceUnknownCallers),
      securityNotifications: Boolean(privacy.securityNotifications),
    };
    this.persistNow();
    this.saveDailyBackupForUser(userId, { force: true });
    return user;
  }

  public toggleBlockUser(ownerId: string, targetUserId: string, block: boolean): UserProfile | null {
    const user = this.state.users[ownerId];
    if (!user) return null;
    if (block) {
      if (!user.blockedUserIds.includes(targetUserId)) {
        user.blockedUserIds.push(targetUserId);
      }
    } else {
      user.blockedUserIds = user.blockedUserIds.filter((id) => id !== targetUserId);
    }
    this.persistNow();
    this.saveDailyBackupForUser(ownerId, { force: true });
    return user;
  }

  public isBlockedEitherWay(aId: string, bId: string): boolean {
    const a = this.state.users[aId];
    const b = this.state.users[bId];
    if (!a || !b) return false;
    return a.blockedUserIds.includes(bId) || b.blockedUserIds.includes(aId);
  }

  public reportUser(reporterId: string, targetUserId: string, reason: string): AbuseReport {
    const rep: AbuseReport = {
      id: crypto.randomUUID(),
      reporterId,
      targetUserId,
      reason: reason.trim().slice(0, 400) || 'Spam or abuse',
      createdAt: Date.now(),
    };
    this.state.reports.push(rep);
    this.schedulePersist();
    return rep;
  }

  public toggleMuteStatusUser(ownerId: string, targetUserId: string, mute: boolean): UserProfile | null {
    const user = this.state.users[ownerId];
    if (!user) return null;
    if (mute) {
      if (!user.mutedStatusUserIds.includes(targetUserId)) {
        user.mutedStatusUserIds.push(targetUserId);
      }
    } else {
      user.mutedStatusUserIds = user.mutedStatusUserIds.filter((id) => id !== targetUserId);
    }
    this.persistNow();
    this.saveDailyBackupForUser(ownerId, { force: true });
    return user;
  }

  public updateChatPref(
    userId: string,
    chatKey: string,
    patch: Partial<ChatUserPref>,
  ): UserProfile | null {
    const user = this.state.users[userId];
    if (!user) return null;
    user.chatPrefs[chatKey] = {
      ...(user.chatPrefs[chatKey] || {}),
      ...patch,
    };
    this.persistNow();
    if (patch.draft === undefined || Object.keys(patch).length > 1) {
      this.saveDailyBackupForUser(userId, { force: true });
    }
    return user;
  }

  public addSticker(userId: string, sticker: Omit<CustomSticker, 'id' | 'createdAt'>): CustomSticker | null {
    const user = this.state.users[userId];
    if (!user) return null;
    const created: CustomSticker = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      ...sticker,
    };
    user.stickers.unshift(created);
    this.schedulePersist();
    return created;
  }

  public deleteSticker(userId: string, stickerId: string): boolean {
    const user = this.state.users[userId];
    if (!user) return false;
    const before = user.stickers.length;
    user.stickers = user.stickers.filter((s) => s.id !== stickerId);
    if (user.stickers.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  public hasContact(ownerId: string, targetUserId: string): boolean {
    return Object.values(this.state.contacts).some(
      (c) => c.ownerId === ownerId && c.contactUserId === targetUserId,
    );
  }

  public getContactRecord(ownerId: string, targetUserId: string): ContactEntry | undefined {
    return Object.values(this.state.contacts).find(
      (c) => c.ownerId === ownerId && c.contactUserId === targetUserId,
    );
  }

  public canViewRule(targetUser: UserProfile, viewerId: string, rule: PrivacyRule): boolean {
    if (targetUser.id === viewerId) return true;
    if (this.isBlockedEitherWay(targetUser.id, viewerId)) return false;
    switch (rule.scope) {
      case 'everyone':
        return true;
      case 'nobody':
        return false;
      case 'contacts':
        return this.hasContact(targetUser.id, viewerId);
      case 'selected':
        return rule.selectedIds.includes(viewerId);
      default:
        return false;
    }
  }

  public buildPublicUserView(target: UserProfile, viewerId: string): PublicUserView {
    const isSelf = target.id === viewerId;
    const savedContact = this.getContactRecord(viewerId, target.id);
    const blocked = this.isBlockedEitherWay(target.id, viewerId);
    const viewer = this.state.users[viewerId];
    const isBlockedByViewer = Boolean(viewer?.blockedUserIds.includes(target.id));

    // Strict Contact Privacy: Unsaved numbers show formatted phone number only,
    // while Profile Photo strictly follows owner's Profile Photo Privacy setting:
    // - Everyone: visible even to unsaved numbers
    // - My Contacts: visible ONLY if owner has saved viewer in their Contact List
    // - Nobody: hidden from everyone
    const canViewPhoto = !blocked && this.canViewRule(target, viewerId, target.privacy.profilePhoto);

    if (!isSelf && !savedContact) {
      return {
        id: target.id,
        phone: target.phone,
        name: formatBDPhoneDisplay(target.phone),
        username: '',
        about: '',
        links: [],
        avatarUrl: canViewPhoto ? target.avatarUrl : null,
        lastSeen: null,
        isOnline: false,
        canViewLastSeen: false,
        canViewOnline: false,
        canViewPhoto,
        canViewAbout: false,
        isContact: false,
        isBlocked: isBlockedByViewer,
        savedName: undefined,
        securityKeyFingerprint: target.securityKeyFingerprint,
      };
    }

    const canViewOnline = !blocked && this.canViewRule(target, viewerId, target.privacy.onlineStatus);
    const canViewLastSeen = !blocked && this.canViewRule(target, viewerId, target.privacy.lastSeen);
    const canViewAbout = !blocked && this.canViewRule(target, viewerId, target.privacy.about);

    const actuallyOnline = this.isUserOnline(target.id);

    return {
      id: target.id,
      phone: target.phone,
      name: savedContact?.savedName || target.name,
      username: target.username,
      about: canViewAbout ? target.about : '',
      links: canViewAbout ? target.links || [] : [],
      avatarUrl: canViewPhoto ? target.avatarUrl : null,
      lastSeen: canViewLastSeen ? target.lastSeen : null,
      isOnline: canViewOnline ? actuallyOnline : false,
      canViewLastSeen,
      canViewOnline,
      canViewPhoto,
      canViewAbout,
      isContact: Boolean(savedContact),
      isBlocked: isBlockedByViewer,
      savedName: savedContact?.savedName,
      securityKeyFingerprint: target.securityKeyFingerprint,
    };
  }

  // --- Contacts ---
  public getContactsForUser(ownerId: string): ContactEntry[] {
    return Object.values(this.state.contacts)
      .filter((c) => c.ownerId === ownerId)
      .map((c) => {
        const target = this.state.users[c.contactUserId];
        return {
          ...c,
          user: target ? this.buildPublicUserView(target, ownerId) : undefined,
        };
      })
      .sort((a, b) => a.savedName.localeCompare(b.savedName));
  }

  public upsertContact(ownerId: string, targetUser: UserProfile, savedName?: string): ContactEntry {
    const existing = this.getContactRecord(ownerId, targetUser.id);
    const cleanName =
      savedName && savedName.trim() ? savedName.trim().slice(0, 60) : targetUser.name;

    if (existing) {
      existing.savedName = cleanName;
      this.schedulePersist();
      return { ...existing, user: this.buildPublicUserView(targetUser, ownerId) };
    }

    const entry: ContactEntry = {
      id: crypto.randomUUID(),
      ownerId,
      contactUserId: targetUser.id,
      phone: targetUser.phone,
      savedName: cleanName,
      createdAt: Date.now(),
    };
    this.state.contacts[entry.id] = entry;
    this.schedulePersist();
    return { ...entry, user: this.buildPublicUserView(targetUser, ownerId) };
  }

  public deleteContact(ownerId: string, contactId: string): boolean {
    const rec = this.state.contacts[contactId];
    if (!rec || rec.ownerId !== ownerId) return false;
    delete this.state.contacts[contactId];
    this.schedulePersist();
    return true;
  }

  // --- Messages (Personal & Group) ---
  public createMessage(params: {
    id?: string;
    senderId: string;
    receiverId: string;
    groupId?: string;
    text: string;
    attachment?: MessageAttachment;
    callLog?: ChatMessage['callLog'];
    location?: MessageLocation;
    contactCard?: MessageContactCard;
    sticker?: ChatMessage['sticker'];
    gif?: ChatMessage['gif'];
    poll?: MessagePoll;
    event?: MessageEvent;
    replyTo?: MessageReplyPreview;
    forwarded?: boolean;
    mentions?: string[];
    viewOnce?: boolean;
    disappearingMs?: number;
  }): ChatMessage {
    const id = params.id || crypto.randomUUID();
    const existing = this.state.messages.find((m) => m.id === id);
    if (existing) return existing;

    const now = Date.now();
    const sender = this.state.users[params.senderId];
    const msg: ChatMessage = {
      id,
      senderId: params.senderId,
      senderName: sender?.name,
      receiverId: params.receiverId,
      groupId: params.groupId,
      text: params.text,
      attachment: params.attachment,
      callLog: params.callLog,
      location: params.location,
      contactCard: params.contactCard,
      sticker: params.sticker,
      gif: params.gif,
      poll: params.poll,
      event: params.event,
      replyTo: params.replyTo,
      forwarded: params.forwarded,
      mentions: params.mentions,
      reactions: {},
      starredBy: [],
      viewOnce: params.viewOnce,
      viewOnceOpenedBy: params.viewOnce ? [] : undefined,
      expiresAt: params.disappearingMs && params.disappearingMs > 0 ? now + params.disappearingMs : undefined,
      status: 'sent',
      createdAt: now,
    };
    this.state.messages.push(msg);

    if (sender) {
      sender.networkStats.messagesSent += 1;
      if (params.attachment?.size) sender.networkStats.mediaBytesSent += params.attachment.size;
    }
    if (params.receiverId && this.state.users[params.receiverId]) {
      const rec = this.state.users[params.receiverId];
      rec.networkStats.messagesReceived += 1;
      if (params.attachment?.size) rec.networkStats.mediaBytesReceived += params.attachment.size;
    }

    this.schedulePersist();
    return msg;
  }

  public getMessageById(id: string): ChatMessage | undefined {
    return this.state.messages.find((m) => m.id === id);
  }

  public editMessage(messageId: string, editorId: string, newText: string): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg || msg.senderId !== editorId || msg.deletedForEveryone) return null;
    msg.text = newText.trim().slice(0, 4000);
    msg.editedAt = Date.now();
    this.schedulePersist();
    return msg;
  }

  public deleteMessage(
    messageId: string,
    userId: string,
    mode: 'me' | 'everyone',
  ): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    if (mode === 'everyone') {
      const canDeleteAll =
        msg.senderId === userId ||
        (msg.groupId && this.state.groups[msg.groupId]?.adminIds.includes(userId));
      if (!canDeleteAll) return null;
      msg.deletedForEveryone = true;
      msg.text = '';
      msg.attachment = undefined;
      msg.sticker = undefined;
      msg.gif = undefined;
      msg.location = undefined;
      msg.contactCard = undefined;
    } else {
      if (!msg.deletedForUsers) msg.deletedForUsers = [];
      if (!msg.deletedForUsers.includes(userId)) {
        msg.deletedForUsers.push(userId);
      }
    }
    this.schedulePersist();
    return msg;
  }

  public toggleMessageReaction(messageId: string, userId: string, emoji: string): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    if (!msg.reactions) msg.reactions = {};
    const current = msg.reactions[emoji] || [];
    if (current.includes(userId)) {
      msg.reactions[emoji] = current.filter((id) => id !== userId);
      if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
    } else {
      // One reaction per user or toggle
      for (const k of Object.keys(msg.reactions)) {
        msg.reactions[k] = msg.reactions[k].filter((id) => id !== userId);
        if (msg.reactions[k].length === 0) delete msg.reactions[k];
      }
      msg.reactions[emoji] = [...(msg.reactions[emoji] || []), userId];
    }
    this.schedulePersist();
    return msg;
  }

  public toggleStarMessage(messageId: string, userId: string): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    if (!msg.starredBy) msg.starredBy = [];
    if (msg.starredBy.includes(userId)) {
      msg.starredBy = msg.starredBy.filter((id) => id !== userId);
    } else {
      msg.starredBy.push(userId);
    }
    this.schedulePersist();
    return msg;
  }

  public togglePinMessage(messageId: string, pinned: boolean): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    msg.pinned = pinned;
    this.schedulePersist();
    return msg;
  }

  public openViewOnceMessage(messageId: string, userId: string): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg || !msg.viewOnce) return null;
    if (!msg.viewOnceOpenedBy) msg.viewOnceOpenedBy = [];
    if (!msg.viewOnceOpenedBy.includes(userId)) {
      msg.viewOnceOpenedBy.push(userId);
      this.schedulePersist();
    }
    return msg;
  }

  public votePoll(messageId: string, userId: string, optionId: string): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg || !msg.poll) return null;
    if (!msg.poll.allowMultiple) {
      for (const opt of msg.poll.options) {
        opt.voterIds = opt.voterIds.filter((id) => id !== userId);
      }
    }
    const target = msg.poll.options.find((o) => o.id === optionId);
    if (!target) return null;
    if (target.voterIds.includes(userId)) {
      target.voterIds = target.voterIds.filter((id) => id !== userId);
    } else {
      target.voterIds.push(userId);
    }
    this.schedulePersist();
    return msg;
  }

  public rsvpEvent(
    messageId: string,
    userId: string,
    status: 'going' | 'maybe' | 'declined',
  ): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg || !msg.event) return null;
    msg.event.goingIds = msg.event.goingIds.filter((id) => id !== userId);
    msg.event.maybeIds = msg.event.maybeIds.filter((id) => id !== userId);
    msg.event.declinedIds = msg.event.declinedIds.filter((id) => id !== userId);
    if (status === 'going') msg.event.goingIds.push(userId);
    if (status === 'maybe') msg.event.maybeIds.push(userId);
    if (status === 'declined') msg.event.declinedIds.push(userId);
    this.schedulePersist();
    return msg;
  }

  public updateMessageLiveLocation(
    messageId: string,
    senderId: string,
    lat: number,
    lng: number,
  ): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg || msg.senderId !== senderId || !msg.location?.isLive) return null;
    msg.location.lat = lat;
    msg.location.lng = lng;
    this.schedulePersist();
    return msg;
  }

  public clearChatForUser(userId: string, targetId: string, isGroup: boolean): number {
    let count = 0;
    for (const msg of this.state.messages) {
      const matches = isGroup
        ? msg.groupId === targetId
        : !msg.groupId &&
          ((msg.senderId === userId && msg.receiverId === targetId) ||
            (msg.senderId === targetId && msg.receiverId === userId));
      if (matches) {
        if (!msg.deletedForUsers) msg.deletedForUsers = [];
        if (!msg.deletedForUsers.includes(userId)) {
          msg.deletedForUsers.push(userId);
          count += 1;
        }
      }
    }
    if (count > 0) this.schedulePersist();
    return count;
  }

  public deleteChatForUser(userId: string, targetId: string, isGroup: boolean): number {
    const cleared = this.clearChatForUser(userId, targetId, isGroup);
    const user = this.state.users[userId];
    if (user) {
      const prefKey = isGroup ? `group:${targetId}` : targetId;
      if (user.chatPrefs[prefKey]) {
        user.chatPrefs[prefKey] = {
          ...user.chatPrefs[prefKey],
          pinned: false,
          archived: false,
          locked: false,
          markedUnread: false,
          draft: '',
        };
      }
      this.schedulePersist();
    }
    return cleared;
  }

  public getStarredMessages(userId: string): ChatMessage[] {
    return this.state.messages
      .filter(
        (m) =>
          !m.deletedForUsers?.includes(userId) &&
          m.starredBy?.includes(userId),
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  public markMessageDelivered(messageId: string): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    if (msg.status === 'sent') {
      msg.status = 'delivered';
      msg.deliveredAt = Date.now();
      this.schedulePersist();
    }
    return msg;
  }

  public flushPendingDeliveriesForUser(receiverId: string): ChatMessage[] {
    const now = Date.now();
    const updated: ChatMessage[] = [];
    for (const msg of this.state.messages) {
      if (!msg.groupId && msg.receiverId === receiverId && msg.status === 'sent') {
        msg.status = 'delivered';
        msg.deliveredAt = now;
        updated.push(msg);
      }
    }
    if (updated.length > 0) this.schedulePersist();
    return updated;
  }

  public markConversationSeen(viewerId: string, peerId: string): ChatMessage[] {
    const viewer = this.state.users[viewerId];
    const peer = this.state.users[peerId];
    if (viewer && !viewer.privacy.readReceipts) {
      return [];
    }
    const now = Date.now();
    const updated: ChatMessage[] = [];
    for (const msg of this.state.messages) {
      if (!msg.groupId && msg.senderId === peerId && msg.receiverId === viewerId && msg.status !== 'seen') {
        msg.status = 'seen';
        if (!msg.deliveredAt) msg.deliveredAt = now;
        msg.seenAt = now;
        if (!peer || peer.privacy.readReceipts) {
          updated.push(msg);
        }
      }
    }
    if (updated.length > 0) this.schedulePersist();
    return updated;
  }

  public getConversationMessages(userId: string, peerId: string): ChatMessage[] {
    this.purgeExpiredStoriesAndOtps();
    return this.state.messages
      .filter(
        (m) =>
          !m.groupId &&
          !m.deletedForUsers?.includes(userId) &&
          ((m.senderId === userId && m.receiverId === peerId) ||
            (m.senderId === peerId && m.receiverId === userId)),
      )
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  public getGroupMessages(userId: string, groupId: string): ChatMessage[] {
    this.purgeExpiredStoriesAndOtps();
    return this.state.messages
      .filter((m) => m.groupId === groupId && !m.deletedForUsers?.includes(userId))
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  public getConversationsForUser(userId: string): Array<{
    peer: PublicUserView;
    lastMessage: ChatMessage | null;
    unreadCount: number;
    pref?: ChatUserPref;
  }> {
    this.purgeExpiredStoriesAndOtps();
    const user = this.state.users[userId];
    const peerIds = new Set<string>();
    for (const msg of this.state.messages) {
      if (msg.groupId || msg.deletedForUsers?.includes(userId)) continue;
      if (msg.senderId === userId) peerIds.add(msg.receiverId);
      if (msg.receiverId === userId) peerIds.add(msg.senderId);
    }

    const list: Array<{
      peer: PublicUserView;
      lastMessage: ChatMessage | null;
      unreadCount: number;
      pref?: ChatUserPref;
    }> = [];

    for (const peerId of peerIds) {
      const peerUser = this.state.users[peerId];
      if (!peerUser) continue;
      const msgs = this.getConversationMessages(userId, peerId);
      const pref = user?.chatPrefs[peerId];
      if (msgs.length === 0 && !pref?.archived && !pref?.pinned && !pref?.locked) continue;
      const lastMessage = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      const unreadCount =
        peerId === userId
          ? 0
          : msgs.filter(
              (m) => m.senderId === peerId && m.receiverId === userId && m.status !== 'seen',
            ).length;

      list.push({
        peer: this.buildPublicUserView(peerUser, userId),
        lastMessage,
        unreadCount: pref?.markedUnread ? Math.max(1, unreadCount) : unreadCount,
        pref,
      });
    }

    return list.sort((a, b) => {
      const pinA = a.pref?.pinned ? 1 : 0;
      const pinB = b.pref?.pinned ? 1 : 0;
      if (pinA !== pinB) return pinB - pinA;
      return (b.lastMessage?.createdAt || 0) - (a.lastMessage?.createdAt || 0);
    });
  }

  // --- Groups (#101–#120) ---
  public createGroup(params: {
    creatorId: string;
    name: string;
    description?: string;
    avatarUrl?: string | null;
    memberIds: string[];
    announcementOnly?: boolean;
    communityId?: string;
  }): GroupChat {
    const id = crypto.randomUUID();
    const uniqueMembers = Array.from(new Set([params.creatorId, ...params.memberIds])).filter(
      (uid) => Boolean(this.state.users[uid]),
    );
    const group: GroupChat = {
      id,
      name: params.name.trim().slice(0, 80) || 'New Group',
      description: (params.description || '').trim().slice(0, 300),
      avatarUrl: params.avatarUrl || null,
      creatorId: params.creatorId,
      adminIds: [params.creatorId],
      memberIds: uniqueMembers,
      pendingMemberIds: [],
      inviteCode: crypto.randomBytes(6).toString('hex'),
      announcementOnly: Boolean(params.announcementOnly),
      permissions: {
        ...defaultGroupPermissions(),
        sendMessages: params.announcementOnly ? 'admins' : 'all',
      },
      communityId: params.communityId,
      voiceChatActiveIds: [],
      disappearingMs: 0,
      createdAt: Date.now(),
    };
    this.state.groups[id] = group;
    this.schedulePersist();
    return group;
  }

  public getGroup(groupId: string): GroupChat | undefined {
    return this.state.groups[groupId];
  }

  public hydrateGroupForUser(group: GroupChat, viewerId: string): GroupChat {
    const user = this.state.users[viewerId];
    const msgs = this.getGroupMessages(viewerId, group.id);
    const lastMessage = msgs.length > 0 ? msgs[msgs.length - 1] : null;
    const unreadCount = msgs.filter(
      (m) => m.senderId !== viewerId && !m.seenBy?.[viewerId],
    ).length;

    return {
      ...group,
      lastMessage,
      unreadCount,
      pref: user?.chatPrefs[`group:${group.id}`],
      members: group.memberIds
        .map((id) => this.state.users[id])
        .filter((u): u is UserProfile => Boolean(u))
        .map((u) => this.buildPublicUserView(u, viewerId)),
      pendingMembers: group.pendingMemberIds
        .map((id) => this.state.users[id])
        .filter((u): u is UserProfile => Boolean(u))
        .map((u) => this.buildPublicUserView(u, viewerId)),
    };
  }

  public getGroupsForUser(userId: string): GroupChat[] {
    return Object.values(this.state.groups)
      .filter((g) => g.memberIds.includes(userId))
      .map((g) => this.hydrateGroupForUser(g, userId))
      .sort((a, b) => (b.lastMessage?.createdAt || b.createdAt) - (a.lastMessage?.createdAt || a.createdAt));
  }

  public updateGroup(
    groupId: string,
    actorId: string,
    patch: {
      name?: string;
      description?: string;
      avatarUrl?: string | null;
      announcementOnly?: boolean;
      permissions?: GroupPermissions;
      disappearingMs?: number;
      regenerateInvite?: boolean;
    },
  ): { ok: boolean; group?: GroupChat; error?: string } {
    const grp = this.state.groups[groupId];
    if (!grp) return { ok: false, error: 'Group not found.' };
    const isAdmin = grp.adminIds.includes(actorId);
    const canEditInfo = isAdmin || grp.permissions.editInfo === 'all';
    if (!canEditInfo) return { ok: false, error: 'Only group admins can edit group settings.' };

    if (typeof patch.name === 'string' && patch.name.trim()) grp.name = patch.name.trim().slice(0, 80);
    if (typeof patch.description === 'string') grp.description = patch.description.trim().slice(0, 300);
    if (patch.avatarUrl !== undefined) grp.avatarUrl = patch.avatarUrl;
    if (typeof patch.announcementOnly === 'boolean' && isAdmin) {
      grp.announcementOnly = patch.announcementOnly;
      grp.permissions.sendMessages = patch.announcementOnly ? 'admins' : 'all';
    }
    if (patch.permissions && isAdmin) grp.permissions = patch.permissions;
    if (typeof patch.disappearingMs === 'number' && isAdmin) grp.disappearingMs = patch.disappearingMs;
    if (patch.regenerateInvite && isAdmin) grp.inviteCode = crypto.randomBytes(6).toString('hex');

    this.schedulePersist();
    return { ok: true, group: grp };
  }

  public addGroupMembers(
    groupId: string,
    actorId: string,
    memberIds: string[],
  ): { ok: boolean; group?: GroupChat; error?: string } {
    const grp = this.state.groups[groupId];
    if (!grp) return { ok: false, error: 'Group not found.' };
    const isAdmin = grp.adminIds.includes(actorId);
    if (!isAdmin && grp.permissions.addMembers !== 'all') {
      return { ok: false, error: 'Only group admins can add members.' };
    }
    for (const uid of memberIds) {
      if (this.state.users[uid] && !grp.memberIds.includes(uid)) {
        grp.memberIds.push(uid);
        grp.pendingMemberIds = grp.pendingMemberIds.filter((p) => p !== uid);
      }
    }
    this.schedulePersist();
    return { ok: true, group: grp };
  }

  public removeGroupMember(
    groupId: string,
    actorId: string,
    targetId: string,
  ): { ok: boolean; group?: GroupChat; error?: string } {
    const grp = this.state.groups[groupId];
    if (!grp) return { ok: false, error: 'Group not found.' };
    if (actorId !== targetId && !grp.adminIds.includes(actorId)) {
      return { ok: false, error: 'Only group admins can remove members.' };
    }
    grp.memberIds = grp.memberIds.filter((id) => id !== targetId);
    grp.adminIds = grp.adminIds.filter((id) => id !== targetId);
    grp.voiceChatActiveIds = grp.voiceChatActiveIds.filter((id) => id !== targetId);
    if (grp.adminIds.length === 0 && grp.memberIds.length > 0) {
      grp.adminIds.push(grp.memberIds[0]);
    }
    this.schedulePersist();
    return { ok: true, group: grp };
  }

  public setGroupAdminRole(
    groupId: string,
    actorId: string,
    targetId: string,
    makeAdmin: boolean,
  ): { ok: boolean; group?: GroupChat; error?: string } {
    const grp = this.state.groups[groupId];
    if (!grp) return { ok: false, error: 'Group not found.' };
    if (!grp.adminIds.includes(actorId)) return { ok: false, error: 'Admin permission required.' };
    if (!grp.memberIds.includes(targetId)) return { ok: false, error: 'User is not a group member.' };

    if (makeAdmin) {
      if (!grp.adminIds.includes(targetId)) grp.adminIds.push(targetId);
    } else if (grp.adminIds.length > 1) {
      grp.adminIds = grp.adminIds.filter((id) => id !== targetId);
    }
    this.schedulePersist();
    return { ok: true, group: grp };
  }

  public joinGroupByInvite(
    inviteCode: string,
    userId: string,
  ): { ok: boolean; status: 'joined' | 'pending'; group?: GroupChat; error?: string } {
    const clean = inviteCode.trim();
    const grp = Object.values(this.state.groups).find((g) => g.inviteCode === clean);
    if (!grp) return { ok: false, status: 'joined', error: 'Invalid or expired invite link.' };
    if (grp.memberIds.includes(userId)) {
      return { ok: true, status: 'joined', group: grp };
    }
    if (grp.permissions.approveNewMembers) {
      if (!grp.pendingMemberIds.includes(userId)) grp.pendingMemberIds.push(userId);
      this.schedulePersist();
      return { ok: true, status: 'pending', group: grp };
    }
    grp.memberIds.push(userId);
    this.schedulePersist();
    return { ok: true, status: 'joined', group: grp };
  }

  public resolvePendingGroupMember(
    groupId: string,
    adminId: string,
    targetId: string,
    approve: boolean,
  ): { ok: boolean; group?: GroupChat; error?: string } {
    const grp = this.state.groups[groupId];
    if (!grp) return { ok: false, error: 'Group not found.' };
    if (!grp.adminIds.includes(adminId)) return { ok: false, error: 'Admin permission required.' };
    grp.pendingMemberIds = grp.pendingMemberIds.filter((id) => id !== targetId);
    if (approve && !grp.memberIds.includes(targetId)) {
      grp.memberIds.push(targetId);
    }
    this.schedulePersist();
    return { ok: true, group: grp };
  }

  public toggleGroupVoiceChat(groupId: string, userId: string, join: boolean): GroupChat | null {
    const grp = this.state.groups[groupId];
    if (!grp || !grp.memberIds.includes(userId)) return null;
    if (join) {
      if (!grp.voiceChatActiveIds.includes(userId)) grp.voiceChatActiveIds.push(userId);
    } else {
      grp.voiceChatActiveIds = grp.voiceChatActiveIds.filter((id) => id !== userId);
    }
    this.schedulePersist();
    return grp;
  }

  public markGroupMessagesSeen(groupId: string, viewerId: string): ChatMessage[] {
    const viewer = this.state.users[viewerId];
    if (viewer && !viewer.privacy.readReceipts) return [];
    const now = Date.now();
    const updated: ChatMessage[] = [];
    for (const msg of this.state.messages) {
      if (msg.groupId === groupId && msg.senderId !== viewerId) {
        if (!msg.seenBy) msg.seenBy = {};
        if (!msg.seenBy[viewerId]) {
          msg.seenBy[viewerId] = now;
          updated.push(msg);
        }
      }
    }
    if (updated.length > 0) this.schedulePersist();
    return updated;
  }

  // --- Communities (#121–#126) ---
  public createCommunity(params: {
    creatorId: string;
    name: string;
    description?: string;
    groupIds?: string[];
  }): Community {
    const commId = crypto.randomUUID();
    const announcementGroup = this.createGroup({
      creatorId: params.creatorId,
      name: `${params.name.trim()} Announcements`,
      description: 'Official community announcements',
      memberIds: [params.creatorId],
      announcementOnly: true,
      communityId: commId,
    });

    const validGroupIds = (params.groupIds || []).filter((gid) => Boolean(this.state.groups[gid]));
    const memberSet = new Set<string>([params.creatorId]);
    for (const gid of validGroupIds) {
      const g = this.state.groups[gid];
      g.communityId = commId;
      for (const m of g.memberIds) {
        memberSet.add(m);
        if (!announcementGroup.memberIds.includes(m)) announcementGroup.memberIds.push(m);
      }
    }

    const comm: Community = {
      id: commId,
      name: params.name.trim().slice(0, 80) || 'Community',
      description: (params.description || '').trim().slice(0, 300),
      avatarUrl: null,
      adminIds: [params.creatorId],
      memberIds: Array.from(memberSet),
      groupIds: [announcementGroup.id, ...validGroupIds],
      announcementGroupId: announcementGroup.id,
      mutedByIds: [],
      createdAt: Date.now(),
    };
    this.state.communities[commId] = comm;
    this.schedulePersist();
    return comm;
  }

  public getCommunitiesForUser(userId: string): Community[] {
    return Object.values(this.state.communities)
      .filter((c) => c.memberIds.includes(userId) || c.adminIds.includes(userId))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  public addGroupToCommunity(
    communityId: string,
    adminId: string,
    groupId: string,
  ): { ok: boolean; community?: Community; error?: string } {
    const comm = this.state.communities[communityId];
    const grp = this.state.groups[groupId];
    if (!comm || !grp) return { ok: false, error: 'Community or group not found.' };
    if (!comm.adminIds.includes(adminId)) return { ok: false, error: 'Community admin permission required.' };

    if (!comm.groupIds.includes(groupId)) comm.groupIds.push(groupId);
    grp.communityId = communityId;
    const ann = this.state.groups[comm.announcementGroupId];
    for (const m of grp.memberIds) {
      if (!comm.memberIds.includes(m)) comm.memberIds.push(m);
      if (ann && !ann.memberIds.includes(m)) ann.memberIds.push(m);
    }
    this.schedulePersist();
    return { ok: true, community: comm };
  }

  public toggleCommunityMute(communityId: string, userId: string): Community | null {
    const comm = this.state.communities[communityId];
    if (!comm) return null;
    if (comm.mutedByIds.includes(userId)) {
      comm.mutedByIds = comm.mutedByIds.filter((id) => id !== userId);
    } else {
      comm.mutedByIds.push(userId);
    }
    this.schedulePersist();
    return comm;
  }

  // --- Channels (#127–#134) ---
  public createChannel(params: {
    ownerId: string;
    name: string;
    handle: string;
    description?: string;
  }): { ok: boolean; channel?: Channel; error?: string } {
    const cleanHandle = params.handle
      .replace(/^@/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 30);
    if (cleanHandle.length < 3) {
      return { ok: false, error: 'Channel handle must be at least 3 characters.' };
    }
    if (Object.values(this.state.channels).some((c) => c.handle === cleanHandle)) {
      return { ok: false, error: 'Channel handle already exists.' };
    }

    const ch: Channel = {
      id: crypto.randomUUID(),
      name: params.name.trim().slice(0, 80) || 'Channel',
      handle: cleanHandle,
      description: (params.description || '').trim().slice(0, 300),
      avatarUrl: null,
      ownerId: params.ownerId,
      adminIds: [params.ownerId],
      followerIds: [params.ownerId],
      posts: [],
      createdAt: Date.now(),
    };
    this.state.channels[ch.id] = ch;
    this.schedulePersist();
    return { ok: true, channel: ch };
  }

  public listChannels(query?: string): Channel[] {
    const q = (query || '').trim().toLowerCase();
    return Object.values(this.state.channels)
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.handle.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q),
      )
      .sort((a, b) => b.followerIds.length - a.followerIds.length);
  }

  public toggleFollowChannel(channelId: string, userId: string): Channel | null {
    const ch = this.state.channels[channelId];
    if (!ch) return null;
    if (ch.followerIds.includes(userId)) {
      if (ch.ownerId !== userId) {
        ch.followerIds = ch.followerIds.filter((id) => id !== userId);
      }
    } else {
      ch.followerIds.push(userId);
    }
    this.schedulePersist();
    return ch;
  }

  public addChannelPost(
    channelId: string,
    authorId: string,
    payload: { text: string; attachment?: MessageAttachment; poll?: MessagePoll },
  ): ChannelPost | null {
    const ch = this.state.channels[channelId];
    if (!ch || !ch.adminIds.includes(authorId)) return null;
    const post: ChannelPost = {
      id: crypto.randomUUID(),
      channelId,
      authorId,
      text: payload.text.trim().slice(0, 4000),
      attachment: payload.attachment,
      poll: payload.poll,
      reactions: {},
      views: 1,
      createdAt: Date.now(),
    };
    ch.posts.unshift(post);
    this.schedulePersist();
    return post;
  }

  public reactChannelPost(
    channelId: string,
    postId: string,
    userId: string,
    emoji: string,
  ): Channel | null {
    const ch = this.state.channels[channelId];
    const post = ch?.posts.find((p) => p.id === postId);
    if (!ch || !post) return null;
    const list = post.reactions[emoji] || [];
    if (list.includes(userId)) {
      post.reactions[emoji] = list.filter((id) => id !== userId);
      if (post.reactions[emoji].length === 0) delete post.reactions[emoji];
    } else {
      post.reactions[emoji] = [...list, userId];
    }
    this.schedulePersist();
    return ch;
  }

  public voteChannelPoll(
    channelId: string,
    postId: string,
    userId: string,
    optionId: string,
  ): Channel | null {
    const ch = this.state.channels[channelId];
    const post = ch?.posts.find((p) => p.id === postId);
    if (!ch || !post?.poll) return null;
    for (const opt of post.poll.options) {
      opt.voterIds = opt.voterIds.filter((id) => id !== userId);
    }
    const target = post.poll.options.find((o) => o.id === optionId);
    if (target) target.voterIds.push(userId);
    this.schedulePersist();
    return ch;
  }

  // --- Broadcast Lists (#167) ---
  public createBroadcastList(
    ownerId: string,
    name: string,
    recipientIds: string[],
  ): BroadcastList {
    const list: BroadcastList = {
      id: crypto.randomUUID(),
      ownerId,
      name: name.trim().slice(0, 80) || 'Broadcast List',
      recipientIds: Array.from(new Set(recipientIds)).filter((id) => Boolean(this.state.users[id])),
      createdAt: Date.now(),
    };
    this.state.broadcasts[list.id] = list;
    this.schedulePersist();
    return list;
  }

  public getBroadcastLists(ownerId: string): BroadcastList[] {
    return Object.values(this.state.broadcasts)
      .filter((b) => b.ownerId === ownerId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  public deleteBroadcastList(ownerId: string, id: string): boolean {
    const b = this.state.broadcasts[id];
    if (!b || b.ownerId !== ownerId) return false;
    delete this.state.broadcasts[id];
    this.schedulePersist();
    return true;
  }

  // --- Calls & Call Links (#58–#69) ---
  public saveCallRecord(record: CallRecord): CallRecord {
    const idx = this.state.calls.findIndex((c) => c.id === record.id);
    if (idx >= 0) {
      this.state.calls[idx] = record;
    } else {
      this.state.calls.push(record);
    }
    if (record.durationSeconds && record.durationSeconds > 0) {
      const cUser = this.state.users[record.callerId];
      const rUser = this.state.users[record.receiverId];
      if (cUser) cUser.networkStats.callSeconds += record.durationSeconds;
      if (rUser) rUser.networkStats.callSeconds += record.durationSeconds;
    }
    this.schedulePersist();
    return record;
  }

  public getCallsForUser(userId: string): CallRecord[] {
    return this.state.calls
      .filter(
        (c) =>
          c.callerId === userId ||
          c.receiverId === userId ||
          c.participantIds?.includes(userId),
      )
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((c) => {
        const direction = c.callerId === userId ? 'outgoing' : 'incoming';
        const peerId = direction === 'outgoing' ? c.receiverId : c.callerId;
        const peerUser = this.state.users[peerId];
        const grp = c.groupId ? this.state.groups[c.groupId] : undefined;
        return {
          ...c,
          direction,
          groupName: grp?.name,
          peer: peerUser ? this.buildPublicUserView(peerUser, userId) : undefined,
        };
      });
  }

  public markMissedCallsSeen(userId: string): void {
    let changed = false;
    for (const c of this.state.calls) {
      if (c.receiverId === userId && c.status === 'missed' && !c.seenByReceiver) {
        c.seenByReceiver = true;
        changed = true;
      }
    }
    if (changed) this.schedulePersist();
  }

  public createCallLink(creatorId: string, callType: 'audio' | 'video'): CallLink {
    const creator = this.state.users[creatorId];
    const link: CallLink = {
      id: crypto.randomUUID(),
      code: `mw-${crypto.randomBytes(4).toString('hex')}`,
      creatorId,
      creatorName: creator?.name || 'User',
      callType,
      activeUserIds: [],
      createdAt: Date.now(),
    };
    this.state.callLinks[link.code] = link;
    this.schedulePersist();
    return link;
  }

  public getCallLinks(userId: string): CallLink[] {
    return Object.values(this.state.callLinks)
      .filter((l) => l.creatorId === userId || l.activeUserIds.includes(userId))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  public getCallLinkByCode(code: string): CallLink | undefined {
    return this.state.callLinks[code];
  }

  // --- Stories (#90–#100) ---
  public createStory(params: {
    userId: string;
    type: 'text' | 'image' | 'video' | 'voice';
    text?: string;
    bgColor?: string;
    mediaUrl?: string;
    caption?: string;
    mentions?: string[];
    privacy: PrivacyRule;
  }): StoryItem {
    const now = Date.now();
    const story: StoryItem = {
      id: crypto.randomUUID(),
      userId: params.userId,
      type: params.type,
      text: params.text,
      bgColor: params.bgColor,
      mediaUrl: params.mediaUrl,
      caption: params.caption,
      mentions: params.mentions || [],
      privacy: params.privacy,
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
      viewers: [],
      reactions: [],
    };
    this.state.stories.push(story);
    this.persistNow();
    return story;
  }

  public getVisibleStories(viewerId: string): StoryItem[] {
    this.purgeExpiredStoriesAndOtps();
    const now = Date.now();
    return this.state.stories
      .filter((story) => {
        if (story.expiresAt <= now) return false;
        const author = this.state.users[story.userId];
        if (!author) return false;
        if (story.userId === viewerId) return true;
        return this.canViewRule(author, viewerId, story.privacy);
      })
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((story) => {
        const author = this.state.users[story.userId]!;
        const isOwner = story.userId === viewerId;
        return {
          ...story,
          viewers: isOwner ? story.viewers : [],
          reactions: isOwner ? story.reactions || [] : [],
          viewerCount: story.viewers.length,
          hasViewed: story.viewers.some((v) => v.userId === viewerId),
          author: this.buildPublicUserView(author, viewerId),
        };
      });
  }

  public recordStoryView(storyId: string, viewerId: string): StoryItem | null {
    this.purgeExpiredStoriesAndOtps();
    const story = this.state.stories.find((s) => s.id === storyId);
    if (!story) return null;
    if (story.userId === viewerId) return story;

    const author = this.state.users[story.userId];
    const viewer = this.state.users[viewerId];
    if (!author || !viewer) return null;

    const allowed = this.canViewRule(author, viewerId, story.privacy);
    if (!allowed) return null;

    if (!story.viewers.some((v) => v.userId === viewerId)) {
      const savedContact = this.getContactRecord(author.id, viewerId);
      const canPhoto = Boolean(savedContact) && this.canViewRule(viewer, author.id, viewer.privacy.profilePhoto);
      story.viewers.push({
        userId: viewerId,
        name: savedContact ? savedContact.savedName : formatBDPhoneDisplay(viewer.phone),
        phone: viewer.phone,
        avatarUrl: canPhoto ? viewer.avatarUrl : null,
        viewedAt: Date.now(),
      });
      this.schedulePersist();
    }
    return story;
  }

  public reactToStory(storyId: string, userId: string, emoji: string): StoryItem | null {
    const story = this.state.stories.find((s) => s.id === storyId);
    const user = this.state.users[userId];
    if (!story || !user) return null;
    if (!story.reactions) story.reactions = [];
    story.reactions.push({
      userId,
      name: user.name,
      emoji,
      createdAt: Date.now(),
    });
    this.schedulePersist();
    return story;
  }

  public deleteStory(storyId: string, userId: string): boolean {
    const idx = this.state.stories.findIndex((s) => s.id === storyId && s.userId === userId);
    if (idx < 0) return false;
    this.state.stories.splice(idx, 1);
    this.schedulePersist();
    return true;
  }

  // --- Uploads, Storage Management, Backup & Transfer ---
  public saveUpload(upload: StoredUpload): StoredUpload {
    this.state.uploads[upload.id] = upload;
    this.schedulePersist();
    return upload;
  }

  public getUpload(id: string): StoredUpload | undefined {
    return this.state.uploads[id];
  }

  public getStorageSummary(userId: string) {
    const userUploads = Object.values(this.state.uploads).filter((u) => u.uploaderId === userId);
    let imagesBytes = 0;
    let videosBytes = 0;
    let audioBytes = 0;
    let docsBytes = 0;
    for (const u of userUploads) {
      if (u.kind === 'image') imagesBytes += u.size;
      else if (u.kind === 'video') videosBytes += u.size;
      else if (u.kind === 'audio') audioBytes += u.size;
      else docsBytes += u.size;
    }
    const msgCount = this.state.messages.filter(
      (m) => (m.senderId === userId || m.receiverId === userId) && !m.deletedForUsers?.includes(userId),
    ).length;

    return {
      totalBytes: imagesBytes + videosBytes + audioBytes + docsBytes,
      imagesBytes,
      videosBytes,
      audioBytes,
      docsBytes,
      messageCount: msgCount,
      uploads: userUploads.sort((a, b) => b.createdAt - a.createdAt).slice(0, 60),
    };
  }

  public deleteUserUpload(userId: string, uploadId: string): boolean {
    const u = this.state.uploads[uploadId];
    if (!u || u.uploaderId !== userId) return false;
    const resolved = path.resolve(UPLOAD_DIR, u.diskFilename);
    if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    delete this.state.uploads[uploadId];
    for (const m of this.state.messages) {
      if (m.attachment?.id === uploadId) {
        m.attachment = undefined;
        if (!m.text) m.text = '[Media removed from storage]';
      }
    }
    this.schedulePersist();
    return true;
  }

  public buildBackupBundle(userId: string) {
    const user = this.state.users[userId];
    const contacts = this.getContactsForUser(userId);
    const groups = this.getGroupsForUser(userId);
    const groupIds = new Set(groups.map((g) => g.id));
    const messages = this.state.messages.filter(
      (m) =>
        !m.deletedForUsers?.includes(userId) &&
        (m.senderId === userId ||
          m.receiverId === userId ||
          (m.groupId && groupIds.has(m.groupId))),
    );

    const peerIds = new Set<string>();
    for (const c of contacts) peerIds.add(c.contactUserId);
    for (const g of groups) {
      for (const mid of g.memberIds) {
        if (mid !== userId) peerIds.add(mid);
      }
    }
    for (const m of messages) {
      if (m.senderId && m.senderId !== userId) peerIds.add(m.senderId);
      if (m.receiverId && m.receiverId !== userId) peerIds.add(m.receiverId);
    }

    const peers = Array.from(peerIds)
      .map((pid) => this.state.users[pid])
      .filter((u): u is UserProfile => Boolean(u))
      .map((u) => ({
        id: u.id,
        phone: u.phone,
        name: u.name,
        username: u.username,
        about: u.about,
        avatarUrl: u.avatarUrl,
      }));

    return {
      version: 2,
      exportedAt: Date.now(),
      user: user
        ? {
            id: user.id,
            phone: user.phone,
            name: user.name,
            about: user.about,
            username: user.username,
            links: user.links || [],
            avatarUrl: user.avatarUrl,
            lastSeen: user.lastSeen,
            privacy: user.privacy,
            chatTheme: user.chatTheme,
            globalWallpaper: user.globalWallpaper,
            notificationPrefs: user.notificationPrefs,
            mediaPrefs: user.mediaPrefs,
            blockedUserIds: user.blockedUserIds,
            mutedStatusUserIds: user.mutedStatusUserIds,
            chatPrefs: user.chatPrefs,
            stickers: user.stickers,
          }
        : null,
      peers,
      contacts: contacts.map((c) => ({
        phone: c.phone,
        savedName: c.savedName,
        contactUserId: c.contactUserId,
      })),
      groups,
      messages,
    };
  }

  public restoreBackupBundle(
    userId: string,
    bundle: {
      user?: Partial<UserProfile> | null;
      peers?: Array<{
        id: string;
        phone: string;
        name: string;
        username?: string;
        about?: string;
        avatarUrl?: string | null;
      }>;
      contacts?: Array<{ phone: string; savedName: string; contactUserId?: string }>;
      groups?: Array<Partial<GroupChat> & { id: string; name: string }>;
      messages?: ChatMessage[];
    },
    opts?: { restoreDeletedForMe?: boolean; restoreSettings?: boolean },
  ): { restoredMessages: number; restoredContacts: number; restoredGroups: number } {
    const user = this.state.users[userId];
    if (user && bundle.user) {
      if (bundle.user.name && (user.name.startsWith('User ') || user.name === user.phone)) {
        user.name = bundle.user.name;
      }
      if (bundle.user.about && (!user.about || user.about === 'Hey there! I am using Mishkat Wire Chat.')) {
        user.about = bundle.user.about;
      }
      if (Array.isArray(bundle.user.links) && (!user.links || user.links.length === 0)) {
        user.links = bundle.user.links;
      }
      if (
        bundle.user.avatarUrl &&
        !this.isMediaUrlMissing(bundle.user.avatarUrl) &&
        (!user.avatarUrl || this.isMediaUrlMissing(user.avatarUrl))
      ) {
        user.avatarUrl = bundle.user.avatarUrl;
      }
      // Never auto-overwrite live user preferences/privacy with stale backup snapshots!
      // Only fill missing fields or apply if explicitly requested during a full settings restore.
      if (opts?.restoreSettings) {
        if (bundle.user.chatTheme) user.chatTheme = bundle.user.chatTheme;
        if (bundle.user.globalWallpaper) user.globalWallpaper = bundle.user.globalWallpaper;
        if (bundle.user.privacy) user.privacy = bundle.user.privacy;
        if (bundle.user.notificationPrefs) user.notificationPrefs = bundle.user.notificationPrefs;
        if (bundle.user.mediaPrefs) user.mediaPrefs = bundle.user.mediaPrefs;
      } else {
        if (!user.chatTheme && bundle.user.chatTheme) user.chatTheme = bundle.user.chatTheme;
        if (!user.globalWallpaper && bundle.user.globalWallpaper) {
          user.globalWallpaper = bundle.user.globalWallpaper;
        }
      }
      if (bundle.user.chatPrefs && typeof bundle.user.chatPrefs === 'object') {
        user.chatPrefs = { ...bundle.user.chatPrefs, ...user.chatPrefs };
      }
      if (bundle.user.stickers && user.stickers.length === 0) {
        user.stickers = bundle.user.stickers;
      }
    }

    // Map old user IDs to current user IDs by phone (preserves original IDs when recreating peers on a reset server)
    const idMap = new Map<string, string>();
    if (bundle.user?.id) {
      idMap.set(bundle.user.id, userId);
    }

    for (const p of bundle.peers || []) {
      if (!p?.phone) continue;
      let target = this.getUserByPhone(p.phone);
      if (!target) {
        target = this.findOrCreateUser(p.phone, p.name, {
          preferredId: p.id,
          username: p.username,
          about: p.about,
          avatarUrl: p.avatarUrl ?? null,
        }).user;
      }
      if (p.id) {
        idMap.set(p.id, target.id);
      }
    }

    let restoredContacts = 0;
    for (const c of bundle.contacts || []) {
      if (!c?.phone) continue;
      let target = this.getUserByPhone(c.phone);
      if (!target && c.savedName) {
        target = this.findOrCreateUser(c.phone, c.savedName, {
          preferredId: c.contactUserId,
        }).user;
      }
      if (target && target.id !== userId) {
        if (c.contactUserId) idMap.set(c.contactUserId, target.id);
        this.upsertContact(userId, target, c.savedName);
        restoredContacts += 1;
      }
    }

    let restoredGroups = 0;
    const restoredGroupIds = new Set<string>();
    for (const g of bundle.groups || []) {
      if (!g?.id || !g.name) continue;
      restoredGroupIds.add(g.id);
      if (!this.state.groups[g.id]) {
        const mappedMembers = Array.from(
          new Set(
            [userId, ...(Array.isArray(g.memberIds) ? g.memberIds.map((mid) => idMap.get(mid) || mid) : [])].filter(
              Boolean,
            ),
          ),
        );
        const mappedAdmins = Array.from(
          new Set(
            (Array.isArray(g.adminIds) ? g.adminIds.map((aid) => idMap.get(aid) || aid) : [userId]).filter(
              Boolean,
            ),
          ),
        );
        this.state.groups[g.id] = {
          id: g.id,
          name: g.name,
          description: g.description || '',
          avatarUrl: g.avatarUrl ?? null,
          creatorId: (g.creatorId && (idMap.get(g.creatorId) || g.creatorId)) || userId,
          adminIds: mappedAdmins.length > 0 ? mappedAdmins : [userId],
          memberIds: mappedMembers,
          pendingMemberIds: [],
          inviteCode: g.inviteCode || crypto.randomBytes(6).toString('hex'),
          announcementOnly: Boolean(g.announcementOnly),
          permissions: g.permissions || defaultGroupPermissions(),
          communityId: g.communityId || undefined,
          voiceChatActiveIds: [],
          disappearingMs: typeof g.disappearingMs === 'number' ? g.disappearingMs : 0,
          createdAt: g.createdAt || Date.now(),
        };
        restoredGroups += 1;
      } else if (!this.state.groups[g.id].memberIds.includes(userId)) {
        this.state.groups[g.id].memberIds.push(userId);
      }
    }

    let restoredMessages = 0;
    const existingById = new Map<string, ChatMessage>(this.state.messages.map((m) => [m.id, m]));
    for (const rawMsg of bundle.messages || []) {
      if (!rawMsg || typeof rawMsg.id !== 'string') continue;
      const mappedSender = idMap.get(rawMsg.senderId) || rawMsg.senderId;
      const mappedReceiver = rawMsg.receiverId ? idMap.get(rawMsg.receiverId) || rawMsg.receiverId : '';
      const isParticipant =
        mappedSender === userId ||
        mappedReceiver === userId ||
        Boolean(rawMsg.groupId && (this.state.groups[rawMsg.groupId]?.memberIds.includes(userId) || restoredGroupIds.has(rawMsg.groupId)));

      if (!isParticipant) continue;

      const existing = existingById.get(rawMsg.id);
      if (existing) {
        if (opts?.restoreDeletedForMe && existing.deletedForUsers?.includes(userId)) {
          existing.deletedForUsers = existing.deletedForUsers.filter((uid) => uid !== userId);
          restoredMessages += 1;
        }
        continue;
      }

      const restoredMsg: ChatMessage = {
        ...rawMsg,
        senderId: mappedSender,
        receiverId: mappedReceiver,
        deletedForUsers: opts?.restoreDeletedForMe
          ? (rawMsg.deletedForUsers || []).filter((uid) => uid !== userId)
          : rawMsg.deletedForUsers,
      };
      this.state.messages.push(restoredMsg);
      existingById.set(restoredMsg.id, restoredMsg);
      restoredMessages += 1;
    }
    this.state.messages.sort((a, b) => a.createdAt - b.createdAt);
    this.persistNow();
    return { restoredMessages, restoredContacts, restoredGroups };
  }

  public createTransferCode(userId: string): ChatTransferBundle {
    const code = String(crypto.randomInt(100000, 999999));
    const entry: ChatTransferBundle = {
      code,
      userId,
      expiresAt: Date.now() + 10 * 60 * 1000,
    };
    this.state.transferBundles[code] = entry;
    this.schedulePersist();
    return entry;
  }

  public claimTransferCode(
    code: string,
    targetUserId: string,
  ): { ok: boolean; bundle?: ReturnType<ChatStore['buildBackupBundle']>; error?: string } {
    const clean = code.replace(/\D/g, '');
    const entry = this.state.transferBundles[clean];
    if (!entry || entry.expiresAt <= Date.now()) {
      return { ok: false, error: 'Transfer code expired or invalid.' };
    }
    const sourceBundle = this.buildBackupBundle(entry.userId);
    delete this.state.transferBundles[clean];
    if (entry.userId === targetUserId) {
      return { ok: true, bundle: sourceBundle };
    }
    this.restoreBackupBundle(targetUserId, sourceBundle);
    return { ok: true, bundle: sourceBundle };
  }

  // --- Web Push Subscriptions & VAPID Keys ---
  public getVapidKeys(): VapidKeyPair | undefined {
    return this.state.vapidKeys;
  }

  public setVapidKeys(keys: VapidKeyPair): void {
    this.state.vapidKeys = keys;
    this.persistNow();
  }

  public savePushSubscription(userId: string, sub: PushSubscriptionRecord): void {
    if (!this.state.pushSubscriptions) {
      this.state.pushSubscriptions = {};
    }
    const list = this.state.pushSubscriptions[userId] || [];
    const filtered = list.filter((s) => s.endpoint !== sub.endpoint);
    filtered.push(sub);
    this.state.pushSubscriptions[userId] = filtered.slice(-10);
    this.persistNow();
  }

  public removePushSubscription(userId: string, endpoint: string): void {
    const list = this.state.pushSubscriptions?.[userId];
    if (!list) return;
    const next = list.filter((s) => s.endpoint !== endpoint);
    if (next.length !== list.length) {
      this.state.pushSubscriptions[userId] = next;
      this.persistNow();
    }
  }

  public getPushSubscriptionsForUser(userId: string): PushSubscriptionRecord[] {
    return this.state.pushSubscriptions?.[userId] || [];
  }

  public saveFcmToken(userId: string, fcmToken: string, platform = 'android'): void {
    const cleanToken = fcmToken.trim();
    if (!cleanToken) return;
    if (!this.state.fcmTokens) this.state.fcmTokens = {};
    // Remove token from any previous user on the same device to avoid cross-account notifications
    for (const [uid, list] of Object.entries(this.state.fcmTokens)) {
      if (uid !== userId && list.some((entry) => entry.token === cleanToken)) {
        this.state.fcmTokens[uid] = list.filter((entry) => entry.token !== cleanToken);
      }
    }
    const list = this.state.fcmTokens[userId] || [];
    const filtered = list.filter((entry) => entry.token !== cleanToken);
    filtered.push({ token: cleanToken, platform, updatedAt: Date.now() });
    this.state.fcmTokens[userId] = filtered.slice(-8);
    this.persistNow();
  }

  public removeFcmToken(userId: string, fcmToken: string): void {
    const list = this.state.fcmTokens?.[userId];
    if (!list) return;
    const next = list.filter((entry) => entry.token !== fcmToken);
    if (next.length !== list.length) {
      this.state.fcmTokens![userId] = next;
      this.persistNow();
    }
  }

  public getFcmTokensForUser(userId: string): string[] {
    return (this.state.fcmTokens?.[userId] || []).map((entry) => entry.token);
  }

  // --- Per-Phone Daily Automatic Backup Vault ---
  public saveDailyBackupForUser(
    userId: string,
    opts?: { force?: boolean },
  ): DailyBackupSummary | null {
    const user = this.state.users[userId];
    if (!user) return null;
    const now = Date.now();
    const dateKey = new Date(now).toISOString().slice(0, 10);
    const existingArchive = this.loadPhoneDailyArchive(user.phone);
    const existingToday = existingArchive?.dailyCheckpoints.find((c) => c.dateKey === dateKey);

    const bundle = this.buildBackupBundle(userId);
    if (
      !opts?.force &&
      existingToday &&
      now - existingToday.savedAt < 5 * 60 * 1000 &&
      existingToday.bundle.messages.length >= bundle.messages.length &&
      existingToday.bundle.contacts.length >= bundle.contacts.length
    ) {
      return {
        dateKey,
        savedAt: existingToday.savedAt,
        messageCount: existingToday.bundle.messages.length,
        contactCount: existingToday.bundle.contacts.length,
        groupCount: existingToday.bundle.groups.length,
        hasAvatar: Boolean(existingToday.bundle.user?.avatarUrl),
      };
    }

    // Preserve previous permanent inline avatar if live user somehow had none
    if (bundle.user && !bundle.user.avatarUrl && existingArchive?.latestBundle?.user?.avatarUrl) {
      if (!this.isMediaUrlMissing(existingArchive.latestBundle.user.avatarUrl)) {
        bundle.user.avatarUrl = existingArchive.latestBundle.user.avatarUrl;
      }
    }

    const prevCheckpoints = (existingArchive?.dailyCheckpoints || []).filter(
      (c) => c.dateKey !== dateKey,
    );
    const nextCheckpoints = [
      { dateKey, savedAt: now, bundle },
      ...prevCheckpoints,
    ]
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 30);

    const archivePayload = {
      phone: user.phone,
      latestDateKey: dateKey,
      updatedAt: now,
      latestBundle: bundle,
      dailyCheckpoints: nextCheckpoints,
    };

    try {
      fs.mkdirSync(DAILY_BACKUP_DIR, { recursive: true });
      const targetPath = this.getDailyArchivePath(user.phone);
      const tmpPath = `${targetPath}.${process.pid}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(archivePayload), 'utf8');
      fs.renameSync(tmpPath, targetPath);
    } catch {
      // Non-fatal
    }

    return {
      dateKey,
      savedAt: now,
      messageCount: bundle.messages.length,
      contactCount: bundle.contacts.length,
      groupCount: bundle.groups.length,
      hasAvatar: Boolean(bundle.user?.avatarUrl),
    };
  }

  public getDailyBackupStatus(userId: string): {
    latestDateKey: string | null;
    updatedAt: number | null;
    checkpoints: DailyBackupSummary[];
  } {
    const user = this.state.users[userId];
    if (!user) return { latestDateKey: null, updatedAt: null, checkpoints: [] };
    const archive = this.loadPhoneDailyArchive(user.phone);
    if (!archive) return { latestDateKey: null, updatedAt: null, checkpoints: [] };
    return {
      latestDateKey: archive.latestDateKey || null,
      updatedAt: archive.updatedAt || null,
      checkpoints: (archive.dailyCheckpoints || []).map((c) => ({
        dateKey: c.dateKey,
        savedAt: c.savedAt,
        messageCount: c.bundle?.messages?.length || 0,
        contactCount: c.bundle?.contacts?.length || 0,
        groupCount: c.bundle?.groups?.length || 0,
        hasAvatar: Boolean(c.bundle?.user?.avatarUrl),
      })),
    };
  }

  public restoreDailyCheckpoint(
    userId: string,
    dateKey?: string,
  ): { restoredMessages: number; restoredContacts: number; restoredGroups: number } {
    const user = this.state.users[userId];
    if (!user) return { restoredMessages: 0, restoredContacts: 0, restoredGroups: 0 };
    const archive = this.loadPhoneDailyArchive(user.phone);
    if (!archive) return { restoredMessages: 0, restoredContacts: 0, restoredGroups: 0 };
    const target = dateKey
      ? archive.dailyCheckpoints.find((c) => c.dateKey === dateKey)?.bundle
      : archive.latestBundle;
    if (!target) return { restoredMessages: 0, restoredContacts: 0, restoredGroups: 0 };
    return this.restoreBackupBundle(userId, target, { restoreDeletedForMe: true });
  }

  public autoRestorePhoneArchiveIfNeeded(userId: string): {
    restoredMessages: number;
    restoredContacts: number;
    restoredGroups: number;
  } {
    const user = this.state.users[userId];
    if (!user) return { restoredMessages: 0, restoredContacts: 0, restoredGroups: 0 };
    const archive = this.loadPhoneDailyArchive(user.phone);
    if (!archive?.latestBundle) {
      return { restoredMessages: 0, restoredContacts: 0, restoredGroups: 0 };
    }
    return this.restoreBackupBundle(userId, archive.latestBundle, {
      restoreDeletedForMe: false,
    });
  }
}

export const chatStore = new ChatStore();
