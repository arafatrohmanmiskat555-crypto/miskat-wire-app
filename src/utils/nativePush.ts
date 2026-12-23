import { apiRequest } from './api';

interface CapPluginListener {
  remove?: () => Promise<void> | void;
}

interface CapPushPlugin {
  checkPermissions?: () => Promise<{ receive?: string }>;
  requestPermissions?: () => Promise<{ receive?: string }>;
  register?: () => Promise<void>;
  createChannel?: (opts: {
    id: string;
    name: string;
    description?: string;
    importance: number;
    visibility?: number;
    vibration?: boolean;
    sound?: string;
  }) => Promise<void>;
  addListener?: (
    eventName: string,
    listenerFunc: (event: Record<string, unknown>) => void,
  ) => Promise<CapPluginListener> | CapPluginListener;
}

interface CapGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    PushNotifications?: CapPushPlugin;
  };
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: CapGlobal }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  if (cap?.getPlatform?.() === 'android') return true;
  return false;
}

export async function initNativeAndroidPush(
  authToken: string,
  onOpenTarget: (target: { peerId?: string; groupId?: string; callId?: string }) => void,
): Promise<() => void> {
  if (typeof window === 'undefined') return () => {};
  const cap = (window as unknown as { Capacitor?: CapGlobal }).Capacitor;
  const push = cap?.Plugins?.PushNotifications;
  if (!cap?.isNativePlatform?.() || !push?.register || !push?.addListener) {
    return () => {};
  }

  const cleanups: Array<() => void> = [];
  let cancelled = false;

  try {
    // Ensure Android notification channels exist with high/max importance for lock-screen visibility
    if (push.createChannel) {
      await push.createChannel({
        id: 'mw_messages',
        name: 'Messages',
        description: 'MISKAT WIRE message notifications',
        importance: 4,
        visibility: 1,
        vibration: true,
      }).catch(() => {});
      await push.createChannel({
        id: 'mw_calls',
        name: 'Incoming Calls',
        description: 'MISKAT WIRE voice & video call alerts',
        importance: 5,
        visibility: 1,
        vibration: true,
      }).catch(() => {});
    }

    let perm = await push.checkPermissions?.().catch(() => ({ receive: 'prompt' }));
    if (perm?.receive !== 'granted') {
      perm = await push.requestPermissions?.().catch(() => ({ receive: 'denied' }));
    }
    if (perm?.receive !== 'granted' || cancelled) {
      return () => {};
    }

    const regListener = await push.addListener('registration', async (event) => {
      const fcmToken = typeof event?.value === 'string' ? event.value.trim() : '';
      if (!fcmToken) return;
      try {
        await apiRequest('/api/push/fcm-register', {
          method: 'POST',
          token: authToken,
          body: { token: fcmToken, platform: 'android' },
        });
      } catch {
        // Retry automatically on next app launch
      }
    });
    if (regListener?.remove) cleanups.push(() => void regListener.remove?.());

    const actionListener = await push.addListener(
      'pushNotificationActionPerformed',
      (event) => {
        const notif = (event?.notification || {}) as { data?: Record<string, unknown> };
        const data = notif.data || {};
        const peerId = typeof data.peerId === 'string' ? data.peerId : undefined;
        const groupId = typeof data.groupId === 'string' ? data.groupId : undefined;
        const callId = typeof data.callId === 'string' ? data.callId : undefined;
        if (peerId || groupId || callId) {
          onOpenTarget({ peerId, groupId, callId });
        }
      },
    );
    if (actionListener?.remove) cleanups.push(() => void actionListener.remove?.());

    await push.register();
  } catch {
    // Gracefully skip if APK was built without google-services.json
  }

  return () => {
    cancelled = true;
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
