import { apiRequest } from './api';

export type WebPushSubscribeStatus =
  | 'subscribed'
  | 'default'
  | 'denied'
  | 'iframe-blocked'
  | 'unsupported'
  | 'error';

const SW_AUTH_CACHE = 'mw-sw-auth-v1';
const SW_AUTH_URL = '/_sw_auth_token';

export async function syncPushAuthToken(token: string | null | undefined): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    if (!token) {
      await caches.delete(SW_AUTH_CACHE);
      return;
    }
    const cache = await caches.open(SW_AUTH_CACHE);
    await cache.put(
      SW_AUTH_URL,
      new Response(JSON.stringify({ token }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  } catch {
    // Ignore cache storage restrictions
  }
}

export async function clearPushAuthToken(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await caches.delete(SW_AUTH_CACHE);
  } catch {
    // Ignore
  }
}

export function isRestrictedMobileWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|wv\)/i.test(ua);
}

export function isEmbeddedPreviewIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top || window.location.hostname.startsWith('ais-dev-');
  } catch {
    return true;
  }
}

export function getStandaloneShareUrl(): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  if (window.location.hostname.startsWith('ais-dev-')) {
    return origin.replace('https://ais-dev-', 'https://ais-pre-');
  }
  return origin;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function waitForRegistrationActive(
  reg: ServiceWorkerRegistration | undefined | null,
  timeoutMs = 12000,
): Promise<ServiceWorkerRegistration | null> {
  if (!reg) return null;
  if (reg.active) return reg;

  const trackWorker = (worker: ServiceWorker | null): Promise<void> => {
    if (!worker) return Promise.resolve();
    if (worker.state === 'activated' || reg.active) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        worker.removeEventListener('statechange', onStateChange);
        window.clearTimeout(timer);
        resolve();
      };
      const onStateChange = () => {
        if (worker.state === 'activated' || worker.state === 'redundant' || reg.active) {
          finish();
        }
      };
      const timer = window.setTimeout(finish, timeoutMs);
      worker.addEventListener('statechange', onStateChange);
      if (worker.state === 'activated' || reg.active) finish();
    });
  };

  const worker = reg.installing || reg.waiting;
  if (worker) {
    await trackWorker(worker);
  } else {
    await Promise.race([
      navigator.serviceWorker.ready.then(() => undefined),
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
  }

  return reg.active ? reg : null;
}

export async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) {
      if (existing.active) {
        existing.update().catch(() => {});
        return existing;
      }
      const activated = await waitForRegistrationActive(existing, 12000);
      if (activated?.active) return activated;
    }

    const readyOrTimeout = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
    ]);
    if (readyOrTimeout?.active) return readyOrTimeout;

    // Fallback: register standalone notification service worker directly if PWA SW isn't present or stalled
    const fallbackReg = await navigator.serviceWorker.register('/sw-notif.js', { scope: '/' });
    const activatedFallback = await waitForRegistrationActive(fallbackReg, 10000);
    if (activatedFallback?.active) return activatedFallback;

    const readyAfterFallback = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
    ]);
    return readyAfterFallback || activatedFallback || fallbackReg;
  } catch {
    return null;
  }
}

export async function resolveVapidPublicKey(token: string): Promise<string | null> {
  const envPublicKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_VAPID_PUBLIC_KEY
      ? String(import.meta.env.VITE_VAPID_PUBLIC_KEY).trim()
      : '';
  try {
    const keyRes = await apiRequest<{ publicKey: string }>('/api/push/vapid-public-key', { token });
    if (keyRes?.publicKey?.trim()) {
      return keyRes.publicKey.trim();
    }
  } catch {
    // Fall back to configured VITE_VAPID_PUBLIC_KEY if API check fails transiently
  }
  return envPublicKey || null;
}

export async function fetchPushSubscriptionCount(token: string): Promise<number> {
  try {
    const res = await apiRequest<{ subscriptionCount: number }>('/api/push/status', { token });
    return typeof res.subscriptionCount === 'number' ? res.subscriptionCount : 0;
  } catch {
    return -1;
  }
}

export async function ensureWebPushSubscribed(token: string): Promise<WebPushSubscribeStatus> {
  await syncPushAuthToken(token);

  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    typeof Notification === 'undefined'
  ) {
    return isEmbeddedPreviewIframe() ? 'iframe-blocked' : 'unsupported';
  }

  if (Notification.permission === 'denied') {
    return isEmbeddedPreviewIframe() ? 'iframe-blocked' : 'denied';
  }
  if (Notification.permission !== 'granted') {
    return isEmbeddedPreviewIframe() ? 'iframe-blocked' : 'default';
  }

  try {
    const [publicKey, registration] = await Promise.all([
      resolveVapidPublicKey(token),
      getActiveServiceWorkerRegistration(),
    ]);
    if (!publicKey || !registration) {
      return isEmbeddedPreviewIframe() ? 'iframe-blocked' : 'error';
    }

    const expectedKeyBytes = urlBase64ToUint8Array(publicKey);
    let subscription = await registration.pushManager.getSubscription();

    if (subscription) {
      const existingServerKey = subscription.options?.applicationServerKey;
      let keysMatch = false;
      if (existingServerKey) {
        const existingBytes = new Uint8Array(existingServerKey);
        if (existingBytes.length === expectedKeyBytes.length) {
          keysMatch = existingBytes.every((b, idx) => b === expectedKeyBytes[idx]);
        }
      }
      if (!keysMatch) {
        await subscription.unsubscribe().catch(() => {});
        subscription = null;
      }
    }

    if (!subscription) {
      try {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedKeyBytes.buffer as ArrayBuffer,
        });
      } catch {
        // Clear any stale underlying push registration and retry once
        const stale = await registration.pushManager.getSubscription().catch(() => null);
        if (stale) {
          await stale.unsubscribe().catch(() => {});
        }
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedKeyBytes.buffer as ArrayBuffer,
        });
      }
    }

    const serialized = subscription.toJSON();
    if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys?.auth) {
      return 'error';
    }

    await apiRequest<{ ok: boolean; subscriptionCount?: number }>('/api/push/subscribe', {
      method: 'POST',
      token,
      body: {
        endpoint: serialized.endpoint,
        keys: serialized.keys,
      },
    });
    return 'subscribed';
  } catch {
    return isEmbeddedPreviewIframe() ? 'iframe-blocked' : 'error';
  }
}

export async function unsubscribeWebPush(token: string): Promise<void> {
  await clearPushAuthToken();
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await getActiveServiceWorkerRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await apiRequest('/api/push/unsubscribe', {
        method: 'POST',
        token,
        body: { endpoint },
      }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
  } catch {
    // Ignore errors during logout cleanup
  }
}
