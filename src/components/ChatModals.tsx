import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  Camera,
  Check,
  Copy,
  Forward,
  Info,
  Link2,
  ListChecks,
  Lock,
  Palette,
  QrCode,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ContactEntry,
  ConversationSummary,
  CustomSticker,
  GroupChat,
  MessageEvent,
  MessagePoll,
  PublicUserView,
} from '../types/chat';
import { apiRequest, uploadAttachment } from '../utils/api';
import { formatBDPhoneDisplay, formatTimeShort } from '../utils/phone';
import { QrCodeVisual } from '../utils/qrSvg';
import { Avatar } from './BrandMark';

export function MessageInfoModal({
  message,
  group,
  onClose,
}: {
  message: ChatMessage;
  group?: GroupChat | null;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Info className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span>Message Info</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-[0.8125rem]">
          <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200">
            {message.text || (message.attachment ? message.attachment.originalName : 'Media message')}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Sent</span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {new Date(message.createdAt).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Delivered</span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {message.deliveredAt ? new Date(message.deliveredAt).toLocaleString() : 'Pending'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Read</span>
              <span className="font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
                {message.seenAt ? new Date(message.seenAt).toLocaleString() : 'Not yet'}
              </span>
            </div>
            {message.editedAt && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Edited</span>
                <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                  {new Date(message.editedAt).toLocaleString()}
                </span>
              </div>
            )}
            {message.expiresAt && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Disappears at</span>
                <span className="font-mono-tabular text-amber-600">
                  {new Date(message.expiresAt).toLocaleString()}
                </span>
              </div>
            )}
          </div>

          {group && message.seenBy && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Group Read By ({Object.keys(message.seenBy).length})
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1.5">
                {Object.entries(message.seenBy).map(([uid, ts]) => {
                  const member = group.members?.find((m) => m.id === uid);
                  return (
                    <div key={uid} className="flex items-center justify-between">
                      <span className="text-slate-700 dark:text-slate-300">
                        {member?.name || uid.slice(0, 8)}
                      </span>
                      <span className="font-mono-tabular text-slate-400">
                        {formatTimeShort(ts)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ForwardModal({
  count,
  conversations,
  groups,
  contacts,
  onSelectTarget,
  onClose,
}: {
  count: number;
  conversations: ConversationSummary[];
  groups: GroupChat[];
  contacts: ContactEntry[];
  onSelectTarget: (target: { type: 'dm'; id: string } | { type: 'group'; id: string }) => void;
  onClose: () => void;
}) {
  const dmTargets = new Map<string, PublicUserView>();
  for (const c of conversations) dmTargets.set(c.peer.id, c.peer);
  for (const c of contacts) {
    if (c.user && !dmTargets.has(c.user.id)) dmTargets.set(c.user.id, c.user);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Forward className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span>Forward {count} Message{count > 1 ? 's' : ''} to...</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 overflow-y-auto space-y-1 flex-1">
          {groups.map((grp) => (
            <button
              key={`grp-${grp.id}`}
              type="button"
              onClick={() => onSelectTarget({ type: 'group', id: grp.id })}
              className="w-full p-2.5 rounded-xl flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
            >
              <Avatar name={grp.name} avatarUrl={grp.avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {grp.name}
                </div>
                <div className="text-xs text-slate-500">Group · {grp.memberIds.length} members</div>
              </div>
            </button>
          ))}
          {Array.from(dmTargets.values()).map((peer) => (
            <button
              key={`dm-${peer.id}`}
              type="button"
              onClick={() => onSelectTarget({ type: 'dm', id: peer.id })}
              className="w-full p-2.5 rounded-xl flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
            >
              <Avatar name={peer.name} avatarUrl={peer.avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {peer.name}
                </div>
                <div className="text-xs font-mono-tabular text-slate-500">
                  {formatBDPhoneDisplay(peer.phone)}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PollCreatorModal({
  onCreatePoll,
  onClose,
}: {
  onCreatePoll: (poll: MessagePoll) => void;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleanOpts.length < 2) return;
    onCreatePoll({
      question: question.trim(),
      allowMultiple,
      options: cleanOpts.map((text) => ({
        id: crypto.randomUUID(),
        text,
        voterIds: [],
      })),
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <ListChecks className="w-4 h-4 text-emerald-700" />
            <span>Create Poll</span>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          type="text"
          required
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
        />

        <div className="space-y-2 max-h-48 overflow-y-auto">
          {options.map((opt, idx) => (
            <input
              key={idx}
              type="text"
              value={opt}
              onChange={(e) => {
                const next = [...options];
                next[idx] = e.target.value;
                setOptions(next);
              }}
              placeholder={`Option ${idx + 1}`}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
            />
          ))}
        </div>

        {options.length < 6 && (
          <button
            type="button"
            onClick={() => setOptions((p) => [...p, ''])}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer"
          >
            + Add Option
          </button>
        )}

        <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
          <span>Allow multiple answers</span>
          <input
            type="checkbox"
            checked={allowMultiple}
            onChange={(e) => setAllowMultiple(e.target.checked)}
            className="accent-emerald-700 w-4 h-4"
          />
        </label>

        <button
          type="submit"
          className="w-full min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
        >
          Send Poll
        </button>
      </form>
    </div>
  );
}

export function EventCreatorModal({
  onCreateEvent,
  onClose,
}: {
  onCreateEvent: (eventObj: MessageEvent) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 16),
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onCreateEvent({
      title: title.trim(),
      location: location.trim() || undefined,
      description: description.trim() || undefined,
      startsAt: new Date(dateTime).getTime() || Date.now() + 86400000,
      goingIds: [],
      maybeIds: [],
      declinedIds: [],
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden p-5 space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <CalendarPlus className="w-4 h-4 text-emerald-700" />
            <span>Create Event</span>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Event title (e.g., Dhaka Meetup)"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
        />
        <input
          type="datetime-local"
          value={dateTime}
          onChange={(e) => setDateTime(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
        />
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Location (optional)"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
        />
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Event details..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 resize-none"
        />
        <button
          type="submit"
          className="w-full min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
        >
          Send Event Card
        </button>
      </form>
    </div>
  );
}

export function ContactCardModal({
  contacts,
  onSelectContact,
  onClose,
}: {
  contacts: ContactEntry[];
  onSelectContact: (card: { name: string; phone: string; userId?: string }) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col max-h-[75vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Share Contact Card</h3>
          <button type="button" onClick={onClose} className="text-slate-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 overflow-y-auto space-y-1">
          {contacts.length === 0 ? (
            <p className="text-xs text-slate-500 p-4 text-center">No saved contacts to share.</p>
          ) : (
            contacts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelectContact({
                    name: c.savedName,
                    phone: c.phone,
                    userId: c.contactUserId,
                  });
                  onClose();
                }}
                className="w-full p-2.5 rounded-xl flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer"
              >
                <Avatar name={c.savedName} avatarUrl={c.user?.avatarUrl} size="sm" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {c.savedName}
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-500">
                    {formatBDPhoneDisplay(c.phone)}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function StickerCreatorModal({
  token,
  onCreated,
  onClose,
}: {
  token: string;
  onCreated: (sticker: CustomSticker) => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState('My Sticker');
  const [emoji, setEmoji] = useState('😎');
  const [caption, setCaption] = useState('ASAP!');
  const [bgColor, setBgColor] = useState('#047857');
  const [saving, setSaving] = useState(false);

  async function handleSaveSticker(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.roundRect(12, 12, 232, 232, 48);
        ctx.fill();
        ctx.font = '104px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(emoji, 128, 108);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(caption.slice(0, 14), 128, 198);
      }
      const dataUrl = canvas.toDataURL('image/png');
      const res = await apiRequest<{ sticker: CustomSticker }>('/api/me/stickers', {
        method: 'POST',
        token,
        body: {
          label: label.trim() || caption || 'Sticker',
          dataUrl,
          tags: [label.toLowerCase(), caption.toLowerCase(), emoji],
        },
      });
      onCreated(res.sticker);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSaveSticker}
        className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Palette className="w-4 h-4 text-emerald-700" />
            <span>Create Custom Sticker</span>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className="w-36 h-36 mx-auto rounded-3xl flex flex-col items-center justify-center text-white shadow-md"
          style={{ backgroundColor: bgColor }}
        >
          <span className="text-5xl">{emoji}</span>
          <span className="mt-2 text-sm font-bold">{caption}</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <input
            type="text"
            value={emoji}
            onChange={(e) => setEmoji(e.target.value)}
            placeholder="Emoji"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-center"
          />
          <input
            type="color"
            value={bgColor}
            onChange={(e) => setBgColor(e.target.value)}
            className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 cursor-pointer"
          />
        </div>
        <input
          type="text"
          maxLength={14}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Sticker text"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
        />
        <input
          type="text"
          maxLength={30}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Search tag / name"
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
        >
          {saving ? 'Saving Sticker...' : 'Save & Add to Pack'}
        </button>
      </form>
    </div>
  );
}

export function GroupSettingsDrawer({
  token,
  group,
  currentUserId,
  contacts,
  onUpdated,
  onClose,
}: {
  token: string;
  group: GroupChat;
  currentUserId: string;
  contacts: ContactEntry[];
  onUpdated: (grp: GroupChat) => void;
  onClose: () => void;
}) {
  const isAdmin = group.adminIds.includes(currentUserId);
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  async function saveInfo() {
    setBusy(true);
    try {
      const res = await apiRequest<{ group: GroupChat }>(`/api/groups/${group.id}`, {
        method: 'PATCH',
        token,
        body: { name, description },
      });
      onUpdated(res.group);
    } finally {
      setBusy(false);
    }
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const att = await uploadAttachment(file, token);
      const res = await apiRequest<{ group: GroupChat }>(`/api/groups/${group.id}`, {
        method: 'PATCH',
        token,
        body: { avatarUrl: att.url },
      });
      onUpdated(res.group);
    } finally {
      setBusy(false);
    }
  }

  async function patchGroup(body: Record<string, unknown>) {
    const res = await apiRequest<{ group: GroupChat }>(`/api/groups/${group.id}`, {
      method: 'PATCH',
      token,
      body,
    });
    onUpdated(res.group);
  }

  async function addMember(uid: string) {
    const res = await apiRequest<{ group: GroupChat }>(`/api/groups/${group.id}/members`, {
      method: 'POST',
      token,
      body: { memberIds: [uid] },
    });
    onUpdated(res.group);
  }

  async function removeMember(uid: string) {
    const res = await apiRequest<{ group: GroupChat }>(`/api/groups/${group.id}/members/${uid}`, {
      method: 'DELETE',
      token,
    });
    onUpdated(res.group);
  }

  async function toggleAdmin(uid: string, makeAdmin: boolean) {
    const res = await apiRequest<{ group: GroupChat }>(`/api/groups/${group.id}/admin`, {
      method: 'POST',
      token,
      body: { userId: uid, makeAdmin },
    });
    onUpdated(res.group);
  }

  async function resolvePending(uid: string, approve: boolean) {
    const res = await apiRequest<{ group: GroupChat }>(`/api/groups/${group.id}/pending/${uid}`, {
      method: 'POST',
      token,
      body: { approve },
    });
    onUpdated(res.group);
  }

  const addableContacts = contacts.filter(
    (c) => c.user && !group.memberIds.includes(c.user.id),
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full overflow-y-auto border-l border-slate-200 dark:border-slate-800 p-5 space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Group Settings & Members
          </h3>
          <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Group Picture & Name (#102–#104) */}
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="relative">
            <Avatar name={group.name} avatarUrl={group.avatarUrl} size="xl" />
            {(isAdmin || group.permissions.editInfo === 'all') && (
              <>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-emerald-700 text-white flex items-center justify-center border-2 border-white dark:border-slate-900 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <input
            type="text"
            value={name}
            disabled={!isAdmin && group.permissions.editInfo !== 'all'}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-slate-100"
          />
          <textarea
            rows={2}
            value={description}
            disabled={!isAdmin && group.permissions.editInfo !== 'all'}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Group description..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 resize-none"
          />
          {(isAdmin || group.permissions.editInfo === 'all') && (
            <button
              type="button"
              disabled={busy}
              onClick={saveInfo}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Save Group Info
            </button>
          )}
        </div>

        {/* Invite Link & QR Code (#110, #111) */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-emerald-700" />
              Invite Link Code: <span className="font-mono">{group.inviteCode}</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`mw-group:${group.inviteCode}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                title="Copy Invite Code"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setShowQr((s) => !s)}
                className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                title="Show Group QR Code"
              >
                <QrCode className="w-3.5 h-3.5" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => patchGroup({ regenerateInvite: true })}
                  className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                  title="Reset Invite Link"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {showQr && (
            <div className="flex flex-col items-center pt-2 gap-1.5">
              <QrCodeVisual value={`mw-group:${group.inviteCode}`} size={150} />
              <span className="text-xs font-mono text-slate-500">mw-group:{group.inviteCode}</span>
            </div>
          )}
        </div>

        {/* Group Permissions & Admin Approval (#109, #112, #116) */}
        {isAdmin && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-emerald-700" />
              <span>Group Permissions</span>
            </div>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <span>Announcement Mode (Only Admins Send)</span>
              <input
                type="checkbox"
                checked={group.permissions.sendMessages === 'admins'}
                onChange={(e) =>
                  patchGroup({
                    announcementOnly: e.target.checked,
                    permissions: {
                      ...group.permissions,
                      sendMessages: e.target.checked ? 'admins' : 'all',
                    },
                  })
                }
                className="accent-emerald-700 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <span>Approve New Members (Admin Approval)</span>
              <input
                type="checkbox"
                checked={group.permissions.approveNewMembers}
                onChange={(e) =>
                  patchGroup({
                    permissions: {
                      ...group.permissions,
                      approveNewMembers: e.target.checked,
                    },
                  })
                }
                className="accent-emerald-700 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between py-1 cursor-pointer">
              <span>Only Admins Edit Group Info</span>
              <input
                type="checkbox"
                checked={group.permissions.editInfo === 'admins'}
                onChange={(e) =>
                  patchGroup({
                    permissions: {
                      ...group.permissions,
                      editInfo: e.target.checked ? 'admins' : 'all',
                    },
                  })
                }
                className="accent-emerald-700 w-4 h-4"
              />
            </label>

            <div className="flex items-center justify-between pt-1">
              <span>Disappearing Messages</span>
              <select
                value={group.disappearingMs}
                onChange={(e) => patchGroup({ disappearingMs: Number(e.target.value) })}
                className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value={0}>Off</option>
                <option value={86400000}>24 Hours</option>
                <option value={604800000}>7 Days</option>
                <option value={7776000000}>90 Days</option>
              </select>
            </div>
          </div>
        )}

        {/* Pending Admin Approvals (#116) */}
        {isAdmin && group.pendingMembers && group.pendingMembers.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-amber-700 dark:text-amber-400">
              Pending Approval ({group.pendingMembers.length})
            </div>
            {group.pendingMembers.map((pm) => (
              <div key={pm.id} className="flex items-center justify-between p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30">
                <span className="text-xs font-medium">{pm.name}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => resolvePending(pm.id, true)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => resolvePending(pm.id, false)}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Add Members (#105) */}
        {(isAdmin || group.permissions.addMembers === 'all') && addableContacts.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-emerald-700" />
              <span>Add Contacts to Group</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {addableContacts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => addMember(c.contactUserId)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-600 text-xs font-medium cursor-pointer"
                >
                  + {c.savedName}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Member List & Multiple Admins (#106–#108, #117) */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-emerald-700" />
            <span>Members ({group.memberIds.length})</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(group.members || []).map((m) => {
              const memberIsAdmin = group.adminIds.includes(m.id);
              return (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={m.name} avatarUrl={m.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {m.name} {m.id === currentUserId ? '(You)' : ''}
                      </div>
                      <div className="text-xs text-slate-500">
                        {memberIsAdmin ? 'Group Admin' : formatBDPhoneDisplay(m.phone)}
                      </div>
                    </div>
                  </div>
                  {isAdmin && m.id !== currentUserId && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleAdmin(m.id, !memberIsAdmin)}
                        title={memberIsAdmin ? 'Dismiss Admin' : 'Make Admin'}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {memberIsAdmin ? (
                          <ShieldAlert className="w-4 h-4 text-amber-600" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-emerald-600" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMember(m.id)}
                        title="Remove member"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function QrScannerModal({
  onDetectedCode,
  onClose,
}: {
  onDetectedCode: (value: string) => void;
  onClose: () => void;
}) {
  const [manualCode, setManualCode] = useState('');
  const [camError, setCamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    let rafId = 0;

    async function startScan() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
            };
          }
        ).BarcodeDetector;
        if (DetectorCtor && videoRef.current) {
          const detector = new DetectorCtor({ formats: ['qr_code'] });
          const tick = async () => {
            if (cancelled || !videoRef.current) return;
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes[0]?.rawValue) {
                onDetectedCode(codes[0].rawValue);
                return;
              }
            } catch {
              // Keep scanning
            }
            rafId = window.requestAnimationFrame(tick);
          };
          rafId = window.requestAnimationFrame(tick);
        }
      } catch {
        setCamError('Camera unavailable — paste a QR payload or invite code below.');
      }
    }
    startScan();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetectedCode]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <QrCode className="w-4 h-4 text-emerald-700" />
            <span>QR Code Scanner</span>
          </div>
          <button type="button" onClick={onClose} className="text-slate-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative aspect-square rounded-2xl overflow-hidden bg-slate-950 flex items-center justify-center">
          <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
          <div className="absolute inset-10 border-2 border-emerald-400/80 rounded-2xl pointer-events-none" />
          {camError && (
            <div className="absolute inset-0 bg-slate-950/90 flex items-center justify-center p-6 text-center text-xs text-slate-300">
              {camError}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) onDetectedCode(manualCode.trim());
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Or paste QR value / mw-group:code / @username"
            className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            Go
          </button>
        </form>
      </div>
    </div>
  );
}
