import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  BadgeCheck,
  Ban,
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Crown,
  Database,
  Download,
  Eye,
  Fingerprint,
  Globe,
  HardDrive,
  Headphones,
  HelpCircle,
  Image as ImageIcon,
  Info,
  KeyRound,
  Laptop,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  Music,
  Palette,
  Pencil,
  Phone,
  PhoneForwarded,
  Play,
  Plus,
  PlusCircle,
  QrCode,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Unlock,
  Upload,
  User,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AccountSummary,
  AdminKeyResetRequestItem,
  AdminLoginOtpRequestItem,
  ChatMessage,
  ContactEntry,
  ConversationSummary,
  DailyBackupSummary,
  GroupChat,
  LinkedDevice,
  MediaStorageSettings,
  NotificationSettings,
  PrivacyRule,
  PrivacyScope,
  PrivacySettings,
  UserProfile,
} from '../types/chat';
import { apiRequest, uploadAttachment } from '../utils/api';
import { decryptBackupPayload, encryptBackupPayload } from '../utils/cryptoBackup';
import {
  buildLocalBundleFromState,
  loadLiveMirror,
  loadProtectedBackup,
  saveProtectedBackup,
  type LocalBackupBundle,
} from '../utils/localVault';
import {
  formatBDPhoneDisplay,
  formatDuration,
  formatFileSize,
  formatTimeShort,
  normalizeBDPhone,
} from '../utils/phone';
import { QrCodeVisual } from '../utils/qrSvg';
import { DEFAULT_CALL_RINGTONE_URL, type RingtonePreset, soundController } from '../utils/ringtone';
import {
  APP_ICON_ASSETS,
  applyFontScale,
  applySkinDataset,
  type FontScalePreset,
  getShortMwId,
  getStoredFontScale,
  resolveAppSkin,
  WALLPAPER_ASSETS,
} from '../utils/themeSkin';
import { Avatar, BrandMark } from './BrandMark';
import { PermissionsOnboarding } from './PermissionsOnboarding';
import { ProfilePhotoCropModal } from './ProfilePhotoCropModal';
import { PWAInstallButton } from './PWAInstallButton';
import {
  ensureWebPushSubscribed,
  fetchPushSubscriptionCount,
  getStandaloneShareUrl,
  isEmbeddedPreviewIframe,
} from '../utils/push';

interface SettingsViewProps {
  token: string;
  user: UserProfile;
  accounts: AccountSummary[];
  contacts: ContactEntry[];
  conversations?: ConversationSummary[];
  groups?: GroupChat[];
  activeMessages?: ChatMessage[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onUserUpdated: (user: UserProfile, pinCredentialToken?: string) => void;
  onAccountSwitched: (user: UserProfile, accounts: AccountSummary[]) => void;
  onAddAccount: () => void;
  onOpenQrScanner: () => void;
  onBackupRestored?: () => void;
  onMessageYourself?: () => void;
  onOpenAiGuide?: () => void;
  initialSubTab?: SettingsSubTab;
  onLogout: () => void;
  onBack?: () => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

export type SettingsSubTab =
  | 'menu'
  | 'advanced'
  | 'profile'
  | 'account'
  | 'privacy'
  | 'notifications'
  | 'storage'
  | 'admin-recovery';

type PrivacyRuleKey = 'onlineStatus' | 'lastSeen' | 'profilePhoto' | 'about' | 'status';

const PRIVACY_LABELS: Array<{
  key: PrivacyRuleKey;
  title: string;
  desc: string;
}> = [
  {
    key: 'onlineStatus',
    title: 'Online Status',
    desc: 'Choose who can see when you are online.',
  },
  {
    key: 'lastSeen',
    title: 'Last Seen',
    desc: 'Choose who can see your last active timestamp.',
  },
  {
    key: 'profilePhoto',
    title: 'Profile Photo',
    desc: 'Choose who can see your display picture.',
  },
  {
    key: 'about',
    title: 'About / Bio',
    desc: 'Choose who can see your profile bio.',
  },
  {
    key: 'status',
    title: 'Status Privacy',
    desc: 'Default audience who can view your 24-hour stories.',
  },
];

const SCOPE_OPTIONS: Array<{ value: PrivacyScope; label: string }> = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'contacts', label: 'My Contacts' },
  { value: 'nobody', label: 'Nobody' },
  { value: 'selected', label: 'Selected People' },
];

const CHAT_THEMES: Array<{ id: UserProfile['chatTheme']; label: string; swatch: string }> = [
  {
    id: 'purple-blue',
    label: 'Purple Blue Premium',
    swatch: 'bg-gradient-to-tr from-fuchsia-500 via-violet-500 to-cyan-400',
  },
  {
    id: 'black-gold',
    label: 'Black Gold Luxury',
    swatch: 'bg-gradient-to-tr from-amber-300 via-amber-500 to-yellow-700',
  },
  { id: 'emerald', label: 'Emerald Cosmic', swatch: 'bg-emerald-500' },
  { id: 'ocean', label: 'Ocean Neon', swatch: 'bg-sky-500' },
  { id: 'indigo', label: 'Indigo Aura', swatch: 'bg-indigo-500' },
  { id: 'sunset', label: 'Sunset Rose', swatch: 'bg-rose-500' },
  { id: 'slate', label: 'Obsidian Slate', swatch: 'bg-slate-600' },
];

const WALLPAPER_PRESETS = [
  { id: 'purple-blue', label: 'Purple+Blue', image: WALLPAPER_ASSETS['purple-blue'], preview: 'bg-violet-950' },
  { id: 'black-gold', label: 'Black+Gold', image: WALLPAPER_ASSETS['black-gold'], preview: 'bg-amber-950' },
  { id: 'cosmic', label: 'Cosmic MW', image: WALLPAPER_ASSETS.cosmic, preview: 'bg-indigo-950' },
  { id: 'default', label: 'Aurora Clean', image: null, preview: 'bg-slate-900' },
  { id: 'emerald', label: 'Emerald Mist', image: null, preview: 'bg-emerald-950' },
  { id: 'ocean', label: 'Ocean Breeze', image: null, preview: 'bg-sky-950' },
  { id: 'warm', label: 'Warm Amber', image: null, preview: 'bg-stone-950' },
  { id: 'midnight', label: 'Midnight Ink', image: null, preview: 'bg-slate-950' },
];

const RINGTONES: Array<{ id: RingtonePreset; label: string }> = [
  { id: 'classic', label: 'Classic Wire' },
  { id: 'marimba', label: 'Marimba' },
  { id: 'chime', label: 'Soft Chime' },
  { id: 'pulse', label: 'Digital Pulse' },
  { id: 'soft', label: 'Gentle Bell' },
  { id: 'silent', label: 'Silent / Vibrate' },
];

interface StorageSummary {
  totalBytes: number;
  imagesBytes: number;
  videosBytes: number;
  audioBytes: number;
  docsBytes: number;
  messageCount: number;
  uploads: Array<{
    id: string;
    originalName: string;
    kind: string;
    size: number;
    createdAt: number;
  }>;
}

function CosmicToggle({
  checked,
  onChange,
  skin,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  skin: 'purple-blue' | 'black-gold';
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative w-12 h-6.5 rounded-full transition-all duration-200 cursor-pointer shrink-0 border ${
        checked
          ? skin === 'black-gold'
            ? 'bg-gradient-to-r from-amber-500 to-yellow-500 border-amber-300/70 shadow-[0_0_12px_rgba(245,158,11,0.55)]'
            : 'bg-gradient-to-r from-fuchsia-600 via-violet-500 to-cyan-500 border-cyan-300/60 shadow-[0_0_12px_rgba(139,92,246,0.55)]'
          : 'bg-slate-800/90 border-slate-600/80'
      }`}
    >
      <span
        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function SettingsView({
  token,
  user,
  accounts,
  contacts,
  conversations = [],
  groups = [],
  activeMessages = [],
  darkMode,
  onToggleDarkMode,
  onUserUpdated,
  onAccountSwitched,
  onAddAccount,
  onOpenQrScanner,
  onBackupRestored,
  onMessageYourself,
  onOpenAiGuide,
  initialSubTab = 'menu',
  onLogout,
  onBack,
  onRegisterBackHandler,
}: SettingsViewProps) {
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const appSkin = resolveAppSkin(user.chatTheme);
  const mwId = getShortMwId(user);
  const isGold = appSkin === 'black-gold';
  const isAdminController = user.phone === '+8801618071324';

  // Local appearance & UX preferences
  const [fontScale, setFontScale] = useState<FontScalePreset>(() => getStoredFontScale());
  const [uiLang, setUiLang] = useState<'en' | 'bn'>(() => {
    try {
      return localStorage.getItem('mw_ui_lang') === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [autoPlayVoice, setAutoPlayVoice] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mw_auto_play_voice') !== 'false';
    } catch {
      return true;
    }
  });
  const [inAppBrowser, setInAppBrowser] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mw_in_app_browser') !== 'false';
    } catch {
      return true;
    }
  });
  const [showThemeDrawer, setShowThemeDrawer] = useState(false);
  const [showWallpaperDrawer, setShowWallpaperDrawer] = useState(false);
  const [openPrivacyPickerKey, setOpenPrivacyPickerKey] = useState<PrivacyRuleKey | null>(null);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const handler = (): boolean => {
      if (showThemeDrawer) {
        setShowThemeDrawer(false);
        return true;
      }
      if (showWallpaperDrawer) {
        setShowWallpaperDrawer(false);
        return true;
      }
      if (openPrivacyPickerKey) {
        setOpenPrivacyPickerKey(null);
        return true;
      }
      if (showHelpModal) {
        setShowHelpModal(false);
        return true;
      }
      if (showAboutModal) {
        setShowAboutModal(false);
        return true;
      }
      if (subTab !== 'menu') {
        setSubTab('menu');
        return true;
      }
      return false;
    };
    onRegisterBackHandler(handler);
    return () => onRegisterBackHandler(null);
  }, [
    onRegisterBackHandler,
    showThemeDrawer,
    showWallpaperDrawer,
    openPrivacyPickerKey,
    showHelpModal,
    showAboutModal,
    subTab,
  ]);

  // Profile state
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username || '');
  const [about, setAbout] = useState(user.about);
  const [linksList, setLinksList] = useState<string[]>(user.links || []);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropPhotoSrc, setCropPhotoSrc] = useState<string | null>(null);
  const [showProfilePhotoViewer, setShowProfilePhotoViewer] = useState(false);
  const [showPhotoSourceSheet, setShowPhotoSourceSheet] = useState(false);
  const [editingProfileField, setEditingProfileField] = useState<
    'name' | 'about' | 'username' | 'links' | null
  >(null);
  const [newLinkDraft, setNewLinkDraft] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  // Account & Security state
  const [currentPersonalKey, setCurrentPersonalKey] = useState('');
  const [newPersonalKey, setNewPersonalKey] = useState('');
  const [confirmPersonalKey, setConfirmPersonalKey] = useState('');
  const [savingPersonalKey, setSavingPersonalKey] = useState(false);
  const [twoStepPinInput, setTwoStepPinInput] = useState('');
  const [appLockPinInput, setAppLockPinInput] = useState('');
  const [passkeyLabel, setPasskeyLabel] = useState('This Device');
  const [newPhoneInput, setNewPhoneInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [devices, setDevices] = useState<LinkedDevice[]>([]);
  const [pairInfo, setPairInfo] = useState<{ code: string; expiresAt: number } | null>(null);

  // Exclusive Admin (+8801618071324) Key Recovery state
  const [adminRequests, setAdminRequests] = useState<AdminKeyResetRequestItem[]>([]);
  const [adminLoginOtps, setAdminLoginOtps] = useState<AdminLoginOtpRequestItem[]>([]);
  const [adminLockedPhones, setAdminLockedPhones] = useState<Array<{ phone: string; lockedUntil: number }>>([]);
  const [adminIssuePhone, setAdminIssuePhone] = useState('');
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  // Privacy state
  const [privacy, setPrivacy] = useState<PrivacySettings>(user.privacy);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [pickingField, setPickingField] = useState<PrivacyRuleKey | null>(null);

  // Notification & Media state
  const [notifPrefs, setNotifPrefs] = useState<NotificationSettings>(user.notificationPrefs);
  const [mediaPrefs, setMediaPrefs] = useState<MediaStorageSettings>(user.mediaPrefs);
  const [uploadingRingtone, setUploadingRingtone] = useState(false);
  const ringtoneInputRef = useRef<HTMLInputElement | null>(null);

  // Storage & Backup state
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [transferCodeOut, setTransferCodeOut] = useState<{ code: string; expiresAt: number } | null>(
    null,
  );
  const [transferCodeIn, setTransferCodeIn] = useState('');
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null);
  const [pushSetupStatus, setPushSetupStatus] = useState<
    'idle' | 'working' | 'done' | 'denied' | 'iframe'
  >('idle');

  const [protectedBackupInfo, setProtectedBackupInfo] = useState<LocalBackupBundle | null>(null);
  const [liveMirrorInfo, setLiveMirrorInfo] = useState<LocalBackupBundle | null>(null);
  const [dailyBackupStatus, setDailyBackupStatus] = useState<{
    latestDateKey: string | null;
    updatedAt: number | null;
    checkpoints: DailyBackupSummary[];
  }>({ latestDateKey: null, updatedAt: null, checkpoints: [] });
  const [backingUpLocal, setBackingUpLocal] = useState(false);
  const [restoringLocal, setRestoringLocal] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const pickingFieldRef = useRef<PrivacyRuleKey | null>(null);
  const savingPrivacyRef = useRef<boolean>(false);

  useEffect(() => {
    let mounted = true;
    if (isEmbeddedPreviewIframe()) {
      setPushSetupStatus('iframe');
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      setPushSetupStatus('denied');
      return;
    }
    fetchPushSubscriptionCount(token).then((count) => {
      if (!mounted) return;
      if (count > 0 && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        setPushSetupStatus('done');
      }
    });
    return () => {
      mounted = false;
    };
  }, [token]);

  useEffect(() => {
    pickingFieldRef.current = pickingField;
  }, [pickingField]);

  useEffect(() => {
    savingPrivacyRef.current = savingPrivacy;
  }, [savingPrivacy]);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setName(user.name);
    setUsername(user.username || '');
    setAbout(user.about);
    setLinksList(user.links || []);
    if (!pickingFieldRef.current && !savingPrivacyRef.current) {
      setPrivacy(user.privacy);
    }
    setNotifPrefs(user.notificationPrefs);
    setMediaPrefs(user.mediaPrefs);
  }, [user]);

  useEffect(() => {
    if (subTab === 'account') {
      apiRequest<{ devices: LinkedDevice[] }>('/api/devices', { token })
        .then((r) => setDevices(r.devices))
        .catch(() => {});
    } else if (subTab === 'storage') {
      apiRequest<StorageSummary>('/api/storage', { token })
        .then((r) => setStorage(r))
        .catch(() => {});
      apiRequest<{
        latestDateKey: string | null;
        updatedAt: number | null;
        checkpoints: DailyBackupSummary[];
      }>('/api/backup/status', { token })
        .then((r) => setDailyBackupStatus(r))
        .catch(() => {});
      loadProtectedBackup(user.id, user.phone).then(setProtectedBackupInfo).catch(() => {});
      loadLiveMirror(user.id).then(setLiveMirrorInfo).catch(() => {});
    }
  }, [subTab, token, user.id, user.phone]);

  function notifySuccess(msg: string) {
    setErrorMsg(null);
    setFeedback(msg);
  }

  function notifyError(err: unknown, fallback: string) {
    setFeedback(null);
    setErrorMsg(err instanceof Error ? err.message : fallback);
  }

  function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read image data.'));
      };
      reader.onerror = () => reject(new Error('Could not read image data.'));
      reader.readAsDataURL(blob);
    });
  }

  async function saveProfileFieldPatch(
    patch: {
      name?: string;
      about?: string;
      username?: string;
      links?: string[];
      avatarUrl?: string | null;
    },
    successText: string,
  ) {
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        token,
        body: patch,
      });
      onUserUpdated(res.user);
      setEditingProfileField(null);
      notifySuccess(successText);
    } catch (err) {
      notifyError(err, 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notifyError(null, 'Please choose an image file.');
      return;
    }
    setShowPhotoSourceSheet(false);
    const objectUrl = URL.createObjectURL(file);
    setCropPhotoSrc((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return objectUrl;
    });
  }

  async function handleCroppedAvatarConfirm(blob: Blob) {
    const prevSrc = cropPhotoSrc;
    setCropPhotoSrc(null);
    if (prevSrc && prevSrc.startsWith('blob:')) {
      URL.revokeObjectURL(prevSrc);
    }
    setUploadingPhoto(true);
    try {
      const dataUrl = await blobToDataUrl(blob);
      const res = await apiRequest<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        token,
        body: { avatarUrl: dataUrl },
      });
      onUserUpdated(res.user);
      notifySuccess('Profile picture permanently saved to your account.');
    } catch (err) {
      notifyError(err, 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleRemoveProfilePhoto() {
    setShowPhotoSourceSheet(false);
    setUploadingPhoto(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        token,
        body: { avatarUrl: null },
      });
      onUserUpdated(res.user);
      setShowProfilePhotoViewer(false);
      notifySuccess('Profile picture removed.');
    } catch (err) {
      notifyError(err, 'Could not remove photo.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleShareProfilePhoto() {
    if (!user.avatarUrl) return;
    try {
      const resp = await fetch(user.avatarUrl);
      const blob = await resp.blob();
      const file = new File([blob], `${user.name || 'profile'}-photo.jpg`, {
        type: blob.type || 'image/jpeg',
      });
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${user.name} · Profile picture`,
          files: [file],
        });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${user.name || 'profile'}-photo.jpg`;
      a.click();
      URL.revokeObjectURL(url);
      notifySuccess('Profile picture saved to downloads.');
    } catch {
      notifyError(null, 'Could not share profile picture.');
    }
  }

  async function handleThemeOrWallpaper(patch: {
    chatTheme?: UserProfile['chatTheme'];
    globalWallpaper?: string;
  }) {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        token,
        body: patch,
      });
      if (patch.chatTheme) {
        applySkinDataset(resolveAppSkin(res.user.chatTheme));
      }
      onUserUpdated(res.user);
      notifySuccess('Appearance & theme updated.');
    } catch (err) {
      notifyError(err, 'Could not save theme.');
    }
  }

  async function handleCustomWallpaperUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const attachment = await uploadAttachment(file, token);
      if (attachment.kind !== 'image') {
        notifyError(null, 'Wallpaper must be an image file.');
        return;
      }
      await handleThemeOrWallpaper({ globalWallpaper: attachment.url });
    } catch (err) {
      notifyError(err, 'Wallpaper upload failed.');
    }
  }

  function handleCycleFontScale(nextPreset?: FontScalePreset) {
    const order: FontScalePreset[] = ['small', 'normal', 'large'];
    const target =
      nextPreset || order[(order.indexOf(fontScale) + 1) % order.length];
    setFontScale(target);
    applyFontScale(target);
    notifySuccess(
      `Font size set to ${target.charAt(0).toUpperCase() + target.slice(1)} across all devices.`,
    );
  }

  async function handleClearCache() {
    setClearingCache(true);
    try {
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      notifySuccess('Temporary media cache cleared. Your chats and backups remain safe.');
    } catch {
      notifySuccess('App cache refreshed.');
    } finally {
      setClearingCache(false);
    }
  }

  async function persistPrivacy(nextPrivacy: PrivacySettings) {
    setPrivacy(nextPrivacy);
    savingPrivacyRef.current = true;
    setSavingPrivacy(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me/privacy', {
        method: 'PATCH',
        token,
        body: nextPrivacy,
      });
      onUserUpdated(res.user);
      notifySuccess('Privacy settings saved permanently.');
    } catch (err) {
      notifyError(err, 'Could not save privacy settings.');
    } finally {
      savingPrivacyRef.current = false;
      setSavingPrivacy(false);
    }
  }

  function handleScopeSelect(field: PrivacyRuleKey, scope: PrivacyScope) {
    const currentRule = privacy[field];
    const nextRule: PrivacyRule = {
      scope,
      selectedIds: [...(currentRule.selectedIds || [])],
    };
    const nextPrivacy: PrivacySettings = {
      ...privacy,
      [field]: nextRule,
    };
    if (scope === 'selected') {
      void persistPrivacy(nextPrivacy);
      setPickingField(field);
    } else {
      void persistPrivacy(nextPrivacy);
    }
  }

  function toggleSelectedPerson(field: PrivacyRuleKey, contactUserId: string) {
    const rule = privacy[field];
    const exists = rule.selectedIds.includes(contactUserId);
    const nextIds = exists
      ? rule.selectedIds.filter((id) => id !== contactUserId)
      : [...rule.selectedIds, contactUserId];
    setPrivacy((prev) => ({
      ...prev,
      [field]: { ...prev[field], selectedIds: nextIds },
    }));
  }

  async function handleSaveNotifications(next: NotificationSettings) {
    setNotifPrefs(next);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        token,
        body: { notificationPrefs: next },
      });
      onUserUpdated(res.user);
      notifySuccess('Notification & ringtone preferences saved.');
    } catch (err) {
      notifyError(err, 'Could not save notifications.');
    }
  }

  async function handleCustomRingtoneUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingRingtone(true);
    try {
      const attachment = await uploadAttachment(file, token);
      if (attachment.kind !== 'audio') {
        notifyError(null, 'Please choose an audio file (MP3, M4A, WAV, or OGG).');
        return;
      }
      const next: NotificationSettings = {
        ...notifPrefs,
        customRingtoneUrl: attachment.url,
        customRingtoneName: attachment.originalName,
      };
      await handleSaveNotifications(next);
      soundController.previewRingtone(next.ringtone, next.vibration, attachment.url);
    } catch (err) {
      notifyError(err, 'Custom ringtone upload failed.');
    } finally {
      setUploadingRingtone(false);
    }
  }

  async function handleSaveMediaPrefs(next: MediaStorageSettings) {
    setMediaPrefs(next);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me', {
        method: 'PATCH',
        token,
        body: { mediaPrefs: next },
      });
      onUserUpdated(res.user);
      notifySuccess('Auto-download & data settings saved.');
    } catch (err) {
      notifyError(err, 'Could not save media preferences.');
    }
  }

  async function handleChangePersonalKey(e: React.FormEvent) {
    e.preventDefault();
    const trimmedNew = newPersonalKey.trim();
    if (trimmedNew.length < 4 || trimmedNew.length > 32) {
      notifyError(null, 'নতুন পার্সোনাল পিন/কী ৪ থেকে ৩২ অক্ষরের মধ্যে হতে হবে।');
      return;
    }
    if (trimmedNew !== confirmPersonalKey.trim()) {
      notifyError(null, 'নতুন পিন/কী দুইবার একই লিখুন।');
      return;
    }
    if (user.hasPersonalKey && !currentPersonalKey.trim()) {
      notifyError(null, 'বর্তমান পার্সোনাল পিন/কী দিন।');
      return;
    }
    setSavingPersonalKey(true);
    try {
      const res = await apiRequest<{ user: UserProfile; pinCredentialToken?: string }>('/api/me/personal-key', {
        method: 'POST',
        token,
        body: {
          currentKey: currentPersonalKey.trim() || undefined,
          newKey: trimmedNew,
        },
      });
      onUserUpdated(res.user, res.pinCredentialToken);
      setCurrentPersonalKey('');
      setNewPersonalKey('');
      setConfirmPersonalKey('');
      notifySuccess('পার্সোনাল লগইন কী/পিন আপডেট হয়েছে।');
    } catch (err) {
      notifyError(err, 'পার্সোনাল কী পরিবর্তন করা যায়নি।');
    } finally {
      setSavingPersonalKey(false);
    }
  }

  async function loadAdminKeyResets() {
    if (!isAdminController) return;
    setLoadingAdmin(true);
    try {
      const res = await apiRequest<{
        requests: AdminKeyResetRequestItem[];
        loginOtps?: AdminLoginOtpRequestItem[];
        lockedPhones: Array<{ phone: string; lockedUntil: number }>;
      }>('/api/admin/key-resets', { token });
      setAdminRequests(res.requests || []);
      setAdminLoginOtps(res.loginOtps || []);
      setAdminLockedPhones(res.lockedPhones || []);
    } catch {
      // ignore transient error
    } finally {
      setLoadingAdmin(false);
    }
  }

  useEffect(() => {
    if (isAdminController && (subTab === 'menu' || subTab === 'admin-recovery')) {
      void loadAdminKeyResets();
    }
  }, [isAdminController, subTab, token]);

  async function handleAdminIssueOtp(e: React.FormEvent) {
    e.preventDefault();
    const normalized = normalizeBDPhone(adminIssuePhone);
    if (!normalized) {
      notifyError(null, 'সঠিক বাংলাদেশি নম্বর দিন (01XXXXXXXXX)।');
      return;
    }
    try {
      await apiRequest('/api/admin/key-resets/issue', {
        method: 'POST',
        token,
        body: { phone: normalized },
      });
      setAdminIssuePhone('');
      notifySuccess(`${normalized} এর জন্য নতুন OTP তৈরি হয়েছে।`);
      await loadAdminKeyResets();
    } catch (err) {
      notifyError(err, 'OTP তৈরি করা যায়নি।');
    }
  }

  async function handleAdminUnlockPhone(phone: string) {
    try {
      await apiRequest('/api/admin/unlock-phone', {
        method: 'POST',
        token,
        body: { phone },
      });
      notifySuccess(`${phone} আনলক করা হয়েছে।`);
      await loadAdminKeyResets();
    } catch (err) {
      notifyError(err, 'আনলক করা যায়নি।');
    }
  }

  async function handleAdminDismissRequest(userId: string) {
    try {
      await apiRequest(`/api/admin/key-resets/${userId}`, {
        method: 'DELETE',
        token,
      });
      await loadAdminKeyResets();
    } catch {
      // ignore
    }
  }

  async function handleAdminDismissLoginOtp(phone: string) {
    try {
      await apiRequest(`/api/admin/login-otps/${encodeURIComponent(phone)}`, {
        method: 'DELETE',
        token,
      });
      await loadAdminKeyResets();
    } catch {
      // ignore
    }
  }

  async function handleSetTwoStep(pin: string | null) {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me/two-step', {
        method: 'POST',
        token,
        body: { pin },
      });
      onUserUpdated(res.user);
      setTwoStepPinInput('');
      notifySuccess(pin ? 'Two-Step Verification PIN enabled.' : 'Two-Step Verification disabled.');
    } catch (err) {
      notifyError(err, 'Could not update Two-Step PIN.');
    }
  }

  async function handleSetAppLock(pin: string | null, fingerprintEnabled?: boolean) {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me/app-lock', {
        method: 'POST',
        token,
        body: { pin, fingerprintEnabled },
      });
      onUserUpdated(res.user);
      setAppLockPinInput('');
      notifySuccess('App Lock & biometric settings updated.');
    } catch (err) {
      notifyError(err, 'Could not update App Lock.');
    }
  }

  async function handleAddPasskey() {
    try {
      let credId: string | undefined;
      if (typeof window !== 'undefined' && window.PublicKeyCredential && navigator.credentials) {
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        const userIdBytes = new TextEncoder().encode(user.id.slice(0, 32));
        const cred = await navigator.credentials
          .create({
            publicKey: {
              challenge,
              rp: { name: 'Mishkat Wire Chat' },
              user: {
                id: userIdBytes,
                name: user.phone,
                displayName: user.name,
              },
              pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
              timeout: 30000,
            },
          })
          .catch(() => null);
        if (cred && 'id' in cred) {
          credId = String(cred.id);
        }
      }
      const res = await apiRequest<{ user: UserProfile }>('/api/me/passkeys', {
        method: 'POST',
        token,
        body: { label: passkeyLabel.trim() || 'Device Passkey', id: credId },
      });
      onUserUpdated(res.user);
      notifySuccess('Passkey registered on this account.');
    } catch (err) {
      notifyError(err, 'Passkey registration failed.');
    }
  }

  async function handleRemovePasskey(id: string) {
    try {
      const res = await apiRequest<{ user: UserProfile }>(`/api/me/passkeys/${id}`, {
        method: 'DELETE',
        token,
      });
      onUserUpdated(res.user);
      notifySuccess('Passkey removed.');
    } catch (err) {
      notifyError(err, 'Could not remove passkey.');
    }
  }

  async function handleChangeNumber(e: React.FormEvent) {
    e.preventDefault();
    const norm = normalizeBDPhone(newPhoneInput);
    if (!norm) {
      notifyError(null, 'Enter a valid Bangladeshi phone number (+880).');
      return;
    }
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me/change-number', {
        method: 'POST',
        token,
        body: { newPhone: norm },
      });
      onUserUpdated(res.user);
      setNewPhoneInput('');
      notifySuccess(`Account phone changed to ${formatBDPhoneDisplay(res.user.phone)}.`);
    } catch (err) {
      notifyError(err, 'Could not change number.');
    }
  }

  async function handleDeleteAccount() {
    try {
      await apiRequest('/api/me', { method: 'DELETE', token });
      onLogout();
    } catch (err) {
      notifyError(err, 'Could not delete account.');
    }
  }

  async function handleSwitchAccount(targetUserId: string) {
    setSwitchingAccountId(targetUserId);
    try {
      const res = await apiRequest<{ user: UserProfile; accounts: AccountSummary[] }>(
        '/api/auth/switch-account',
        { method: 'POST', token, body: { targetUserId } },
      );
      onAccountSwitched(res.user, res.accounts);
      setShowSwitchModal(false);
      notifySuccess(`Switched to ${res.user.name} (${formatBDPhoneDisplay(res.user.phone)}).`);
    } catch (err) {
      notifyError(err, 'Could not switch account.');
    } finally {
      setSwitchingAccountId(null);
    }
  }

  async function handleGeneratePairCode() {
    try {
      const res = await apiRequest<{ pair: { code: string; expiresAt: number } }>(
        '/api/devices/pair',
        { method: 'POST', token },
      );
      setPairInfo(res.pair);
      notifySuccess('Web/Desktop pairing code generated.');
    } catch (err) {
      notifyError(err, 'Could not create pairing code.');
    }
  }

  async function handleRevokeDevice(id: string) {
    try {
      const res = await apiRequest<{ devices: LinkedDevice[] }>(`/api/devices/${id}`, {
        method: 'DELETE',
        token,
      });
      setDevices(res.devices);
      notifySuccess('Device disconnected.');
    } catch (err) {
      notifyError(err, 'Could not revoke device.');
    }
  }

  async function handleUnblock(targetId: string) {
    try {
      const res = await apiRequest<{ user: UserProfile }>(`/api/users/${targetId}/block`, {
        method: 'POST',
        token,
        body: { block: false },
      });
      onUserUpdated(res.user);
      notifySuccess('Contact unblocked.');
    } catch (err) {
      notifyError(err, 'Failed to unblock contact.');
    }
  }

  async function handleDeleteUpload(id: string) {
    try {
      await apiRequest(`/api/storage/uploads/${id}`, { method: 'DELETE', token });
      const refreshed = await apiRequest<StorageSummary>('/api/storage', { token });
      setStorage(refreshed);
      notifySuccess('Media removed from storage.');
    } catch (err) {
      notifyError(err, 'Could not delete media.');
    }
  }

  async function handleSaveProtectedBackupNow() {
    setBackingUpLocal(true);
    try {
      const [serverRes, mirror, dailyRes] = await Promise.all([
        apiRequest<{ bundle: LocalBackupBundle }>('/api/backup', { token }).catch(() => null),
        loadLiveMirror(user.id),
        apiRequest<{
          ok: boolean;
          latestDateKey: string | null;
          updatedAt: number | null;
          checkpoints: DailyBackupSummary[];
        }>('/api/backup/daily-run', { method: 'POST', token, body: { force: true } }).catch(
          () => null,
        ),
      ]);
      if (dailyRes) {
        setDailyBackupStatus({
          latestDateKey: dailyRes.latestDateKey,
          updatedAt: dailyRes.updatedAt,
          checkpoints: dailyRes.checkpoints || [],
        });
      }
      const baseBundle = buildLocalBundleFromState({
        user,
        conversations,
        groups,
        contacts,
        existingBundle: mirror,
        extraMessages: [
          ...activeMessages,
          ...(serverRes?.bundle?.messages || []),
        ],
      });
      if (serverRes?.bundle?.peers?.length) {
        const mergedPeers = new Map(baseBundle.peers.map((p) => [p.id, p]));
        for (const sp of serverRes.bundle.peers) {
          if (sp?.id) mergedPeers.set(sp.id, sp);
        }
        baseBundle.peers = Array.from(mergedPeers.values());
      }
      await saveProtectedBackup(user.id, user.phone, baseBundle);
      setProtectedBackupInfo(baseBundle);
      notifySuccess(
        `Daily & protected backup saved (${baseBundle.messages.length} messages, ${baseBundle.contacts.length} contacts).`,
      );
    } catch (err) {
      notifyError(err, 'Could not save backup.');
    } finally {
      setBackingUpLocal(false);
    }
  }

  async function handleRestoreDailyCheckpoint(dateKey?: string) {
    setRestoringLocal(true);
    try {
      const res = await apiRequest<{
        restoredMessages: number;
        restoredContacts: number;
        restoredGroups?: number;
        user?: UserProfile;
      }>('/api/backup/restore-daily', {
        method: 'POST',
        token,
        body: { dateKey },
      });
      if (res.user) onUserUpdated(res.user);
      onBackupRestored?.();
      notifySuccess(
        `Restored daily backup (${res.restoredMessages} messages, ${res.restoredContacts} contacts).`,
      );
    } catch (err) {
      notifyError(err, 'Could not restore daily backup.');
    } finally {
      setRestoringLocal(false);
    }
  }

  async function handleRestoreProtectedBackup() {
    setRestoringLocal(true);
    try {
      const bundle =
        (await loadProtectedBackup(user.id, user.phone)) || (await loadLiveMirror(user.id));
      if (
        !bundle ||
        (bundle.messages.length === 0 &&
          bundle.contacts.length === 0 &&
          bundle.groups.length === 0)
      ) {
        const dailyRes = await apiRequest<{
          restoredMessages: number;
          restoredContacts: number;
          user?: UserProfile;
        }>('/api/backup/restore-daily', { method: 'POST', token, body: {} }).catch(() => null);
        if (dailyRes && (dailyRes.restoredMessages > 0 || dailyRes.restoredContacts > 0)) {
          if (dailyRes.user) onUserUpdated(dailyRes.user);
          onBackupRestored?.();
          notifySuccess(
            `Restored ${dailyRes.restoredMessages} messages and ${dailyRes.restoredContacts} contacts from cloud vault.`,
          );
          return;
        }
        notifyError(null, 'No saved backup found yet. Tap Back Up Now first.');
        return;
      }
      const res = await apiRequest<{
        restoredMessages: number;
        restoredContacts: number;
        restoredGroups?: number;
        user: UserProfile;
      }>('/api/backup/restore', {
        method: 'POST',
        token,
        body: { bundle, restoreDeletedForMe: true },
      });
      if (res.user) onUserUpdated(res.user);
      onBackupRestored?.();
      notifySuccess(
        `Restored ${res.restoredMessages} messages and ${res.restoredContacts} contacts.`,
      );
    } catch (err) {
      notifyError(err, 'Could not restore saved backup.');
    } finally {
      setRestoringLocal(false);
    }
  }

  async function handleExportEncryptedBackup(shareForDrive: boolean) {
    if (backupPassphrase.trim().length < 4) {
      notifyError(null, 'Enter a backup passphrase (at least 4 characters) to encrypt.');
      return;
    }
    try {
      const res = await apiRequest<{ bundle: unknown }>('/api/backup', { token });
      const encrypted = await encryptBackupPayload(res.bundle, backupPassphrase.trim());
      const filename = `mishkat-wire-backup-${new Date().toISOString().slice(0, 10)}.mwbak.json`;
      const blob = new Blob([encrypted], { type: 'application/json' });

      if (shareForDrive && typeof navigator.share === 'function') {
        const file = new File([blob], filename, { type: 'application/json' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: 'Mishkat Wire Encrypted Backup',
            text: 'Save this AES-GCM encrypted backup file to Google Drive or device storage.',
            files: [file],
          });
          notifySuccess('Backup shared! Select Google Drive or Files to store it.');
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      notifySuccess('AES-256 encrypted backup downloaded.');
    } catch (err) {
      notifyError(err, 'Backup export failed.');
    }
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (restorePassphrase.trim().length < 4) {
      notifyError(null, 'Enter the passphrase used when creating the backup.');
      return;
    }
    try {
      const text = await file.text();
      const bundle = await decryptBackupPayload(text, restorePassphrase.trim());
      const res = await apiRequest<{
        restoredMessages: number;
        restoredContacts: number;
        user: UserProfile;
      }>('/api/backup/restore', {
        method: 'POST',
        token,
        body: { bundle, restoreDeletedForMe: true },
      });
      if (res.user) onUserUpdated(res.user);
      onBackupRestored?.();
      notifySuccess(
        `Restored ${res.restoredMessages} messages and ${res.restoredContacts} contacts.`,
      );
    } catch (err) {
      notifyError(err, 'Wrong passphrase or invalid encrypted backup file.');
    }
  }

  async function handleCreateTransferCode() {
    try {
      const res = await apiRequest<{ transfer: { code: string; expiresAt: number } }>(
        '/api/transfer/create',
        { method: 'POST', token },
      );
      setTransferCodeOut(res.transfer);
      notifySuccess('6-digit chat transfer code ready for 10 minutes.');
    } catch (err) {
      notifyError(err, 'Failed to create transfer code.');
    }
  }

  async function handleClaimTransferCode(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/transfer/claim', {
        method: 'POST',
        token,
        body: { code: transferCodeIn.trim() },
      });
      setTransferCodeIn('');
      notifySuccess('Chats transferred & merged into this account.');
    } catch (err) {
      notifyError(err, 'Invalid or expired transfer code.');
    }
  }

  const sectionTitles: Record<SettingsSubTab, string> = {
    menu: 'Settings',
    advanced: 'Settings',
    profile: 'My Profile',
    account: 'Multi-SIM & Devices',
    privacy: 'Privacy & Security',
    notifications: 'Notifications & Ringtone',
    storage: 'Data, Storage & Backup',
    'admin-recovery': 'Admin OTP Control (01618071324)',
  };

  const currentThemeObj =
    CHAT_THEMES.find((t) => t.id === user.chatTheme) ||
    CHAT_THEMES.find((t) => t.id === appSkin) ||
    CHAT_THEMES[0];

  const scopeLabel = (scope: PrivacyScope) =>
    SCOPE_OPTIONS.find((s) => s.value === scope)?.label || 'Everyone';

  const activeWallpaperThumb =
    user.globalWallpaper?.startsWith('/api/') ||
    user.globalWallpaper?.startsWith('http') ||
    user.globalWallpaper?.startsWith('data:')
      ? user.globalWallpaper
      : WALLPAPER_PRESETS.find((w) => w.id === user.globalWallpaper)?.image ||
        WALLPAPER_ASSETS[appSkin];

  return (
    <div className="h-full overflow-y-auto mw-cosmic-bg text-slate-100 relative">
      {/* Hidden persistent file inputs for Gallery, Camera & Wallpaper */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        className="hidden"
      />
      <input
        ref={cameraPhotoInputRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleAvatarUpload}
        className="hidden"
      />
      <input
        ref={wallpaperInputRef}
        type="file"
        accept="image/*"
        onChange={handleCustomWallpaperUpload}
        className="hidden"
      />

      {/* TOP COSMIC BAR */}
      {subTab === 'menu' ? (
        <header className="sticky top-0 z-20 h-14 px-4 bg-[#07091D]/92 backdrop-blur-xl border-b border-violet-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to Chats"
                className="w-9 h-9 -ml-1 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h1 className="font-display text-xl font-bold tracking-wide text-white truncate">
              Settings
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setSubTab('advanced')}
              title="Miskat Wire Premium & Appearance"
              aria-label="Premium & Appearance"
              className="w-9 h-9 rounded-full hover:bg-amber-400/10 flex items-center justify-center text-amber-400 cursor-pointer transition-transform active:scale-95"
            >
              <Crown className="w-6 h-6 fill-amber-400/90 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]" />
            </button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-20 h-14 px-4 bg-[#06091A]/90 backdrop-blur-xl border-b border-violet-500/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSubTab('menu')}
              aria-label="Back to Settings"
              className="w-9 h-9 -ml-1 rounded-full bg-white/5 border border-violet-400/30 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <h1 className="font-display text-lg font-bold tracking-wide text-white truncate">
              {sectionTitles[subTab]}
            </h1>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {subTab !== 'advanced' && (
              <button
                type="button"
                onClick={() => setSubTab('advanced')}
                title="Advanced Settings"
                className="px-2.5 py-1.5 rounded-full bg-white/5 border border-violet-400/35 text-xs font-semibold text-cyan-200 hover:bg-white/10 cursor-pointer flex items-center gap-1"
              >
                <SettingsIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Advanced</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenQrScanner}
              title="Scan QR Code"
              className="w-9 h-9 rounded-full bg-white/5 border border-violet-400/30 hover:bg-white/10 flex items-center justify-center text-cyan-200 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* MAIN CONTENT WRAPPER */}
      <div className="max-w-3xl mx-auto px-3.5 sm:px-6 pt-3.5 pb-28 lg:pb-12 space-y-3.5">
        {feedback && (
          <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 text-xs font-medium text-emerald-200 flex items-center justify-between gap-2 shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
              <span className="truncate">{feedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/50 text-xs font-medium text-rose-200 flex items-center justify-between gap-2 shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <X className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ============================================================== */}
        {/* SCREEN 1: SETTINGS MENU (Exact Match to Attached Mockup)       */}
        {/* ============================================================== */}
        {subTab === 'menu' && (
          <div className="space-y-1 pb-6">
            {/* WhatsApp-Style Profile Header Row: Avatar + Name/About + QR + Switch Account */}
            <div className="px-2 py-3.5 flex items-center justify-between gap-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowProfilePhotoViewer(true)}
                    title="View profile picture"
                    className="rounded-full p-[2px] bg-gradient-to-tr from-[#7c2ae8] via-[#6366f1] to-[#38bdf8] cursor-pointer block"
                  >
                    <Avatar
                      name={user.name}
                      avatarUrl={user.avatarUrl}
                      size="lg"
                      ring={isGold ? 'gold' : 'none'}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPhotoSourceSheet(true)}
                    aria-label="Change profile photo"
                    title="Change profile photo"
                    className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#6d28d9] border-2 border-[#090b1a] text-white flex items-center justify-center shadow cursor-pointer"
                  >
                    <Camera className="w-3 h-3" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSubTab('profile')}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[1.125rem] font-semibold text-white truncate">
                      {user.name}
                    </span>
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] mt-0.5 truncate">
                    {user.about || formatBDPhoneDisplay(user.phone)}
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onOpenQrScanner}
                  title="QR code"
                  aria-label="QR Code"
                  className="w-9 h-9 rounded-full hover:bg-white/10 text-[#a855f7] flex items-center justify-center cursor-pointer"
                >
                  <QrCode className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowSwitchModal(true)}
                  title="Switch account"
                  aria-label="Switch account"
                  className="w-9 h-9 rounded-full hover:bg-white/10 text-[#38bdf8] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Exclusive Admin Control Row (ONLY for 01618071324) */}
            {isAdminController && (
              <button
                type="button"
                onClick={() => setSubTab('admin-recovery')}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center justify-between gap-4 text-left cursor-pointer border-b border-white/[0.06]"
              >
                <div className="flex items-center gap-5 min-w-0">
                  <KeyRound className="w-5.5 h-5.5 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[0.96875rem] font-medium text-amber-300 truncate">
                      Admin OTP Control Panel
                    </div>
                    <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                      Login OTP ও Key Recovery কোড এখানে আসবে (01618071324)
                    </div>
                  </div>
                </div>
                {adminRequests.filter((r) => !r.used && r.expiresAt > Date.now()).length +
                  adminLoginOtps.filter((r) => !r.used && r.expiresAt > Date.now()).length >
                  0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-black text-[12px] font-bold font-mono-tabular shrink-0">
                    {adminRequests.filter((r) => !r.used && r.expiresAt > Date.now()).length +
                      adminLoginOtps.filter((r) => !r.used && r.expiresAt > Date.now()).length}
                  </span>
                )}
              </button>
            )}

            {/* Flat WhatsApp-Style Settings List */}
            <div className="divide-y divide-white/[0.04]">
              <div className="w-full px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-5 min-w-0">
                  {darkMode ? (
                    <Moon className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                  ) : (
                    <Sun className="w-5.5 h-5.5 text-amber-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[0.96875rem] font-medium text-white leading-snug">
                      {darkMode ? 'Dark Mode' : 'White / Light Mode'}
                    </div>
                    <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                      {darkMode ? 'Switch to clean White Mode' : 'Switch back to Dark Mode'}
                    </div>
                  </div>
                </div>
                <CosmicToggle
                  checked={darkMode}
                  skin={appSkin}
                  ariaLabel="Toggle dark or white mode"
                  onChange={() => onToggleDarkMode()}
                />
              </div>

              <button
                type="button"
                onClick={() => setSubTab('account')}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <KeyRound className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Account
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    Security notifications, change PIN, switch account
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('privacy')}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <ShieldCheck className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Privacy
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    Block contacts, disappearing messages
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('advanced')}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <MessageSquare className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Chats
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    Theme, wallpapers, chat history
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('notifications')}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <Bell className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Notifications
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    Message, group &amp; call tones
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('storage')}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <Database className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Storage and data
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    Network usage, auto-download
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = uiLang === 'en' ? 'bn' : 'en';
                  setUiLang(next);
                  try {
                    localStorage.setItem('mw_ui_lang', next);
                  } catch {
                    // ignore
                  }
                  notifySuccess(
                    next === 'bn'
                      ? 'Language set to বাংলা / Banglish.'
                      : 'Language set to English.',
                  );
                }}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <Globe className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    App language
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    {uiLang === 'bn' ? 'বাংলা (Banglish)' : 'English (device\'s language)'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowHelpModal(true)}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <HelpCircle className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Help
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    Help center, contact us, privacy policy
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const shareUrl = window.location.origin;
                  const shareText = `MISKAT WIRE এ যুক্ত হোন — দ্রুত চ্যাট, ভয়েস ও ভিডিও কল! ${shareUrl}`;
                  try {
                    if (navigator.share) {
                      await navigator.share({
                        title: 'MISKAT WIRE',
                        text: shareText,
                        url: shareUrl,
                      });
                    } else {
                      await navigator.clipboard.writeText(shareUrl);
                      notifySuccess('অ্যাপের লিংক কপি হয়েছে! বন্ধুদের পাঠাতে পারেন।');
                    }
                  } catch {
                    notifySuccess('অ্যাপের লিংক শেয়ার করার জন্য প্রস্তুত।');
                  }
                }}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <Users className="w-5.5 h-5.5 text-[#a7a9c4] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Invite a friend
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowSwitchModal(true)}
                className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
              >
                <User className="w-5.5 h-5.5 text-[#38bdf8] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-white leading-snug">
                    Switch account
                  </div>
                  <div className="text-[0.8125rem] text-[#a7a9c4] truncate">
                    {accounts.length}/2 accounts linked
                  </div>
                </div>
              </button>

              {onOpenAiGuide && (
                <button
                  type="button"
                  onClick={onOpenAiGuide}
                  className="w-full px-4 py-3.5 hover:bg-white/[0.04] flex items-center gap-5 text-left cursor-pointer transition"
                >
                  <Play className="w-5.5 h-5.5 text-[#a855f7] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[0.96875rem] font-medium text-white leading-snug">
                      App tutorial guide
                    </div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                className="w-full px-4 py-3.5 hover:bg-rose-500/10 flex items-center gap-5 text-left cursor-pointer transition"
              >
                <LogOut className="w-5.5 h-5.5 text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[0.96875rem] font-medium text-rose-300 leading-snug">
                    Log out
                  </div>
                </div>
              </button>
            </div>

            <div className="pt-5 text-center">
              <div className="text-[0.75rem] text-[#8a8da8]">from</div>
              <div className="text-[0.875rem] font-bold tracking-wider bg-gradient-to-r from-[#c084fc] via-[#818cf8] to-[#38bdf8] bg-clip-text text-transparent">
                MISKAT WIRE
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* SCREEN 2: ADVANCED SETTINGS (Matches Mockup Right Panel)       */}
        {/* ============================================================== */}
        {subTab === 'advanced' && (
          <div className="space-y-4">
            {/* Hero Showcase Banner */}
            <div className="mw-neon-card rounded-2xl p-4 flex items-center gap-4 relative overflow-hidden">
              <div className="absolute -right-6 -top-6 w-32 h-32 rounded-full bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/10 blur-2xl pointer-events-none" />
              <BrandMark skin={appSkin} className="w-16 h-16 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-base sm:text-lg font-extrabold tracking-wide text-white truncate">
                    MISKAT WIRE CHAT
                  </span>
                  <BadgeCheck className="w-4.5 h-4.5 text-sky-400 shrink-0" />
                </div>
                <p className="text-xs text-cyan-200/80">Play • Connect • Achieve</p>
                <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-500/25 via-amber-400/20 to-yellow-500/25 border border-amber-400/50 text-xs font-bold text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.3)]">
                  <Crown className="w-3.5 h-3.5 text-amber-300" />
                  <span>Premium User</span>
                </div>
              </div>
            </div>

            {/* Section: Account */}
            <section className="mw-neon-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <User className="w-4.5 h-4.5 text-sky-300" />
                  <h2 className="text-sm font-bold text-white">Account</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('profile')}
                  className="px-3.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-violet-400/40 text-xs font-semibold text-white cursor-pointer"
                >
                  View Profile
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowProfilePhotoViewer(true)}
                      className="rounded-full cursor-pointer block"
                    >
                      <Avatar
                        name={user.name}
                        avatarUrl={user.avatarUrl}
                        size="lg"
                        ring={isGold ? 'gold' : 'neon'}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPhotoSourceSheet(true)}
                      aria-label="Edit photo"
                      className="absolute -bottom-0.5 -right-0.5 w-6.5 h-6.5 rounded-full bg-gradient-to-tr from-violet-600 to-cyan-400 text-white flex items-center justify-center border border-[#06091A] cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base font-bold text-white truncate">{user.name}</span>
                      <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" />
                    </div>
                    <div className="text-xs font-mono-tabular text-slate-300">MW ID: {mwId}</div>
                    <div className="text-xs font-mono-tabular text-cyan-200/80 mt-0.5">
                      {formatBDPhoneDisplay(user.phone)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSwitchModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 border border-violet-400/35 hover:border-cyan-400/60 text-xs font-semibold text-cyan-200 cursor-pointer shrink-0"
                >
                  Switch SIM
                </button>
              </div>
            </section>

            {/* Section: Appearance (Includes Dual Luxury App Icon Showcase!) */}
            <section className="mw-neon-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-white/10">
                <Palette className="w-4.5 h-4.5 text-fuchsia-300" />
                <h2 className="text-sm font-bold text-white">Appearance</h2>
              </div>

              {/* Dual App Icon Selector: Purple+Blue Premium & Black+Gold Luxury */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleThemeOrWallpaper({ chatTheme: 'purple-blue' })}
                  className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    appSkin === 'purple-blue'
                      ? 'bg-violet-600/20 border-cyan-400/70 shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                      : 'bg-white/5 border-white/10 hover:border-violet-400/40'
                  }`}
                >
                  <img
                    src={APP_ICON_ASSETS['purple-blue']}
                    alt="Purple Blue Premium Icon"
                    className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-md"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white leading-tight truncate">
                      Purple + Blue
                    </div>
                    <div className="text-[12px] text-cyan-300 font-semibold mt-0.5">
                      {appSkin === 'purple-blue' ? 'Active Premium' : 'Tap to apply'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleThemeOrWallpaper({ chatTheme: 'black-gold' })}
                  className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    appSkin === 'black-gold'
                      ? 'bg-amber-500/20 border-amber-400/80 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
                      : 'bg-white/5 border-white/10 hover:border-amber-400/40'
                  }`}
                >
                  <img
                    src={APP_ICON_ASSETS['black-gold']}
                    alt="Black Gold Luxury Icon"
                    className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-md"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white leading-tight truncate">
                      Black + Gold
                    </div>
                    <div className="text-[12px] text-amber-300 font-semibold mt-0.5">
                      {appSkin === 'black-gold' ? 'Active Luxury' : 'Tap to apply'}
                    </div>
                  </div>
                </button>
              </div>

              {/* Row: Chat Theme */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowThemeDrawer((p) => !p)}
                  className="w-full py-2 px-1 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/5 rounded-xl"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={APP_ICON_ASSETS[appSkin]}
                      alt="Theme preview"
                      className="w-12 h-8 rounded-lg object-cover border border-violet-400/40 shrink-0"
                    />
                    <span className="text-sm font-semibold text-white">Chat Theme</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300 shrink-0">
                    <span>{currentThemeObj.label}</span>
                    <ChevronRight
                      className={`w-4 h-4 text-cyan-300 transition-transform ${
                        showThemeDrawer ? 'rotate-90' : ''
                      }`}
                    />
                  </div>
                </button>
                {showThemeDrawer && (
                  <div className="flex flex-wrap gap-2 p-2.5 rounded-xl bg-black/35 border border-white/10">
                    {CHAT_THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleThemeOrWallpaper({ chatTheme: t.id })}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                          user.chatTheme === t.id
                            ? 'border-cyan-400 bg-violet-500/25 text-white'
                            : 'border-white/15 text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full ${t.swatch}`} />
                        <span>{t.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Row: Wallpaper */}
              <div className="space-y-2 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWallpaperDrawer((p) => !p)}
                  className="w-full py-1.5 px-1 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/5 rounded-xl"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={activeWallpaperThumb}
                      alt="Wallpaper preview"
                      className="w-12 h-8 rounded-lg object-cover border border-cyan-400/40 shrink-0"
                    />
                    <span className="text-sm font-semibold text-white">Wallpaper</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300 shrink-0">
                    <span>Change Wallpaper</span>
                    <ChevronRight
                      className={`w-4 h-4 text-cyan-300 transition-transform ${
                        showWallpaperDrawer ? 'rotate-90' : ''
                      }`}
                    />
                  </div>
                </button>
                {showWallpaperDrawer && (
                  <div className="p-2.5 rounded-xl bg-black/35 border border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-300">Select Chat Background</span>
                      <button
                        type="button"
                        onClick={() => wallpaperInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg mw-neon-btn text-white text-xs font-semibold cursor-pointer"
                      >
                        Upload Photo
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {WALLPAPER_PRESETS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => handleThemeOrWallpaper({ globalWallpaper: w.id })}
                          className={`p-1.5 rounded-xl border text-center space-y-1 cursor-pointer ${
                            user.globalWallpaper === w.id
                              ? 'border-cyan-400 ring-1 ring-cyan-400/60 bg-white/10'
                              : 'border-white/10 hover:border-white/30'
                          }`}
                        >
                          {w.image ? (
                            <img
                              src={w.image}
                              alt={w.label}
                              className="w-full h-9 rounded-lg object-cover"
                            />
                          ) : (
                            <div className={`w-full h-9 rounded-lg ${w.preview}`} />
                          )}
                          <div className="text-[12px] font-medium text-slate-200 truncate">
                            {w.label}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Row: Font Size */}
              <div className="border-t border-white/10 pt-2">
                <div className="flex items-center justify-between gap-3 py-1 px-1">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-8 rounded-lg bg-slate-900/90 border border-violet-400/40 flex items-center justify-center text-sm font-bold text-white shrink-0">
                      Aa
                    </div>
                    <span className="text-sm font-semibold text-white">Font Size</span>
                  </div>
                  <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
                    {(['small', 'normal', 'large'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleCycleFontScale(preset)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                          fontScale === preset
                            ? 'mw-neon-btn text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Section: Privacy */}
            <section className="mw-neon-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <Lock className="w-4.5 h-4.5 text-sky-300" />
                  <h2 className="text-sm font-bold text-white">Privacy</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('privacy')}
                  className="text-xs font-semibold text-cyan-300 hover:underline cursor-pointer"
                >
                  App Lock & 2FA
                </button>
              </div>

              {(
                [
                  { key: 'lastSeen', label: 'Last Seen' },
                  { key: 'profilePhoto', label: 'Profile Photo' },
                  { key: 'status', label: 'Status' },
                ] as const
              ).map((item) => {
                const rule = privacy[item.key];
                const isOpen = openPrivacyPickerKey === item.key;
                return (
                  <div key={item.key} className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenPrivacyPickerKey((prev) => (prev === item.key ? null : item.key))
                      }
                      className="w-full py-1.5 px-1 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/5 rounded-xl"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-full bg-white/5 border border-violet-400/35 flex items-center justify-center text-cyan-300">
                          <Eye className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-sm font-medium text-white">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-300">
                        <span>{scopeLabel(rule.scope)}</span>
                        <ChevronRight
                          className={`w-4 h-4 text-cyan-300 transition-transform ${
                            isOpen ? 'rotate-90' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isOpen && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2 rounded-xl bg-black/35 border border-white/10">
                        {SCOPE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleScopeSelect(item.key, opt.value)}
                            className={`py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                              rule.scope === opt.value
                                ? 'mw-neon-btn text-white'
                                : 'bg-white/5 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-3 px-1">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-white/5 border border-violet-400/35 flex items-center justify-center text-cyan-300">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-sm font-medium text-white">Read Receipts</span>
                </div>
                <CosmicToggle
                  checked={Boolean(privacy.readReceipts)}
                  skin={appSkin}
                  ariaLabel="Toggle read receipts"
                  onChange={(nextVal) => persistPrivacy({ ...privacy, readReceipts: nextVal })}
                />
              </div>
            </section>

            {/* Section: Other Settings */}
            <section className="mw-neon-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-white/10">
                <SettingsIcon className="w-4.5 h-4.5 text-cyan-300" />
                <h2 className="text-sm font-bold text-white">Other Settings</h2>
              </div>

              <div className="flex items-center justify-between gap-3 px-1">
                <button
                  type="button"
                  onClick={() => setSubTab('storage')}
                  className="text-left cursor-pointer flex-1 min-w-0"
                >
                  <div className="text-sm font-medium text-white">Auto Download Media</div>
                  <div className="text-[12px] text-slate-400">
                    Wi-Fi &amp; Mobile data auto-download
                  </div>
                </button>
                <CosmicToggle
                  checked={Boolean(mediaPrefs.autoDownloadCellular.photos)}
                  skin={appSkin}
                  ariaLabel="Toggle auto download media"
                  onChange={(nextVal) =>
                    handleSaveMediaPrefs({
                      ...mediaPrefs,
                      autoDownloadCellular: {
                        ...mediaPrefs.autoDownloadCellular,
                        photos: nextVal,
                        audio: nextVal,
                      },
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-1 border-t border-white/10 pt-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-white">Ultra-Low Data Mode</div>
                  <div className="text-[12px] text-slate-400">
                    Send voice, photos &amp; calls smoothly on slow/low MB data
                  </div>
                </div>
                <CosmicToggle
                  checked={Boolean(mediaPrefs.lowDataCalls)}
                  skin={appSkin}
                  ariaLabel="Toggle ultra low data mode"
                  onChange={(nextVal) =>
                    handleSaveMediaPrefs({ ...mediaPrefs, lowDataCalls: nextVal })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-1 border-t border-white/10 pt-2.5">
                <span className="text-sm font-medium text-white">
                  Play Voice Message Automatically
                </span>
                <CosmicToggle
                  checked={autoPlayVoice}
                  skin={appSkin}
                  ariaLabel="Toggle auto play voice messages"
                  onChange={(nextVal) => {
                    setAutoPlayVoice(nextVal);
                    try {
                      localStorage.setItem('mw_auto_play_voice', String(nextVal));
                    } catch {
                      // ignore
                    }
                    notifySuccess(
                      nextVal
                        ? 'Sequential voice message playback enabled.'
                        : 'Auto voice playback disabled.',
                    );
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-1 border-t border-white/10 pt-2.5">
                <span className="text-sm font-medium text-white">In-App Browser</span>
                <CosmicToggle
                  checked={inAppBrowser}
                  skin={appSkin}
                  ariaLabel="Toggle in-app browser"
                  onChange={(nextVal) => {
                    setInAppBrowser(nextVal);
                    try {
                      localStorage.setItem('mw_in_app_browser', String(nextVal));
                    } catch {
                      // ignore
                    }
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-1 border-t border-white/10 pt-2.5">
                <div className="flex items-center gap-2">
                  {darkMode ? (
                    <Moon className="w-4 h-4 text-cyan-300" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-300" />
                  )}
                  <span className="text-sm font-medium text-white">
                    {darkMode ? 'Dark Mode (On)' : 'White / Light Mode (On)'}
                  </span>
                </div>
                <CosmicToggle
                  checked={darkMode}
                  skin={appSkin}
                  ariaLabel="Toggle dark mode"
                  onChange={() => onToggleDarkMode()}
                />
              </div>

              {onOpenAiGuide && (
                <button
                  type="button"
                  onClick={onOpenAiGuide}
                  className="w-full flex items-center justify-between gap-3 px-2 py-2 border-t border-white/10 pt-3 text-left hover:bg-white/5 rounded-xl cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-gradient-to-tr from-fuchsia-500/30 to-cyan-500/30 border border-cyan-400/40 flex items-center justify-center text-cyan-200 shrink-0">
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white">
                        AI App Tutorial Video (কীভাবে ব্যবহার করবেন)
                      </div>
                      <div className="text-[12px] text-slate-400">
                        অ্যাপের সব ফিচার ও নিয়ম ভিডিও আকারে দেখুন
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-cyan-300 shrink-0" />
                </button>
              )}
            </section>

            {/* Bottom Clear Cache + Log Out Glowing Buttons */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={clearingCache}
                onClick={handleClearCache}
                className="w-full py-3.5 px-4 rounded-2xl mw-neon-btn text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-4 h-4" />
                <span>{clearingCache ? 'Clearing Cache...' : 'Clear Cache'}</span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-rose-950/90 via-red-900/80 to-rose-950/90 border border-rose-500/65 text-rose-200 hover:brightness-110 shadow-[0_0_16px_rgba(244,63,94,0.28)] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-rose-400" />
                <span>Log Out</span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* SUBTAB: PROFILE EDITOR                                         */}
        {/* ============================================================== */}
        {subTab === 'profile' && (
          <div className="space-y-4">
            {/* Centered Circular Photo + Neon Camera Badge */}
            <div className="mw-neon-card rounded-2xl py-6 px-4 flex flex-col items-center justify-center">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowProfilePhotoViewer(true)}
                  title="View profile picture"
                  className="block rounded-full cursor-pointer focus:outline-none"
                >
                  <div
                    className={`p-[3px] rounded-full ${
                      isGold
                        ? 'bg-gradient-to-tr from-amber-200 via-amber-500 to-yellow-600 shadow-[0_0_22px_rgba(245,158,11,0.5)]'
                        : 'bg-gradient-to-tr from-fuchsia-500 via-violet-500 to-cyan-400 shadow-[0_0_22px_rgba(139,92,246,0.55)]'
                    }`}
                  >
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.name}
                        className="w-36 h-36 rounded-full object-cover bg-[#0A0E24]"
                      />
                    ) : (
                      <div className="w-36 h-36 rounded-full bg-gradient-to-br from-[#191E46] to-[#0A0D22] text-cyan-200 flex items-center justify-center text-5xl font-bold">
                        {(user.name || '?').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => setShowPhotoSourceSheet(true)}
                  aria-label="Change profile photo"
                  className="absolute bottom-1 right-1 w-11 h-11 rounded-full mw-neon-btn text-white flex items-center justify-center shadow-xl cursor-pointer transition-transform active:scale-95"
                >
                  <Camera className="w-5 h-5" />
                </button>
              </div>
              {uploadingPhoto && (
                <p className="text-xs text-cyan-300 font-medium mt-3">
                  Saving profile photo...
                </p>
              )}
              <p className="text-xs text-slate-400 mt-3 text-center">
                Profile photo stays saved permanently across updates &amp; logins until you change it.
              </p>
            </div>

            {/* 5 Profile Info Rows */}
            <div className="mw-neon-card rounded-2xl divide-y divide-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setName(user.name);
                  setEditingProfileField('name');
                }}
                className="w-full px-5 py-4 flex items-center gap-5 hover:bg-white/5 text-left cursor-pointer"
              >
                <User className="w-5 h-5 text-cyan-300 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">Name</div>
                  <div className="text-sm text-slate-300 truncate mt-0.5">
                    {user.name || 'Add name'}
                  </div>
                </div>
                <Pencil className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setAbout(
                    user.about === 'Hey there! I am using Mishkat Wire Chat.' ? '' : user.about || '',
                  );
                  setEditingProfileField('about');
                }}
                className="w-full px-5 py-4 flex items-center gap-5 hover:bg-white/5 text-left cursor-pointer"
              >
                <Info className="w-5 h-5 text-cyan-300 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">About</div>
                  {user.about &&
                  user.about !== 'Hey there! I am using Mishkat Wire Chat.' ? (
                    <div className="text-sm text-slate-300 truncate mt-0.5">{user.about}</div>
                  ) : (
                    <div className="text-sm font-medium text-cyan-300 mt-0.5">Set About</div>
                  )}
                </div>
                <Pencil className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setUsername(user.username || '');
                  setEditingProfileField('username');
                }}
                className="w-full px-5 py-4 flex items-center gap-5 hover:bg-white/5 text-left cursor-pointer"
              >
                <AtSign className="w-5 h-5 text-cyan-300 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">Username</div>
                  {user.username && !/^user\d{4,}$/i.test(user.username) ? (
                    <div className="text-sm text-slate-300 truncate mt-0.5">@{user.username}</div>
                  ) : (
                    <div className="text-sm font-medium text-cyan-300 mt-0.5">Create username</div>
                  )}
                </div>
                <Pencil className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(formatBDPhoneDisplay(user.phone));
                    notifySuccess('Phone number copied.');
                  } catch {
                    notifySuccess(formatBDPhoneDisplay(user.phone));
                  }
                }}
                className="w-full px-5 py-4 flex items-center gap-5 hover:bg-white/5 text-left cursor-pointer"
              >
                <Phone className="w-5 h-5 text-cyan-300 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">Phone</div>
                  <div className="text-sm font-mono-tabular text-slate-300 mt-0.5">
                    {formatBDPhoneDisplay(user.phone)} · MW ID: {mwId}
                  </div>
                </div>
                <Copy className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setLinksList(user.links || []);
                  setNewLinkDraft('');
                  setEditingProfileField('links');
                }}
                className="w-full px-5 py-4 flex items-center gap-5 hover:bg-white/5 text-left cursor-pointer"
              >
                <Link2 className="w-5 h-5 text-cyan-300 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white">Links</div>
                  {user.links && user.links.length > 0 ? (
                    <div className="text-sm text-cyan-300 truncate mt-0.5">
                      {user.links.join(' · ')}
                    </div>
                  ) : (
                    <div className="text-sm font-medium text-cyan-300 mt-0.5">Add links</div>
                  )}
                </div>
                <Pencil className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>

            {onMessageYourself && (
              <button
                type="button"
                onClick={onMessageYourself}
                className="w-full py-3 rounded-2xl mw-neon-btn text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Message Yourself (Saved Notes)</span>
              </button>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* SUBTAB: ACCOUNT, MULTI-SIM & LINKED DEVICES                    */}
        {/* ============================================================== */}
        {subTab === 'account' && (
          <div className="space-y-5">
            {/* Multiple Accounts */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">Multiple SIM Accounts</h2>
                  <p className="text-xs text-slate-400">
                    অন্য সিম (+880) ব্যবহার করুন বা এক ট্যাপে অ্যাকাউন্ট সুইচ করুন
                  </p>
                </div>
                {accounts.length < 2 && (
                  <button
                    type="button"
                    onClick={onAddAccount}
                    className="px-3.5 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add account</span>
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/30 border border-white/10"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={acc.name}
                        avatarUrl={acc.avatarUrl}
                        size="sm"
                        ring={acc.isCurrent ? 'neon' : 'muted'}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">
                          {acc.name} {acc.isCurrent ? '(Active)' : ''}
                        </div>
                        <div className="text-xs text-slate-400 font-mono-tabular truncate">
                          {formatBDPhoneDisplay(acc.phone)} • @{acc.username}
                        </div>
                      </div>
                    </div>
                    {!acc.isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleSwitchAccount(acc.id)}
                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-violet-400/35 text-xs font-semibold text-white cursor-pointer"
                      >
                        Switch
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Two-Step Verification & Passkeys */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <KeyRound className="w-4 h-4 text-cyan-300" />
                    <span>Two-Step Verification</span>
                  </div>
                  <span className="text-xs font-semibold text-cyan-300">
                    {user.twoStepEnabled ? 'Enabled' : 'Off'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={twoStepPinInput}
                    onChange={(e) => setTwoStepPinInput(e.target.value)}
                    placeholder="4-8 digit PIN"
                    className="flex-1 min-w-[160px] px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => handleSetTwoStep(twoStepPinInput.trim())}
                    disabled={twoStepPinInput.trim().length < 4}
                    className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {user.twoStepEnabled ? 'Update PIN' : 'Enable 2FA'}
                  </button>
                  {user.twoStepEnabled && (
                    <button
                      type="button"
                      onClick={() => handleSetTwoStep(null)}
                      className="px-3 py-2 rounded-xl border border-rose-400/50 text-rose-300 text-xs font-semibold cursor-pointer"
                    >
                      Disable
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <UserCheck className="w-4 h-4 text-cyan-300" />
                  <span>Passkeys</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={passkeyLabel}
                    onChange={(e) => setPasskeyLabel(e.target.value)}
                    placeholder="Passkey device label"
                    className="flex-1 px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={handleAddPasskey}
                    className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold cursor-pointer"
                  >
                    Create Passkey
                  </button>
                </div>
                {user.passkeys.length > 0 && (
                  <div className="space-y-1.5">
                    {user.passkeys.map((pk) => (
                      <div
                        key={pk.id}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/35 border border-white/10 text-xs"
                      >
                        <span className="text-slate-200">
                          {pk.label} • Added {formatTimeShort(pk.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemovePasskey(pk.id)}
                          className="text-rose-400 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Linked Devices / Web / Desktop */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">Linked Devices (Web & Desktop)</h2>
                  <p className="text-xs text-slate-400">
                    Pair another browser or desktop session using an 8-digit pairing code.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGeneratePairCode}
                  className="px-3.5 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Laptop className="w-3.5 h-3.5" />
                  <span>Link Web / Desktop</span>
                </button>
              </div>

              {pairInfo && (
                <div className="p-4 rounded-xl bg-violet-500/15 border border-cyan-400/40 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-cyan-300">
                      Pairing Code (valid 5 minutes)
                    </div>
                    <div className="text-2xl font-bold font-mono-tabular tracking-widest text-white mt-1">
                      {pairInfo.code}
                    </div>
                  </div>
                  <QrCodeVisual value={`mw-pair:${pairInfo.code}`} size={96} />
                </div>
              )}

              <div className="space-y-2">
                {devices.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-black/30 border border-white/10 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      {d.deviceType === 'mobile' ? (
                        <Smartphone className="w-4 h-4 text-cyan-300" />
                      ) : (
                        <Laptop className="w-4 h-4 text-violet-300" />
                      )}
                      <div>
                        <div className="font-semibold text-white">
                          {d.deviceLabel} {d.isCurrent ? '(This Device)' : ''}
                        </div>
                        <div className="text-xs text-slate-400">
                          Last active {formatTimeShort(d.lastActiveAt)}
                        </div>
                      </div>
                    </div>
                    {!d.isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleRevokeDevice(d.id)}
                        className="px-2.5 py-1 rounded-lg text-rose-300 hover:bg-rose-500/15 font-semibold cursor-pointer"
                      >
                        Log out device
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Change Number & Delete Account */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-5">
              <form onSubmit={handleChangeNumber} className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <PhoneForwarded className="w-4 h-4 text-cyan-300" />
                  <span>Change Phone Number</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={newPhoneInput}
                    onChange={(e) => setNewPhoneInput(e.target.value)}
                    placeholder="New +880 1XXX-XXXXXX"
                    className="flex-1 px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold cursor-pointer"
                  >
                    Update Number
                  </button>
                </div>
              </form>

              <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-rose-400">Delete Account</div>
                  <p className="text-xs text-slate-400">
                    Permanently deletes your profile, contacts, and sessions.
                  </p>
                </div>
                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-2 rounded-xl border border-white/20 text-xs text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-4 py-2 rounded-xl border border-rose-500/50 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    Delete Account
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* SUBTAB: PRIVACY & SECURITY                                     */}
        {/* ============================================================== */}
        {subTab === 'privacy' && (
          <div className="space-y-5">
            {/* Personal Login Key / PIN (Private & Changeable Anytime) */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <KeyRound className="w-4 h-4 text-cyan-300" />
                  <span>Personal Login Key / PIN</span>
                </div>
                <span className="text-xs font-semibold text-emerald-300">
                  {user.hasPersonalKey ? 'Personal Key Active' : 'Not Set'}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                আপনার নিজের গোপন লগইন পিন/কী যেকোনো সময় পরিবর্তন করতে পারবেন। ভুলে গেলে লগইন স্ক্রিন থেকে অ্যাডমিন (01618071324) OTP দিয়ে রিসেট করা যাবে।
              </p>
              <form onSubmit={handleChangePersonalKey} className="space-y-2.5">
                {user.hasPersonalKey && (
                  <input
                    type="password"
                    maxLength={32}
                    value={currentPersonalKey}
                    onChange={(e) => setCurrentPersonalKey(e.target.value)}
                    placeholder="বর্তমান পার্সোনাল পিন/কী (Current Key)"
                    className="w-full px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    maxLength={32}
                    value={newPersonalKey}
                    onChange={(e) => setNewPersonalKey(e.target.value)}
                    placeholder="নতুন পিন/কী (New Key, min 4)"
                    className="w-full px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <input
                    type="password"
                    maxLength={32}
                    value={confirmPersonalKey}
                    onChange={(e) => setConfirmPersonalKey(e.target.value)}
                    placeholder="আবার দিন (Confirm Key)"
                    className="w-full px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPersonalKey || newPersonalKey.trim().length < 4}
                  className="px-4 py-2.5 rounded-xl mw-neon-btn text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {savingPersonalKey
                    ? 'Saving...'
                    : user.hasPersonalKey
                      ? 'Update Personal Key / PIN'
                      : 'Set Personal Key / PIN'}
                </button>
              </form>
            </section>

            {/* App Lock & Fingerprint Lock */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Fingerprint className="w-4 h-4 text-cyan-300" />
                  <span>App Lock & Fingerprint Lock</span>
                </div>
                <span className="text-xs font-semibold text-cyan-300">
                  {user.appLockEnabled ? 'Locked on Startup' : 'Off'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={appLockPinInput}
                  onChange={(e) => setAppLockPinInput(e.target.value)}
                  placeholder="Set 4-8 digit App Lock PIN"
                  className="flex-1 min-w-[180px] px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  disabled={appLockPinInput.trim().length < 4}
                  onClick={() =>
                    handleSetAppLock(appLockPinInput.trim(), user.fingerprintLockEnabled)
                  }
                  className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  Save App Lock
                </button>
                {user.appLockEnabled && (
                  <button
                    type="button"
                    onClick={() => handleSetAppLock(null, false)}
                    className="px-3 py-2 rounded-xl border border-rose-500/50 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    Turn Off
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 text-xs text-slate-200">
                <span>Allow Fingerprint / Biometric Unlock</span>
                <CosmicToggle
                  checked={user.fingerprintLockEnabled}
                  skin={appSkin}
                  ariaLabel="Allow Fingerprint Unlock"
                  onChange={(nextVal) =>
                    handleSetAppLock(
                      appLockPinInput.trim() || (undefined as unknown as string),
                      nextVal,
                    )
                  }
                />
              </div>

              <div className="p-3 rounded-xl bg-black/35 border border-white/10 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <ShieldCheck className="w-4 h-4 text-cyan-300" />
                  <span>End-to-End Encryption Safety Number</span>
                </div>
                <p className="text-xs font-mono-tabular text-cyan-200/80 break-all">
                  {user.securityKeyFingerprint}
                </p>
              </div>
            </section>

            {/* Boolean Privacy Toggles */}
            <section className="mw-neon-card rounded-2xl divide-y divide-white/10">
              {[
                {
                  key: 'readReceipts' as const,
                  title: 'Read Receipts',
                  desc: 'Show glowing double-ticks when messages are read.',
                },
                {
                  key: 'silenceUnknownCallers' as const,
                  title: 'Silence Unknown Callers',
                  desc: 'Calls from numbers not in your contacts are automatically muted.',
                },
                {
                  key: 'securityNotifications' as const,
                  title: 'Security Notifications',
                  desc: 'Alert when a contact security key or device changes.',
                },
              ].map((row) => (
                <div
                  key={row.key}
                  className="p-4 sm:px-5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">{row.title}</div>
                    <div className="text-xs text-slate-400">{row.desc}</div>
                  </div>
                  <CosmicToggle
                    checked={Boolean(privacy[row.key])}
                    skin={appSkin}
                    ariaLabel={row.title}
                    onChange={(nextVal) => persistPrivacy({ ...privacy, [row.key]: nextVal })}
                  />
                </div>
              ))}
            </section>

            {/* Audience Privacy Rules */}
            <section className="mw-neon-card rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Shield className="w-4 h-4 text-cyan-300" />
                  <span>Audience Controls (Permanent Until You Change)</span>
                </div>
                {savingPrivacy && <span className="text-xs text-cyan-300">Syncing...</span>}
              </div>

              <div className="divide-y divide-white/10">
                {PRIVACY_LABELS.map((item) => {
                  const rule = privacy[item.key];
                  return (
                    <div key={item.key} className="p-4 sm:p-5 space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="text-sm font-semibold text-white">{item.title}</div>
                          <p className="text-xs text-slate-400 mt-0.5">{item.desc}</p>
                        </div>
                        {rule.scope === 'selected' && (
                          <button
                            type="button"
                            onClick={() => setPickingField(item.key)}
                            className="text-xs font-semibold text-cyan-300 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>Edit ({rule.selectedIds.length})</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {SCOPE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleScopeSelect(item.key, opt.value)}
                            className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                              rule.scope === opt.value
                                ? 'mw-neon-btn border-transparent text-white'
                                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Blocked Contacts */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Ban className="w-4 h-4 text-rose-400" />
                <span>Blocked Contacts ({user.blockedUserIds.length})</span>
              </div>
              {user.blockedUserIds.length === 0 ? (
                <p className="text-xs text-slate-400">No blocked contacts.</p>
              ) : (
                <div className="space-y-2">
                  {user.blockedUserIds.map((blockedId) => {
                    const match = contacts.find((c) => c.contactUserId === blockedId);
                    return (
                      <div
                        key={blockedId}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-black/30 border border-white/10 text-xs"
                      >
                        <span className="font-semibold text-slate-200">
                          {match
                            ? `${match.savedName} (${formatBDPhoneDisplay(match.phone)})`
                            : blockedId}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUnblock(blockedId)}
                          className="px-3 py-1 rounded-lg bg-white/10 border border-white/20 text-xs font-semibold text-white cursor-pointer"
                        >
                          Unblock
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* SUBTAB: NOTIFICATIONS, RINGTONE & BACKGROUND PUSH              */}
        {/* ============================================================== */}
        {subTab === 'notifications' && (
          <div className="space-y-5">
            <section className="mw-neon-card rounded-2xl divide-y divide-white/10">
              {[
                { key: 'messageNotifications' as const, label: 'Message Notifications' },
                { key: 'groupNotifications' as const, label: 'Group Notifications' },
                { key: 'callNotifications' as const, label: 'Call Notifications' },
                { key: 'vibration' as const, label: 'Vibration Settings' },
                { key: 'preview' as const, label: 'Show Notification Preview' },
              ].map((item) => (
                <div
                  key={item.key}
                  className="p-4 sm:px-5 flex items-center justify-between text-sm font-medium text-white"
                >
                  <span>{item.label}</span>
                  <CosmicToggle
                    checked={Boolean(notifPrefs[item.key])}
                    skin={appSkin}
                    ariaLabel={item.label}
                    onChange={(nextVal) =>
                      handleSaveNotifications({ ...notifPrefs, [item.key]: nextVal })
                    }
                  />
                </div>
              ))}

              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Call Ringtone &amp; Message Alert Tone
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Pick a built-in preset or upload your own custom audio ringtone for calls.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        soundController.previewRingtone(
                          notifPrefs.ringtone,
                          notifPrefs.vibration,
                          notifPrefs.customRingtoneUrl,
                        )
                      }
                      className="px-3 py-1.5 rounded-lg mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => soundController.stopRingtone()}
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Stop
                    </button>
                  </div>
                </div>

                {/* Built-in Ringtone Presets */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {RINGTONES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        const next: NotificationSettings = {
                          ...notifPrefs,
                          ringtone: r.id,
                          customRingtoneUrl: null,
                          customRingtoneName: null,
                        };
                        handleSaveNotifications(next);
                        soundController.previewRingtone(r.id, notifPrefs.vibration, null);
                      }}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer flex items-center justify-between ${
                        !notifPrefs.customRingtoneUrl && notifPrefs.ringtone === r.id
                          ? 'border-cyan-400 bg-violet-500/25 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300'
                      }`}
                    >
                      <span>{r.label}</span>
                      {!notifPrefs.customRingtoneUrl && notifPrefs.ringtone === r.id && (
                        <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                      )}
                    </button>
                  ))}
                </div>

                {/* Custom Audio File Ringtone Upload */}
                <div className="p-3.5 rounded-xl bg-black/35 border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Music className="w-4 h-4 text-cyan-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white">
                          Custom Call Ringtone (Your Audio File)
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          {notifPrefs.customRingtoneUrl
                            ? `Active: ${notifPrefs.customRingtoneName || 'Custom Audio Ringtone'}`
                            : 'Choose any MP3, M4A, WAV, or OGG from your phone'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={ringtoneInputRef}
                        type="file"
                        accept="audio/*,.mp3,.m4a,.wav,.ogg"
                        onChange={handleCustomRingtoneUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingRingtone}
                        onClick={() => ringtoneInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg border border-cyan-400/60 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingRingtone
                            ? 'Uploading...'
                            : notifPrefs.customRingtoneUrl
                              ? 'Change Audio'
                              : 'Upload Audio'}
                        </span>
                      </button>
                      {notifPrefs.customRingtoneUrl !== DEFAULT_CALL_RINGTONE_URL && (
                        <button
                          type="button"
                          onClick={() => {
                            const next: NotificationSettings = {
                              ...notifPrefs,
                              ringtone: 'classic',
                              customRingtoneUrl: DEFAULT_CALL_RINGTONE_URL,
                              customRingtoneName: 'Default Call Ringtone',
                            };
                            handleSaveNotifications(next);
                            soundController.previewRingtone(
                              'classic',
                              notifPrefs.vibration,
                              DEFAULT_CALL_RINGTONE_URL,
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-violet-500/25 border border-violet-400/40 text-white text-xs font-semibold cursor-pointer"
                        >
                          Default Tone
                        </button>
                      )}
                      {notifPrefs.customRingtoneUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            soundController.stopRingtone();
                            handleSaveNotifications({
                              ...notifPrefs,
                              customRingtoneUrl: null,
                              customRingtoneName: null,
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-500/50 text-rose-300 text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Background & Closed-App Push Alerts */}
            <section className="mw-neon-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-white">
                  Outside-App &amp; Closed-App Push Alerts
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  {pushSetupStatus === 'iframe'
                    ? 'Preview iframe blocks notifications. Open Shared URL in Chrome/Safari or install app for closed-app alerts.'
                    : 'Receive messages and incoming calls on your phone even when Mishkat Wire is closed.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pushSetupStatus === 'iframe' && getStandaloneShareUrl() && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(getStandaloneShareUrl());
                      notifySuccess('Shared App URL copied! Open it in Chrome/Safari on your phone.');
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Copy Browser URL
                  </button>
                )}
                <button
                  type="button"
                  disabled={pushSetupStatus === 'working'}
                  onClick={async () => {
                    setPushSetupStatus('working');
                    if (isEmbeddedPreviewIframe()) {
                      setPushSetupStatus('iframe');
                      notifyError(
                        null,
                        'AI Studio preview iframe blocks notifications. Open the Shared URL in Chrome/Safari.',
                      );
                      return;
                    }
                    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
                      await Notification.requestPermission().catch(() => {});
                    }
                    const status = await ensureWebPushSubscribed(token);
                    if (status === 'subscribed') {
                      setPushSetupStatus('done');
                      notifySuccess('Background push notifications active on this device.');
                    } else if (status === 'iframe-blocked') {
                      setPushSetupStatus('iframe');
                      notifyError(
                        null,
                        'Open the Shared URL directly in Chrome / Safari to activate closed-app alerts.',
                      );
                    } else if (status === 'denied' || status === 'default') {
                      setPushSetupStatus('denied');
                      notifyError(null, 'Allow Notifications in your browser/phone settings first.');
                    } else {
                      setPushSetupStatus('idle');
                      notifyError(
                        null,
                        'Open this app directly in Chrome / install to Home Screen to enable background push.',
                      );
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl mw-neon-btn text-white text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-60"
                >
                  {pushSetupStatus === 'working'
                    ? 'Activating...'
                    : pushSetupStatus === 'done'
                      ? 'Background Push Active'
                      : 'Enable Background Push'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await ensureWebPushSubscribed(token);
                      const res = await apiRequest<{ ok: boolean; sent: number; fcmSent?: number; fcmConfigured?: boolean }>('/api/push/test', {
                        method: 'POST',
                        token,
                      });
                      if (res.ok) {
                        notifySuccess('Test push notification sent to your registered device(s).');
                      } else {
                        notifyError(
                          null,
                          res.fcmConfigured === false
                            ? 'Web Push needs browser permission; closed APK push requires Firebase FCM setup.'
                            : 'Enable Background Push first (or open outside preview iframe).',
                        );
                      }
                    } catch (err) {
                      notifyError(err, 'Could not send test notification.');
                    }
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-white/20 hover:bg-white/10 text-xs font-semibold text-white cursor-pointer shrink-0"
                >
                  Test Notification
                </button>
              </div>
            </section>

            {/* Android Compatibility: Battery, Lock-Screen & Background Call Guide */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-white">
                    Android Closed-App &amp; Call Delivery Guide
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Allow these phone settings so messages and incoming calls arrive on time on Xiaomi, Redmi, Realme, Oppo, Vivo, Samsung &amp; Infinix.
                  </p>
                </div>
                {typeof window !== 'undefined' && window.MiskatNative?.openBatterySettings && (
                  <button
                    type="button"
                    onClick={() => window.MiskatNative?.openBatterySettings?.()}
                    className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Open Battery Settings
                  </button>
                )}
              </div>
              <div className="grid sm:grid-cols-2 gap-2 text-xs text-slate-200">
                <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                  <span className="font-semibold text-white">1. Notifications &amp; Lock Screen:</span>{' '}
                  Allow sound, pop-up banners, and lock-screen previews for MISKAT WIRE.
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                  <span className="font-semibold text-white">2. Battery Optimization:</span>{' '}
                  Set Battery usage to <strong>Unrestricted / Don&apos;t optimize</strong>.
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                  <span className="font-semibold text-white">3. Background &amp; Autostart:</span>{' '}
                  Turn ON <strong>Autostart</strong> and <strong>Allow background activity</strong>.
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                  <span className="font-semibold text-white">4. Calls &amp; PiP Video:</span>{' '}
                  Allow <strong>Full-screen alerts</strong> and <strong>Picture-in-picture</strong> so calls stay alive when switching apps.
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-cyan-300" />
                <h2 className="text-sm font-bold text-white">Device Permissions</h2>
              </div>
              <PermissionsOnboarding
                userName={user.name}
                token={token}
                onComplete={() => {}}
                embedded
              />
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* SUBTAB: STORAGE, DATA & DAILY AUTO-BACKUP                      */}
        {/* ============================================================== */}
        {subTab === 'storage' && (
          <div className="space-y-5">
            {/* Network & Data Usage */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-white">Network &amp; Data Usage</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                  <div className="text-slate-400">Messages Sent</div>
                  <div className="text-base font-bold font-mono-tabular text-white mt-0.5">
                    {user.networkStats.messagesSent}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                  <div className="text-slate-400">Messages Received</div>
                  <div className="text-base font-bold font-mono-tabular text-white mt-0.5">
                    {user.networkStats.messagesReceived}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                  <div className="text-slate-400">Media Data</div>
                  <div className="text-base font-bold font-mono-tabular text-white mt-0.5">
                    {formatFileSize(
                      user.networkStats.mediaBytesSent + user.networkStats.mediaBytesReceived,
                    )}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                  <div className="text-slate-400">Call Time</div>
                  <div className="text-base font-bold font-mono-tabular text-white mt-0.5">
                    {formatDuration(user.networkStats.callSeconds)}
                  </div>
                </div>
              </div>

              <div className="pt-2 space-y-3 border-t border-white/10">
                <div className="flex items-center justify-between gap-3 text-xs font-medium text-white">
                  <span>
                    Ultra-Low Data Mode (Lightweight Messages, Voice, Photos &amp; Calls)
                  </span>
                  <CosmicToggle
                    checked={mediaPrefs.lowDataCalls}
                    skin={appSkin}
                    ariaLabel="Ultra Low Data Mode"
                    onChange={(nextVal) =>
                      handleSaveMediaPrefs({ ...mediaPrefs, lowDataCalls: nextVal })
                    }
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-2">
                    <div className="font-semibold text-cyan-200">Auto-Download on Wi-Fi</div>
                    {(['photos', 'audio', 'videos', 'documents'] as const).map((k) => (
                      <div key={k} className="flex items-center justify-between capitalize">
                        <span className="text-slate-200">{k}</span>
                        <CosmicToggle
                          checked={mediaPrefs.autoDownloadWifi[k]}
                          skin={appSkin}
                          ariaLabel={`Auto download ${k} on Wi-Fi`}
                          onChange={(nextVal) =>
                            handleSaveMediaPrefs({
                              ...mediaPrefs,
                              autoDownloadWifi: {
                                ...mediaPrefs.autoDownloadWifi,
                                [k]: nextVal,
                              },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <div className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-2">
                    <div className="font-semibold text-cyan-200">Auto-Download on Mobile Data</div>
                    {(['photos', 'audio', 'videos', 'documents'] as const).map((k) => (
                      <div key={k} className="flex items-center justify-between capitalize">
                        <span className="text-slate-200">{k}</span>
                        <CosmicToggle
                          checked={mediaPrefs.autoDownloadCellular[k]}
                          skin={appSkin}
                          ariaLabel={`Auto download ${k} on mobile data`}
                          onChange={(nextVal) =>
                            handleSaveMediaPrefs({
                              ...mediaPrefs,
                              autoDownloadCellular: {
                                ...mediaPrefs.autoDownloadCellular,
                                [k]: nextVal,
                              },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Manage Storage & Delete Media */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <HardDrive className="w-4 h-4 text-cyan-300" />
                  <span>Manage Storage</span>
                </div>
                {storage && (
                  <span className="text-xs font-mono-tabular font-semibold text-cyan-300">
                    {formatFileSize(storage.totalBytes)} used
                  </span>
                )}
              </div>

              {storage && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-black/35 border border-white/10">
                      Photos: <strong>{formatFileSize(storage.imagesBytes)}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-black/35 border border-white/10">
                      Videos: <strong>{formatFileSize(storage.videosBytes)}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-black/35 border border-white/10">
                      Audio: <strong>{formatFileSize(storage.audioBytes)}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-black/35 border border-white/10">
                      Docs: <strong>{formatFileSize(storage.docsBytes)}</strong>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {storage.uploads.length === 0 ? (
                      <p className="text-xs text-slate-400">No uploaded media files yet.</p>
                    ) : (
                      storage.uploads.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black/30 border border-white/10 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-white truncate">{u.originalName}</div>
                            <div className="text-xs text-slate-400">
                              {u.kind} • {formatFileSize(u.size)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteUpload(u.id)}
                            className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                            title="Delete Media"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </section>

            {/* Permanent Daily Auto-Backup & Cross-Device Recovery */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-white">Daily Auto-Backup &amp; Recovery</h2>
                  <p className="text-xs text-slate-300 mt-0.5">
                    প্রতিদিন অটো-ব্যাকআপ জমা হবে — অ্যাপ আপডেট, আনইনস্টল বা অন্য ফোনে একই নম্বরে লগইন করলেও সব চ্যাট ও প্রোফাইল ছবি ফিরে পাবেন।
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold shrink-0">
                  Daily Active
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                  <div className="text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Cloud Daily Vault</span>
                  </div>
                  <div className="font-bold text-white mt-0.5">
                    {dailyBackupStatus.checkpoints.length > 0
                      ? `${dailyBackupStatus.checkpoints.length} daily backup(s)`
                      : 'Ready'}
                  </div>
                  {dailyBackupStatus.updatedAt && (
                    <div className="text-xs text-slate-400 mt-0.5">
                      Last: {new Date(dailyBackupStatus.updatedAt).toLocaleString()}
                    </div>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                  <div className="text-slate-400">Protected Snapshot</div>
                  <div className="font-bold text-white mt-0.5">
                    {protectedBackupInfo
                      ? `${protectedBackupInfo.messages.length} messages • ${protectedBackupInfo.contacts.length} contacts`
                      : 'Not saved yet'}
                  </div>
                  {protectedBackupInfo && (
                    <div className="text-xs text-slate-400 mt-0.5">
                      Saved {new Date(protectedBackupInfo.exportedAt).toLocaleString()}
                    </div>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                  <div className="text-slate-400">Live Device Mirror</div>
                  <div className="font-bold text-white mt-0.5">
                    {liveMirrorInfo
                      ? `${liveMirrorInfo.messages.length} messages • ${liveMirrorInfo.groups.length} groups`
                      : 'Syncing automatically'}
                  </div>
                  {liveMirrorInfo && (
                    <div className="text-xs text-slate-400 mt-0.5">
                      Updated {new Date(liveMirrorInfo.exportedAt).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>

              {dailyBackupStatus.checkpoints.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {dailyBackupStatus.checkpoints.slice(0, 7).map((cp) => (
                    <div
                      key={cp.dateKey}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white">
                          {cp.dateKey} · {cp.messageCount} messages · {cp.contactCount} contacts
                        </div>
                        <div className="text-xs text-slate-400">
                          Saved {new Date(cp.savedAt).toLocaleTimeString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={restoringLocal}
                        onClick={() => handleRestoreDailyCheckpoint(cp.dateKey)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-semibold hover:bg-cyan-500/30 cursor-pointer shrink-0"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={backingUpLocal}
                  onClick={handleSaveProtectedBackupNow}
                  className="px-4 py-2.5 rounded-xl mw-neon-btn disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {backingUpLocal ? 'Backing up...' : 'Back Up Now (এখনই ব্যাকআপ রাখুন)'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={restoringLocal}
                  onClick={handleRestoreProtectedBackup}
                  className="px-4 py-2.5 rounded-xl border border-cyan-400/50 text-cyan-200 hover:bg-white/10 disabled:opacity-60 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {restoringLocal ? 'Restoring...' : 'Restore Deleted / Saved Chats'}
                  </span>
                </button>
              </div>
            </section>

            {/* Encrypted Chat Backup, Google Drive Share & Restore */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-5">
              <h2 className="text-sm font-bold text-white">
                Encrypted Chat Backup &amp; Google Drive Export
              </h2>

              <div className="space-y-2">
                <input
                  type="password"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  placeholder="Enter encryption passphrase (min 4 chars)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportEncryptedBackup(false)}
                    className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Encrypted Backup</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportEncryptedBackup(true)}
                    className="px-4 py-2 rounded-xl border border-white/20 text-xs font-semibold text-white hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Save / Share to Google Drive</span>
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 space-y-2">
                <div className="text-xs font-semibold text-white">
                  Restore Encrypted Backup (.mwbak.json)
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={restorePassphrase}
                    onChange={(e) => setRestorePassphrase(e.target.value)}
                    placeholder="Backup passphrase"
                    className="flex-1 min-w-[160px] px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".json"
                    onChange={handleRestoreBackup}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => restoreInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-white/15 border border-white/20 text-white text-xs font-semibold cursor-pointer hover:bg-white/20"
                  >
                    Choose File &amp; Restore
                  </button>
                </div>
              </div>

              {/* Transfer Chats */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-white">
                      Transfer Chats Between Devices
                    </div>
                    <p className="text-xs text-slate-400">
                      Generate a 6-digit code on old device and claim on new device.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateTransferCode}
                    className="px-3.5 py-2 rounded-xl border border-cyan-400/50 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Export Code</span>
                  </button>
                </div>
                {transferCodeOut && (
                  <div className="p-3 rounded-xl bg-violet-500/20 border border-cyan-400/40 text-xs font-mono-tabular font-bold text-cyan-200">
                    Transfer Code: {transferCodeOut.code}
                  </div>
                )}
                <form onSubmit={handleClaimTransferCode} className="flex gap-2">
                  <input
                    type="text"
                    value={transferCodeIn}
                    onChange={(e) => setTransferCodeIn(e.target.value)}
                    placeholder="Enter 6-digit code to receive chats"
                    className="flex-1 px-3 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold cursor-pointer"
                  >
                    Import
                  </button>
                </form>
              </div>
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* SUBTAB: EXCLUSIVE ADMIN OTP CONTROL (+8801618071324 ONLY)       */}
        {/* ============================================================== */}
        {subTab === 'admin-recovery' && isAdminController && (
          <div className="space-y-4">
            <section className="mw-neon-card rounded-2xl p-5 space-y-3 border border-amber-400/40">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-amber-200">
                      অ্যাডমিন কন্ট্রোল প্যানেল (01618071324)
                    </h2>
                    <p className="text-xs text-slate-300">
                      কেউ পার্সোনাল কী/পিন ভুলে গেলে তার ৬-সংখ্যার রিকভারি OTP শুধু আপনার এই নম্বরেই আসবে।
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAdminKeyResets()}
                  disabled={loadingAdmin}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAdmin ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </section>

            {/* Active & Recent Login OTP Requests (All Non-Admin Users) */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-3 border border-cyan-400/35">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                  <span>লগইন OTP রিকোয়েস্ট ({adminLoginOtps.length})</span>
                </h3>
              </div>

              {adminLoginOtps.length === 0 ? (
                <div className="p-4 rounded-xl bg-black/30 border border-white/10 text-xs text-slate-400 text-center">
                  এখনো কোনো লগইন OTP রিকোয়েস্ট আসেনি। অন্য কেউ নিজের নম্বর দিয়ে "Request OTP" চাপলে এখানে তার ৬ সংখ্যার OTP দেখতে পাবেন।
                </div>
              ) : (
                <div className="space-y-2.5">
                  {adminLoginOtps.map((reqItem) => {
                    const expired = reqItem.expiresAt <= Date.now();
                    const statusBadge = reqItem.used
                      ? { label: 'Used', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' }
                      : expired
                        ? { label: 'Expired', cls: 'bg-rose-500/20 text-rose-300 border-rose-400/40' }
                        : { label: 'Active OTP', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50' };

                    return (
                      <div
                        key={reqItem.phone}
                        className="p-3.5 rounded-2xl bg-black/40 border border-cyan-400/30 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {reqItem.userName}{' '}
                              {reqItem.isNewUser && (
                                <span className="ml-1 text-[11px] font-semibold text-emerald-300">
                                  (New)
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono-tabular text-cyan-200">
                              {formatBDPhoneDisplay(reqItem.phone)}
                            </div>
                            <div className="text-[12px] text-slate-400 mt-0.5">
                              Requested: {new Date(reqItem.createdAt).toLocaleString()}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[12px] font-semibold shrink-0 ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#070B1E] border border-emerald-400/35">
                          <div>
                            <div className="text-[12px] uppercase tracking-wider text-slate-400">
                              6-Digit Login OTP
                            </div>
                            <div className="text-xl font-extrabold font-mono-tabular tracking-[0.25em] text-emerald-300">
                              {reqItem.otpCode}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(reqItem.otpCode).then(() => {
                                  notifySuccess(`Login OTP ${reqItem.otpCode} কপি করা হয়েছে (${reqItem.phone})।`);
                                });
                              }}
                              className="px-3 py-1.5 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy OTP</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdminDismissLoginOtp(reqItem.phone)}
                              title="Clear request"
                              className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Active & Recent Key Reset OTP Requests */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-cyan-300" />
                  <span>ফর্গেট কী রিকোয়েস্ট ও OTP ({adminRequests.length})</span>
                </h3>
              </div>

              {adminRequests.length === 0 ? (
                <div className="p-4 rounded-xl bg-black/30 border border-white/10 text-xs text-slate-400 text-center">
                  এখনো কোনো ফর্গেট কী OTP রিকোয়েস্ট আসেনি। কেউ লগইন স্ক্রিনে "Forgot Key / PIN?" চাপলে এখানে কোড দেখতে পাবেন।
                </div>
              ) : (
                <div className="space-y-2.5">
                  {adminRequests.map((reqItem) => {
                    const expired = reqItem.expiresAt <= Date.now();
                    const statusBadge = reqItem.used
                      ? { label: 'Used', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' }
                      : expired
                        ? { label: 'Expired', cls: 'bg-rose-500/20 text-rose-300 border-rose-400/40' }
                        : { label: 'Active OTP', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/50' };

                    return (
                      <div
                        key={reqItem.userId}
                        className="p-3.5 rounded-2xl bg-black/40 border border-violet-400/30 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {reqItem.userName || 'Unknown User'}
                            </div>
                            <div className="text-xs font-mono-tabular text-cyan-200">
                              {formatBDPhoneDisplay(reqItem.phone)}
                            </div>
                            <div className="text-[12px] text-slate-400 mt-0.5">
                              Requested: {new Date(reqItem.createdAt).toLocaleString()}
                              {!reqItem.used && !expired && (
                                <> · Expires: {new Date(reqItem.expiresAt).toLocaleTimeString()}</>
                              )}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[12px] font-semibold shrink-0 ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#070B1E] border border-cyan-400/30">
                          <div>
                            <div className="text-[12px] uppercase tracking-wider text-slate-400">
                              6-Digit Recovery OTP
                            </div>
                            <div className="text-xl font-extrabold font-mono-tabular tracking-[0.25em] text-amber-300">
                              {reqItem.otpCode}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(reqItem.otpCode).then(() => {
                                  notifySuccess(`OTP ${reqItem.otpCode} কপি করা হয়েছে (${reqItem.phone})।`);
                                });
                              }}
                              className="px-3 py-1.5 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy OTP</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAdminDismissRequest(reqItem.userId)}
                              title="Clear request"
                              className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Manual OTP Issue for Any Registered Number */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">
                সরাসরি নতুন OTP তৈরি করুন
              </h3>
              <p className="text-xs text-slate-300">
                কোনো ইউজারের ফোন নম্বর দিয়ে আপনি নিজে থেকেই ৬-সংখ্যার রিকভারি OTP জেনারেট করতে পারেন।
              </p>
              <form onSubmit={handleAdminIssueOtp} className="flex flex-wrap gap-2">
                <input
                  type="tel"
                  value={adminIssuePhone}
                  onChange={(e) => setAdminIssuePhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl mw-neon-btn text-white text-xs font-bold cursor-pointer"
                >
                  Generate OTP
                </button>
              </form>
            </section>

            {/* Locked Phone Accounts (Rate Limit Unlock) */}
            <section className="mw-neon-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-300" />
                <span>লক হওয়া নম্বরসমূহ ({adminLockedPhones.length})</span>
              </h3>
              {adminLockedPhones.length === 0 ? (
                <p className="text-xs text-slate-400">
                  বর্তমানে কোনো নম্বর ভুল কী দিয়ে লক অবস্থায় নেই।
                </p>
              ) : (
                <div className="space-y-2">
                  {adminLockedPhones.map((lp) => (
                    <div
                      key={lp.phone}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-black/35 border border-rose-400/30"
                    >
                      <div>
                        <div className="text-xs font-bold font-mono-tabular text-white">
                          {formatBDPhoneDisplay(lp.phone)}
                        </div>
                        <div className="text-[12px] text-rose-300">
                          Locked until {new Date(lp.lockedUntil).toLocaleTimeString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleAdminUnlockPhone(lp.phone)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Unlock</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* MODALS & OVERLAYS                                              */}
      {/* ============================================================== */}

      {/* Selected People Picker Modal */}
      {pickingField && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md mw-neon-card rounded-3xl overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Select Allowed Contacts</h3>
              <button
                type="button"
                onClick={() => setPickingField(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-1.5 flex-1">
              {contacts.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  Add contacts first to select specific people.
                </p>
              ) : (
                contacts.map((c) => {
                  const checked = privacy[pickingField].selectedIds.includes(c.contactUserId);
                  return (
                    <label
                      key={c.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-white/5 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={c.savedName} avatarUrl={c.user?.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {c.savedName}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-400">
                            {formatBDPhoneDisplay(c.phone)}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectedPerson(pickingField, c.contactUserId)}
                        className="w-4 h-4 accent-violet-500"
                      />
                    </label>
                  );
                })
              )}
            </div>
            <div className="p-4 border-t border-white/10 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = pickingField;
                  setPickingField(null);
                  if (target) persistPrivacy(privacy);
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold cursor-pointer"
              >
                Save Selection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Switch Account (Multi-SIM) Modal */}
      {showSwitchModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSwitchModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md mw-neon-card rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Switch Account</h3>
                <p className="text-xs text-slate-300">
                  অন্য সিম (+880) দিয়ে ব্যবহার করতে একাউন্ট সুইচ বা যুক্ত করুন
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSwitchModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2 max-h-[60vh] overflow-y-auto">
              {accounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  disabled={acc.isCurrent || switchingAccountId === acc.id}
                  onClick={() => handleSwitchAccount(acc.id)}
                  className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl border text-left transition-colors ${
                    acc.isCurrent
                      ? 'border-cyan-400/60 bg-violet-500/20 cursor-default'
                      : 'border-white/10 bg-white/5 hover:bg-white/10 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={acc.name}
                      avatarUrl={acc.avatarUrl}
                      size="md"
                      ring={acc.isCurrent ? 'neon' : 'muted'}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{acc.name}</div>
                      <div className="text-xs font-mono-tabular text-slate-300 truncate">
                        {formatBDPhoneDisplay(acc.phone)} · @{acc.username}
                      </div>
                    </div>
                  </div>
                  {acc.isCurrent ? (
                    <span className="w-6 h-6 rounded-full mw-neon-btn text-white flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-cyan-300 shrink-0">
                      {switchingAccountId === acc.id ? 'Switching...' : 'Switch'}
                    </span>
                  )}
                </button>
              ))}

              {accounts.length < 2 ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowSwitchModal(false);
                    onAddAccount();
                  }}
                  className="w-full mt-2 py-3 px-4 rounded-2xl border border-dashed border-cyan-400/60 text-cyan-200 hover:bg-white/5 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add second account (+880)</span>
                </button>
              ) : (
                <p className="pt-2 text-center text-xs text-slate-400">
                  সর্বোচ্চ ২টি অ্যাকাউন্ট যুক্ত করা হয়েছে
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Help & Support Modal */}
      {showHelpModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md mw-neon-card rounded-3xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Headphones className="w-5 h-5 text-cyan-300" />
                <h3 className="text-base font-bold text-white">Help &amp; Quick Diagnostics</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-slate-200">
              <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                <div className="font-bold text-cyan-300">Outside-App Alerts &amp; Calls</div>
                <p className="text-slate-300 mt-1">
                  Open Mishkat Wire Chat directly in Chrome/Safari or install to your Home Screen
                  so Background Push &amp; instant call alerts ring even when the app is closed.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-black/35 border border-white/10">
                <div className="font-bold text-cyan-300">Daily Auto-Backup &amp; Profile Safety</div>
                <p className="text-slate-300 mt-1">
                  Your profile picture, privacy choices, and daily chat vault stay linked to your
                  Bangladeshi (+880) number across app updates or phone changes.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowHelpModal(false);
                  setSubTab('notifications');
                }}
                className="py-2.5 px-3 rounded-xl mw-neon-btn text-white text-xs font-bold cursor-pointer"
              >
                Push Diagnostics
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHelpModal(false);
                  setSubTab('storage');
                }}
                className="py-2.5 px-3 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-bold cursor-pointer"
              >
                Daily Backup Vault
              </button>
            </div>
          </div>
        </div>
      )}

      {/* About MISKAT WIRE CHAT Modal (Dual Luxury App Icons) */}
      {showAboutModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShowAboutModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md mw-neon-card rounded-3xl p-5 space-y-4 text-center shadow-2xl"
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowAboutModal(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-center gap-4">
              <div className="space-y-1">
                <img
                  src={APP_ICON_ASSETS['purple-blue']}
                  alt="Purple + Blue Premium"
                  className="w-20 h-20 rounded-2xl object-cover border border-cyan-400/50 shadow-lg mx-auto"
                />
                <div className="text-[12px] font-semibold text-cyan-300">Purple + Blue</div>
              </div>
              <div className="space-y-1">
                <img
                  src={APP_ICON_ASSETS['black-gold']}
                  alt="Black + Gold Luxury"
                  className="w-20 h-20 rounded-2xl object-cover border border-amber-400/50 shadow-lg mx-auto"
                />
                <div className="text-[12px] font-semibold text-amber-300">Black + Gold</div>
              </div>
            </div>
            <div>
              <h3 className="font-display text-lg font-extrabold mw-text-brand">
                MISKAT WIRE CHAT
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Version 1.0.0 • Connect • Chat • Stay Together
              </p>
            </div>
            <div className="p-3 rounded-xl bg-black/35 border border-white/10 text-left space-y-1">
              <div className="text-xs font-semibold text-cyan-300">Your Safety Fingerprint</div>
              <div className="text-[12px] font-mono-tabular text-slate-300 break-all">
                {user.securityKeyFingerprint}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Profile Picture Viewer */}
      {showProfilePhotoViewer && (
        <div className="fixed inset-0 z-[65] bg-black text-white flex flex-col">
          <div className="h-14 px-2 sm:px-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setShowProfilePhotoViewer(false)}
                className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Back"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-lg font-medium truncate">Profile picture</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowPhotoSourceSheet(true)}
                aria-label="Edit profile picture"
                title="Edit profile picture"
                className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-5 h-5" />
              </button>
              {user.avatarUrl && (
                <button
                  type="button"
                  onClick={handleShareProfilePhoto}
                  aria-label="Share profile picture"
                  title="Share profile picture"
                  className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-hidden">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="w-full max-w-[520px] aspect-square object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-5 px-6 text-center">
                <div className="w-44 h-44 rounded-full bg-gradient-to-br from-[#191E46] to-[#0A0D22] border-2 border-violet-500/60 flex items-center justify-center text-6xl font-semibold text-white">
                  {(user.name || '?').slice(0, 1).toUpperCase()}
                </div>
                <button
                  type="button"
                  onClick={() => setShowPhotoSourceSheet(true)}
                  className="px-6 py-2.5 rounded-full mw-neon-btn text-white text-sm font-bold cursor-pointer"
                >
                  Add profile picture
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Profile Photo Source Bottom Sheet */}
      {showPhotoSourceSheet && (
        <div
          className="fixed inset-0 z-[68] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowPhotoSourceSheet(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md mw-neon-card text-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="w-10 h-1 bg-slate-600 rounded-full mx-auto mt-3 sm:hidden" />
            <div className="px-6 pt-4 pb-2 flex items-center justify-between">
              <h3 className="text-base font-semibold">Profile photo</h3>
              <button
                type="button"
                onClick={() => setShowPhotoSourceSheet(false)}
                className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 grid grid-cols-3 gap-3 text-center">
              <button
                type="button"
                onClick={() => cameraPhotoInputRef.current?.click()}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full border border-cyan-400/40 bg-white/5 flex items-center justify-center text-cyan-300">
                  <Camera className="w-5 h-5" />
                </div>
                <span className="text-xs font-medium">Camera</span>
              </button>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full border border-violet-400/40 bg-white/5 flex items-center justify-center text-violet-300">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <span className="text-xs font-medium">Gallery</span>
              </button>
              {user.avatarUrl ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowPhotoSourceSheet(false);
                    setCropPhotoSrc(user.avatarUrl);
                  }}
                  className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full border border-fuchsia-400/40 bg-white/5 flex items-center justify-center text-fuchsia-300">
                    <Pencil className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-medium">Adjust Crop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPhotoSourceSheet(false)}
                  className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/5 cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full border border-white/20 bg-white/5 flex items-center justify-center text-slate-400">
                    <X className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-medium">Cancel</span>
                </button>
              )}
            </div>
            {user.avatarUrl && (
              <div className="px-4 pb-5">
                <button
                  type="button"
                  onClick={handleRemoveProfilePhoto}
                  className="w-full py-2.5 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/15 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Remove profile photo</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Field Editor Modal (Name / About / Username / Links) */}
      {editingProfileField && (
        <div
          className="fixed inset-0 z-[66] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingProfileField(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md mw-neon-card text-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {editingProfileField === 'name'
                  ? 'Enter your name'
                  : editingProfileField === 'about'
                    ? 'About'
                    : editingProfileField === 'username'
                      ? 'Create username'
                      : 'Add links'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProfileField(null)}
                className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editingProfileField === 'name' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!name.trim()) return;
                  saveProfileFieldPatch({ name: name.trim() }, 'Name updated.');
                }}
                className="p-6 space-y-4"
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full px-3 py-2.5 bg-transparent border-b-2 border-cyan-400 text-base text-white outline-none"
                />
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProfileField(null)}
                    className="px-4 py-2 text-sm font-semibold text-slate-400 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingProfile || !name.trim()}
                    className="px-5 py-2 rounded-full mw-neon-btn text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {savingProfile ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            )}

            {editingProfileField === 'about' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveProfileFieldPatch({ about: about.trim() }, 'About updated.');
                }}
                className="p-6 space-y-4"
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={140}
                  value={about}
                  onChange={(e) => setAbout(e.target.value)}
                  placeholder="Write your bio / about..."
                  className="w-full px-3 py-2.5 bg-transparent border-b-2 border-cyan-400 text-base text-white outline-none"
                />
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-400">Select About</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Available',
                      'Busy',
                      'At work',
                      'At school',
                      'In a meeting',
                      'Battery about to die',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAbout(preset)}
                        className="px-3 py-1.5 rounded-full bg-white/10 text-xs font-medium hover:bg-violet-500/30 cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProfileField(null)}
                    className="px-4 py-2 text-sm font-semibold text-slate-400 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-5 py-2 rounded-full mw-neon-btn text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {savingProfile ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            )}

            {editingProfileField === 'username' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!username.trim()) return;
                  saveProfileFieldPatch({ username: username.trim() }, 'Username saved.');
                }}
                className="p-6 space-y-4"
              >
                <div className="flex items-center border-b-2 border-cyan-400 px-2">
                  <span className="text-lg text-cyan-300 font-semibold mr-1">@</span>
                  <input
                    type="text"
                    autoFocus
                    maxLength={24}
                    value={username.replace(/^@/, '')}
                    onChange={(e) => setUsername(e.target.value.replace(/^@/, ''))}
                    placeholder="username"
                    className="w-full py-2.5 bg-transparent text-base text-white outline-none"
                  />
                </div>
                <p className="text-xs text-slate-400">
                  3–24 characters using letters, numbers, or underscore (_).
                </p>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProfileField(null)}
                    className="px-4 py-2 text-sm font-semibold text-slate-400 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingProfile || username.trim().length < 3}
                    className="px-5 py-2 rounded-full mw-neon-btn text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {savingProfile ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            )}

            {editingProfileField === 'links' && (
              <div className="p-6 space-y-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    autoFocus
                    maxLength={160}
                    value={newLinkDraft}
                    onChange={(e) => setNewLinkDraft(e.target.value)}
                    placeholder="https://instagram.com/yourhandle"
                    className="flex-1 px-3 py-2 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newLinkDraft.trim();
                      if (!clean || linksList.length >= 5) return;
                      setLinksList((prev) => [...prev, clean]);
                      setNewLinkDraft('');
                    }}
                    className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                {linksList.length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {linksList.map((lnk, idx) => (
                      <div
                        key={`${lnk}-${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/35 border border-white/10 text-xs"
                      >
                        <span className="truncate">{lnk}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setLinksList((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-rose-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProfileField(null)}
                    className="px-4 py-2 text-sm font-semibold text-slate-400 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => {
                      const draft = newLinkDraft.trim();
                      const finalLinks =
                        draft && !linksList.includes(draft) && linksList.length < 5
                          ? [...linksList, draft]
                          : linksList;
                      saveProfileFieldPatch({ links: finalLinks }, 'Links saved.');
                    }}
                    className="px-5 py-2 rounded-full mw-neon-btn text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {savingProfile ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Circular Profile Photo Crop & Match Modal */}
      {cropPhotoSrc && (
        <ProfilePhotoCropModal
          imageSrc={cropPhotoSrc}
          onCancel={() => {
            if (cropPhotoSrc.startsWith('blob:')) URL.revokeObjectURL(cropPhotoSrc);
            setCropPhotoSrc(null);
          }}
          onConfirm={handleCroppedAvatarConfirm}
        />
      )}
    </div>
  );
}
