import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import * as webpush from 'web-push';
import { WebSocket, WebSocketServer } from 'ws';
import { askWireAi, answerGuideQuestion, translateMessageText } from './server/ai.ts';
import { isFcmConfigured, sendFcmToTokens } from './server/fcm.ts';
import {
  ADMIN_CONTROL_PHONE,
  UPLOAD_DIR,
  chatStore,
  createDefaultMediaPrefs,
  createDefaultNotifications,
  createDefaultPrivacy,
} from './server/store.ts';
import type {
  CallRecord,
  ChatMessage,
  MessageAttachment,
  MessageContactCard,
  MessageEvent,
  MessageLocation,
  MessagePoll,
  MessageReplyPreview,
  PrivacySettings,
  UserProfile,
} from './src/types/chat.ts';
import { normalizeBDPhone } from './src/utils/phone.ts';

dotenv.config();

const PORT =
  process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? Number(process.env.DEFAULT_APP_PORT) || 3000
    : Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25MB
const SESSION_COOKIE_NAME = 'mishkat_session';
const DIRECT_SESSION_COOKIE_NAME = 'mishkat_session_direct';
const SESSION_MAX_AGE_SECONDS = 10 * 365 * 24 * 60 * 60; // 10 years (until logout/uninstall)

const resumeChallenges = new Map<string, number>();

function computeJwkThumbprintServer(jwk: Record<string, unknown>): string {
  const canonical = JSON.stringify({
    crv: typeof jwk.crv === 'string' ? jwk.crv : '',
    kty: typeof jwk.kty === 'string' ? jwk.kty : '',
    x: typeof jwk.x === 'string' ? jwk.x : '',
    y: typeof jwk.y === 'string' ? jwk.y : '',
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
  '.mov',
  '.mp3',
  '.ogg',
  '.wav',
  '.m4a',
  '.pdf',
  '.zip',
  '.rar',
  '.7z',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.csv',
]);

function classifyAttachmentKind(mimeType: string, ext: string): MessageAttachment['kind'] {
  if (mimeType.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) {
    return 'image';
  }
  if (mimeType.startsWith('video/') || ['.mp4', '.webm', '.mov'].includes(ext)) {
    return 'video';
  }
  if (mimeType.startsWith('audio/') || ['.mp3', '.ogg', '.wav', '.m4a'].includes(ext)) {
    return 'audio';
  }
  return 'document';
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported or blocked file type.'));
      return;
    }
    cb(null, true);
  },
});

interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  const origin = String(req.headers.origin || '').toLowerCase();
  const referer = String(req.headers.referer || '').toLowerCase();
  if (origin.startsWith('https://') || referer.startsWith('https://')) {
    return true;
  }
  const fwdHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (fwdHost.endsWith('.run.app') || fwdHost.endsWith('.web.app') || fwdHost.endsWith('.firebaseapp.com')) {
    return true;
  }
  return false;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const secure = isSecureRequest(req);
  const cookies = [
    `${DIRECT_SESSION_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
  ];
  if (secure) {
    cookies.push(
      `${SESSION_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`,
    );
  }
  res.setHeader('Set-Cookie', cookies);
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const cookies = [
    `${DIRECT_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
  ];
  if (secure) {
    cookies.push(
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned`,
    );
  }
  res.setHeader('Set-Cookie', cookies);
}

function extractAuthToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[DIRECT_SESSION_COOKIE_NAME] || cookies[SESSION_COOKIE_NAME] || null;
}

function verifyCsrfIfCookieAuth(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (hasBearer) {
    next();
    return;
  }
  const xrw = req.headers['x-requested-with'];
  if (xrw === 'XMLHttpRequest') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // Invalid origin URL
    }
  }
  // Allow login/logout even without prior session cookie if XMLHttpRequest or same-origin absent in curl
  if (!req.headers.cookie) {
    next();
    return;
  }
  res.status(403).json({ error: 'CSRF validation failed.' });
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractAuthToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const user = chatStore.getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }
  req.user = user;
  req.authToken = token;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.phone !== ADMIN_CONTROL_PHONE) {
    res.status(403).json({ error: 'Only Admin (+8801618071324) can access this control.' });
    return;
  }
  next();
}

const ipRequestBuckets = new Map<string, number[]>();

function checkIpRateLimit(
  req: Request,
  bucketKey: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  const ip =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.socket.remoteAddress) || 'unknown';
  const key = `${bucketKey}:${ip}`;
  const now = Date.now();
  const recent = (ipRequestBuckets.get(key) || []).filter((ts) => ts > now - windowMs);
  if (recent.length >= maxRequests) {
    ipRequestBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  ipRequestBuckets.set(key, recent);
  return true;
}

function validatePrivacyRule(rule: unknown): boolean {
  if (!rule || typeof rule !== 'object') return false;
  const r = rule as { scope?: unknown; selectedIds?: unknown };
  if (!['everyone', 'contacts', 'nobody', 'selected'].includes(String(r.scope))) return false;
  if (!Array.isArray(r.selectedIds)) return false;
  return r.selectedIds.every((id) => typeof id === 'string');
}

const userSockets = new Map<string, Set<WebSocket>>();
const socketForegroundState = new WeakMap<WebSocket, boolean>();
const socketLastActivityAt = new WeakMap<WebSocket, number>();
const lastAwayTimestampByUser = new Map<string, number>();

function countForegroundSockets(userId: string): number {
  const sockets = userSockets.get(userId);
  if (!sockets) return 0;
  let active = 0;
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN && socketForegroundState.get(sock) === true) {
      active += 1;
    }
  }
  return active;
}

interface ActiveCallState {
  callId: string;
  callerId: string;
  receiverId: string;
  callType: 'audio' | 'video';
  startedAt: number;
  answeredAt?: number;
}
const activeCalls = new Map<string, ActiveCallState>();
const pendingCallDisconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearPendingCallTimersForUser(userId: string): void {
  const prefix = `:${userId}`;
  for (const [key, timer] of pendingCallDisconnectTimers.entries()) {
    if (key.endsWith(prefix)) {
      clearTimeout(timer);
      pendingCallDisconnectTimers.delete(key);
    }
  }
}

function clearPendingCallTimersForCall(callId: string): void {
  const prefix = `${callId}:`;
  for (const [key, timer] of pendingCallDisconnectTimers.entries()) {
    if (key.startsWith(prefix)) {
      clearTimeout(timer);
      pendingCallDisconnectTimers.delete(key);
    }
  }
}

interface ActiveGroupCall {
  callId: string;
  groupId: string;
  callType: 'audio' | 'video';
  initiatorId: string;
  participantIds: Set<string>;
  startedAt: number;
}
const activeGroupCalls = new Map<string, ActiveGroupCall>();

function sanitizeVapidKey(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/\s+/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function initVapidKeys(): { publicKey: string; privateKey: string } {
  const envPublic = sanitizeVapidKey(process.env.VAPID_PUBLIC_KEY);
  const envPrivate = sanitizeVapidKey(process.env.VAPID_PRIVATE_KEY);
  if (envPublic && envPrivate) {
    try {
      webpush.setVapidDetails('mailto:notifications@mishkatwire.local', envPublic, envPrivate);
      return { publicKey: envPublic, privateKey: envPrivate };
    } catch (err) {
      console.warn(
        'Configured VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY failed validation; falling back to stored VAPID keys:',
        err instanceof Error ? err.message : String(err),
      );
    }
  }
  let keys = chatStore.getVapidKeys();
  if (keys?.publicKey && keys?.privateKey) {
    try {
      webpush.setVapidDetails(
        'mailto:notifications@mishkatwire.local',
        keys.publicKey,
        keys.privateKey,
      );
      return keys;
    } catch {
      keys = undefined;
    }
  }
  keys = webpush.generateVAPIDKeys();
  chatStore.setVapidKeys(keys);
  webpush.setVapidDetails('mailto:notifications@mishkatwire.local', keys.publicKey, keys.privateKey);
  return keys;
}

const VAPID_KEYS = initVapidKeys();

const PUSH_AVATAR_SECRET = crypto
  .createHash('sha256')
  .update(`mw-push-avatar:${VAPID_KEYS.privateKey}`)
  .digest();

function computePushAvatarSig(entityId: string): string {
  return crypto
    .createHmac('sha256', PUSH_AVATAR_SECRET)
    .update(entityId)
    .digest('hex')
    .slice(0, 24);
}

function verifyPushAvatarSig(entityId: string, providedSig: string): boolean {
  const expected = computePushAvatarSig(entityId);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(providedSig || ''), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function buildPushAvatarPath(
  kind: 'user' | 'group',
  entityId: string,
  rawAvatarUrl?: string | null,
): string {
  if (!rawAvatarUrl) return '/pwa-192x192.png';
  if (
    (rawAvatarUrl.startsWith('https://') || rawAvatarUrl.startsWith('http://')) &&
    rawAvatarUrl.length <= 220
  ) {
    return rawAvatarUrl;
  }
  const routeKind = kind === 'group' ? 'group-avatar' : 'avatar';
  return `/api/push/${routeKind}/${encodeURIComponent(entityId)}/${computePushAvatarSig(entityId)}`;
}

async function sendWebPushToUser(
  userId: string,
  payload: {
    title: string;
    body: string;
    icon?: string | null;
    tag?: string;
    msgId?: string;
    peerId?: string;
    groupId?: string;
    callId?: string;
    callType?: 'audio' | 'video';
    kind?: 'message' | 'call' | 'missed_call';
  },
): Promise<{
  sent: number;
  failed: number;
  subscriptionCount: number;
  fcmConfigured: boolean;
  fcmSent: number;
  fcmFailed: number;
}> {
  const subs = chatStore.getPushSubscriptionsForUser(userId);
  const fcmTokens = chatStore.getFcmTokensForUser(userId);
  const fcmConfigured = isFcmConfigured();
  if (subs.length === 0 && fcmTokens.length === 0) {
    return {
      sent: 0,
      failed: 0,
      subscriptionCount: 0,
      fcmConfigured,
      fcmSent: 0,
      fcmFailed: 0,
    };
  }

  // Group notifications per chat/call so Android & browsers update the existing alert instead of duplicating!
  const kind = payload.kind || 'message';
  const defaultTag =
    kind === 'call' && payload.callId
      ? `call:${payload.callId}`
      : kind === 'missed_call' && payload.peerId
        ? `missed:${payload.peerId}`
        : payload.groupId
          ? `group:${payload.groupId}`
          : payload.peerId
            ? `dm:${payload.peerId}`
            : `mishkat-wire:${payload.msgId || payload.callId || 'general'}`;
  const finalTag = payload.tag || defaultTag;

  // Never embed large inline data:image URLs inside the 4KB FCM Web Push payload!
  let resolvedIcon = payload.icon || '/pwa-192x192.png';
  if (resolvedIcon.startsWith('data:') || resolvedIcon.length > 220) {
    if (payload.peerId) {
      resolvedIcon = buildPushAvatarPath('user', payload.peerId, resolvedIcon);
    } else if (payload.groupId) {
      resolvedIcon = buildPushAvatarPath('group', payload.groupId, resolvedIcon);
    } else {
      resolvedIcon = '/pwa-192x192.png';
    }
  }

  const dataStr = JSON.stringify({
    title: String(payload.title || 'MISKAT WIRE').slice(0, 80),
    body: String(payload.body || 'New message received').slice(0, 180),
    icon: resolvedIcon,
    tag: finalTag,
    peerId: payload.peerId,
    groupId: payload.groupId,
    callId: payload.callId,
    callType: payload.callType,
    kind,
    timestamp: Date.now(),
  });

  let sent = 0;
  let failed = 0;

  const webPushPromise = Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          dataStr,
          { TTL: 86400, urgency: 'high' },
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const status = (err as { statusCode?: number; body?: string })?.statusCode;
        const errBody = (err as { body?: string })?.body;
        if (status === 404 || status === 410 || status === 401 || status === 403) {
          chatStore.removePushSubscription(userId, sub.endpoint);
        } else {
          console.warn(
            `WebPush failed (${status ?? 'unknown'}) for user ${userId}: ${String(errBody || '').slice(0, 120)}`,
          );
        }
      }
    }),
  );

  const fcmPromise =
    fcmTokens.length > 0 && fcmConfigured
      ? sendFcmToTokens(fcmTokens, {
          title: payload.title,
          body: payload.body,
          tag: finalTag,
          kind,
          peerId: payload.peerId,
          groupId: payload.groupId,
          callId: payload.callId,
          callType: payload.callType,
          iconUrl: resolvedIcon,
        }).then((res) => {
          for (const badToken of res.invalidTokens) {
            chatStore.removeFcmToken(userId, badToken);
          }
          return res;
        })
      : Promise.resolve({ configured: fcmConfigured, sent: 0, failed: 0, invalidTokens: [] });

  const [, fcmResult] = await Promise.all([webPushPromise, fcmPromise]);
  return {
    sent,
    failed,
    subscriptionCount: chatStore.getPushSubscriptionsForUser(userId).length,
    fcmConfigured: fcmResult.configured,
    fcmSent: fcmResult.sent,
    fcmFailed: fcmResult.failed,
  };
}

function formatMessagePushPreview(msg: ChatMessage): string {
  if (msg.text.trim()) return msg.text.trim().slice(0, 180);
  if (msg.attachment) {
    if (msg.attachment.isVoiceNote) return '🎤 Voice message';
    if (msg.attachment.isVideoNote) return '🎥 Video message';
    if (msg.attachment.kind === 'image') return '📷 Photo';
    if (msg.attachment.kind === 'video') return '🎬 Video';
    if (msg.attachment.kind === 'audio') return '🎵 Audio';
    return `📄 ${msg.attachment.originalName || 'Document'}`;
  }
  if (msg.location) return '📍 Location';
  if (msg.contactCard) return `👤 Contact: ${msg.contactCard.name}`;
  if (msg.poll) return `📊 Poll: ${msg.poll.question}`;
  if (msg.event) return `📅 Event: ${msg.event.title}`;
  if (msg.sticker) return 'Sticker';
  if (msg.gif) return 'GIF';
  return 'New message';
}

function sendToUser(userId: string, payload: unknown): boolean {
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) return false;
  const serialized = JSON.stringify(payload);
  let delivered = false;
  for (const sock of Array.from(sockets)) {
    if (sock.readyState !== WebSocket.OPEN) {
      sockets.delete(sock);
      continue;
    }
    try {
      sock.send(serialized);
      delivered = true;
    } catch {
      sockets.delete(sock);
      try {
        sock.terminate();
      } catch {
        // Ignore termination failure on broken socket
      }
    }
  }
  if (sockets.size === 0) {
    userSockets.delete(userId);
    const awayTs = lastAwayTimestampByUser.get(userId);
    const changed = chatStore.syncOnlineSocketCount(userId, 0, awayTs);
    if (changed) {
      broadcastPresenceForUser(userId);
    }
  }
  return delivered;
}

function dispatchMessageAndNotify(
  senderId: string,
  input: {
    id?: string;
    receiverId?: string;
    groupId?: string;
    text?: string;
    attachment?: MessageAttachment;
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
  },
): { ok: true; message: ChatMessage } | { ok: false; status: number; error: string } {
  const text = typeof input.text === 'string' ? input.text.slice(0, 4000) : '';
  const hasPayload = Boolean(
    text.trim() ||
      input.attachment ||
      input.location ||
      input.contactCard ||
      input.sticker ||
      input.gif ||
      input.poll ||
      input.event,
  );
  if (!hasPayload) {
    return { ok: false, status: 400, error: 'Message content cannot be empty.' };
  }

  const senderUser = chatStore.getUserById(senderId);
  if (!senderUser) {
    return { ok: false, status: 404, error: 'Sender not found.' };
  }

  const isDuplicate = Boolean(input.id && chatStore.getMessageById(input.id));

  if (input.groupId) {
    const grp = chatStore.getGroup(input.groupId);
    if (!grp || !grp.memberIds.includes(senderId)) {
      return { ok: false, status: 404, error: 'Group not found.' };
    }
    if (grp.permissions.sendMessages === 'admins' && !grp.adminIds.includes(senderId)) {
      return { ok: false, status: 403, error: 'Only admins can send messages in this group.' };
    }

    const created = chatStore.createMessage({
      id: input.id,
      senderId,
      receiverId: '',
      groupId: input.groupId,
      text,
      attachment: input.attachment,
      location: input.location,
      contactCard: input.contactCard,
      sticker: input.sticker,
      gif: input.gif,
      poll: input.poll,
      event: input.event,
      replyTo: input.replyTo,
      forwarded: input.forwarded,
      mentions: input.mentions,
      viewOnce: input.viewOnce,
      disappearingMs: grp.disappearingMs,
    });

    if (!isDuplicate) {
      if (senderUser.chatPrefs[`group:${grp.id}`]?.draft) {
        chatStore.updateChatPref(senderId, `group:${grp.id}`, { draft: '' });
      }
      const preview = formatMessagePushPreview(created);
      for (const memberId of grp.memberIds) {
        sendToUser(memberId, {
          type: 'message:new',
          message: created,
          senderAvatarUrl: senderUser.avatarUrl,
        });
        if (memberId !== senderId) {
          const member = chatStore.getUserById(memberId);
          const pref = member?.chatPrefs[`group:${grp.id}`];
          const isMuted = pref?.mutedUntil && pref.mutedUntil > Date.now();
          if (member && !isMuted && member.notificationPrefs.groupNotifications !== false) {
            const body =
              member.notificationPrefs.preview === false
                ? 'New group message'
                : `${senderUser.name}: ${preview}`;
            const pushIcon = senderUser.avatarUrl
              ? buildPushAvatarPath('user', senderId, senderUser.avatarUrl)
              : buildPushAvatarPath('group', grp.id, grp.avatarUrl);
            void sendWebPushToUser(memberId, {
              title: grp.name,
              body,
              icon: pushIcon,
              msgId: created.id,
              groupId: grp.id,
              kind: 'message',
            });
          }
        }
      }
    }
    return { ok: true, message: created };
  }

  const receiverId = typeof input.receiverId === 'string' ? input.receiverId : '';
  const receiver = receiverId ? chatStore.getUserById(receiverId) : undefined;
  if (!receiver) {
    return { ok: false, status: 404, error: 'Recipient not found.' };
  }
  if (chatStore.isBlockedEitherWay(senderId, receiverId)) {
    return { ok: false, status: 403, error: 'Cannot message a blocked contact.' };
  }

  const disappearingMs = senderUser.chatPrefs[receiverId]?.disappearingMs || 0;
  const created = chatStore.createMessage({
    id: input.id,
    senderId,
    receiverId,
    text,
    attachment: input.attachment,
    location: input.location,
    contactCard: input.contactCard,
    sticker: input.sticker,
    gif: input.gif,
    poll: input.poll,
    event: input.event,
    replyTo: input.replyTo,
    forwarded: input.forwarded,
    mentions: input.mentions,
    viewOnce: input.viewOnce,
    disappearingMs,
  });

  if (!isDuplicate) {
    if (senderUser.chatPrefs[receiverId]?.draft) {
      chatStore.updateChatPref(senderId, receiverId, { draft: '' });
    }
    sendToUser(senderId, { type: 'message:new', message: created });

    let finalMsg = created;
    if (receiverId === senderId) {
      finalMsg = chatStore.markMessageDelivered(created.id) || created;
      chatStore.markConversationSeen(senderId, senderId);
      sendToUser(senderId, {
        type: 'message:status',
        messageId: finalMsg.id,
        status: 'seen',
        deliveredAt: finalMsg.deliveredAt,
        seenAt: finalMsg.seenAt || Date.now(),
      });
      return { ok: true, message: finalMsg };
    }

    const senderViewForPush = chatStore.buildPublicUserView(senderUser, receiverId);
    const deliveredViaWs = sendToUser(receiverId, {
      type: 'message:new',
      message: created,
      senderAvatarUrl: senderViewForPush.avatarUrl,
    });
    if (deliveredViaWs && countForegroundSockets(receiverId) > 0) {
      finalMsg = chatStore.markMessageDelivered(created.id) || created;
      sendToUser(senderId, {
        type: 'message:status',
        messageId: finalMsg.id,
        status: 'delivered',
        deliveredAt: finalMsg.deliveredAt,
      });
    }

    const recPref = receiver.chatPrefs[senderId];
    const isMuted = recPref?.mutedUntil && recPref.mutedUntil > Date.now();
    if (!isMuted && receiver.notificationPrefs.messageNotifications !== false) {
      const preview = formatMessagePushPreview(finalMsg);
      const body = receiver.notificationPrefs.preview === false ? 'New message received' : preview;
      void sendWebPushToUser(receiverId, {
        title: senderViewForPush.name,
        body,
        icon: buildPushAvatarPath('user', senderId, senderViewForPush.avatarUrl),
        msgId: finalMsg.id,
        peerId: senderId,
        kind: 'message',
      });
    }
    chatStore.saveDailyBackupForUser(senderId);
    chatStore.saveDailyBackupForUser(receiverId);
    return { ok: true, message: finalMsg };
  }

  chatStore.saveDailyBackupForUser(senderId);
  return { ok: true, message: created };
}

function broadcastPresenceForUser(subjectUserId: string): void {
  const subject = chatStore.getUserById(subjectUserId);
  if (!subject) return;

  for (const [viewerId] of userSockets) {
    if (viewerId === subjectUserId) continue;
    const view = chatStore.buildPublicUserView(subject, viewerId);
    sendToUser(viewerId, {
      type: 'presence:update',
      userId: subjectUserId,
      isOnline: view.isOnline,
      lastSeen: view.lastSeen,
      avatarUrl: view.avatarUrl,
    });
  }
}

function broadcastMessageUpdate(msg: ChatMessage): void {
  if (msg.groupId) {
    const grp = chatStore.getGroup(msg.groupId);
    if (!grp) return;
    for (const memberId of grp.memberIds) {
      sendToUser(memberId, { type: 'message:updated', message: msg });
    }
  } else {
    sendToUser(msg.senderId, { type: 'message:updated', message: msg });
    sendToUser(msg.receiverId, { type: 'message:updated', message: msg });
  }
}

function finalizeCall(
  call: ActiveCallState,
  status: CallRecord['status'],
  notifyCaller: boolean,
  notifyReceiver: boolean,
): void {
  clearPendingCallTimersForCall(call.callId);
  activeCalls.delete(call.callId);
  const endedAt = Date.now();
  const durationSeconds = call.answeredAt
    ? Math.max(1, Math.round((endedAt - call.answeredAt) / 1000))
    : 0;

  const record: CallRecord = {
    id: call.callId,
    callerId: call.callerId,
    receiverId: call.receiverId,
    type: call.callType,
    status,
    startedAt: call.startedAt,
    answeredAt: call.answeredAt,
    endedAt,
    durationSeconds,
    seenByReceiver: status !== 'missed',
  };
  chatStore.saveCallRecord(record);

  const msg = chatStore.createMessage({
    senderId: call.callerId,
    receiverId: call.receiverId,
    text:
      status === 'completed'
        ? `${call.callType === 'video' ? 'Video' : 'Audio'} call`
        : status === 'missed'
          ? `Missed ${call.callType} call`
          : status === 'rejected'
            ? `Declined ${call.callType} call`
            : `Cancelled ${call.callType} call`,
    callLog: {
      callId: call.callId,
      type: call.callType,
      status,
      durationSeconds,
    },
  });

  if (chatStore.isUserOnline(call.receiverId)) {
    chatStore.markMessageDelivered(msg.id);
  }

  sendToUser(call.callerId, { type: 'message:new', message: msg });
  sendToUser(call.receiverId, { type: 'message:new', message: msg });

  if (notifyCaller) {
    sendToUser(call.callerId, { type: 'call:ended', callId: call.callId, status });
  }
  if (notifyReceiver) {
    sendToUser(call.receiverId, { type: 'call:ended', callId: call.callId, status });
  }

  if (status === 'missed') {
    const callerUser = chatStore.getUserById(call.callerId);
    const receiverUser = chatStore.getUserById(call.receiverId);
    const callerView = callerUser
      ? chatStore.buildPublicUserView(callerUser, call.receiverId)
      : undefined;
    sendToUser(call.receiverId, {
      type: 'call:missed',
      call: {
        ...record,
        direction: 'incoming',
        peer: callerView,
      },
    });
    if (receiverUser && receiverUser.notificationPrefs.callNotifications !== false && callerView) {
      void sendWebPushToUser(call.receiverId, {
        title: `Missed ${call.callType === 'video' ? 'Video' : 'Audio'} Call`,
        body: `You missed a ${call.callType} call from ${callerView.name}`,
        icon: buildPushAvatarPath('user', call.callerId, callerView.avatarUrl),
        peerId: call.callerId,
        callId: call.callId,
        kind: 'missed_call',
      });
    }
  }
}

function initiateOneToOneCall(
  callerId: string,
  params: { callId?: string; toUserId: string; callType: 'audio' | 'video' },
): { ok: true; callId: string; state: 'ringing' | 'calling' } | { ok: false; status: number; error: string } {
  const callId = params.callId || crypto.randomUUID();
  const toUserId = params.toUserId;
  const callType = params.callType === 'video' ? 'video' : 'audio';
  const receiver = chatStore.getUserById(toUserId);
  const caller = chatStore.getUserById(callerId);
  if (!receiver || !caller) {
    return { ok: false, status: 404, error: 'Recipient not found.' };
  }
  if (chatStore.isBlockedEitherWay(callerId, toUserId)) {
    sendToUser(callerId, {
      type: 'call:blocked',
      callId,
      error: 'Cannot call a blocked contact.',
    });
    sendToUser(callerId, { type: 'call:ended', callId, status: 'rejected' });
    return { ok: false, status: 403, error: 'Cannot call a blocked contact.' };
  }
  if (receiver.privacy.silenceUnknownCallers && !chatStore.hasContact(toUserId, callerId)) {
    const record: CallRecord = {
      id: callId,
      callerId,
      receiverId: toUserId,
      type: callType,
      status: 'missed',
      startedAt: Date.now(),
      endedAt: Date.now(),
      durationSeconds: 0,
      seenByReceiver: false,
    };
    chatStore.saveCallRecord(record);
    sendToUser(callerId, { type: 'call:ended', callId, status: 'missed' });
    return { ok: false, status: 403, error: 'Call silenced by recipient privacy settings.' };
  }

  const existing = activeCalls.get(callId);
  if (existing && existing.callerId === callerId) {
    const peerOpen = sendToUser(toUserId, {
      type: 'call:incoming',
      callId,
      callType,
      fromUser: chatStore.buildPublicUserView(caller, toUserId),
    });
    return { ok: true, callId, state: peerOpen ? 'ringing' : 'calling' };
  }

  const callState: ActiveCallState = {
    callId,
    callerId,
    receiverId: toUserId,
    callType,
    startedAt: Date.now(),
  };
  activeCalls.set(callId, callState);

  const callerView = chatStore.buildPublicUserView(caller, toUserId);
  if (receiver.notificationPrefs.callNotifications !== false) {
    void sendWebPushToUser(toUserId, {
      title: `Incoming ${callType === 'video' ? 'Video' : 'Voice'} Call`,
      body: `${callerView.name} is calling you`,
      icon: buildPushAvatarPath('user', callerId, callerView.avatarUrl),
      peerId: callerId,
      callId,
      callType,
      kind: 'call',
    });
  }

  const deliveredIncoming = sendToUser(toUserId, {
    type: 'call:incoming',
    callId,
    callType,
    fromUser: callerView,
  });
  const nextState: 'ringing' | 'calling' = deliveredIncoming ? 'ringing' : 'calling';
  sendToUser(callerId, {
    type: 'call:state',
    callId,
    state: nextState,
  });
  return { ok: true, callId, state: nextState };
}

function hangupOneToOneCall(
  actorId: string,
  params: { callId: string; reason?: string },
): boolean {
  const call = activeCalls.get(params.callId);
  if (!call) return false;
  if (call.callerId !== actorId && call.receiverId !== actorId) return false;

  let finalStatus: CallRecord['status'] = 'completed';
  if (!call.answeredAt) {
    finalStatus = params.reason === 'missed' || actorId === call.callerId ? 'missed' : 'cancelled';
  }
  const notifyCaller = actorId !== call.callerId;
  const notifyReceiver = actorId !== call.receiverId;
  finalizeCall(call, finalStatus, notifyCaller, notifyReceiver);
  return true;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '10mb' }));
  app.use('/api', verifyCsrfIfCookieAuth);

  setInterval(() => {
    chatStore.purgeExpiredStoriesAndOtps();
    const now = Date.now();
    for (const [ch, exp] of resumeChallenges.entries()) {
      if (exp <= now) resumeChallenges.delete(ch);
    }
  }, 60 * 1000);

  function buildAccountPinTokens(accounts: Array<{ id: string }>): Record<string, string> {
    const tokens: Record<string, string> = {};
    for (const acc of accounts) {
      const cred = chatStore.exportPersonalKeyCredentialToken(acc.id);
      if (cred) tokens[acc.id] = cred;
    }
    return tokens;
  }

  // --- Auth & Persistent Session Endpoints ---
  app.get('/api/auth/session', (req: Request, res: Response) => {
    const token = extractAuthToken(req);
    if (!token) {
      res.json({ authenticated: false });
      return;
    }
    const user = chatStore.getUserBySessionToken(token);
    if (!user) {
      res.json({ authenticated: false, needsDeviceResume: true });
      return;
    }
    setSessionCookie(req, res, token);
    const accounts = chatStore.getAccountsForSession(token);
    res.json({
      authenticated: true,
      token,
      user,
      accounts,
      appLockRequired: Boolean(user.appLockEnabled),
      pinCredentialToken: chatStore.exportPersonalKeyCredentialToken(user.id) || undefined,
      accountPinTokens: buildAccountPinTokens(accounts),
    });
  });

  app.post('/api/auth/sync-credential', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const pinCredentialToken =
      typeof req.body?.pinCredentialToken === 'string' ? req.body.pinCredentialToken.trim() : '';
    const accountPinTokensRaw =
      req.body?.accountPinTokens && typeof req.body.accountPinTokens === 'object'
        ? (req.body.accountPinTokens as Record<string, unknown>)
        : {};
    if (pinCredentialToken) {
      chatStore.restorePersonalKeyFromCredentialToken(req.user!.id, pinCredentialToken);
    }
    const accounts = chatStore.getAccountsForSession(req.authToken!);
    for (const acc of accounts) {
      const linkedToken =
        typeof accountPinTokensRaw[acc.id] === 'string'
          ? String(accountPinTokensRaw[acc.id]).trim()
          : '';
      if (linkedToken) {
        chatStore.restorePersonalKeyFromCredentialToken(acc.id, linkedToken);
      }
    }
    const updatedUser = chatStore.getUserById(req.user!.id) || req.user!;
    res.json({
      ok: true,
      user: updatedUser,
      pinCredentialToken: chatStore.exportPersonalKeyCredentialToken(updatedUser.id) || undefined,
      accountPinTokens: buildAccountPinTokens(accounts),
    });
  });

  app.get('/api/auth/challenge', (_req: Request, res: Response) => {
    const challenge = crypto.randomBytes(32).toString('hex');
    resumeChallenges.set(challenge, Date.now() + 2 * 60 * 1000);
    if (resumeChallenges.size > 2000) {
      const oldest = resumeChallenges.keys().next().value;
      if (oldest) resumeChallenges.delete(oldest);
    }
    res.json({ challenge });
  });

  app.post('/api/auth/register-device-key', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const devicePublicKey =
      req.body?.devicePublicKey && typeof req.body.devicePublicKey === 'object'
        ? (req.body.devicePublicKey as Record<string, unknown>)
        : null;
    if (!devicePublicKey) {
      res.status(400).json({ error: 'Missing devicePublicKey.' });
      return;
    }
    const keyThumbprint = computeJwkThumbprintServer(devicePublicKey);
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string'
        ? req.body.deviceLabel.trim().slice(0, 60)
        : 'Primary Browser';
    chatStore.registerTrustedDeviceKey(req.user!.id, keyThumbprint, devicePublicKey, deviceLabel);

    const accounts = chatStore.getAccountsForSession(req.authToken!);
    const enrollmentProof = chatStore.computeDeviceEnrollmentProof(req.user!.phone, keyThumbprint);
    const accountProofs: Record<string, { userId: string; phone: string; name: string; proof: string }> = {};
    for (const acc of accounts) {
      accountProofs[acc.id] = {
        userId: acc.id,
        phone: acc.phone,
        name: acc.name,
        proof: chatStore.computeDeviceEnrollmentProof(acc.phone, keyThumbprint),
      };
    }
    res.json({ ok: true, keyThumbprint, enrollmentProof, accountProofs });
  });

  app.post('/api/auth/resume-device', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, 'resume-device', 300, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many session resume attempts.' });
      return;
    }

    const challenge = typeof req.body?.challenge === 'string' ? req.body.challenge.trim() : '';
    const signature = typeof req.body?.signature === 'string' ? req.body.signature.trim() : '';
    const enrollmentProof =
      typeof req.body?.enrollmentProof === 'string' ? req.body.enrollmentProof.trim() : '';
    const devicePublicKey =
      req.body?.devicePublicKey && typeof req.body.devicePublicKey === 'object'
        ? (req.body.devicePublicKey as Record<string, unknown>)
        : null;
    const rawKeyThumbprint =
      typeof req.body?.keyThumbprint === 'string' ? req.body.keyThumbprint.trim() : '';
    const snapshot =
      req.body?.userSnapshot && typeof req.body.userSnapshot === 'object'
        ? (req.body.userSnapshot as Partial<UserProfile>)
        : null;
    const backupBundle =
      req.body?.backupBundle && typeof req.body.backupBundle === 'object'
        ? req.body.backupBundle
        : null;
    const linkedAccountsRaw = Array.isArray(req.body?.linkedAccounts)
      ? (req.body.linkedAccounts as Array<{ id?: string; phone?: string; name?: string; proof?: string }>)
      : [];
    const pinCredentialToken =
      typeof req.body?.pinCredentialToken === 'string' ? req.body.pinCredentialToken.trim() : '';
    const accountPinTokensRaw =
      req.body?.accountPinTokens && typeof req.body.accountPinTokens === 'object'
        ? (req.body.accountPinTokens as Record<string, unknown>)
        : {};

    const challengeExp = resumeChallenges.get(challenge);
    if (!challenge || !challengeExp || challengeExp <= Date.now()) {
      res.status(401).json({ error: 'Challenge expired or invalid.', code: 'challenge_invalid' });
      return;
    }
    resumeChallenges.delete(challenge);

    const normalizedPhone = normalizeBDPhone(String(snapshot?.phone || ''));
    if (!normalizedPhone || !devicePublicKey || !signature || !enrollmentProof) {
      res.status(400).json({ error: 'Incomplete device resume payload.', code: 'invalid_payload' });
      return;
    }

    const computedThumbprint = computeJwkThumbprintServer(devicePublicKey);
    if (rawKeyThumbprint && rawKeyThumbprint !== computedThumbprint) {
      res.status(401).json({ error: 'Device key mismatch.', code: 'invalid_enrollment' });
      return;
    }

    if (!chatStore.verifyDeviceEnrollmentProof(normalizedPhone, computedThumbprint, enrollmentProof)) {
      res.status(401).json({ error: 'Invalid device enrollment proof.', code: 'invalid_enrollment' });
      return;
    }

    const signedData = `${challenge}:${normalizedPhone}:${computedThumbprint}`;
    let signatureValid = false;
    try {
      const pubKey = crypto.createPublicKey({
        key: devicePublicKey as crypto.JsonWebKey,
        format: 'jwk',
      });
      signatureValid = crypto.verify(
        'sha256',
        Buffer.from(signedData, 'utf8'),
        { key: pubKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64'),
      );
    } catch {
      signatureValid = false;
    }

    if (!signatureValid) {
      res.status(401).json({ error: 'Device key signature verification failed.', code: 'invalid_signature' });
      return;
    }

    const existingUser = chatStore.getUserByPhone(normalizedPhone);
    if (existingUser) {
      const registeredKey = chatStore.getTrustedDeviceKey(existingUser.id, computedThumbprint);
      if (!registeredKey) {
        chatStore.registerTrustedDeviceKey(
          existingUser.id,
          computedThumbprint,
          devicePublicKey,
          typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.slice(0, 60) : 'Resumed Device',
        );
      }
    }

    const { user } = chatStore.findOrCreateUser(
      normalizedPhone,
      typeof snapshot?.name === 'string' ? snapshot.name : undefined,
      {
        preferredId: typeof snapshot?.id === 'string' ? snapshot.id : undefined,
        username: typeof snapshot?.username === 'string' ? snapshot.username : undefined,
        about: typeof snapshot?.about === 'string' ? snapshot.about : undefined,
        links: Array.isArray(snapshot?.links) ? snapshot.links : undefined,
        avatarUrl: snapshot?.avatarUrl ?? undefined,
        privacy: snapshot?.privacy,
        notificationPrefs: snapshot?.notificationPrefs,
        mediaPrefs: snapshot?.mediaPrefs,
        chatTheme: snapshot?.chatTheme,
        globalWallpaper: snapshot?.globalWallpaper,
        chatPrefs: snapshot?.chatPrefs,
        stickers: snapshot?.stickers,
      },
    );
    if (pinCredentialToken) {
      chatStore.restorePersonalKeyFromCredentialToken(user.id, pinCredentialToken);
    }
    chatStore.autoRestorePhoneArchiveIfNeeded(user.id);

    const deviceLabel =
      typeof req.body?.deviceLabel === 'string'
        ? req.body.deviceLabel.trim().slice(0, 60)
        : 'Primary Browser';
    const deviceType =
      req.body?.deviceType === 'web' || req.body?.deviceType === 'desktop'
        ? req.body.deviceType
        : 'mobile';

    chatStore.registerTrustedDeviceKey(user.id, computedThumbprint, devicePublicKey, deviceLabel);

    const session = chatStore.createSession(user.id, {
      deviceLabel,
      deviceType,
    });
    const groupId = chatStore.ensureSessionAccountGroup(session.token);

    // Also restore any linked SIM accounts verified with valid enrollment proofs
    const accountProofs: Record<string, { userId: string; phone: string; name: string; proof: string }> = {
      [user.id]: {
        userId: user.id,
        phone: user.phone,
        name: user.name,
        proof: chatStore.computeDeviceEnrollmentProof(user.phone, computedThumbprint),
      },
    };
    if (groupId) {
      for (const acc of linkedAccountsRaw) {
        const linkedPhone = normalizeBDPhone(String(acc?.phone || ''));
        if (!linkedPhone || linkedPhone === user.phone || !acc?.proof) continue;
        if (!chatStore.verifyDeviceEnrollmentProof(linkedPhone, computedThumbprint, acc.proof)) continue;
        const linkedRes = chatStore.findOrCreateUser(
          linkedPhone,
          typeof acc.name === 'string' ? acc.name : undefined,
          { preferredId: typeof acc.id === 'string' ? acc.id : undefined },
        );
        chatStore.registerTrustedDeviceKey(
          linkedRes.user.id,
          computedThumbprint,
          devicePublicKey,
          deviceLabel,
        );
        const tempSess = chatStore.createSession(linkedRes.user.id, {
          groupId,
          deviceLabel,
          deviceType,
        });
        chatStore.deleteSession(tempSess.token);
        const linkedPinCred =
          typeof accountPinTokensRaw[linkedRes.user.id] === 'string'
            ? String(accountPinTokensRaw[linkedRes.user.id]).trim()
            : '';
        if (linkedPinCred) {
          chatStore.restorePersonalKeyFromCredentialToken(linkedRes.user.id, linkedPinCred);
        }
        accountProofs[linkedRes.user.id] = {
          userId: linkedRes.user.id,
          phone: linkedRes.user.phone,
          name: linkedRes.user.name,
          proof: chatStore.computeDeviceEnrollmentProof(linkedRes.user.phone, computedThumbprint),
        };
      }
      // Re-anchor primary session's activeUserId
      chatStore.switchSessionAccount(session.token, user.id);
    }

    let restoredMessages = 0;
    if (backupBundle) {
      const restored = chatStore.restoreBackupBundle(user.id, backupBundle, {
        restoreDeletedForMe: false,
      });
      restoredMessages = restored.restoredMessages;
    }

    setSessionCookie(req, res, session.token);
    const accounts = chatStore.getAccountsForSession(session.token);
    const finalUser = chatStore.getUserById(user.id) || user;
    res.json({
      authenticated: true,
      token: session.token,
      user: finalUser,
      accounts,
      appLockRequired: Boolean(finalUser.appLockEnabled),
      enrollmentProof: accountProofs[finalUser.id].proof,
      accountProofs,
      pinCredentialToken: chatStore.exportPersonalKeyCredentialToken(finalUser.id) || undefined,
      accountPinTokens: buildAccountPinTokens(accounts),
      restoredMessages,
    });
  });

  // --- Check whether a Bangladesh mobile number is already registered (no profile data leaked) ---
  app.post('/api/auth/check-phone', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, 'check-phone', 300, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({
        error: 'সঠিক মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX অথবা +country code সহ নম্বর)।',
      });
      return;
    }
    const existing = chatStore.getUserByPhone(normalized);
    const hasPin = Boolean(existing && chatStore.hasPersonalKey(existing.id));
    res.json({
      exists: Boolean(existing && hasPin),
      hasPin,
      phone: normalized,
      authMode: normalized === ADMIN_CONTROL_PHONE ? 'admin-pin' : 'otp',
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, 'key-login', 250, 15 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many login attempts from this IP. Please try again later.',
      });
      return;
    }

    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const accessKey = typeof req.body?.accessKey === 'string' ? req.body.accessKey.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const twoStepPin = typeof req.body?.twoStepPin === 'string' ? req.body.twoStepPin.trim() : '';
    const addAccount = Boolean(req.body?.addAccount);
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string'
        ? req.body.deviceLabel.trim().slice(0, 60)
        : 'Primary Browser';
    const deviceType =
      req.body?.deviceType === 'web' || req.body?.deviceType === 'desktop'
        ? req.body.deviceType
        : 'mobile';

    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({
        error: 'সঠিক মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX অথবা +country code সহ নম্বর)।',
      });
      return;
    }

    if (normalized !== ADMIN_CONTROL_PHONE) {
      res.status(403).json({
        error: 'লগইন করতে OTP লাগবে। ফোন নম্বর দিয়ে OTP রিকোয়েস্ট পাঠান (অ্যাডমিন 01618071324 থেকে OTP পাবেন)।',
        requiresOtp: true,
      });
      return;
    }

    if (!accessKey) {
      res.status(400).json({ error: 'আপনার পিন দিন।' });
      return;
    }

    const keyCheck = chatStore.verifyAccessKey(normalized, accessKey);
    if (!keyCheck.ok) {
      res.status(keyCheck.statusCode || 401).json({
        error: keyCheck.error,
        lockedUntil: keyCheck.lockedUntil,
      });
      return;
    }

    const existingUser = chatStore.getUserByPhone(normalized);
    // Allow seamless PIN-only account creation matching the Set Your PIN mockup
    const resolvedName = name || existingUser?.name || `User ${normalized.slice(-4)}`;

    if (existingUser?.twoStepEnabled) {
      if (!twoStepPin) {
        res.json({
          twoStepRequired: true,
          phone: normalized,
          name: existingUser.name,
        });
        return;
      }
      if (!chatStore.verifyTwoStepPin(existingUser.id, twoStepPin)) {
        res.status(401).json({ error: 'ভুল টু-স্টেপ পিন (Invalid Two-Step PIN).' });
        return;
      }
    }

    let existingGroupId: string | undefined;
    if (addAccount) {
      const currentToken = extractAuthToken(req);
      if (currentToken) {
        const currentAccounts = chatStore.getAccountsForSession(currentToken);
        const alreadyLinked = currentAccounts.some((a) => a.phone === normalized);
        if (!alreadyLinked && currentAccounts.length >= 2) {
          res.status(400).json({
            error: 'একই অ্যাপে সর্বোচ্চ ২টি আলাদা মোবাইল নম্বরের অ্যাকাউন্ট যুক্ত করা যাবে।',
          });
          return;
        }
        existingGroupId = chatStore.ensureSessionAccountGroup(currentToken);
      }
    }

    const { user, isNew } = chatStore.findOrCreateUser(normalized, resolvedName);
    // Bind first-login PIN permanently so the same phone ALWAYS requires this exact PIN forever
    if (!chatStore.hasPersonalKey(user.id)) {
      chatStore.setPersonalKey(user.id, accessKey);
    }
    chatStore.autoRestorePhoneArchiveIfNeeded(user.id);
    chatStore.saveDailyBackupForUser(user.id);
    const restoredUser = chatStore.getUserById(user.id) || user;
    const devicePublicKey =
      req.body?.devicePublicKey && typeof req.body.devicePublicKey === 'object'
        ? (req.body.devicePublicKey as Record<string, unknown>)
        : null;
    let keyThumbprint =
      typeof req.body?.keyThumbprint === 'string' ? req.body.keyThumbprint.trim() : '';
    if (devicePublicKey) {
      keyThumbprint = computeJwkThumbprintServer(devicePublicKey);
      chatStore.registerTrustedDeviceKey(restoredUser.id, keyThumbprint, devicePublicKey, deviceLabel);
    }

    const session = chatStore.createSession(restoredUser.id, {
      groupId: existingGroupId,
      deviceLabel,
      deviceType,
    });

    setSessionCookie(req, res, session.token);
    const accounts = chatStore.getAccountsForSession(session.token);
    const enrollmentProof = keyThumbprint
      ? chatStore.computeDeviceEnrollmentProof(restoredUser.phone, keyThumbprint)
      : undefined;
    const accountProofs: Record<string, { userId: string; phone: string; name: string; proof: string }> = {};
    if (keyThumbprint) {
      for (const acc of accounts) {
        accountProofs[acc.id] = {
          userId: acc.id,
          phone: acc.phone,
          name: acc.name,
          proof: chatStore.computeDeviceEnrollmentProof(acc.phone, keyThumbprint),
        };
      }
    }

    res.json({
      token: session.token,
      user: restoredUser,
      isNew,
      accounts,
      appLockRequired: false,
      enrollmentProof,
      accountProofs,
      pinCredentialToken: chatStore.exportPersonalKeyCredentialToken(restoredUser.id) || undefined,
      accountPinTokens: buildAccountPinTokens(accounts),
    });
  });

  // --- Admin-Controlled Login OTP (all non-admin numbers) ---
  app.post('/api/auth/login-otp/request', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, 'login-otp-req', 120, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({
        error: 'সঠিক মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX অথবা +country code সহ নম্বর)।',
      });
      return;
    }
    if (normalized === ADMIN_CONTROL_PHONE) {
      res.status(400).json({
        error: 'অ্যাডমিন নম্বরে OTP লাগবে না। আপনার পাসওয়ার্ড/PIN দিয়ে লগইন করুন।',
        authMode: 'admin-pin',
      });
      return;
    }

    const result = chatStore.requestLoginOtp(normalized);
    if (!result.ok || !result.request) {
      res.status(result.statusCode || 400).json({ error: result.error || 'OTP request failed.' });
      return;
    }

    const adminUser = result.adminUser;
    if (adminUser && !result.cooldownRemaining) {
      sendToUser(adminUser.id, {
        type: 'admin:login_otp_request',
        request: {
          id: result.request.id,
          phone: result.request.phone,
          userName: result.request.userName,
          isNewUser: result.request.isNewUser,
          otpCode: result.request.otpCode,
          createdAt: result.request.createdAt,
          expiresAt: result.request.expiresAt,
          used: false,
        },
      });
      void sendWebPushToUser(adminUser.id, {
        title: `Login OTP: ${result.request.otpCode}`,
        body: `${result.request.userName} (${result.request.phone}) লগইন করতে OTP চেয়েছে।`,
        peerId: adminUser.id,
        kind: 'message',
        tag: `login-otp-${result.request.phone}`,
      });
    }

    res.json({
      ok: true,
      phone: normalized,
      expiresInMinutes: 15,
      cooldownRemaining: result.cooldownRemaining || 0,
      adminPhoneHint: '01618071324',
    });
  });

  app.post('/api/auth/login-otp/verify', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, 'login-otp-verify', 150, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'অনেকবার ভুল চেষ্টা করা হয়েছে। কিছুক্ষণ অপেক্ষা করুন।' });
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.replace(/\D/g, '') : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const twoStepPin = typeof req.body?.twoStepPin === 'string' ? req.body.twoStepPin.trim() : '';
    const addAccount = Boolean(req.body?.addAccount);
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string'
        ? req.body.deviceLabel.trim().slice(0, 60)
        : 'Mobile Browser / PWA';
    const deviceType =
      req.body?.deviceType === 'web' || req.body?.deviceType === 'desktop'
        ? req.body.deviceType
        : 'mobile';

    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'সঠিক মোবাইল নম্বর দিন।' });
      return;
    }
    if (normalized === ADMIN_CONTROL_PHONE) {
      res.status(400).json({
        error: 'অ্যাডমিন নম্বরে OTP লাগবে না। পাসওয়ার্ড/PIN দিয়ে লগইন করুন।',
      });
      return;
    }
    if (otp.length !== 6) {
      res.status(400).json({ error: 'অ্যাডমিন থেকে পাওয়া ৬ সংখ্যার OTP কোড দিন।' });
      return;
    }

    const existingUser = chatStore.getUserByPhone(normalized);
    if (existingUser?.twoStepEnabled) {
      if (!twoStepPin) {
        res.json({
          twoStepRequired: true,
          phone: normalized,
          name: existingUser.name,
        });
        return;
      }
      if (!chatStore.verifyTwoStepPin(existingUser.id, twoStepPin)) {
        res.status(401).json({ error: 'ভুল টু-স্টেপ পিন (Invalid Two-Step PIN).' });
        return;
      }
    }

    let existingGroupId: string | undefined;
    if (addAccount) {
      const currentToken = extractAuthToken(req);
      if (currentToken) {
        const currentAccounts = chatStore.getAccountsForSession(currentToken);
        const alreadyLinked = currentAccounts.some((a) => a.phone === normalized);
        if (!alreadyLinked && currentAccounts.length >= 2) {
          res.status(400).json({
            error: 'একই অ্যাপে সর্বোচ্চ ২টি আলাদা মোবাইল নম্বরের অ্যাকাউন্ট যুক্ত করা যাবে।',
          });
          return;
        }
        existingGroupId = chatStore.ensureSessionAccountGroup(currentToken);
      }
    }

    const verify = chatStore.verifyLoginOtp(normalized, otp);
    if (!verify.ok) {
      res.status(verify.statusCode || 401).json({ error: verify.error || 'ভুল OTP।' });
      return;
    }

    const resolvedName = name || existingUser?.name || `User ${normalized.slice(-4)}`;
    const { user, isNew } = chatStore.findOrCreateUser(normalized, resolvedName);
    chatStore.autoRestorePhoneArchiveIfNeeded(user.id);
    chatStore.saveDailyBackupForUser(user.id);
    const restoredUser = {
      ...(chatStore.getUserById(user.id) || user),
      hasPersonalKey: true,
    };

    const devicePublicKey =
      req.body?.devicePublicKey && typeof req.body.devicePublicKey === 'object'
        ? (req.body.devicePublicKey as Record<string, unknown>)
        : null;
    let keyThumbprint =
      typeof req.body?.keyThumbprint === 'string' ? req.body.keyThumbprint.trim() : '';
    if (devicePublicKey) {
      keyThumbprint = computeJwkThumbprintServer(devicePublicKey);
      chatStore.registerTrustedDeviceKey(restoredUser.id, keyThumbprint, devicePublicKey, deviceLabel);
    }

    const session = chatStore.createSession(restoredUser.id, {
      groupId: existingGroupId,
      deviceLabel,
      deviceType,
    });
    setSessionCookie(req, res, session.token);
    const accounts = chatStore.getAccountsForSession(session.token);
    const enrollmentProof = keyThumbprint
      ? chatStore.computeDeviceEnrollmentProof(restoredUser.phone, keyThumbprint)
      : undefined;
    const accountProofs: Record<string, { userId: string; phone: string; name: string; proof: string }> = {};
    if (keyThumbprint) {
      for (const acc of accounts) {
        accountProofs[acc.id] = {
          userId: acc.id,
          phone: acc.phone,
          name: acc.name,
          proof: chatStore.computeDeviceEnrollmentProof(acc.phone, keyThumbprint),
        };
      }
    }

    const adminUser = chatStore.getUserByPhone(ADMIN_CONTROL_PHONE);
    if (adminUser) {
      sendToUser(adminUser.id, {
        type: 'admin:login_otp_completed',
        phone: normalized,
      });
    }

    res.json({
      token: session.token,
      user: restoredUser,
      isNew,
      accounts,
      appLockRequired: false,
      enrollmentProof,
      accountProofs,
    });
  });

  // --- Forgot Key / PIN -> Admin (+8801618071324) OTP Recovery ---
  app.post('/api/auth/forgot-key/request', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, 'forgot-key-req', 60, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (+880)।' });
      return;
    }

    const result = chatStore.requestKeyResetOtp(normalized);
    if (!result.ok || !result.request) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Request failed.' });
      return;
    }

    const adminUser = result.adminUser;
    if (adminUser) {
      sendToUser(adminUser.id, {
        type: 'admin:key_reset_request',
        request: {
          id: result.request.id,
          userId: result.request.userId,
          phone: result.request.phone,
          userName: result.request.userName,
          otpCode: result.request.otpCode,
          createdAt: result.request.createdAt,
          expiresAt: result.request.expiresAt,
          used: false,
        },
      });
      void sendWebPushToUser(adminUser.id, {
        title: `Key Reset OTP: ${result.request.otpCode}`,
        body: `${result.request.userName} (${result.request.phone}) forgot their key.`,
        peerId: result.request.userId,
        kind: 'message',
        tag: `key-reset-${result.request.userId}`,
      });
    }

    res.json({
      ok: true,
      expiresInMinutes: 15,
      adminPhoneHint: '01618071324',
    });
  });

  app.post('/api/auth/forgot-key/verify', (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, 'forgot-key-verify', 80, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many verification attempts. Please wait.' });
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.replace(/\D/g, '') : '';
    const newKey = typeof req.body?.newKey === 'string' ? req.body.newKey.trim() : '';
    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'সঠিক মোবাইল নম্বর দিন।' });
      return;
    }
    if (otp.length !== 6) {
      res.status(400).json({ error: 'অ্যাডমিন থেকে পাওয়া ৬ সংখ্যার OTP কোড দিন।' });
      return;
    }
    if (!/^\d{6}$/.test(newKey)) {
      res.status(400).json({ error: 'নতুন PIN অবশ্যই ৬ সংখ্যার হতে হবে (0-9)।' });
      return;
    }

    const verifyResult = chatStore.verifyKeyResetOtpAndSetKey(normalized, otp, newKey);
    if (!verifyResult.ok || !verifyResult.user) {
      res.status(verifyResult.statusCode || 400).json({ error: verifyResult.error || 'OTP invalid.' });
      return;
    }

    const user = verifyResult.user;
    const isMobile = req.body?.deviceType !== 'web' && req.body?.deviceType !== 'desktop';
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string'
        ? req.body.deviceLabel.trim().slice(0, 60)
        : isMobile
          ? 'Mobile Browser / PWA'
          : 'Desktop Web Browser';
    const devicePublicKey =
      req.body?.devicePublicKey && typeof req.body.devicePublicKey === 'object'
        ? (req.body.devicePublicKey as Record<string, unknown>)
        : null;
    let keyThumbprint =
      typeof req.body?.keyThumbprint === 'string' ? req.body.keyThumbprint.trim() : '';
    if (devicePublicKey) {
      keyThumbprint = computeJwkThumbprintServer(devicePublicKey);
      chatStore.registerTrustedDeviceKey(user.id, keyThumbprint, devicePublicKey, deviceLabel);
    }

    const session = chatStore.createSession(user.id, {
      deviceLabel,
      deviceType: isMobile ? 'mobile' : 'web',
    });
    setSessionCookie(req, res, session.token);
    const accounts = chatStore.getAccountsForSession(session.token);
    const enrollmentProof = keyThumbprint
      ? chatStore.computeDeviceEnrollmentProof(user.phone, keyThumbprint)
      : undefined;
    const accountProofs: Record<string, { userId: string; phone: string; name: string; proof: string }> = {};
    if (keyThumbprint) {
      for (const acc of accounts) {
        accountProofs[acc.id] = {
          userId: acc.id,
          phone: acc.phone,
          name: acc.name,
          proof: chatStore.computeDeviceEnrollmentProof(acc.phone, keyThumbprint),
        };
      }
    }

    const adminUser = chatStore.getUserByPhone(ADMIN_CONTROL_PHONE);
    if (adminUser) {
      sendToUser(adminUser.id, {
        type: 'admin:key_reset_completed',
        userId: user.id,
        phone: user.phone,
      });
    }

    res.json({
      token: session.token,
      user,
      accounts,
      enrollmentProof,
      accountProofs,
    });
  });

  // --- Exclusive Admin (+8801618071324) Key Recovery Controls ---
  app.get('/api/admin/key-resets', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const overview = chatStore.getAdminKeyResetOverview();
    res.json({
      ...overview,
      loginOtps: chatStore.getAdminLoginOtps(),
    });
  });

  app.get('/api/admin/login-otps', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ loginOtps: chatStore.getAdminLoginOtps() });
  });

  app.delete('/api/admin/login-otps/:phone', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const rawPhone = decodeURIComponent(String(req.params.phone || ''));
    const normalized = normalizeBDPhone(rawPhone) || rawPhone;
    chatStore.adminDismissLoginOtp(normalized);
    res.json({ ok: true });
  });

  app.post('/api/admin/key-resets/issue', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'Valid Bangladeshi number (+880) required.' });
      return;
    }
    const result = chatStore.requestKeyResetOtp(normalized);
    if (!result.ok || !result.request) {
      res.status(result.statusCode || 400).json({ error: result.error || 'Could not issue OTP.' });
      return;
    }
    res.json({
      request: {
        id: result.request.id,
        userId: result.request.userId,
        phone: result.request.phone,
        userName: result.request.userName,
        otpCode: result.request.otpCode,
        createdAt: result.request.createdAt,
        expiresAt: result.request.expiresAt,
        used: result.request.used,
      },
    });
  });

  app.post('/api/admin/unlock-phone', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'Valid phone required.' });
      return;
    }
    const unlocked = chatStore.adminUnlockPhone(normalized);
    res.json({ ok: true, unlocked });
  });

  app.delete('/api/admin/key-resets/:userId', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    chatStore.adminDismissKeyReset(String(req.params.userId));
    res.json({ ok: true });
  });

  app.post('/api/auth/switch-account', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId : '';
    const switched = chatStore.switchSessionAccount(req.authToken!, targetUserId);
    if (!switched) {
      res.status(404).json({ error: 'Account not linked to this session.' });
      return;
    }
    setSessionCookie(req, res, req.authToken!);
    const accounts = chatStore.getAccountsForSession(req.authToken!);
    res.json({
      user: switched,
      accounts,
      pinCredentialToken: chatStore.exportPersonalKeyCredentialToken(switched.id) || undefined,
      accountPinTokens: buildAccountPinTokens(accounts),
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authToken) {
      chatStore.deleteSession(req.authToken);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- Web Push Subscriptions (Background & Outside-App Notifications) ---
  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    res.json({ publicKey: VAPID_KEYS.publicKey });
  });

  app.post('/api/push/subscribe', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    const p256dh = typeof req.body?.keys?.p256dh === 'string' ? req.body.keys.p256dh.trim() : '';
    const auth = typeof req.body?.keys?.auth === 'string' ? req.body.keys.auth.trim() : '';
    if (!endpoint.startsWith('https://') || !p256dh || !auth) {
      res.status(400).json({ error: 'Invalid Web Push subscription payload.' });
      return;
    }
    chatStore.savePushSubscription(req.user!.id, {
      endpoint,
      keys: { p256dh, auth },
      createdAt: Date.now(),
    });
    const subs = chatStore.getPushSubscriptionsForUser(req.user!.id);
    res.json({ ok: true, subscriptionCount: subs.length });
  });

  app.post('/api/push/unsubscribe', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint) {
      chatStore.removePushSubscription(req.user!.id, endpoint);
    }
    const subs = chatStore.getPushSubscriptionsForUser(req.user!.id);
    res.json({ ok: true, subscriptionCount: subs.length });
  });

  app.get('/api/push/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const subs = chatStore.getPushSubscriptionsForUser(req.user!.id);
    const fcmTokens = chatStore.getFcmTokensForUser(req.user!.id);
    res.json({
      subscriptionCount: subs.length,
      configured: Boolean(VAPID_KEYS.publicKey),
      fcmConfigured: isFcmConfigured(),
      fcmTokenCount: fcmTokens.length,
    });
  });

  app.get('/api/push/fcm-status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const fcmTokens = chatStore.getFcmTokensForUser(req.user!.id);
    res.json({
      configured: isFcmConfigured(),
      tokenCount: fcmTokens.length,
    });
  });

  app.post('/api/push/fcm-register', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const platform =
      req.body?.platform === 'ios' || req.body?.platform === 'android'
        ? req.body.platform
        : 'android';
    if (!token || token.length < 20 || token.length > 4096) {
      res.status(400).json({ error: 'Valid FCM device token required.' });
      return;
    }
    chatStore.saveFcmToken(req.user!.id, token, platform);
    res.json({
      ok: true,
      configured: isFcmConfigured(),
      tokenCount: chatStore.getFcmTokensForUser(req.user!.id).length,
    });
  });

  app.delete('/api/push/fcm-register', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (token) {
      chatStore.removeFcmToken(req.user!.id, token);
    }
    res.json({
      ok: true,
      tokenCount: chatStore.getFcmTokensForUser(req.user!.id).length,
    });
  });

  app.post('/api/push/test', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const result = await sendWebPushToUser(req.user!.id, {
      title: 'MISKAT WIRE',
      body: 'Background notifications are active — new messages & calls will alert you outside the app.',
      icon: buildPushAvatarPath('user', req.user!.id, req.user!.avatarUrl),
      peerId: req.user!.id,
      kind: 'message',
      tag: `test:${req.user!.id}`,
    });
    res.json({ ok: result.sent > 0 || result.fcmSent > 0, ...result });
  });

  // --- Immediate Presence / Exact Exit Last Seen Endpoints ---
  app.post('/api/presence/away', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const rawTs = typeof req.body?.ts === 'number' ? req.body.ts : Date.now();
    const awayTs = Number.isFinite(rawTs) ? Math.min(Date.now(), Math.max(0, rawTs)) : Date.now();

    const sockets = userSockets.get(userId);
    let anyWasForeground = false;
    if (sockets) {
      for (const sock of sockets) {
        if (socketForegroundState.get(sock) === true) {
          anyWasForeground = true;
        }
        socketForegroundState.set(sock, false);
      }
    }
    if (anyWasForeground || chatStore.isUserOnline(userId)) {
      lastAwayTimestampByUser.set(userId, awayTs);
    }
    const changed = chatStore.markUserAwayNow(userId, awayTs);
    if (changed) {
      broadcastPresenceForUser(userId);
    }
    res.json({ ok: true, lastSeen: chatStore.getUserById(userId)?.lastSeen || awayTs });
  });

  app.post('/api/presence/active', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    lastAwayTimestampByUser.delete(userId);
    const sockets = userSockets.get(userId);
    if (sockets) {
      const now = Date.now();
      for (const sock of sockets) {
        if (sock.readyState === WebSocket.OPEN) {
          socketForegroundState.set(sock, true);
          socketLastActivityAt.set(sock, now);
        }
      }
    }
    const fgCount = countForegroundSockets(userId);
    if (fgCount > 0) {
      const becameOnline = chatStore.syncOnlineSocketCount(userId, fgCount);
      if (becameOnline) broadcastPresenceForUser(userId);
    }
    res.json({ ok: true });
  });

  // --- Profile, Account Settings, Security & Devices ---
  app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const calls = chatStore.getCallsForUser(user.id);
    const unseenMissedCalls = calls.filter(
      (c) => c.receiverId === user.id && c.status === 'missed' && !c.seenByReceiver,
    );
    const activeIncomingCalls = Array.from(activeCalls.values())
      .filter((c) => c.receiverId === user.id && !c.answeredAt)
      .map((c) => {
        const caller = chatStore.getUserById(c.callerId);
        return caller
          ? {
              callId: c.callId,
              callType: c.callType,
              fromUser: chatStore.buildPublicUserView(caller, user.id),
            }
          : null;
      })
      .filter(Boolean);
    const accounts = chatStore.getAccountsForSession(req.authToken!);
    res.json({ user, unseenMissedCalls, activeIncomingCalls, accounts });
  });

  app.patch('/api/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const result = chatStore.updateUserProfile(user.id, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      about: typeof req.body?.about === 'string' ? req.body.about : undefined,
      username: typeof req.body?.username === 'string' ? req.body.username : undefined,
      links: Array.isArray(req.body?.links) ? req.body.links : undefined,
      avatarUrl:
        req.body?.avatarUrl === null || typeof req.body?.avatarUrl === 'string'
          ? req.body.avatarUrl
          : undefined,
      chatTheme: req.body?.chatTheme,
      globalWallpaper:
        typeof req.body?.globalWallpaper === 'string' ? req.body.globalWallpaper : undefined,
      notificationPrefs: req.body?.notificationPrefs
        ? { ...createDefaultNotifications(), ...user.notificationPrefs, ...req.body.notificationPrefs }
        : undefined,
      mediaPrefs: req.body?.mediaPrefs
        ? { ...createDefaultMediaPrefs(), ...user.mediaPrefs, ...req.body.mediaPrefs }
        : undefined,
    });
    if (!result.user) {
      res.status(400).json({ error: result.error || 'Could not update profile.' });
      return;
    }
    broadcastPresenceForUser(user.id);
    res.json({ user: result.user });
  });

  app.patch('/api/me/privacy', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const body = req.body as Partial<PrivacySettings>;
    const def = createDefaultPrivacy();
    const aboutRule = body.about || user.privacy.about || def.about;
    if (
      !validatePrivacyRule(body.onlineStatus) ||
      !validatePrivacyRule(body.lastSeen) ||
      !validatePrivacyRule(body.profilePhoto) ||
      !validatePrivacyRule(aboutRule) ||
      !validatePrivacyRule(body.status)
    ) {
      res.status(400).json({ error: 'Invalid privacy configuration.' });
      return;
    }

    const updated = chatStore.updateUserPrivacy(user.id, {
      onlineStatus: body.onlineStatus!,
      lastSeen: body.lastSeen!,
      profilePhoto: body.profilePhoto!,
      about: aboutRule,
      status: body.status!,
      readReceipts:
        typeof body.readReceipts === 'boolean' ? body.readReceipts : user.privacy.readReceipts,
      silenceUnknownCallers:
        typeof body.silenceUnknownCallers === 'boolean'
          ? body.silenceUnknownCallers
          : user.privacy.silenceUnknownCallers,
      securityNotifications:
        typeof body.securityNotifications === 'boolean'
          ? body.securityNotifications
          : user.privacy.securityNotifications,
    });
    broadcastPresenceForUser(user.id);
    res.json({ user: updated });
  });

  app.post('/api/me/personal-key', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const currentKey = typeof req.body?.currentKey === 'string' ? req.body.currentKey.trim() : '';
    const newKey = typeof req.body?.newKey === 'string' ? req.body.newKey.trim() : '';
    if (newKey.length < 4 || newKey.length > 32) {
      res.status(400).json({ error: 'পার্সোনাল পিন/কী ৪ থেকে ৩২ অক্ষরের মধ্যে হতে হবে।' });
      return;
    }
    const alreadySet = chatStore.hasPersonalKey(req.user!.id);
    if (alreadySet) {
      if (!currentKey || !chatStore.verifyUserPersonalKey(req.user!.id, currentKey)) {
        res.status(401).json({ error: 'বর্তমান পার্সোনাল পিন/কী সঠিক নয়।' });
        return;
      }
    }
    const updated = chatStore.setPersonalKey(req.user!.id, newKey);
    res.json({
      user: updated,
      pinCredentialToken: chatStore.exportPersonalKeyCredentialToken(req.user!.id) || undefined,
    });
  });

  app.post('/api/me/two-step', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const pin = req.body?.pin === null ? null : String(req.body?.pin || '').trim();
    if (pin !== null && (pin.length < 4 || pin.length > 8)) {
      res.status(400).json({ error: 'Two-step PIN must be 4-8 digits.' });
      return;
    }
    const updated = chatStore.setTwoStepPin(req.user!.id, pin);
    res.json({ user: updated });
  });

  app.post('/api/me/app-lock', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const pin = req.body?.pin === null ? null : typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const fp =
      typeof req.body?.fingerprintEnabled === 'boolean' ? req.body.fingerprintEnabled : undefined;
    const updated = chatStore.setAppLockPin(req.user!.id, pin, fp);
    res.json({ user: updated });
  });

  app.post('/api/me/app-lock/verify', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const ok = chatStore.verifyAppLockPin(req.user!.id, pin);
    if (!ok) {
      res.status(401).json({ error: 'Incorrect App Lock PIN.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/me/passkeys', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const label = typeof req.body?.label === 'string' ? req.body.label : 'Passkey';
    const id = typeof req.body?.id === 'string' ? req.body.id : undefined;
    const updated = chatStore.addPasskey(req.user!.id, label, id);
    res.json({ user: updated });
  });

  app.delete('/api/me/passkeys/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const updated = chatStore.removePasskey(req.user!.id, String(req.params.id));
    res.json({ user: updated });
  });

  app.post('/api/me/change-number', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawNew = typeof req.body?.newPhone === 'string' ? req.body.newPhone : '';
    const normalized = normalizeBDPhone(rawNew);
    if (!normalized) {
      res.status(400).json({ error: 'Enter a valid new Bangladeshi phone number (+880).' });
      return;
    }
    const result = chatStore.changeUserPhone(req.user!.id, normalized);
    if (!result.ok || !result.user) {
      res.status(400).json({ error: result.error || 'Could not change number.' });
      return;
    }
    res.json({ user: result.user });
  });

  app.delete('/api/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    chatStore.deleteUserAccount(req.user!.id);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.patch('/api/me/chat-prefs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const chatKey = typeof req.body?.chatKey === 'string' ? req.body.chatKey : '';
    const patch = req.body?.patch;
    if (!chatKey || !patch || typeof patch !== 'object') {
      res.status(400).json({ error: 'Invalid chat preference payload.' });
      return;
    }
    const updated = chatStore.updateChatPref(req.user!.id, chatKey, patch);
    res.json({ user: updated });
  });

  app.post('/api/me/stickers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 40) : 'Sticker';
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const tags = Array.isArray(req.body?.tags)
      ? req.body.tags.map((t: unknown) => String(t)).slice(0, 8)
      : [];
    if (!dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Valid sticker image data is required.' });
      return;
    }
    const created = chatStore.addSticker(req.user!.id, { label, dataUrl, tags });
    res.json({ sticker: created, user: chatStore.getUserById(req.user!.id) });
  });

  app.delete('/api/me/stickers/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const ok = chatStore.deleteSticker(req.user!.id, String(req.params.id));
    res.json({ ok, user: chatStore.getUserById(req.user!.id) });
  });

  // --- Linked Devices / WhatsApp Web & Desktop Pairing ---
  app.get('/api/devices', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const devices = chatStore.getLinkedDevices(req.user!.id, req.authToken);
    res.json({ devices });
  });

  app.delete('/api/devices/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const ok = chatStore.revokeDeviceById(req.user!.id, String(req.params.id));
    res.json({ ok, devices: chatStore.getLinkedDevices(req.user!.id, req.authToken) });
  });

  app.post('/api/devices/pair', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const pair = chatStore.createDevicePairCode(req.user!.id);
    res.json({ pair });
  });

  app.post('/api/devices/claim-pair', (req: Request, res: Response) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.slice(0, 60) : 'Wire Web Browser';
    const deviceType = req.body?.deviceType === 'desktop' ? 'desktop' : 'web';
    const claimed = chatStore.claimDevicePairCode(code, deviceLabel, deviceType);
    if (!claimed) {
      res.status(400).json({ error: 'Invalid or expired device pairing code.' });
      return;
    }
    const devicePublicKey =
      req.body?.devicePublicKey && typeof req.body.devicePublicKey === 'object'
        ? (req.body.devicePublicKey as Record<string, unknown>)
        : null;
    let keyThumbprint = '';
    if (devicePublicKey) {
      keyThumbprint = computeJwkThumbprintServer(devicePublicKey);
      chatStore.registerTrustedDeviceKey(
        claimed.user.id,
        keyThumbprint,
        devicePublicKey,
        deviceLabel,
      );
    }
    const accounts = chatStore.getAccountsForSession(claimed.session.token);
    const enrollmentProof = keyThumbprint
      ? chatStore.computeDeviceEnrollmentProof(claimed.user.phone, keyThumbprint)
      : undefined;
    const accountProofs: Record<string, { userId: string; phone: string; name: string; proof: string }> = {};
    if (keyThumbprint) {
      for (const acc of accounts) {
        accountProofs[acc.id] = {
          userId: acc.id,
          phone: acc.phone,
          name: acc.name,
          proof: chatStore.computeDeviceEnrollmentProof(acc.phone, keyThumbprint),
        };
      }
    }
    setSessionCookie(req, res, claimed.session.token);
    res.json({
      token: claimed.session.token,
      user: claimed.user,
      accounts,
      enrollmentProof,
      accountProofs,
    });
  });

  // --- User Lookup (BD Phone or @username), Block, Report & Contacts ---
  app.get('/api/users/lookup', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const viewer = req.user!;
    const rawQuery =
      typeof req.query.query === 'string'
        ? req.query.query.trim()
        : typeof req.query.phone === 'string'
          ? req.query.phone.trim()
          : '';

    if (!rawQuery) {
      res.status(400).json({ error: 'Enter a Bangladeshi phone number (+880) or @username.' });
      return;
    }

    if (rawQuery.startsWith('@') || /[a-zA-Z_]/.test(rawQuery)) {
      const target = chatStore.getUserByUsername(rawQuery);
      if (!target) {
        res.json({ registered: false, phone: '', query: rawQuery });
        return;
      }
      res.json({
        registered: true,
        phone: target.phone,
        isSelf: target.id === viewer.id,
        user: chatStore.buildPublicUserView(target, viewer.id),
      });
      return;
    }

    const normalized = normalizeBDPhone(rawQuery);
    if (!normalized) {
      res.status(400).json({
        error: 'Enter a valid Bangladeshi phone number (+880 1XXX-XXXXXX) or @username.',
      });
      return;
    }

    const target = chatStore.getUserByPhone(normalized);
    if (!target) {
      res.json({ registered: false, phone: normalized });
      return;
    }

    res.json({
      registered: true,
      phone: normalized,
      isSelf: target.id === viewer.id,
      user: chatStore.buildPublicUserView(target, viewer.id),
    });
  });

  app.get('/api/users/search', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawQuery =
      typeof req.query.q === 'string'
        ? req.query.q.trim()
        : typeof req.query.query === 'string'
          ? req.query.query.trim()
          : '';
    if (!rawQuery) {
      res.json({ users: [] });
      return;
    }
    const users = chatStore.searchUsers(rawQuery, req.user!.id);
    res.json({ users });
  });

  app.post('/api/users/:id/block', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id);
    const block = Boolean(req.body?.block);
    const updated = chatStore.toggleBlockUser(req.user!.id, targetId, block);
    broadcastPresenceForUser(req.user!.id);
    res.json({ user: updated });
  });

  app.post('/api/users/:id/report', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Abuse or spam';
    const report = chatStore.reportUser(req.user!.id, targetId, reason);
    res.json({ report });
  });

  app.post('/api/users/:id/mute-status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const targetId = String(req.params.id);
    const mute = Boolean(req.body?.mute);
    const updated = chatStore.toggleMuteStatusUser(req.user!.id, targetId, mute);
    res.json({ user: updated });
  });

  app.get('/api/contacts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const contacts = chatStore.getContactsForUser(req.user!.id);
    res.json({ contacts });
  });

  app.post('/api/contacts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const viewer = req.user!;
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const savedName = typeof req.body?.savedName === 'string' ? req.body.savedName : '';

    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      res.status(400).json({ error: 'Please enter a valid Bangladeshi number (+880 1XXX-XXXXXX).' });
      return;
    }

    const target = chatStore.getUserByPhone(normalized);
    if (!target) {
      res.status(404).json({
        error: 'This Bangladeshi number is not registered on Mishkat Wire Chat yet.',
      });
      return;
    }
    if (target.id === viewer.id) {
      res.status(400).json({ error: 'You cannot add your own number as a contact.' });
      return;
    }

    const contact = chatStore.upsertContact(viewer.id, target, savedName);
    broadcastPresenceForUser(viewer.id);
    broadcastPresenceForUser(target.id);
    sendToUser(viewer.id, {
      type: 'presence:update',
      userId: target.id,
      isOnline: contact.user?.isOnline ?? false,
      lastSeen: contact.user?.lastSeen ?? null,
      avatarUrl: contact.user?.avatarUrl ?? null,
    });
    res.json({ contact });
  });

  app.delete('/api/contacts/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const contactId = String(req.params.id);
    const existingEntry = chatStore
      .getContactsForUser(req.user!.id)
      .find((c) => c.id === contactId);
    const removed = chatStore.deleteContact(req.user!.id, contactId);
    if (!removed) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    broadcastPresenceForUser(req.user!.id);
    if (existingEntry) {
      broadcastPresenceForUser(existingEntry.contactUserId);
      const targetAfter = chatStore.getUserById(existingEntry.contactUserId);
      const refreshedView = targetAfter
        ? chatStore.buildPublicUserView(targetAfter, req.user!.id)
        : null;
      sendToUser(req.user!.id, {
        type: 'presence:update',
        userId: existingEntry.contactUserId,
        isOnline: refreshedView?.isOnline ?? false,
        lastSeen: refreshedView?.lastSeen ?? null,
        avatarUrl: refreshedView?.avatarUrl ?? null,
      });
    }
    res.json({ ok: true });
  });

  // --- Chats & Rich Message Actions ---
  app.get('/api/chats', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const flushed = chatStore.flushPendingDeliveriesForUser(req.user!.id);
    for (const deliveredMsg of flushed) {
      sendToUser(deliveredMsg.senderId, {
        type: 'message:status',
        messageId: deliveredMsg.id,
        status: 'delivered',
        deliveredAt: deliveredMsg.deliveredAt,
      });
    }
    const conversations = chatStore.getConversationsForUser(req.user!.id);
    res.json({ conversations });
  });

  app.get('/api/chats/:peerId/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const viewer = req.user!;
    const peerId = String(req.params.peerId);
    const peerUser = chatStore.getUserById(peerId);
    if (!peerUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const messages = chatStore.getConversationMessages(viewer.id, peerId);
    res.json({
      peer: chatStore.buildPublicUserView(peerUser, viewer.id),
      messages,
    });
  });

  app.get('/api/messages/starred', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const messages = chatStore.getStarredMessages(req.user!.id);
    res.json({ messages });
  });

  app.post('/api/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body || {};
    const result = dispatchMessageAndNotify(req.user!.id, {
      id: typeof body.id === 'string' ? body.id : undefined,
      receiverId: typeof body.receiverId === 'string' ? body.receiverId : '',
      groupId: typeof body.groupId === 'string' ? body.groupId : undefined,
      text: typeof body.text === 'string' ? body.text : '',
      attachment: body.attachment && typeof body.attachment === 'object' ? (body.attachment as MessageAttachment) : undefined,
      location: body.location && typeof body.location === 'object' ? (body.location as MessageLocation) : undefined,
      contactCard: body.contactCard && typeof body.contactCard === 'object' ? (body.contactCard as MessageContactCard) : undefined,
      sticker: body.sticker && typeof body.sticker === 'object' ? (body.sticker as ChatMessage['sticker']) : undefined,
      gif: body.gif && typeof body.gif === 'object' ? (body.gif as ChatMessage['gif']) : undefined,
      poll: body.poll && typeof body.poll === 'object' ? (body.poll as MessagePoll) : undefined,
      event: body.event && typeof body.event === 'object' ? (body.event as MessageEvent) : undefined,
      replyTo: body.replyTo && typeof body.replyTo === 'object' ? (body.replyTo as MessageReplyPreview) : undefined,
      forwarded: Boolean(body.forwarded),
      mentions: Array.isArray(body.mentions) ? body.mentions.map((m: unknown) => String(m)).slice(0, 20) : undefined,
      viewOnce: Boolean(body.viewOnce),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ message: result.message });
  });

  app.post('/api/messages/quick-reply', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const sender = req.user!;
    const peerId = typeof req.body?.peerId === 'string' ? req.body.peerId : '';
    const groupId = typeof req.body?.groupId === 'string' ? req.body.groupId : '';
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 4000) : '';
    if (!text) {
      res.status(400).json({ error: 'Reply text cannot be empty.' });
      return;
    }
    const result = dispatchMessageAndNotify(sender.id, {
      receiverId: groupId ? '' : peerId,
      groupId: groupId || undefined,
      text,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, message: result.message });
  });

  app.patch('/api/messages/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    if (!text.trim()) {
      res.status(400).json({ error: 'Edited message cannot be empty.' });
      return;
    }
    const updated = chatStore.editMessage(String(req.params.id), req.user!.id, text);
    if (!updated) {
      res.status(404).json({ error: 'Message not found or cannot edit.' });
      return;
    }
    broadcastMessageUpdate(updated);
    res.json({ message: updated });
  });

  app.delete('/api/messages/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const mode = req.query.mode === 'everyone' || req.body?.mode === 'everyone' ? 'everyone' : 'me';
    const updated = chatStore.deleteMessage(String(req.params.id), req.user!.id, mode);
    if (!updated) {
      res.status(404).json({ error: 'Message not found or permission denied.' });
      return;
    }
    if (mode === 'everyone') {
      broadcastMessageUpdate(updated);
    }
    res.json({ message: updated });
  });

  app.post('/api/messages/:id/react', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim().slice(0, 16) : '';
    if (!emoji) {
      res.status(400).json({ error: 'Emoji required.' });
      return;
    }
    const updated = chatStore.toggleMessageReaction(String(req.params.id), req.user!.id, emoji);
    if (!updated) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    broadcastMessageUpdate(updated);
    res.json({ message: updated });
  });

  app.post('/api/messages/:id/star', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const updated = chatStore.toggleStarMessage(String(req.params.id), req.user!.id);
    if (!updated) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    res.json({ message: updated });
  });

  app.post('/api/messages/:id/pin', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const pinned = Boolean(req.body?.pinned);
    const updated = chatStore.togglePinMessage(String(req.params.id), pinned);
    if (!updated) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    broadcastMessageUpdate(updated);
    res.json({ message: updated });
  });

  app.post('/api/messages/:id/open-view-once', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const updated = chatStore.openViewOnceMessage(String(req.params.id), req.user!.id);
    if (!updated) {
      res.status(404).json({ error: 'View-once message not found.' });
      return;
    }
    broadcastMessageUpdate(updated);
    res.json({ message: updated });
  });

  app.post('/api/messages/:id/poll-vote', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId : '';
    const updated = chatStore.votePoll(String(req.params.id), req.user!.id, optionId);
    if (!updated) {
      res.status(404).json({ error: 'Poll not found.' });
      return;
    }
    broadcastMessageUpdate(updated);
    res.json({ message: updated });
  });

  app.post('/api/messages/:id/rsvp', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const status =
      req.body?.status === 'maybe' || req.body?.status === 'declined' ? req.body.status : 'going';
    const updated = chatStore.rsvpEvent(String(req.params.id), req.user!.id, status);
    if (!updated) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    broadcastMessageUpdate(updated);
    res.json({ message: updated });
  });

  app.post('/api/chats/:chatKey/clear', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const chatKey = String(req.params.chatKey);
    const isGroup = Boolean(req.body?.isGroup);
    const cleared = chatStore.clearChatForUser(req.user!.id, chatKey, isGroup);
    res.json({ ok: true, cleared });
  });

  app.delete('/api/chats/:chatKey', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const chatKey = String(req.params.chatKey);
    const isGroup = req.query.isGroup === 'true' || Boolean(req.body?.isGroup);
    const cleared = chatStore.deleteChatForUser(req.user!.id, chatKey, isGroup);
    const user = chatStore.getUserById(req.user!.id);
    res.json({ ok: true, cleared, user });
  });

  app.post('/api/chats/:chatKey/mark-read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const chatKey = String(req.params.chatKey);
    const isGroup = Boolean(req.body?.isGroup);
    const prefKey = isGroup ? `group:${chatKey}` : chatKey;
    const updatedUser = chatStore.updateChatPref(req.user!.id, prefKey, { markedUnread: false });
    if (isGroup) {
      chatStore.markGroupMessagesSeen(chatKey, req.user!.id);
    } else {
      const seenMsgs = chatStore.markConversationSeen(req.user!.id, chatKey);
      if (seenMsgs.length > 0) {
        sendToUser(chatKey, {
          type: 'message:status_bulk',
          peerId: req.user!.id,
          messageIds: seenMsgs.map((m) => m.id),
          status: 'seen',
          seenAt: seenMsgs[0].seenAt,
        });
      }
    }
    res.json({ ok: true, user: updatedUser });
  });

  // --- Broadcast Lists (#167) ---
  app.get('/api/broadcasts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ broadcasts: chatStore.getBroadcastLists(req.user!.id) });
  });

  app.post('/api/broadcasts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : 'Broadcast List';
    const recipientIds = Array.isArray(req.body?.recipientIds)
      ? req.body.recipientIds.map((id: unknown) => String(id))
      : [];
    const list = chatStore.createBroadcastList(req.user!.id, name, recipientIds);
    res.json({ broadcast: list });
  });

  app.delete('/api/broadcasts/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const ok = chatStore.deleteBroadcastList(req.user!.id, String(req.params.id));
    res.json({ ok });
  });

  app.post('/api/broadcasts/:id/send', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const lists = chatStore.getBroadcastLists(req.user!.id);
    const list = lists.find((b) => b.id === String(req.params.id));
    if (!list) {
      res.status(404).json({ error: 'Broadcast list not found.' });
      return;
    }
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 4000) : '';
    const attachment = req.body?.attachment as MessageAttachment | undefined;
    if (!text && !attachment) {
      res.status(400).json({ error: 'Message text or attachment required.' });
      return;
    }
    const sentMessages: ChatMessage[] = [];
    for (const recipientId of list.recipientIds) {
      const result = dispatchMessageAndNotify(req.user!.id, {
        receiverId: recipientId,
        text,
        attachment,
      });
      if (result.ok) sentMessages.push(result.message);
    }
    res.json({ sentCount: sentMessages.length });
  });

  // --- Groups (#101–#120) ---
  app.get('/api/groups', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ groups: chatStore.getGroupsForUser(req.user!.id) });
  });

  app.post('/api/groups', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    if (!name.trim()) {
      res.status(400).json({ error: 'Group name is required.' });
      return;
    }
    const memberIds = Array.isArray(req.body?.memberIds)
      ? req.body.memberIds.map((id: unknown) => String(id))
      : [];
    const created = chatStore.createGroup({
      creatorId: req.user!.id,
      name,
      description: typeof req.body?.description === 'string' ? req.body.description : '',
      avatarUrl: typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl : null,
      memberIds,
      announcementOnly: Boolean(req.body?.announcementOnly),
    });
    const hydrated = chatStore.hydrateGroupForUser(created, req.user!.id);
    for (const mid of created.memberIds) {
      sendToUser(mid, { type: 'group:updated', groupId: created.id });
    }
    res.json({ group: hydrated });
  });

  app.get('/api/groups/:id/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const grp = chatStore.getGroup(String(req.params.id));
    if (!grp || !grp.memberIds.includes(req.user!.id)) {
      res.status(404).json({ error: 'Group not found or access denied.' });
      return;
    }
    const messages = chatStore.getGroupMessages(req.user!.id, grp.id);
    res.json({
      group: chatStore.hydrateGroupForUser(grp, req.user!.id),
      messages,
    });
  });

  app.patch('/api/groups/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const result = chatStore.updateGroup(String(req.params.id), req.user!.id, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      description: typeof req.body?.description === 'string' ? req.body.description : undefined,
      avatarUrl:
        req.body?.avatarUrl === null || typeof req.body?.avatarUrl === 'string'
          ? req.body.avatarUrl
          : undefined,
      announcementOnly:
        typeof req.body?.announcementOnly === 'boolean' ? req.body.announcementOnly : undefined,
      permissions: req.body?.permissions,
      disappearingMs:
        typeof req.body?.disappearingMs === 'number' ? req.body.disappearingMs : undefined,
      regenerateInvite: Boolean(req.body?.regenerateInvite),
    });
    if (!result.ok || !result.group) {
      res.status(403).json({ error: result.error || 'Cannot update group.' });
      return;
    }
    for (const mid of result.group.memberIds) {
      sendToUser(mid, { type: 'group:updated', groupId: result.group.id });
    }
    res.json({ group: chatStore.hydrateGroupForUser(result.group, req.user!.id) });
  });

  app.post('/api/groups/:id/members', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const memberIds = Array.isArray(req.body?.memberIds)
      ? req.body.memberIds.map((id: unknown) => String(id))
      : [];
    const result = chatStore.addGroupMembers(String(req.params.id), req.user!.id, memberIds);
    if (!result.ok || !result.group) {
      res.status(403).json({ error: result.error || 'Cannot add members.' });
      return;
    }
    for (const mid of result.group.memberIds) {
      sendToUser(mid, { type: 'group:updated', groupId: result.group.id });
    }
    res.json({ group: chatStore.hydrateGroupForUser(result.group, req.user!.id) });
  });

  app.delete(
    '/api/groups/:id/members/:userId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const targetId = String(req.params.userId);
      const result = chatStore.removeGroupMember(String(req.params.id), req.user!.id, targetId);
      if (!result.ok || !result.group) {
        res.status(403).json({ error: result.error || 'Cannot remove member.' });
        return;
      }
      sendToUser(targetId, { type: 'group:updated', groupId: result.group.id });
      for (const mid of result.group.memberIds) {
        sendToUser(mid, { type: 'group:updated', groupId: result.group.id });
      }
      res.json({ group: chatStore.hydrateGroupForUser(result.group, req.user!.id) });
    },
  );

  app.post('/api/groups/:id/admin', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const targetId = typeof req.body?.userId === 'string' ? req.body.userId : '';
    const makeAdmin = Boolean(req.body?.makeAdmin);
    const result = chatStore.setGroupAdminRole(String(req.params.id), req.user!.id, targetId, makeAdmin);
    if (!result.ok || !result.group) {
      res.status(403).json({ error: result.error || 'Cannot update admin role.' });
      return;
    }
    for (const mid of result.group.memberIds) {
      sendToUser(mid, { type: 'group:updated', groupId: result.group.id });
    }
    res.json({ group: chatStore.hydrateGroupForUser(result.group, req.user!.id) });
  });

  app.post('/api/groups/join/:inviteCode', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const result = chatStore.joinGroupByInvite(String(req.params.inviteCode), req.user!.id);
    if (!result.ok || !result.group) {
      res.status(404).json({ error: result.error || 'Invite link invalid.' });
      return;
    }
    for (const mid of result.group.adminIds) {
      sendToUser(mid, { type: 'group:updated', groupId: result.group.id });
    }
    res.json({
      status: result.status,
      group: chatStore.hydrateGroupForUser(result.group, req.user!.id),
    });
  });

  app.post('/api/groups/:id/pending/:userId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const approve = Boolean(req.body?.approve);
    const targetId = String(req.params.userId);
    const result = chatStore.resolvePendingGroupMember(
      String(req.params.id),
      req.user!.id,
      targetId,
      approve,
    );
    if (!result.ok || !result.group) {
      res.status(403).json({ error: result.error || 'Cannot process approval.' });
      return;
    }
    sendToUser(targetId, { type: 'group:updated', groupId: result.group.id });
    for (const mid of result.group.memberIds) {
      sendToUser(mid, { type: 'group:updated', groupId: result.group.id });
    }
    res.json({ group: chatStore.hydrateGroupForUser(result.group, req.user!.id) });
  });

  app.post('/api/groups/:id/voice-chat', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const join = Boolean(req.body?.join);
    const grp = chatStore.toggleGroupVoiceChat(String(req.params.id), req.user!.id, join);
    if (!grp) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }
    for (const mid of grp.memberIds) {
      sendToUser(mid, { type: 'group:updated', groupId: grp.id });
    }
    res.json({ group: chatStore.hydrateGroupForUser(grp, req.user!.id) });
  });

  // --- Communities (#121–#126) ---
  app.get('/api/communities', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ communities: chatStore.getCommunitiesForUser(req.user!.id) });
  });

  app.post('/api/communities', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    if (!name.trim()) {
      res.status(400).json({ error: 'Community name is required.' });
      return;
    }
    const groupIds = Array.isArray(req.body?.groupIds)
      ? req.body.groupIds.map((id: unknown) => String(id))
      : [];
    const community = chatStore.createCommunity({
      creatorId: req.user!.id,
      name,
      description: typeof req.body?.description === 'string' ? req.body.description : '',
      groupIds,
    });
    res.json({ community });
  });

  app.post('/api/communities/:id/groups', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const groupId = typeof req.body?.groupId === 'string' ? req.body.groupId : '';
    const result = chatStore.addGroupToCommunity(String(req.params.id), req.user!.id, groupId);
    if (!result.ok) {
      res.status(403).json({ error: result.error || 'Could not add group to community.' });
      return;
    }
    res.json({ community: result.community });
  });

  app.post('/api/communities/:id/mute', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const community = chatStore.toggleCommunityMute(String(req.params.id), req.user!.id);
    if (!community) {
      res.status(404).json({ error: 'Community not found.' });
      return;
    }
    res.json({ community });
  });

  // --- Channels (#127–#134) ---
  app.get('/api/channels', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json({ channels: chatStore.listChannels(q) });
  });

  app.post('/api/channels', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const handle = typeof req.body?.handle === 'string' ? req.body.handle : '';
    if (!name.trim() || !handle.trim()) {
      res.status(400).json({ error: 'Channel name and @handle are required.' });
      return;
    }
    const result = chatStore.createChannel({
      ownerId: req.user!.id,
      name,
      handle,
      description: typeof req.body?.description === 'string' ? req.body.description : '',
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ channel: result.channel });
  });

  app.post('/api/channels/:id/follow', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const channel = chatStore.toggleFollowChannel(String(req.params.id), req.user!.id);
    if (!channel) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }
    res.json({ channel });
  });

  app.post('/api/channels/:id/posts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const attachment = req.body?.attachment as MessageAttachment | undefined;
    const poll = req.body?.poll as MessagePoll | undefined;
    if (!text.trim() && !attachment && !poll) {
      res.status(400).json({ error: 'Post text, attachment, or poll required.' });
      return;
    }
    const post = chatStore.addChannelPost(String(req.params.id), req.user!.id, {
      text,
      attachment,
      poll,
    });
    if (!post) {
      res.status(403).json({ error: 'Only channel admins can post updates.' });
      return;
    }
    res.json({ post });
  });

  app.post(
    '/api/channels/:id/posts/:postId/react',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.slice(0, 8) : '👍';
      const channel = chatStore.reactChannelPost(
        String(req.params.id),
        String(req.params.postId),
        req.user!.id,
        emoji,
      );
      if (!channel) {
        res.status(404).json({ error: 'Channel post not found.' });
        return;
      }
      res.json({ channel });
    },
  );

  app.post(
    '/api/channels/:id/posts/:postId/vote',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId : '';
      const channel = chatStore.voteChannelPoll(
        String(req.params.id),
        String(req.params.postId),
        req.user!.id,
        optionId,
      );
      if (!channel) {
        res.status(404).json({ error: 'Channel poll not found.' });
        return;
      }
      res.json({ channel });
    },
  );

  // --- File Uploads & Media Serving ---
  app.post(
    '/api/upload',
    requireAuth,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      uploadMiddleware.single('file')(req, res, (err: unknown) => {
        if (err) {
          const message = err instanceof Error ? err.message : 'File upload failed.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file attached.' });
        return;
      }

      const id = crypto.randomUUID();
      const accessToken = crypto.randomBytes(16).toString('hex');
      const ext = path.extname(file.originalname).toLowerCase();
      const isVoiceNote = req.body?.isVoiceNote === 'true';
      const isVideoNote = req.body?.isVideoNote === 'true';
      const kind = isVoiceNote
        ? 'audio'
        : isVideoNote
          ? 'video'
          : classifyAttachmentKind(file.mimetype, ext);
      const safeMime = isVoiceNote
        ? file.mimetype?.startsWith('audio/')
          ? file.mimetype
          : 'audio/webm'
        : file.mimetype || 'application/octet-stream';

      const stored = chatStore.saveUpload({
        id,
        accessToken,
        diskFilename: file.filename,
        originalName: file.originalname,
        mimeType: safeMime,
        size: file.size,
        kind,
        uploaderId: req.user!.id,
        createdAt: Date.now(),
      });

      const url = `/api/media/${stored.id}/${stored.accessToken}`;
      const attachment: MessageAttachment = {
        id: stored.id,
        url,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        size: stored.size,
        kind: stored.kind,
        isHd: req.body?.isHd === 'true',
        isVoiceNote,
        isVideoNote,
        durationSeconds: req.body?.durationSeconds
          ? Number(req.body.durationSeconds)
          : undefined,
      };
      res.json({ attachment });
    },
  );

  app.get('/api/media/:fileId/:accessToken', (req: Request, res: Response) => {
    const fileId = String(req.params.fileId);
    const accessToken = String(req.params.accessToken);
    const upload = chatStore.getUpload(fileId);
    if (!upload || upload.accessToken !== accessToken) {
      res.status(404).json({ error: 'Media not found.' });
      return;
    }

    const resolvedPath = path.resolve(UPLOAD_DIR, upload.diskFilename);
    if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Media file missing.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', upload.mimeType);
    if (upload.kind === 'document' || req.query.download === '1') {
      const safeDownloadName = upload.originalName.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    }
    res.sendFile(resolvedPath);
  });

  function sendPushAvatarResponse(res: Response, avatarUrl: string | null | undefined): void {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    if (avatarUrl && avatarUrl.startsWith('data:image/')) {
      const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(avatarUrl);
      if (match) {
        const mime = match[1];
        const buf = Buffer.from(match[2], 'base64');
        res.setHeader('Content-Type', mime);
        res.send(buf);
        return;
      }
    }

    if (avatarUrl && avatarUrl.startsWith('/api/media/')) {
      const parts = avatarUrl.split('/').filter(Boolean);
      if (parts.length >= 4) {
        const upload = chatStore.getUpload(parts[2]);
        if (upload && upload.accessToken === parts[3]) {
          const resolvedPath = path.resolve(UPLOAD_DIR, upload.diskFilename);
          if (resolvedPath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolvedPath)) {
            res.setHeader('Content-Type', upload.mimeType);
            res.sendFile(resolvedPath);
            return;
          }
        }
      }
    }

    const fallbackCandidates = [
      path.resolve(process.cwd(), 'public', 'pwa-192x192.png'),
      path.resolve(process.cwd(), 'dist', 'pwa-192x192.png'),
    ];
    for (const candidate of fallbackCandidates) {
      if (fs.existsSync(candidate)) {
        res.setHeader('Content-Type', 'image/png');
        res.sendFile(candidate);
        return;
      }
    }
    res.status(404).end();
  }

  // Signed public avatar endpoints for OS Web Push notifications (keeps FCM payload < 4KB)
  app.get('/api/push/avatar/:userId/:sig', (req: Request, res: Response) => {
    const userId = String(req.params.userId || '');
    const sig = String(req.params.sig || '');
    if (!userId || !verifyPushAvatarSig(userId, sig)) {
      res.status(403).end();
      return;
    }
    const targetUser = chatStore.getUserById(userId);
    sendPushAvatarResponse(res, targetUser?.avatarUrl);
  });

  app.get('/api/push/group-avatar/:groupId/:sig', (req: Request, res: Response) => {
    const groupId = String(req.params.groupId || '');
    const sig = String(req.params.sig || '');
    if (!groupId || !verifyPushAvatarSig(groupId, sig)) {
      res.status(403).end();
      return;
    }
    const grp = chatStore.getGroup(groupId);
    sendPushAvatarResponse(res, grp?.avatarUrl);
  });

  // --- Calls History, Reliable Initiation & Call Links (#58–#69) ---
  app.get('/api/calls', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const calls = chatStore.getCallsForUser(req.user!.id);
    const callLinks = chatStore.getCallLinks(req.user!.id);
    res.json({ calls, callLinks });
  });

  app.post('/api/calls/start', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const callId = typeof req.body?.callId === 'string' ? req.body.callId : crypto.randomUUID();
    const toUserId = typeof req.body?.toUserId === 'string' ? req.body.toUserId : '';
    const callType = req.body?.callType === 'video' ? 'video' : 'audio';
    const result = initiateOneToOneCall(req.user!.id, { callId, toUserId, callType });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/calls/:callId/accept', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const callId = String(req.params.callId || '');
    const call = activeCalls.get(callId);
    if (!call || call.receiverId !== req.user!.id) {
      res.status(404).json({ error: 'Call not found.' });
      return;
    }
    call.answeredAt = call.answeredAt || Date.now();
    sendToUser(call.callerId, {
      type: 'call:accepted',
      callId,
      byUserId: req.user!.id,
    });
    res.json({ ok: true });
  });

  app.post('/api/calls/:callId/reject', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const callId = String(req.params.callId || '');
    const call = activeCalls.get(callId);
    if (!call || call.receiverId !== req.user!.id) {
      res.json({ ok: false });
      return;
    }
    finalizeCall(call, 'rejected', true, false);
    res.json({ ok: true });
  });

  app.post('/api/calls/:callId/signal', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const callId = String(req.params.callId || '');
    const type = String(req.body?.type || '');
    const toUserId = typeof req.body?.toUserId === 'string' ? req.body.toUserId : '';
    if (
      !toUserId ||
      !callId ||
      !['call:offer', 'call:answer', 'call:ice', 'call:screen_share'].includes(type)
    ) {
      res.status(400).json({ error: 'Invalid signal payload.' });
      return;
    }
    const delivered = sendToUser(toUserId, {
      type,
      callId,
      fromUserId: req.user!.id,
      payload: req.body?.payload,
      sharing: Boolean(req.body?.sharing),
    });
    res.json({ ok: true, delivered });
  });

  app.post('/api/calls/:callId/hangup', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const callId = String(req.params.callId || '');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const ended = hangupOneToOneCall(req.user!.id, { callId, reason });
    res.json({ ok: ended });
  });

  app.post('/api/calls/seen', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    chatStore.markMissedCallsSeen(req.user!.id);
    res.json({ ok: true });
  });

  app.post('/api/calls/links', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const callType = req.body?.callType === 'video' ? 'video' : 'audio';
    const link = chatStore.createCallLink(req.user!.id, callType);
    res.json({ callLink: link });
  });

  app.post('/api/calls/links/:code/join', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const link = chatStore.getCallLinkByCode(String(req.params.code));
    if (!link) {
      res.status(404).json({ error: 'Call link not found.' });
      return;
    }
    const creator = chatStore.getUserById(link.creatorId);
    res.json({
      callLink: link,
      creator: creator ? chatStore.buildPublicUserView(creator, req.user!.id) : null,
    });
  });

  // --- Stories (#90–#100) ---
  app.get('/api/stories', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const stories = chatStore.getVisibleStories(req.user!.id);
    res.json({ stories });
  });

  app.post('/api/stories', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const type = req.body?.type;
    if (!['text', 'image', 'video', 'voice'].includes(type)) {
      res.status(400).json({ error: 'Invalid story type.' });
      return;
    }

    const privacy = validatePrivacyRule(req.body?.privacy)
      ? req.body.privacy
      : user.privacy.status;

    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 400) : undefined;
    const bgColor =
      typeof req.body?.bgColor === 'string' ? req.body.bgColor.slice(0, 30) : '#065F46';
    const mediaUrl =
      typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.slice(0, 300) : undefined;
    const caption =
      typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 200) : undefined;
    const mentions = Array.isArray(req.body?.mentions)
      ? req.body.mentions.map((m: unknown) => String(m)).slice(0, 20)
      : [];

    if (type === 'text' && !text) {
      res.status(400).json({ error: 'Status text cannot be empty.' });
      return;
    }
    if ((type === 'image' || type === 'video' || type === 'voice') && !mediaUrl) {
      res.status(400).json({ error: 'Media upload is required for photo, video, or voice status.' });
      return;
    }

    const story = chatStore.createStory({
      userId: user.id,
      type,
      text,
      bgColor,
      mediaUrl,
      caption,
      mentions,
      privacy,
    });

    for (const [viewerId] of userSockets) {
      if (viewerId === user.id) continue;
      if (chatStore.canViewRule(user, viewerId, story.privacy)) {
        sendToUser(viewerId, { type: 'story:updated' });
      }
    }

    res.json({ story });
  });

  app.post('/api/stories/:id/view', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const story = chatStore.recordStoryView(String(req.params.id), req.user!.id);
    if (!story) {
      res.status(404).json({ error: 'Story not found or expired.' });
      return;
    }
    if (story.userId !== req.user!.id) {
      sendToUser(story.userId, { type: 'story:updated' });
    }
    res.json({ ok: true });
  });

  app.post('/api/stories/:id/react', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.slice(0, 8) : '❤️';
    const story = chatStore.reactToStory(String(req.params.id), req.user!.id, emoji);
    if (!story) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    sendToUser(story.userId, { type: 'story:updated' });
    res.json({ ok: true });
  });

  app.delete('/api/stories/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const deleted = chatStore.deleteStory(String(req.params.id), req.user!.id);
    if (!deleted) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // --- Storage Management, Encrypted Backup & Chat Transfer (#156–#166) ---
  app.get('/api/storage', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(chatStore.getStorageSummary(req.user!.id));
  });

  app.delete(
    '/api/storage/uploads/:id',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const ok = chatStore.deleteUserUpload(req.user!.id, String(req.params.id));
      res.json({ ok });
    },
  );

  app.get('/api/backup', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ bundle: chatStore.buildBackupBundle(req.user!.id) });
  });

  app.get('/api/backup/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(chatStore.getDailyBackupStatus(req.user!.id));
  });

  app.post('/api/backup/daily-run', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const summary = chatStore.saveDailyBackupForUser(req.user!.id, {
      force: Boolean(req.body?.force),
    });
    const status = chatStore.getDailyBackupStatus(req.user!.id);
    res.json({ ok: Boolean(summary), summary, ...status });
  });

  app.post('/api/backup/restore-daily', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const dateKey = typeof req.body?.dateKey === 'string' ? req.body.dateKey : undefined;
    const result = chatStore.restoreDailyCheckpoint(req.user!.id, dateKey);
    res.json({ ok: true, ...result, user: chatStore.getUserById(req.user!.id) });
  });

  app.post('/api/backup/restore', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const bundle = req.body?.bundle;
    if (!bundle || typeof bundle !== 'object') {
      res.status(400).json({ error: 'Invalid backup bundle.' });
      return;
    }
    const restoreDeletedForMe = req.body?.restoreDeletedForMe !== false;
    const result = chatStore.restoreBackupBundle(req.user!.id, bundle, { restoreDeletedForMe });
    chatStore.saveDailyBackupForUser(req.user!.id, { force: true });
    res.json({ ok: true, ...result, user: chatStore.getUserById(req.user!.id) });
  });

  app.post('/api/backup/auto-sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const bundle = req.body?.bundle;
    if (!bundle || typeof bundle !== 'object') {
      res.status(400).json({ error: 'Invalid backup bundle.' });
      return;
    }
    const result = chatStore.restoreBackupBundle(req.user!.id, bundle, { restoreDeletedForMe: false });
    chatStore.saveDailyBackupForUser(req.user!.id);
    res.json({ ok: true, ...result });
  });

  app.post('/api/transfer/create', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const transfer = chatStore.createTransferCode(req.user!.id);
    res.json({ transfer });
  });

  app.post('/api/transfer/claim', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const result = chatStore.claimTransferCode(code, req.user!.id);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, bundle: result.bundle });
  });

  // --- Wire AI Assistant (#182) & Chat Translation (#181) ---
  app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 4000) : '';
    const rawMode = typeof req.body?.mode === 'string' ? req.body.mode : 'general';
    const mode = (['general', 'study', 'code', 'translate', 'write'].includes(rawMode)
      ? rawMode
      : 'general') as 'general' | 'study' | 'code' | 'translate' | 'write';

    let image: { mimeType: string; data: string } | undefined;
    if (req.body?.image && typeof req.body.image === 'object') {
      const mimeType =
        typeof req.body.image.mimeType === 'string' ? req.body.image.mimeType.trim().toLowerCase() : '';
      const data = typeof req.body.image.data === 'string' ? req.body.image.data.trim() : '';
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
      if (allowedMimes.includes(mimeType) && data.length > 0 && data.length <= 7_000_000) {
        image = { mimeType, data };
      } else if (data.length > 7_000_000) {
        res.status(413).json({ error: 'Image is too large. Please pick a smaller image.' });
        return;
      }
    }

    const prompt = rawPrompt || (image ? 'Analyze this image and explain what you see.' : '');
    if (!prompt && !image) {
      res.status(400).json({ error: 'Prompt or image is required.' });
      return;
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .filter(
            (h: unknown): h is { role: 'user' | 'model'; text: string } =>
              Boolean(h) &&
              typeof h === 'object' &&
              ((h as { role?: string }).role === 'user' ||
                (h as { role?: string }).role === 'model') &&
              typeof (h as { text?: unknown }).text === 'string',
          )
          .slice(-14)
      : [];

    try {
      const reply = await askWireAi({ prompt, history, mode, image });
      res.json({ reply });
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Miskat AI service is currently unavailable.',
      });
    }
  });

  app.post('/api/ai/translate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
    const targetLanguage =
      typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage.trim() : 'English';
    if (!text) {
      res.status(400).json({ error: 'Message text required for translation.' });
      return;
    }
    try {
      const translated = await translateMessageText({ text, targetLanguage });
      res.json({ translated });
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Translation service is unavailable.',
      });
    }
  });

  app.post('/api/ai/guide', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 500) : '';
    if (!question) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }
    const result = await answerGuideQuestion(question);
    res.json(result);
  });

  app.get(['/health', '/healthz'], (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, status: 'healthy' });
  });

  // Ensure Notification Service Worker is never stale-cached by browsers
  app.get(['/sw-notif.js', '/sw.js', '/dev-sw.js'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // --- Vite / Static Frontend ---
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const useStaticDist =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndexPath));

  if (!useStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('sw-notif.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexPath)) {
        res.sendFile(distIndexPath);
      } else {
        res.status(503).send('Application bundle is missing. Run npm run build first.');
      }
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const aliveSockets = new WeakMap<WebSocket, boolean>();

  const wsHeartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.ping();
        } catch {
          client.terminate();
        }
      }
    }
  }, 10000);

  wss.on('close', () => {
    clearInterval(wsHeartbeatTimer);
  });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    let authedUserId: string | null = null;
    aliveSockets.set(ws, true);
    socketLastActivityAt.set(ws, Date.now());
    ws.on('pong', () => {
      aliveSockets.set(ws, true);
      if (socketForegroundState.get(ws) === true) {
        socketLastActivityAt.set(ws, Date.now());
      }
    });

    function detachSocketFromPreviousUser(): void {
      if (!authedUserId) return;
      const prevId = authedUserId;
      const prevSet = userSockets.get(prevId);
      if (prevSet) {
        prevSet.delete(ws);
        if (prevSet.size === 0) userSockets.delete(prevId);
      }
      const fgCount = countForegroundSockets(prevId);
      const fallbackTs = lastAwayTimestampByUser.get(prevId) ?? socketLastActivityAt.get(ws);
      const changed = chatStore.syncOnlineSocketCount(prevId, fgCount, fallbackTs);
      if (changed) broadcastPresenceForUser(prevId);
      authedUserId = null;
    }

    function completeSocketAuth(token: string, isVisible = false): void {
      const user = chatStore.getUserBySessionToken(token);
      if (!user) {
        ws.send(JSON.stringify({ type: 'auth:error', error: 'Invalid session.' }));
        ws.close();
        return;
      }

      if (authedUserId && authedUserId !== user.id) {
        detachSocketFromPreviousUser();
      }

      authedUserId = user.id;
      clearPendingCallTimersForUser(user.id);
      let set = userSockets.get(user.id);
      if (!set) {
        set = new Set();
        userSockets.set(user.id, set);
      }
      set.add(ws);
      socketForegroundState.set(ws, isVisible);
      if (isVisible) {
        lastAwayTimestampByUser.delete(user.id);
        socketLastActivityAt.set(ws, Date.now());
      }

      let becameOnline = false;
      if (isVisible) {
        becameOnline = chatStore.syncOnlineSocketCount(
          user.id,
          countForegroundSockets(user.id),
        );
      }

      const flushed = chatStore.flushPendingDeliveriesForUser(user.id);
      for (const deliveredMsg of flushed) {
        ws.send(JSON.stringify({ type: 'message:new', message: deliveredMsg }));
        sendToUser(deliveredMsg.senderId, {
          type: 'message:status',
          messageId: deliveredMsg.id,
          status: 'delivered',
          deliveredAt: deliveredMsg.deliveredAt,
        });
      }

      if (becameOnline) {
        broadcastPresenceForUser(user.id);
      }

      const calls = chatStore.getCallsForUser(user.id);
      const unseenMissedCalls = calls.filter(
        (c) => c.receiverId === user.id && c.status === 'missed' && !c.seenByReceiver,
      );

      ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id, unseenMissedCalls }));

      for (const call of activeCalls.values()) {
        if (call.receiverId === user.id && !call.answeredAt) {
          const caller = chatStore.getUserById(call.callerId);
          if (caller) {
            const callerView = chatStore.buildPublicUserView(caller, user.id);
            ws.send(
              JSON.stringify({
                type: 'call:incoming',
                callId: call.callId,
                callType: call.callType,
                fromUser: callerView,
              }),
            );
            sendToUser(call.callerId, {
              type: 'call:state',
              callId: call.callId,
              state: 'ringing',
            });
          }
        } else if (
          call.answeredAt &&
          (call.callerId === user.id || call.receiverId === user.id)
        ) {
          ws.send(
            JSON.stringify({
              type: 'call:active_sync',
              callId: call.callId,
              callType: call.callType,
              peerId: call.callerId === user.id ? call.receiverId : call.callerId,
              startedAt: call.startedAt,
              answeredAt: call.answeredAt,
            }),
          );
        }
      }

      for (const gCall of activeGroupCalls.values()) {
        if (gCall.initiatorId === user.id || gCall.participantIds.has(user.id)) continue;
        const grp = chatStore.getGroup(gCall.groupId);
        const caller = chatStore.getUserById(gCall.initiatorId);
        if (grp && caller && grp.memberIds.includes(user.id)) {
          const fromView = chatStore.buildPublicUserView(caller, user.id);
          ws.send(
            JSON.stringify({
              type: 'group-call:incoming',
              callId: gCall.callId,
              groupId: grp.id,
              groupName: grp.name,
              callType: gCall.callType,
              fromUser: fromView,
            }),
          );
        }
      }
    }

    // Auto-authenticate if session cookie exists on upgrade (starts hidden until client auth confirms visible)
    const reqCookies = parseCookies(req.headers.cookie);
    const cookieToken = reqCookies[DIRECT_SESSION_COOKIE_NAME] || reqCookies[SESSION_COOKIE_NAME];
    if (cookieToken && chatStore.getUserBySessionToken(cookieToken)) {
      completeSocketAuth(cookieToken, false);
    }

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }

      const eventType = String(msg.type || '');
      aliveSockets.set(ws, true);

      if (eventType === 'ping') {
        if (socketForegroundState.get(ws) === true) {
          socketLastActivityAt.set(ws, Date.now());
        }
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }

      if (eventType === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const isVisible = msg.visible === true;
        completeSocketAuth(token, isVisible);
        return;
      }

      if (!authedUserId) {
        ws.send(JSON.stringify({ type: 'error', error: 'Not authenticated.' }));
        return;
      }

      if (eventType === 'presence:away') {
        const awayTs = typeof msg.ts === 'number' && Number.isFinite(msg.ts) ? Math.min(Date.now(), msg.ts) : Date.now();
        const wasForeground = socketForegroundState.get(ws) === true;
        socketForegroundState.set(ws, false);
        const fgCount = countForegroundSockets(authedUserId);
        if (fgCount === 0) {
          if (wasForeground || chatStore.isUserOnline(authedUserId)) {
            lastAwayTimestampByUser.set(authedUserId, awayTs);
          }
          const changed = chatStore.markUserAwayNow(authedUserId, awayTs);
          if (changed) broadcastPresenceForUser(authedUserId);
        }
        return;
      }

      if (eventType === 'presence:active') {
        socketForegroundState.set(ws, true);
        socketLastActivityAt.set(ws, Date.now());
        lastAwayTimestampByUser.delete(authedUserId);
        const becameOnline = chatStore.syncOnlineSocketCount(
          authedUserId,
          countForegroundSockets(authedUserId),
        );
        if (becameOnline) broadcastPresenceForUser(authedUserId);
        return;
      }

      if (eventType === 'message:ack') {
        const messageId = typeof msg.messageId === 'string' ? msg.messageId : '';
        if (!messageId) return;
        const m = chatStore.getMessageById(messageId);
        if (m && !m.groupId && m.receiverId === authedUserId && m.status === 'sent') {
          const delivered = chatStore.markMessageDelivered(messageId);
          if (delivered) {
            sendToUser(delivered.senderId, {
              type: 'message:status',
              messageId: delivered.id,
              status: 'delivered',
              deliveredAt: delivered.deliveredAt,
            });
          }
        }
        return;
      }

      if (eventType === 'message:send') {
        const result = dispatchMessageAndNotify(authedUserId, {
          id: typeof msg.id === 'string' ? msg.id : undefined,
          receiverId: typeof msg.receiverId === 'string' ? msg.receiverId : '',
          groupId: typeof msg.groupId === 'string' ? msg.groupId : undefined,
          text: typeof msg.text === 'string' ? msg.text : '',
          attachment:
            msg.attachment && typeof msg.attachment === 'object'
              ? (msg.attachment as MessageAttachment)
              : undefined,
          location:
            msg.location && typeof msg.location === 'object'
              ? (msg.location as MessageLocation)
              : undefined,
          contactCard:
            msg.contactCard && typeof msg.contactCard === 'object'
              ? (msg.contactCard as MessageContactCard)
              : undefined,
          sticker:
            msg.sticker && typeof msg.sticker === 'object'
              ? (msg.sticker as ChatMessage['sticker'])
              : undefined,
          gif:
            msg.gif && typeof msg.gif === 'object' ? (msg.gif as ChatMessage['gif']) : undefined,
          poll:
            msg.poll && typeof msg.poll === 'object' ? (msg.poll as MessagePoll) : undefined,
          event:
            msg.event && typeof msg.event === 'object' ? (msg.event as MessageEvent) : undefined,
          replyTo:
            msg.replyTo && typeof msg.replyTo === 'object'
              ? (msg.replyTo as MessageReplyPreview)
              : undefined,
          forwarded: Boolean(msg.forwarded),
          viewOnce: Boolean(msg.viewOnce),
          mentions: Array.isArray(msg.mentions)
            ? msg.mentions.map((m) => String(m)).slice(0, 20)
            : undefined,
        });
        if (!result.ok) {
          ws.send(JSON.stringify({ type: 'error', error: result.error }));
        }
        return;
      }

      if (eventType === 'location:update') {
        const messageId = typeof msg.messageId === 'string' ? msg.messageId : '';
        const lat = Number(msg.lat);
        const lng = Number(msg.lng);
        if (!messageId || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const updated = chatStore.updateMessageLiveLocation(messageId, authedUserId, lat, lng);
        if (updated) broadcastMessageUpdate(updated);
        return;
      }

      if (eventType === 'chat:seen') {
        const peerId = typeof msg.peerId === 'string' ? msg.peerId : '';
        if (!peerId) return;
        const seenMsgs = chatStore.markConversationSeen(authedUserId, peerId);
        if (seenMsgs.length > 0) {
          sendToUser(peerId, {
            type: 'message:status_bulk',
            peerId: authedUserId,
            messageIds: seenMsgs.map((m) => m.id),
            status: 'seen',
            seenAt: seenMsgs[0].seenAt,
          });
        }
        return;
      }

      if (eventType === 'group:seen') {
        const groupId = typeof msg.groupId === 'string' ? msg.groupId : '';
        if (!groupId) return;
        const seenMsgs = chatStore.markGroupMessagesSeen(groupId, authedUserId);
        if (seenMsgs.length > 0) {
          const grp = chatStore.getGroup(groupId);
          if (grp) {
            for (const memberId of grp.memberIds) {
              if (memberId !== authedUserId) {
                sendToUser(memberId, {
                  type: 'group:seen_update',
                  groupId,
                  viewerId: authedUserId,
                  messageIds: seenMsgs.map((m) => m.id),
                });
              }
            }
          }
        }
        return;
      }

      if (eventType === 'typing:start' || eventType === 'typing:stop') {
        const toUserId = typeof msg.toUserId === 'string' ? msg.toUserId : '';
        const groupId = typeof msg.groupId === 'string' ? msg.groupId : '';
        if (groupId) {
          const grp = chatStore.getGroup(groupId);
          if (!grp) return;
          for (const mid of grp.memberIds) {
            if (mid !== authedUserId) {
              sendToUser(mid, {
                type: eventType,
                fromUserId: authedUserId,
                groupId,
              });
            }
          }
          return;
        }
        if (!toUserId) return;
        sendToUser(toUserId, {
          type: eventType,
          fromUserId: authedUserId,
        });
        return;
      }

      // --- 1:1 WebRTC Call Signaling ---
      if (eventType === 'call:start') {
        const callId = typeof msg.callId === 'string' ? msg.callId : crypto.randomUUID();
        const toUserId = typeof msg.toUserId === 'string' ? msg.toUserId : '';
        const callType = msg.callType === 'video' ? 'video' : 'audio';
        initiateOneToOneCall(authedUserId, { callId, toUserId, callType });
        return;
      }

      if (
        eventType === 'call:offer' ||
        eventType === 'call:answer' ||
        eventType === 'call:ice' ||
        eventType === 'call:screen_share'
      ) {
        const toUserId = typeof msg.toUserId === 'string' ? msg.toUserId : '';
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        if (!toUserId || !callId) return;
        sendToUser(toUserId, {
          type: eventType,
          callId,
          fromUserId: authedUserId,
          payload: msg.payload,
          sharing: Boolean(msg.sharing),
        });
        return;
      }

      if (eventType === 'call:accept') {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        const call = activeCalls.get(callId);
        if (!call || call.receiverId !== authedUserId) return;
        call.answeredAt = Date.now();
        sendToUser(call.callerId, {
          type: 'call:accepted',
          callId,
          byUserId: authedUserId,
        });
        return;
      }

      if (eventType === 'call:reject') {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        const call = activeCalls.get(callId);
        if (!call || call.receiverId !== authedUserId) return;
        finalizeCall(call, 'rejected', true, false);
        return;
      }

      if (eventType === 'call:hangup') {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        hangupOneToOneCall(authedUserId, {
          callId,
          reason: typeof msg.reason === 'string' ? msg.reason : undefined,
        });
        return;
      }

      // --- Group Voice & Video Calls (#60, #61) ---
      if (eventType === 'group-call:start') {
        const groupId = typeof msg.groupId === 'string' ? msg.groupId : '';
        const callType = msg.callType === 'video' ? 'video' : 'audio';
        const callId = typeof msg.callId === 'string' ? msg.callId : crypto.randomUUID();
        const grp = chatStore.getGroup(groupId);
        const caller = chatStore.getUserById(authedUserId);
        if (!grp || !caller || !grp.memberIds.includes(authedUserId)) return;

        const gCall: ActiveGroupCall = {
          callId,
          groupId,
          callType,
          initiatorId: authedUserId,
          participantIds: new Set([authedUserId]),
          startedAt: Date.now(),
        };
        activeGroupCalls.set(callId, gCall);

        for (const mid of grp.memberIds) {
          if (mid === authedUserId) continue;
          const fromView = chatStore.buildPublicUserView(caller, mid);
          sendToUser(mid, {
            type: 'group-call:incoming',
            callId,
            groupId,
            groupName: grp.name,
            callType,
            fromUser: fromView,
          });
          const rec = chatStore.getUserById(mid);
          if (rec && rec.notificationPrefs.callNotifications !== false) {
            void sendWebPushToUser(mid, {
              title: `${grp.name} · Group ${callType === 'video' ? 'Video' : 'Voice'} Call`,
              body: `${fromView.name} started a group call`,
              icon: fromView.avatarUrl
                ? buildPushAvatarPath('user', authedUserId, fromView.avatarUrl)
                : buildPushAvatarPath('group', groupId, grp.avatarUrl),
              groupId,
              callId,
              kind: 'call',
            });
          }
        }
        return;
      }

      if (eventType === 'group-call:join') {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        const gCall = activeGroupCalls.get(callId);
        if (!gCall) return;
        for (const pid of gCall.participantIds) {
          sendToUser(pid, {
            type: 'group-call:peer-joined',
            callId,
            groupId: gCall.groupId,
            userId: authedUserId,
          });
        }
        gCall.participantIds.add(authedUserId);
        return;
      }

      if (eventType === 'group-call:leave') {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        const gCall = activeGroupCalls.get(callId);
        if (!gCall) return;
        gCall.participantIds.delete(authedUserId);
        for (const pid of gCall.participantIds) {
          sendToUser(pid, {
            type: 'group-call:peer-left',
            callId,
            userId: authedUserId,
          });
        }
        if (gCall.participantIds.size === 0) {
          const durationSeconds = Math.max(1, Math.round((Date.now() - gCall.startedAt) / 1000));
          chatStore.saveCallRecord({
            id: gCall.callId,
            callerId: gCall.initiatorId,
            receiverId: '',
            groupId: gCall.groupId,
            participantIds: chatStore.getGroup(gCall.groupId)?.memberIds,
            type: gCall.callType,
            status: 'completed',
            startedAt: gCall.startedAt,
            endedAt: Date.now(),
            durationSeconds,
          });
          activeGroupCalls.delete(callId);
        }
        return;
      }

      if (
        eventType === 'group-call:offer' ||
        eventType === 'group-call:answer' ||
        eventType === 'group-call:ice'
      ) {
        const toUserId = typeof msg.toUserId === 'string' ? msg.toUserId : '';
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        if (!toUserId || !callId) return;
        sendToUser(toUserId, {
          type: eventType,
          callId,
          fromUserId: authedUserId,
          payload: msg.payload,
        });
      }
    });

    ws.on('close', () => {
      if (!authedUserId) return;
      const disconnectedUserId = authedUserId;
      const wasForeground = socketForegroundState.get(ws) === true;
      const set = userSockets.get(disconnectedUserId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(disconnectedUserId);
        }
      }
      const fgCount = countForegroundSockets(disconnectedUserId);
      const recordedAwayTs =
        lastAwayTimestampByUser.get(disconnectedUserId) ??
        (wasForeground ? socketLastActivityAt.get(ws) : undefined);
      const becameOffline = chatStore.syncOnlineSocketCount(
        disconnectedUserId,
        fgCount,
        recordedAwayTs,
      );
      if (becameOffline) {
        broadcastPresenceForUser(disconnectedUserId);
      }
      if (!userSockets.has(disconnectedUserId)) {
        // Never kill an active call immediately on WebSocket close (e.g. app minimized/switched):
        // Keep answered WebRTC calls alive across background WS sleeps,
        // and allow a 45s grace window for ringing calls.
        for (const call of activeCalls.values()) {
          if (call.callerId !== disconnectedUserId && call.receiverId !== disconnectedUserId) {
            continue;
          }
          const timerKey = `${call.callId}:${disconnectedUserId}`;
          if (pendingCallDisconnectTimers.has(timerKey)) continue;

          const graceMs = call.answeredAt ? 10 * 60 * 1000 : 45 * 1000;
          const timer = setTimeout(() => {
            pendingCallDisconnectTimers.delete(timerKey);
            const liveCall = activeCalls.get(call.callId);
            if (!liveCall) return;
            const userBackOnline = userSockets.has(disconnectedUserId);
            if (userBackOnline) return;
            if (liveCall.answeredAt) {
              const otherId =
                liveCall.callerId === disconnectedUserId ? liveCall.receiverId : liveCall.callerId;
              if (!userSockets.has(otherId)) {
                finalizeCall(liveCall, 'completed', false, false);
              }
            } else if (liveCall.callerId === disconnectedUserId) {
              finalizeCall(liveCall, 'missed', false, true);
            }
          }, graceMs);
          pendingCallDisconnectTimers.set(timerKey, timer);
        }
      }
    });
  });

  httpServer.on('error', (err) => {
    console.error('HTTP server failed:', err);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Mishkat Wire Chat server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mishkat Wire Chat server:', err);
  process.exit(1);
});
