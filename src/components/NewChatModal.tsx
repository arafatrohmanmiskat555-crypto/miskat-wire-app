import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  MoreVertical,
  Phone,
  QrCode,
  Search,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { ContactEntry, PublicUserView, UserProfile } from '../types/chat';
import { apiRequest } from '../utils/api';
import { formatBDPhoneDisplay, getBDOperatorName, normalizeBDPhone } from '../utils/phone';
import { Avatar } from './BrandMark';

interface NewChatModalProps {
  token: string;
  currentUser: UserProfile;
  contacts: ContactEntry[];
  onClose: () => void;
  onStartChat: (peer: PublicUserView) => void;
  onStartCall: (peer: PublicUserView, type: 'audio' | 'video') => void;
  onContactSaved: () => void;
  onOpenQrScanner?: () => void;
  onOpenGroupCreator?: () => void;
  onOpenCommunity?: () => void;
  onOpenEventCreator?: () => void;
  onRefreshContacts?: () => void;
}

function buildSelfPublicView(u: UserProfile): PublicUserView {
  return {
    id: u.id,
    phone: u.phone,
    name: u.name,
    username: u.username,
    about: u.about,
    avatarUrl: u.avatarUrl,
    lastSeen: u.lastSeen,
    isOnline: true,
    canViewLastSeen: true,
    canViewOnline: true,
    canViewPhoto: true,
    canViewAbout: true,
    isContact: true,
    isBlocked: false,
    securityKeyFingerprint: u.securityKeyFingerprint,
  };
}

export function NewChatModal({
  token,
  currentUser,
  contacts,
  onClose,
  onStartChat,
  onStartCall,
  onContactSaved,
  onOpenQrScanner,
  onOpenGroupCreator,
  onOpenCommunity,
  onOpenEventCreator,
  onRefreshContacts,
}: NewChatModalProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showAddContactForm, setShowAddContactForm] = useState(false);

  // Add Contact form state
  const [queryInput, setQueryInput] = useState('');
  const [savedName, setSavedName] = useState('');
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<{
    registered: boolean;
    phone: string;
    isSelf?: boolean;
    user?: PublicUserView;
  } | null>(null);

  // Live remote search for any logged-in/registered user by phone or @username
  const [remoteMatches, setRemoteMatches] = useState<PublicUserView[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);

  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 3) {
      setRemoteMatches([]);
      setSearchingRemote(false);
      return;
    }
    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(() => {
      apiRequest<{ users: PublicUserView[] }>(`/api/users/search?q=${encodeURIComponent(q)}`, {
        token,
      })
        .then((res) => {
          if (!cancelled) setRemoteMatches(res.users || []);
        })
        .catch(() => {
          if (!cancelled) setRemoteMatches([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingRemote(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText, token]);

  const filteredContacts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) => {
      const u = c.user;
      return (
        c.savedName.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (u?.name || '').toLowerCase().includes(q) ||
        (u?.username || '').toLowerCase().includes(q.replace(/^@/, ''))
      );
    });
  }, [contacts, searchText]);

  const existingContactIds = useMemo(
    () => new Set([currentUser.id, ...contacts.map((c) => c.contactUserId)]),
    [contacts, currentUser.id],
  );

  const nonContactRemoteMatches = useMemo(
    () => remoteMatches.filter((u) => !existingContactIds.has(u.id)),
    [remoteMatches, existingContactIds],
  );

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLookupResult(null);

    const trimmed = queryInput.trim();
    if (!trimmed) {
      setError('বাংলাদেশের মোবাইল নম্বর (+880) অথবা @username লিখুন।');
      return;
    }

    const isUsername = trimmed.startsWith('@') || /[a-zA-Z_]/.test(trimmed);
    const lookupParam = isUsername ? trimmed : normalizeBDPhone(trimmed) || '';
    if (!lookupParam) {
      setError('সঠিক বাংলাদেশের মোবাইল নম্বর (+880 1XXX-XXXXXX) অথবা @username দিন।');
      return;
    }

    setLoadingLookup(true);
    try {
      const res = await apiRequest<{
        registered: boolean;
        phone: string;
        isSelf?: boolean;
        user?: PublicUserView;
      }>(`/api/users/lookup?query=${encodeURIComponent(lookupParam)}`, {
        token,
      });
      setLookupResult(res);
      if (res.user?.savedName) {
        setSavedName(res.user.savedName);
      } else if (res.user?.name) {
        setSavedName(res.user.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLoadingLookup(false);
    }
  }

  async function handleSaveContactAndChat() {
    if (!lookupResult?.user) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ contact: { user?: PublicUserView } }>('/api/contacts', {
        method: 'POST',
        token,
        body: {
          phone: lookupResult.phone,
          savedName: savedName.trim() || lookupResult.user.name,
        },
      });
      onContactSaved();
      onStartChat(res.contact.user || lookupResult.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save contact.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickSaveAndOpen(peer: PublicUserView) {
    try {
      await apiRequest('/api/contacts', {
        method: 'POST',
        token,
        body: { phone: peer.phone, savedName: peer.name },
      });
      onContactSaved();
    } catch {
      // Ignore if already saved
    }
    onStartChat(peer);
    onClose();
  }

  const selfView = buildSelfPublicView(currentUser);
  const showSelfRow =
    !searchText.trim() ||
    currentUser.name.toLowerCase().includes(searchText.trim().toLowerCase()) ||
    currentUser.phone.includes(searchText.trim()) ||
    'you'.includes(searchText.trim().toLowerCase()) ||
    'message yourself'.includes(searchText.trim().toLowerCase());

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-[#0B141A] flex flex-col sm:bg-slate-950/60 sm:backdrop-blur-xs sm:items-center sm:justify-center sm:p-4">
      <div className="w-full h-full sm:h-auto sm:max-h-[88vh] sm:max-w-md bg-white dark:bg-[#0B141A] sm:rounded-2xl sm:border sm:border-slate-200 dark:sm:border-slate-800 flex flex-col overflow-hidden shadow-2xl">
        {/* WhatsApp "Select contact" Top Header */}
        <div className="h-15 px-3 bg-white dark:bg-[#0B141A] border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
          {searchOpen ? (
            <div className="flex items-center gap-2 flex-1">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchText('');
                }}
                aria-label="Close search"
                className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-[#202C33] flex items-center justify-center text-slate-700 dark:text-[#E9EDEF] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <input
                type="text"
                autoFocus
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search name, 017..., or @username"
                className="flex-1 bg-transparent text-[0.96875rem] text-slate-900 dark:text-[#E9EDEF] placeholder:text-slate-400 focus:outline-none"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Back"
                  className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-[#202C33] flex items-center justify-center text-slate-700 dark:text-[#E9EDEF] cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-[1.125rem] font-semibold text-slate-900 dark:text-[#E9EDEF] leading-tight">
                    Select contact
                  </h2>
                  <p className="text-[0.8125rem] text-slate-500 dark:text-[#8696A0] tabular-nums">
                    {contacts.length} contact{contacts.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 relative shrink-0 text-slate-700 dark:text-[#E9EDEF]">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Search contacts"
                  className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-[#202C33] flex items-center justify-center cursor-pointer"
                >
                  <Search className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="More options"
                  className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-[#202C33] flex items-center justify-center cursor-pointer"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                    <div className="absolute right-0 top-11 z-20 w-44 bg-white dark:bg-[#233138] rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 py-1.5 text-sm">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setShowAddContactForm(true);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-[#182229] cursor-pointer"
                      >
                        Add new contact
                      </button>
                      {onRefreshContacts && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onRefreshContacts();
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-[#182229] cursor-pointer"
                        >
                          Refresh contacts
                        </button>
                      )}
                      {onOpenQrScanner && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onClose();
                            onOpenQrScanner();
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-[#182229] cursor-pointer"
                        >
                          Scan QR code
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto pb-6">
          {/* Quick Actions Matching Screenshot 1 */}
          {!searchText.trim() && (
            <div className="py-1.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGroupCreator?.();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-[#202C33]/60 text-left cursor-pointer"
              >
                <span className="w-10 h-10 rounded-full bg-[#25D366] text-[#111B21] flex items-center justify-center shrink-0">
                  <UserPlus className="w-5 h-5" />
                </span>
                <span className="text-[0.96875rem] font-medium text-slate-900 dark:text-[#E9EDEF]">
                  New group
                </span>
              </button>

              <div className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-[#202C33]/60">
                <button
                  type="button"
                  onClick={() => setShowAddContactForm((v) => !v)}
                  className="flex items-center gap-4 flex-1 text-left cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-full bg-[#25D366] text-[#111B21] flex items-center justify-center shrink-0">
                    <UserPlus className="w-5 h-5" />
                  </span>
                  <span className="text-[0.96875rem] font-medium text-slate-900 dark:text-[#E9EDEF]">
                    New contact
                  </span>
                </button>
                {onOpenQrScanner && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenQrScanner();
                    }}
                    aria-label="Scan QR code"
                    title="Scan QR code"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-[#E9EDEF] hover:bg-slate-200/70 dark:hover:bg-[#202C33] cursor-pointer"
                  >
                    <QrCode className="w-5 h-5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCommunity?.();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-[#202C33]/60 text-left cursor-pointer"
              >
                <span className="w-10 h-10 rounded-full bg-[#25D366] text-[#111B21] flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </span>
                <span className="text-[0.96875rem] font-medium text-slate-900 dark:text-[#E9EDEF]">
                  New community
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  (onOpenEventCreator || onOpenGroupCreator)?.();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-4 hover:bg-slate-50 dark:hover:bg-[#202C33]/60 text-left cursor-pointer"
              >
                <span className="w-10 h-10 rounded-full bg-[#25D366] text-[#111B21] flex items-center justify-center shrink-0">
                  <CalendarPlus className="w-5 h-5" />
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[0.96875rem] font-medium text-slate-900 dark:text-[#E9EDEF]">
                    New event
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-[#25D366] text-xs font-semibold">
                    New
                  </span>
                </div>
              </button>
            </div>
          )}

          {/* Inline New Contact Add Drawer (when "New contact" is tapped) */}
          {showAddContactForm && (
            <div className="mx-4 my-2 p-4 rounded-2xl bg-slate-50 dark:bg-[#202C33] border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-[#E9EDEF]">
                  Add Contact (+880 or @username)
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddContactForm(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleLookup} className="flex items-stretch gap-2">
                <input
                  type="text"
                  autoFocus
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="017XXXXXXXX or @username"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B21] text-sm font-mono-tabular text-slate-900 dark:text-[#E9EDEF] focus:outline-none focus:border-[#25D366]"
                />
                <button
                  type="submit"
                  disabled={loadingLookup}
                  className="px-3.5 rounded-xl bg-[#25D366] hover:bg-[#1fb857] text-[#111B21] text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {loadingLookup ? '...' : 'Find'}
                </button>
              </form>

              {error && (
                <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              {lookupResult && !lookupResult.registered && (
                <div className="p-3 rounded-xl bg-white dark:bg-[#111B21] border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                  <strong>
                    {lookupResult.phone
                      ? `${formatBDPhoneDisplay(lookupResult.phone)} (${getBDOperatorName(lookupResult.phone)})`
                      : queryInput}
                  </strong>{' '}
                  এখনো Mishkat Wire-এ রেজিস্টার করেনি।
                </div>
              )}

              {lookupResult?.registered && lookupResult.user && (
                <div className="p-3 rounded-xl bg-white dark:bg-[#111B21] border border-emerald-500/40 space-y-3">
                  <div className="flex items-center gap-3">
                    <Avatar
                      name={lookupResult.user.name}
                      avatarUrl={lookupResult.user.avatarUrl}
                      isOnline={lookupResult.user.isOnline}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-[#E9EDEF] truncate">
                        {lookupResult.user.name}
                      </div>
                      <div className="text-xs font-mono-tabular text-slate-500 dark:text-[#8696A0]">
                        @{lookupResult.user.username} · {formatBDPhoneDisplay(lookupResult.user.phone)}
                      </div>
                    </div>
                  </div>

                  {lookupResult.isSelf ? (
                    <button
                      type="button"
                      onClick={() => {
                        onStartChat(selfView);
                        onClose();
                      }}
                      className="w-full py-2 rounded-xl bg-[#25D366] text-[#111B21] text-xs font-bold cursor-pointer"
                    >
                      Open Message yourself
                    </button>
                  ) : (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        maxLength={60}
                        value={savedName}
                        onChange={(e) => setSavedName(e.target.value)}
                        placeholder="Save name in contacts"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B141A] text-sm text-slate-900 dark:text-[#E9EDEF] focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleSaveContactAndChat}
                          className="flex-1 py-2 rounded-xl bg-[#25D366] hover:bg-[#1fb857] text-[#111B21] text-xs font-bold cursor-pointer"
                        >
                          {saving ? 'Saving...' : 'Save & Message'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onStartCall(lookupResult.user!, 'audio');
                            onClose();
                          }}
                          className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                          title="Voice call"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onStartCall(lookupResult.user!, 'video');
                            onClose();
                          }}
                          className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                          title="Video call"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section: Contacts on Mishkat Wire */}
          <div className="px-4 pt-3 pb-1.5 text-xs font-semibold text-slate-500 dark:text-[#8696A0]">
            Contacts on Mishkat Wire
          </div>

          <div className="divide-y divide-slate-100/70 dark:divide-slate-800/40">
            {/* Self Row ("Message yourself") */}
            {showSelfRow && (
              <button
                type="button"
                onClick={() => {
                  onStartChat(selfView);
                  onClose();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3.5 hover:bg-slate-50 dark:hover:bg-[#202C33]/60 text-left cursor-pointer"
              >
                <Avatar name={currentUser.name} avatarUrl={currentUser.avatarUrl} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="text-[0.96875rem] font-semibold text-slate-900 dark:text-[#E9EDEF] truncate">
                    {currentUser.name} (You)
                  </div>
                  <div className="text-[0.8125rem] text-slate-500 dark:text-[#8696A0] truncate">
                    Message yourself
                  </div>
                </div>
              </button>
            )}

            {/* Saved Contacts */}
            {filteredContacts.map((c) => {
              const peer: PublicUserView = c.user || {
                id: c.contactUserId,
                phone: c.phone,
                name: c.savedName,
                about: '',
                avatarUrl: null,
                lastSeen: null,
                isOnline: false,
                canViewLastSeen: false,
                canViewOnline: false,
                canViewPhoto: false,
                canViewAbout: false,
                isContact: true,
                savedName: c.savedName,
              };
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onStartChat(peer);
                    onClose();
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3.5 hover:bg-slate-50 dark:hover:bg-[#202C33]/60 text-left cursor-pointer"
                >
                  <Avatar
                    name={c.savedName}
                    avatarUrl={peer.avatarUrl}
                    isOnline={peer.canViewOnline && peer.isOnline}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[0.96875rem] font-medium text-slate-900 dark:text-[#E9EDEF] truncate">
                      {c.savedName}
                    </div>
                    <div className="text-[0.8125rem] text-slate-500 dark:text-[#8696A0] truncate">
                      {peer.about || formatBDPhoneDisplay(c.phone)}
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Remote Server Search Matches (Any Registered Number / Username) */}
            {searchText.trim().length >= 3 && (
              <>
                {searchingRemote && (
                  <div className="px-4 py-3 text-xs text-slate-500 dark:text-[#8696A0]">
                    Searching registered accounts...
                  </div>
                )}
                {nonContactRemoteMatches.length > 0 && (
                  <>
                    <div className="px-4 pt-3 pb-1 text-xs font-semibold text-[#008069] dark:text-[#25D366]">
                      Registered on Mishkat Wire
                    </div>
                    {nonContactRemoteMatches.map((peer) => (
                      <div
                        key={peer.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#202C33]/60"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onStartChat(peer);
                            onClose();
                          }}
                          className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <Avatar
                            name={peer.name}
                            avatarUrl={peer.avatarUrl}
                            isOnline={peer.canViewOnline && peer.isOnline}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="text-[0.96875rem] font-medium text-slate-900 dark:text-[#E9EDEF] truncate">
                              {peer.name}
                            </div>
                            <div className="text-[0.8125rem] font-mono-tabular text-slate-500 dark:text-[#8696A0] truncate">
                              {formatBDPhoneDisplay(peer.phone)}
                              {peer.username ? ` · @${peer.username}` : ''}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickSaveAndOpen(peer)}
                          className="px-3 py-1.5 rounded-full bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-[#E9EDEF] text-xs font-semibold cursor-pointer shrink-0"
                        >
                          Add & Chat
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
