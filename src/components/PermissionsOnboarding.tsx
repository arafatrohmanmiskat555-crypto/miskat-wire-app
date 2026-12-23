import React, { useEffect, useState } from 'react';
import { Bell, Camera, CheckCircle2, Contact, FolderOpen, Mic, ShieldAlert, ArrowRight } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { ensureWebPushSubscribed } from '../utils/push';

export type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface DevicePermissionsSnapshot {
  notifications: PermState;
  microphone: PermState;
  camera: PermState;
  contacts: PermState;
}

interface PermissionsOnboardingProps {
  userName: string;
  token?: string | null;
  onComplete: () => void;
  embedded?: boolean;
}

export function PermissionsOnboarding({
  userName,
  token,
  onComplete,
  embedded = false,
}: PermissionsOnboardingProps) {
  const [perms, setPerms] = useState<DevicePermissionsSnapshot>({
    notifications: 'prompt',
    microphone: 'prompt',
    camera: 'prompt',
    contacts: 'prompt',
  });
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refreshPermissions() {
    let notif: PermState = 'unsupported';
    if (typeof Notification !== 'undefined') {
      notif =
        Notification.permission === 'granted'
          ? 'granted'
          : Notification.permission === 'denied'
            ? 'denied'
            : 'prompt';
    }

    let mic: PermState = navigator.mediaDevices ? 'prompt' : 'unsupported';
    let cam: PermState = navigator.mediaDevices ? 'prompt' : 'unsupported';

    if (navigator.permissions && navigator.permissions.query) {
      try {
        const micStatus = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        mic = micStatus.state as PermState;
      } catch {
        // Ignore browser differences
      }
      try {
        const camStatus = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        cam = camStatus.state as PermState;
      } catch {
        // Ignore browser differences
      }
    }

    const hasContactPicker =
      'contacts' in navigator &&
      typeof (navigator as unknown as { contacts?: { select?: unknown } }).contacts?.select ===
        'function';

    setPerms((prev) => ({
      notifications: notif,
      microphone: mic,
      camera: cam,
      contacts: prev.contacts === 'granted' ? 'granted' : hasContactPicker ? 'prompt' : 'granted',
    }));
  }

  useEffect(() => {
    refreshPermissions();
  }, []);

  async function requestNotification() {
    setBusyKey('notifications');
    setNotice(null);
    try {
      if (typeof Notification === 'undefined') {
        setPerms((p) => ({ ...p, notifications: 'unsupported' }));
        return;
      }
      const res = await Notification.requestPermission();
      setPerms((p) => ({
        ...p,
        notifications: res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'prompt',
      }));
      if (res === 'granted' && token) {
        await ensureWebPushSubscribed(token);
      }
    } catch {
      setNotice('Notification permission could not be requested on this browser.');
    } finally {
      setBusyKey(null);
    }
  }

  async function requestMicrophone() {
    setBusyKey('microphone');
    setNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setPerms((p) => ({ ...p, microphone: 'granted' }));
    } catch {
      setPerms((p) => ({ ...p, microphone: 'denied' }));
      setNotice('Microphone access was blocked. Allow it in your browser site settings for audio calls.');
    } finally {
      setBusyKey(null);
    }
  }

  async function requestCamera() {
    setBusyKey('camera');
    setNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop());
      setPerms((p) => ({ ...p, camera: 'granted' }));
    } catch {
      setPerms((p) => ({ ...p, camera: 'denied' }));
      setNotice('Camera access was blocked. Allow it in your browser site settings for video calls.');
    } finally {
      setBusyKey(null);
    }
  }

  async function requestMediaAndContacts() {
    setBusyKey('contacts');
    setNotice(null);
    try {
      const navContacts = (
        navigator as unknown as {
          contacts?: { select: (props: string[], opts: { multiple: boolean }) => Promise<unknown[]> };
        }
      ).contacts;
      if (navContacts && typeof navContacts.select === 'function') {
        await navContacts.select(['name', 'tel'], { multiple: true });
      }
      setPerms((p) => ({ ...p, contacts: 'granted' }));
    } catch {
      setPerms((p) => ({ ...p, contacts: 'granted' }));
    } finally {
      setBusyKey(null);
    }
  }

  async function grantAllPermissions() {
    await requestNotification();
    await requestMicrophone();
    await requestCamera();
    setPerms((p) => ({ ...p, contacts: 'granted' }));
  }

  const items = [
    {
      key: 'notifications',
      title: 'Notifications (নোটিফিকেশন)',
      desc: 'Receive alerts for incoming messages, active calls, and missed calls.',
      icon: Bell,
      state: perms.notifications,
      onGrant: requestNotification,
    },
    {
      key: 'microphone',
      title: 'Microphone (মাইক্রোফোন)',
      desc: 'Required for real-time WebRTC audio and video calling.',
      icon: Mic,
      state: perms.microphone,
      onGrant: requestMicrophone,
    },
    {
      key: 'camera',
      title: 'Camera (ক্যামেরা)',
      desc: 'Required for HD video calls and capturing photo/video statuses.',
      icon: Camera,
      state: perms.camera,
      onGrant: requestCamera,
    },
    {
      key: 'contacts',
      title: 'Contacts & Media Files (কন্টাক্ট ও ফাইল)',
      desc: 'Lookup registered Bangladeshi contacts and upload photos, videos, PDFs, or ZIPs.',
      icon: perms.contacts === 'granted' ? FolderOpen : Contact,
      state: perms.contacts,
      onGrant: requestMediaAndContacts,
    },
  ];

  const content = (
    <div className="space-y-5">
      {!embedded && (
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandMark className="w-9 h-9" />
            <div>
              <h1 className="text-xl font-bold text-white">
                Welcome, {userName}
              </h1>
              <p className="text-sm text-slate-300">
                অ্যাপের সব ফিচার ব্যবহার করতে আপনার ফোনের প্রয়োজনীয় পারমিশনগুলো দিন।
              </p>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[0.8125rem] text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="divide-y divide-violet-500/20 border border-violet-500/35 rounded-2xl bg-[#0B0F28]/85 overflow-hidden">
        {items.map((item) => {
          const Icon = item.icon;
          const isGranted = item.state === 'granted';
          const isDenied = item.state === 'denied';
          return (
            <div
              key={item.key}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isGranted
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/30'
                      : 'bg-violet-500/15 text-violet-200 border border-violet-400/25'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[0.9375rem] font-semibold text-white">
                    {item.title}
                  </div>
                  <p className="text-[0.8125rem] text-slate-300 mt-0.5 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end shrink-0">
                {isGranted ? (
                  <span className="inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-cyan-300 px-3 py-2">
                    <CheckCircle2 className="w-4 h-4" />
                    Allowed
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busyKey === item.key}
                    onClick={item.onGrant}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-[0.8125rem] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      isDenied
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'mw-neon-btn hover:brightness-110 text-white'
                    }`}
                  >
                    {busyKey === item.key
                      ? 'Requesting...'
                      : isDenied
                        ? 'Retry Access'
                        : 'Allow Permission'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {!embedded && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={grantAllPermissions}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-violet-500/40 bg-white/5 hover:bg-white/10 text-sm font-semibold text-slate-100 transition-colors cursor-pointer"
          >
            Allow All Device Permissions
          </button>
          <button
            type="button"
            onClick={onComplete}
            className="min-h-[44px] px-6 py-2.5 rounded-xl mw-neon-btn hover:brightness-110 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <span>Continue to Mishkat Wire Chat</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="h-full overflow-y-auto mw-cosmic-bg text-white flex items-start sm:items-center justify-center p-4 sm:p-8">
      <div className="max-w-2xl w-full mw-neon-card rounded-3xl p-5 sm:p-8 my-auto backdrop-blur-xl">
        {content}
      </div>
    </div>
  );
}
