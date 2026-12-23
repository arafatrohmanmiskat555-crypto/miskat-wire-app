import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Film,
  Flag,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageSquare,
  Phone,
  Search,
  ShieldCheck,
  Star,
  Timer,
  UserPlus,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ChatMessage, ChatUserPref, PublicUserView, UserProfile } from '../types/chat';
import { apiRequest } from '../utils/api';
import { formatBDPhoneDisplay, formatFileSize, formatRelativeLastSeen, formatTimeShort } from '../utils/phone';
import { Avatar } from './BrandMark';

interface PeerProfileModalProps {
  token: string;
  peer: PublicUserView;
  currentUser: UserProfile;
  initialMessages?: ChatMessage[];
  onClose: () => void;
  onOpenChat?: (peer: PublicUserView) => void;
  onStartCall: (peer: PublicUserView, type: 'audio' | 'video') => void;
  onSearchInChat?: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onQuickAddContact?: (peer: PublicUserView) => void;
  initialOpenAllMedia?: boolean;
}

type MediaTab = 'photos' | 'videos' | 'docs' | 'links';

export function PeerProfileModal({
  token,
  peer,
  currentUser,
  initialMessages,
  onClose,
  onOpenChat,
  onStartCall,
  onSearchInChat,
  onUserUpdated,
  onQuickAddContact,
  initialOpenAllMedia = false,
}: PeerProfileModalProps) {
  const [livePeer, setLivePeer] = useState<PublicUserView>(peer);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages || []);
  const [loadingMedia, setLoadingMedia] = useState(!initialMessages);
  const [showAllMedia, setShowAllMedia] = useState(initialOpenAllMedia);
  const [mediaTab, setMediaTab] = useState<MediaTab>('photos');
  const [previewMedia, setPreviewMedia] = useState<{ kind: 'image' | 'video'; url: string } | null>(
    null,
  );
  const [showPhotoFullscreen, setShowPhotoFullscreen] = useState(false);

  const chatPref: ChatUserPref = currentUser.chatPrefs[livePeer.id] || {};
  const isBlocked = currentUser.blockedUserIds.includes(livePeer.id);
  const isMuted = Boolean(chatPref.mutedUntil && chatPref.mutedUntil > Date.now());

  useEffect(() => {
    setLivePeer(peer);
  }, [peer]);

  useEffect(() => {
    if (initialMessages) {
      setMessages(initialMessages);
      setLoadingMedia(false);
      return;
    }
    let cancelled = false;
    setLoadingMedia(true);
    apiRequest<{ peer: PublicUserView; messages: ChatMessage[] }>(
      `/api/chats/${encodeURIComponent(peer.id)}/messages`,
      { token },
    )
      .then((res) => {
        if (cancelled) return;
        if (res.peer) setLivePeer(res.peer);
        setMessages(res.messages || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMedia(false);
      });
    return () => {
      cancelled = true;
    };
  }, [peer.id, token, initialMessages]);

  const { photos, videos, docs, links } = useMemo(() => {
    const p: ChatMessage[] = [];
    const v: ChatMessage[] = [];
    const d: ChatMessage[] = [];
    const l: Array<{ id: string; url: string; text: string; createdAt: number }> = [];
    const urlRegex = /https?:\/\/[^\s<>"']+/gi;

    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.deletedForEveryone) continue;
      if (m.attachment && !m.viewOnce) {
        if (m.attachment.kind === 'image') p.push(m);
        else if (m.attachment.kind === 'video') v.push(m);
        else if (m.attachment.kind === 'document') d.push(m);
      }
      if (m.text) {
        const matches = m.text.match(urlRegex);
        if (matches) {
          for (const url of matches) {
            l.push({ id: `${m.id}-${url}`, url, text: m.text, createdAt: m.createdAt });
          }
        }
      }
    }
    return { photos: p, videos: v, docs: d, links: l };
  }, [messages]);

  const totalSharedCount = photos.length + videos.length + docs.length + links.length;
  const previewThumbs = useMemo(() => [...photos, ...videos].slice(0, 8), [photos, videos]);

  async function updatePref(patch: Partial<ChatUserPref>) {
    const res = await apiRequest<{ user: UserProfile }>('/api/me/chat-prefs', {
      method: 'PATCH',
      token,
      body: { chatKey: livePeer.id, patch },
    });
    onUserUpdated(res.user);
  }

  const statusText = livePeer.canViewOnline && livePeer.isOnline
    ? 'online'
    : livePeer.canViewLastSeen && livePeer.lastSeen
      ? formatRelativeLastSeen(livePeer.lastSeen)
      : formatBDPhoneDisplay(livePeer.phone);

  // Fullscreen DP Viewer
  if (showPhotoFullscreen && livePeer.avatarUrl) {
    return (
      <div
        onClick={() => setShowPhotoFullscreen(false)}
        className="fixed inset-0 z-50 bg-black text-white flex flex-col"
      >
        <header className="h-14 px-4 flex items-center gap-3 bg-black/60 shrink-0">
          <button
            type="button"
            onClick={() => setShowPhotoFullscreen(false)}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-semibold text-base truncate">{livePeer.name}</span>
        </header>
        <div className="flex-1 flex items-center justify-center p-4">
          <img
            src={livePeer.avatarUrl}
            alt={livePeer.name}
            className="max-w-full max-h-[85vh] object-contain"
          />
        </div>
      </div>
    );
  }

  // Media Lightbox from All Media Grid
  if (previewMedia) {
    return (
      <div
        onClick={() => setPreviewMedia(null)}
        className="fixed inset-0 z-50 bg-black text-white flex flex-col"
      >
        <header className="h-14 px-4 flex items-center justify-between bg-black/60 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewMedia(null)}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <a
            href={`${previewMedia.url}?download=1`}
            download
            onClick={(e) => e.stopPropagation()}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center"
          >
            <Download className="w-5 h-5" />
          </a>
        </header>
        <div onClick={(e) => e.stopPropagation()} className="flex-1 flex items-center justify-center p-4">
          {previewMedia.kind === 'video' ? (
            <video src={previewMedia.url} controls autoPlay className="max-w-full max-h-[85vh] rounded-lg" />
          ) : (
            <img src={previewMedia.url} alt="Media" className="max-w-full max-h-[85vh] object-contain" />
          )}
        </div>
      </div>
    );
  }

  // WhatsApp "All media" Screen (Photos | Videos | Docs | Links) matching user video
  if (showAllMedia) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-[#0B141A] text-slate-900 dark:text-[#E9EDEF] flex flex-col">
        <header className="h-14 px-3 bg-white dark:bg-[#111B21] border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowAllMedia(false)}
            aria-label="Back to profile"
            className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-lg font-semibold">All media</h2>
        </header>

        {/* 4 Tabs: Photos | Videos | Docs | Links */}
        <div className="px-3 py-2.5 bg-white dark:bg-[#111B21] border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
          {(
            [
              { id: 'photos', label: 'Photos', icon: ImageIcon, count: photos.length },
              { id: 'videos', label: 'Videos', icon: Film, count: videos.length },
              { id: 'docs', label: 'Docs', icon: FileText, count: docs.length },
              { id: 'links', label: 'Links', icon: Link2, count: links.length },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mediaTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMediaTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border cursor-pointer ${
                  active
                    ? 'bg-[#D9FDD3] dark:bg-[#005C4B] border-[#00A884] text-[#008069] dark:text-[#E9EDEF]'
                    : 'bg-[#F0F2F5] dark:bg-[#202C33] border-transparent text-slate-600 dark:text-[#8696A0]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count > 0 && <span className="opacity-75">({tab.count})</span>}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {loadingMedia ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading media...</div>
          ) : mediaTab === 'photos' ? (
            photos.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">No photos shared yet</div>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                {photos.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPreviewMedia({ kind: 'image', url: m.attachment!.url })}
                    className="aspect-square bg-slate-200 dark:bg-slate-800 overflow-hidden cursor-pointer"
                  >
                    <img
                      src={m.attachment!.url}
                      alt={m.attachment!.originalName}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )
          ) : mediaTab === 'videos' ? (
            videos.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">No videos shared yet</div>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                {videos.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPreviewMedia({ kind: 'video', url: m.attachment!.url })}
                    className="relative aspect-square bg-black overflow-hidden cursor-pointer"
                  >
                    <video src={m.attachment!.url} className="w-full h-full object-cover" />
                    <span className="absolute inset-0 bg-black/30 flex items-center justify-center">
                      <Film className="w-6 h-6 text-white" />
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : mediaTab === 'docs' ? (
            docs.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">No documents shared yet</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {docs.map((m) => (
                  <a
                    key={m.id}
                    href={`${m.attachment!.url}?download=1`}
                    download={m.attachment!.originalName}
                    className="px-3 py-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-[#111B21]"
                  >
                    <span className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{m.attachment!.originalName}</div>
                      <div className="text-xs text-slate-500 font-mono-tabular">
                        {formatFileSize(m.attachment!.size)} · {formatTimeShort(m.createdAt)}
                      </div>
                    </div>
                    <Download className="w-4 h-4 text-slate-400 shrink-0" />
                  </a>
                ))}
              </div>
            )
          ) : links.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">No links shared yet</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {links.map((lk) => (
                <a
                  key={lk.id}
                  href={lk.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-[#111B21]"
                >
                  <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-[#00A884] flex items-center justify-center shrink-0">
                    <Link2 className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[#008069] dark:text-[#53BDEB] truncate">
                      {lk.url}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{lk.text}</div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Main WhatsApp Contact Info / Profile Screen
  return (
    <div className="fixed inset-0 z-50 bg-[#F0F2F5] dark:bg-[#0B141A] text-slate-900 dark:text-[#E9EDEF] flex flex-col">
      {/* Top Bar */}
      <header className="h-14 px-3 bg-white dark:bg-[#111B21] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back"
          className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        {onQuickAddContact ? (
          <button
            type="button"
            onClick={() => onQuickAddContact(livePeer)}
            className="px-3.5 py-1.5 rounded-full bg-[#D9FDD3] dark:bg-[#005C4B] text-[#008069] dark:text-[#E9EDEF] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{livePeer.isContact ? 'Edit' : 'Save'}</span>
          </button>
        ) : (
          <span className="w-9" />
        )}
      </header>

      <div className="flex-1 overflow-y-auto space-y-2.5 pb-8">
        {/* Profile Avatar, Name, Phone & Quick Action Cards */}
        <section className="bg-white dark:bg-[#111B21] px-4 pt-2 pb-5 flex flex-col items-center text-center">
          <button
            type="button"
            onClick={() => livePeer.avatarUrl && setShowPhotoFullscreen(true)}
            className="cursor-pointer rounded-full"
          >
            <Avatar name={livePeer.name} avatarUrl={livePeer.avatarUrl} size="xl" />
          </button>
          <h1 className="mt-3 text-xl font-semibold text-slate-900 dark:text-[#E9EDEF]">
            {livePeer.name}
          </h1>
          <p className="mt-0.5 text-sm font-mono-tabular text-slate-500 dark:text-[#8696A0]">
            {formatBDPhoneDisplay(livePeer.phone)}
          </p>
          {livePeer.username && (
            <p className="text-[0.8125rem] text-[#008069] dark:text-[#00A884] font-medium mt-0.5">
              @{livePeer.username}
            </p>
          )}
          <p className="mt-1 text-[0.8125rem] text-slate-500 dark:text-[#8696A0]">{statusText}</p>

          {/* Action Cards Row */}
          <div className="mt-5 w-full max-w-md grid grid-cols-3 gap-2.5">
            {onOpenChat && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenChat(livePeer);
                }}
                className="py-3 px-2 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#202C33] flex flex-col items-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-5 h-5 text-[#00A884]" />
                <span className="text-[0.8125rem] font-medium">Message</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartCall(livePeer, 'audio');
              }}
              className="py-3 px-2 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#202C33] flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <Phone className="w-5 h-5 text-[#00A884]" />
              <span className="text-[0.8125rem] font-medium">Audio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartCall(livePeer, 'video');
              }}
              className="py-3 px-2 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#202C33] flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <Video className="w-5 h-5 text-[#00A884]" />
              <span className="text-[0.8125rem] font-medium">Video</span>
            </button>
            {onSearchInChat && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSearchInChat();
                }}
                className="py-3 px-2 rounded-2xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#202C33] flex flex-col items-center gap-1.5 cursor-pointer"
              >
                <Search className="w-5 h-5 text-[#00A884]" />
                <span className="text-[0.8125rem] font-medium">Search</span>
              </button>
            )}
          </div>
        </section>

        {/* About / Bio */}
        {livePeer.canViewAbout && (
          <section className="bg-white dark:bg-[#111B21] px-5 py-3.5">
            <div className="text-xs text-slate-500 dark:text-[#8696A0]">About</div>
            <div className="mt-1 text-sm text-slate-900 dark:text-[#E9EDEF]">
              {livePeer.about || 'Hey there! I am using Mishkat Wire.'}
            </div>
          </section>
        )}

        {/* Media, Links, and Docs Strip (opens All Media screen like video) */}
        <section className="bg-white dark:bg-[#111B21] px-5 py-3.5 space-y-3">
          <button
            type="button"
            onClick={() => setShowAllMedia(true)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <span className="text-sm font-medium text-slate-700 dark:text-[#8696A0]">
              Media, links, and docs
            </span>
            <span className="flex items-center gap-1 text-xs font-mono-tabular text-slate-500 dark:text-[#8696A0]">
              <span>{totalSharedCount}</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>

          {previewThumbs.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {previewThumbs.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setShowAllMedia(true)}
                  className="w-20 h-20 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 relative cursor-pointer"
                >
                  {m.attachment!.kind === 'video' ? (
                    <>
                      <video src={m.attachment!.url} className="w-full h-full object-cover" />
                      <span className="absolute inset-0 bg-black/30 flex items-center justify-center">
                        <Film className="w-5 h-5 text-white" />
                      </span>
                    </>
                  ) : (
                    <img
                      src={m.attachment!.url}
                      alt={m.attachment!.originalName}
                      className="w-full h-full object-cover"
                    />
                  )}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Chat Options: Mute, Disappearing, Chat Lock, Encryption */}
        <section className="bg-white dark:bg-[#111B21] divide-y divide-slate-100 dark:divide-slate-800/60">
          <button
            type="button"
            onClick={() =>
              updatePref({ mutedUntil: isMuted ? null : Date.now() + 8 * 3600 * 1000 })
            }
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/50 cursor-pointer"
          >
            <div className="flex items-center gap-4">
              {isMuted ? (
                <VolumeX className="w-5 h-5 text-slate-500" />
              ) : (
                <Volume2 className="w-5 h-5 text-slate-500" />
              )}
              <div>
                <div className="text-[0.9375rem] font-medium">Notifications</div>
                <div className="text-[0.8125rem] text-slate-500">{isMuted ? 'Muted' : 'On'}</div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => updatePref({ locked: !chatPref.locked })}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/50 cursor-pointer"
          >
            <div className="flex items-center gap-4">
              <Lock className="w-5 h-5 text-slate-500" />
              <div>
                <div className="text-[0.9375rem] font-medium">Chat lock</div>
                <div className="text-[0.8125rem] text-slate-500">
                  {chatPref.locked ? 'Locked' : 'Off'}
                </div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              updatePref({ disappearingMs: chatPref.disappearingMs ? 0 : 24 * 3600 * 1000 })
            }
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/50 cursor-pointer"
          >
            <div className="flex items-center gap-4">
              <Timer className="w-5 h-5 text-slate-500" />
              <div>
                <div className="text-[0.9375rem] font-medium">Disappearing messages</div>
                <div className="text-[0.8125rem] text-slate-500">
                  {chatPref.disappearingMs ? '24 hours' : 'Off'}
                </div>
              </div>
            </div>
          </button>

          <div className="px-5 py-3.5 flex items-center gap-4">
            <ShieldCheck className="w-5 h-5 text-[#00A884] shrink-0" />
            <div>
              <div className="text-[0.9375rem] font-medium">Encryption</div>
              <div className="text-[0.8125rem] text-slate-500 font-mono-tabular">
                {livePeer.securityKeyFingerprint || 'End-to-end encrypted'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => updatePref({ favorite: !chatPref.favorite })}
            className="w-full px-5 py-3.5 flex items-center gap-4 text-left hover:bg-slate-50 dark:hover:bg-[#202C33]/50 cursor-pointer"
          >
            <Star
              className={`w-5 h-5 ${chatPref.favorite ? 'text-amber-500 fill-amber-500' : 'text-slate-500'}`}
            />
            <span className="text-sm font-medium">
              {chatPref.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
            </span>
          </button>
        </section>

        {/* Block & Report */}
        <section className="bg-white dark:bg-[#111B21] divide-y divide-slate-100 dark:divide-slate-800/60">
          <button
            type="button"
            onClick={async () => {
              const res = await apiRequest<{ user: UserProfile }>(
                `/api/users/${livePeer.id}/block`,
                { method: 'POST', token, body: { block: !isBlocked } },
              );
              onUserUpdated(res.user);
            }}
            className="w-full px-5 py-3.5 flex items-center gap-4 text-left text-red-500 hover:bg-red-50 dark:hover:bg-red-950/25 cursor-pointer"
          >
            <Ban className="w-5 h-5" />
            <span className="text-sm font-medium">
              {isBlocked ? `Unblock ${livePeer.name}` : `Block ${livePeer.name}`}
            </span>
          </button>

          <button
            type="button"
            onClick={async () => {
              await apiRequest(`/api/users/${livePeer.id}/report`, {
                method: 'POST',
                token,
                body: { reason: 'Reported from Contact Info' },
              });
              onClose();
            }}
            className="w-full px-5 py-3.5 flex items-center gap-4 text-left text-red-500 hover:bg-red-50 dark:hover:bg-red-950/25 cursor-pointer"
          >
            <Flag className="w-5 h-5" />
            <span className="text-sm font-medium">Report {livePeer.name}</span>
          </button>
        </section>
      </div>
    </div>
  );
}
