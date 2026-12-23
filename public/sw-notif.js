/* eslint-disable no-restricted-globals */
const SW_AUTH_CACHE = 'mw-sw-auth-v1';
const SW_AUTH_URL = '/_sw_auth_token';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function resolveAbsoluteAssetUrl(rawUrl, fallbackPath) {
  const chosen = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : fallbackPath;
  try {
    return new URL(chosen, self.location.origin).href;
  } catch {
    return new URL(fallbackPath, self.location.origin).href;
  }
}

async function getSwAuthToken() {
  try {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(SW_AUTH_CACHE);
    const res = await cache.match(SW_AUTH_URL);
    if (!res) return null;
    const data = await res.json();
    return typeof data?.token === 'string' && data.token ? data.token : null;
  } catch {
    return null;
  }
}

async function buildAuthHeaders(extraHeaders) {
  const headers = Object.assign({ 'X-Requested-With': 'XMLHttpRequest' }, extraHeaders || {});
  const token = await getSwAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json() || {};
  } catch {
    payload = { title: 'MISKAT WIRE', body: event.data.text() || 'New message' };
  }

  const title = payload.title || 'MISKAT WIRE';
  const body = payload.body || 'New message received';
  const appLogo = resolveAbsoluteAssetUrl('/pwa-192x192.png', '/pwa-192x192.png');
  const icon = resolveAbsoluteAssetUrl(payload.icon, '/pwa-192x192.png');
  const badge = appLogo;
  const isCall = payload.kind === 'call';
  const isMissedCall = payload.kind === 'missed_call';
  const tag =
    payload.tag ||
    (isCall && payload.callId
      ? `call:${payload.callId}`
      : payload.groupId
        ? `group:${payload.groupId}`
        : payload.peerId
          ? `dm:${payload.peerId}`
          : 'mishkat-wire-general');
  const data = {
    peerId: payload.peerId || null,
    groupId: payload.groupId || null,
    callId: payload.callId || null,
    callType: payload.callType || null,
    kind: payload.kind || 'message',
    timestamp: payload.timestamp || Date.now(),
    count: typeof payload.count === 'number' ? payload.count : 1,
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const hasFocusedClient = clients.some(
        (client) => client.visibilityState === 'visible' && client.focused,
      );
      for (const client of clients) {
        client.postMessage({
          type: 'PUSH_RECEIVED',
          payload: data,
        });
      }

      if (hasFocusedClient && !isCall) {
        return undefined;
      }

      // Update existing notification for the same chat instead of creating duplicate spam
      let nextBody = body;
      let nextCount = 1;
      if (!isCall && !isMissedCall && self.registration.getNotifications) {
        try {
          const existing = await self.registration.getNotifications({ tag });
          if (existing.length > 0) {
            const prevCount = Number(existing[0].data?.count) || 1;
            nextCount = prevCount + 1;
            const prevBody = existing[0].body ? String(existing[0].body) : '';
            const trimmedLines = prevBody
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
              .slice(-3);
            if (trimmedLines.length > 0 && !trimmedLines[trimmedLines.length - 1].includes(body)) {
              nextBody = [...trimmedLines, body].join('\n');
            }
          }
        } catch {
          // Ignore getNotifications errors on older engines
        }
      }
      data.count = nextCount;

      const displayTitle =
        !isCall && !isMissedCall && nextCount > 1 && !title.includes('(')
          ? `${title} (${nextCount})`
          : title;

      const actions = isCall
        ? [
            { action: 'open_call', title: 'Answer' },
            { action: 'decline_call', title: 'Decline' },
          ]
        : isMissedCall
          ? [{ action: 'open_call', title: 'Call back' }]
          : data.peerId || data.groupId
            ? [
                { action: 'mark_read', title: 'Mark as read' },
                { action: 'reply', type: 'text', title: 'Reply', placeholder: 'Type a reply...' },
              ]
            : undefined;

      const basicOptions = {
        body: nextBody,
        icon,
        badge,
        tag,
        renotify: true,
        silent: false,
        timestamp: data.timestamp,
        data,
      };

      const richOptions = Object.assign({}, basicOptions, {
        requireInteraction: isCall,
        vibrate: isCall ? [450, 150, 450, 150, 450, 150, 450] : [180, 70, 180],
        actions,
      });

      // Fallback cleanly on Safari / Firefox / OEM mobile browsers that reject inline reply actions
      return self.registration
        .showNotification(displayTitle, richOptions)
        .catch(() => self.registration.showNotification(displayTitle, basicOptions));
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  const notif = event.notification;
  const data = notif.data || {};
  const action = event.action;
  const replyText = typeof event.reply === 'string' ? event.reply.trim() : '';

  notif.close();

  if (action === 'reply' && replyText) {
    event.waitUntil(
      (async () => {
        try {
          const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
          await fetch('/api/messages/quick-reply', {
            method: 'POST',
            credentials: 'include',
            headers,
            body: JSON.stringify({
              peerId: data.peerId || undefined,
              groupId: data.groupId || undefined,
              text: replyText,
            }),
          });
        } catch {
          // Ignore quick reply failures
        }
      })(),
    );
    return;
  }

  if (action === 'decline_call' && data.callId) {
    event.waitUntil(
      (async () => {
        try {
          const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
          await fetch(`/api/calls/${encodeURIComponent(data.callId)}/reject`, {
            method: 'POST',
            credentials: 'include',
            headers,
          });
        } catch {
          // Ignore decline failures if call already ended
        }
      })(),
    );
    return;
  }

  if (action === 'mark_read' && (data.peerId || data.groupId)) {
    const targetKey = data.groupId || data.peerId;
    event.waitUntil(
      (async () => {
        try {
          const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
          await fetch(`/api/chats/${encodeURIComponent(targetKey)}/mark-read`, {
            method: 'POST',
            credentials: 'include',
            headers,
            body: JSON.stringify({ isGroup: Boolean(data.groupId) }),
          });
        } catch {
          // Ignore mark read failures
        }
      })(),
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          try {
            await client.focus();
          } catch {
            // Focus best-effort
          }
          client.postMessage({
            type: 'OPEN_CHAT_FROM_NOTIF',
            peerId: data.peerId || null,
            groupId: data.groupId || null,
            callId: data.callId || null,
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        const params = new URLSearchParams();
        if (data.callId) params.set('openCall', data.callId);
        if (data.groupId) params.set('openGroup', data.groupId);
        else if (data.peerId) params.set('openPeer', data.peerId);
        const query = params.toString();
        return self.clients.openWindow(query ? `/?${query}` : '/');
      }
      return undefined;
    }),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        let appServerKey = event.oldSubscription?.options?.applicationServerKey || null;
        if (!appServerKey) {
          const keyHeaders = await buildAuthHeaders();
          const res = await fetch('/api/push/vapid-public-key', {
            credentials: 'include',
            headers: keyHeaders,
          });
          if (res.ok) {
            const json = await res.json();
            if (json?.publicKey) {
              const padding = '='.repeat((4 - (json.publicKey.length % 4)) % 4);
              const base64 = (json.publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
              const raw = atob(base64);
              const bytes = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
              appServerKey = bytes.buffer;
            }
          }
        }
        if (!appServerKey) return;
        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
        const serialized = newSub.toJSON();
        if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys?.auth) return;
        const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/push/subscribe', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            endpoint: serialized.endpoint,
            keys: serialized.keys,
          }),
        });
      } catch {
        // Ignore transient renewal errors; app foreground sync will retry
      }
    })(),
  );
});
