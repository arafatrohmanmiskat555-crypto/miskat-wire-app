import type {
  AccountSummary,
  ChatMessage,
  ContactEntry,
  ConversationSummary,
  GroupChat,
  PublicUserView,
  UserProfile,
} from '../types/chat';

const DB_NAME = 'MishkatWireVaultDB';
const DB_VERSION = 1;
const STORE_KV = 'kv';

const KEY_DEVICE_KEYPAIR = 'deviceKeyPair';
const KEY_ACTIVE_SESSION = 'activeSession';
const KEY_LIVE_MIRRORS = 'liveMirrors';
const KEY_PROTECTED_BACKUPS = 'protectedBackups';

export interface AccountEnrollmentProof {
  userId: string;
  phone: string;
  name: string;
  proof: string;
}

export interface ActiveSessionVault {
  token: string;
  userId: string;
  phone: string;
  user: UserProfile;
  accounts: AccountSummary[];
  enrollmentProof?: string;
  accountProofs: Record<string, AccountEnrollmentProof>;
  pinCredentialToken?: string;
  accountPinTokens?: Record<string, string>;
  updatedAt: number;
}

const LS_ACTIVE_SESSION_KEY = 'mw_active_session_v1';

export interface LocalBackupBundle {
  version: number;
  exportedAt: number;
  user: Partial<UserProfile> | null;
  peers: Array<{
    id: string;
    phone: string;
    name: string;
    username?: string;
    about?: string;
    avatarUrl?: string | null;
  }>;
  contacts: Array<{ phone: string; savedName: string; contactUserId?: string }>;
  groups: GroupChat[];
  conversations?: ConversationSummary[];
  messages: ChatMessage[];
  starredMessages?: ChatMessage[];
}

interface StoredDeviceKeyPair {
  publicJwk: JsonWebKey;
  privateKey: CryptoKey;
  keyThumbprint: string;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function kvGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openVaultDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

async function kvSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore storage quota / private browsing failures gracefully
  }
}

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < arr.length; i += 1) {
    bin += String.fromCharCode(arr[i]);
  }
  return btoa(bin);
}

async function computeJwkThumbprint(jwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({
    crv: jwk.crv || '',
    kty: jwk.kty || '',
    x: jwk.x || '',
    y: jwk.y || '',
  });
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return canonical;
}

export async function getOrCreateDeviceKeyInfo(): Promise<{
  publicJwk: JsonWebKey;
  keyThumbprint: string;
} | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const existing = await kvGet<StoredDeviceKeyPair>(KEY_DEVICE_KEYPAIR);
    if (existing?.publicJwk && existing?.privateKey && existing?.keyThumbprint) {
      return {
        publicJwk: existing.publicJwk,
        keyThumbprint: existing.keyThumbprint,
      };
    }
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify'],
    );
    const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const keyThumbprint = await computeJwkThumbprint(publicJwk);
    await kvSet<StoredDeviceKeyPair>(KEY_DEVICE_KEYPAIR, {
      publicJwk,
      privateKey: pair.privateKey,
      keyThumbprint,
    });
    return { publicJwk, keyThumbprint };
  } catch {
    return null;
  }
}

export async function signWithDeviceKey(payload: string): Promise<{
  signature: string;
  publicJwk: JsonWebKey;
  keyThumbprint: string;
} | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    let stored = await kvGet<StoredDeviceKeyPair>(KEY_DEVICE_KEYPAIR);
    if (!stored?.privateKey) {
      await getOrCreateDeviceKeyInfo();
      stored = await kvGet<StoredDeviceKeyPair>(KEY_DEVICE_KEYPAIR);
    }
    if (!stored?.privateKey || !stored.publicJwk || !stored.keyThumbprint) return null;
    const sigBuf = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      stored.privateKey,
      new TextEncoder().encode(payload),
    );
    return {
      signature: toBase64(sigBuf),
      publicJwk: stored.publicJwk,
      keyThumbprint: stored.keyThumbprint,
    };
  } catch {
    return null;
  }
}

export async function saveActiveSessionVault(vault: ActiveSessionVault): Promise<void> {
  await kvSet(KEY_ACTIVE_SESSION, vault);
  try {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_ACTIVE_SESSION_KEY, JSON.stringify(vault));
      } catch {
        // Retry with slim user snapshot if avatar pushes past localStorage quota
        const slimVault: ActiveSessionVault = {
          ...vault,
          user: { ...vault.user, avatarUrl: vault.user.avatarUrl?.startsWith('data:') ? null : vault.user.avatarUrl },
        };
        localStorage.setItem(LS_ACTIVE_SESSION_KEY, JSON.stringify(slimVault));
      }
    }
  } catch {
    // Ignore private browsing / storage quota errors
  }
}

export async function loadActiveSessionVault(): Promise<ActiveSessionVault | null> {
  const fromIdb = await kvGet<ActiveSessionVault>(KEY_ACTIVE_SESSION);
  if (fromIdb?.token && fromIdb?.user) return fromIdb;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_ACTIVE_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ActiveSessionVault;
        if (parsed?.token && parsed?.user && parsed?.phone) {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore malformed storage entry
  }
  return null;
}

export async function clearActiveSessionVault(): Promise<void> {
  await kvSet(KEY_ACTIVE_SESSION, null);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_ACTIVE_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function saveLiveMirror(userId: string, bundle: LocalBackupBundle): Promise<void> {
  if (!userId) return;
  const all = (await kvGet<Record<string, LocalBackupBundle>>(KEY_LIVE_MIRRORS)) || {};
  all[userId] = bundle;
  await kvSet(KEY_LIVE_MIRRORS, all);
}

export async function loadLiveMirror(userId: string): Promise<LocalBackupBundle | null> {
  if (!userId) return null;
  const all = await kvGet<Record<string, LocalBackupBundle>>(KEY_LIVE_MIRRORS);
  return all?.[userId] || null;
}

export async function saveProtectedBackup(
  userId: string,
  phone: string,
  bundle: LocalBackupBundle,
): Promise<void> {
  if (!userId && !phone) return;
  const all = (await kvGet<Record<string, LocalBackupBundle>>(KEY_PROTECTED_BACKUPS)) || {};
  if (userId) all[userId] = bundle;
  if (phone) all[`phone:${phone}`] = bundle;
  await kvSet(KEY_PROTECTED_BACKUPS, all);
}

export async function loadProtectedBackup(
  userId: string,
  phone?: string,
): Promise<LocalBackupBundle | null> {
  const all = await kvGet<Record<string, LocalBackupBundle>>(KEY_PROTECTED_BACKUPS);
  if (!all) return null;
  return all[userId] || (phone ? all[`phone:${phone}`] : null) || null;
}

export function buildLocalBundleFromState(params: {
  user: UserProfile;
  conversations: ConversationSummary[];
  groups: GroupChat[];
  contacts: ContactEntry[];
  existingBundle?: LocalBackupBundle | null;
  extraMessages?: ChatMessage[];
  starredMessages?: ChatMessage[];
}): LocalBackupBundle {
  const peerMap = new Map<
    string,
    {
      id: string;
      phone: string;
      name: string;
      username?: string;
      about?: string;
      avatarUrl?: string | null;
    }
  >();

  const addPeer = (p: Partial<PublicUserView> & { id?: string; phone?: string; name?: string }) => {
    if (!p?.id || !p?.phone) return;
    peerMap.set(p.id, {
      id: p.id,
      phone: p.phone,
      name: p.name || p.phone,
      username: p.username,
      about: p.about,
      avatarUrl: p.avatarUrl ?? null,
    });
  };

  for (const prevPeer of params.existingBundle?.peers || []) {
    addPeer(prevPeer);
  }
  for (const conv of params.conversations) {
    addPeer(conv.peer);
  }
  for (const grp of params.groups) {
    for (const m of grp.members || []) {
      addPeer(m);
    }
  }
  for (const c of params.contacts) {
    peerMap.set(c.contactUserId, {
      id: c.contactUserId,
      phone: c.phone,
      name: c.savedName || c.user?.name || c.phone,
      username: c.user?.username,
      about: c.user?.about,
      avatarUrl: c.user?.avatarUrl ?? null,
    });
  }

  const msgMap = new Map<string, ChatMessage>();
  for (const m of params.existingBundle?.messages || []) {
    if (m?.id) msgMap.set(m.id, m);
  }
  for (const conv of params.conversations) {
    if (conv.lastMessage?.id) msgMap.set(conv.lastMessage.id, conv.lastMessage);
  }
  for (const grp of params.groups) {
    if (grp.lastMessage?.id) msgMap.set(grp.lastMessage.id, grp.lastMessage);
  }
  for (const m of params.extraMessages || []) {
    if (m?.id) msgMap.set(m.id, m);
  }
  for (const m of params.starredMessages || []) {
    if (m?.id) msgMap.set(m.id, m);
  }

  const messages = Array.from(msgMap.values())
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-5000);

  return {
    version: 2,
    exportedAt: Date.now(),
    user: {
      id: params.user.id,
      phone: params.user.phone,
      name: params.user.name,
      username: params.user.username,
      about: params.user.about,
      links: params.user.links || [],
      avatarUrl: params.user.avatarUrl,
      privacy: params.user.privacy,
      chatTheme: params.user.chatTheme,
      globalWallpaper: params.user.globalWallpaper,
      notificationPrefs: params.user.notificationPrefs,
      mediaPrefs: params.user.mediaPrefs,
      chatPrefs: params.user.chatPrefs,
      stickers: params.user.stickers,
    },
    peers: Array.from(peerMap.values()),
    contacts: params.contacts.map((c) => ({
      phone: c.phone,
      savedName: c.savedName,
      contactUserId: c.contactUserId,
    })),
    groups: params.groups,
    conversations: params.conversations,
    messages,
    starredMessages: params.starredMessages,
  };
}
