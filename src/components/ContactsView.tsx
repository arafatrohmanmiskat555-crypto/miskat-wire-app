import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Flag,
  MessageSquare,
  Pencil,
  Phone,
  Smartphone,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import type { ContactEntry, PublicUserView, UserProfile } from '../types/chat';
import { apiRequest } from '../utils/api';
import {
  formatBDPhoneDisplay,
  formatRelativeLastSeen,
  getBDOperatorName,
  normalizeBDPhone,
} from '../utils/phone';
import { Avatar } from './BrandMark';
import { SaveContactModal } from './SaveContactModal';

interface ContactsViewProps {
  token: string;
  currentUser: UserProfile;
  contacts: ContactEntry[];
  onRefreshContacts: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onStartChat: (peer: PublicUserView) => void;
  onStartCall: (peer: PublicUserView, type: 'audio' | 'video') => void;
}

export function ContactsView({
  token,
  currentUser,
  contacts,
  onRefreshContacts,
  onUserUpdated,
  onStartChat,
  onStartCall,
}: ContactsViewProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [editModalContact, setEditModalContact] = useState<ContactEntry | null>(null);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 4000);
    return () => window.clearTimeout(t);
  }, [error]);

  useEffect(() => {
    if (!successMsg) return;
    const t = window.setTimeout(() => setSuccessMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [successMsg]);

  const supportsDevicePicker =
    typeof navigator !== 'undefined' &&
    'contacts' in navigator &&
    typeof (navigator as unknown as { contacts?: { select?: unknown } }).contacts?.select ===
      'function';

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    let normalized = normalizeBDPhone(phoneInput);
    if (!normalized && (phoneInput.trim().startsWith('@') || /[a-zA-Z_]/.test(phoneInput))) {
      try {
        const lookup = await apiRequest<{ registered: boolean; phone: string }>(
          `/api/users/lookup?query=${encodeURIComponent(phoneInput.trim())}`,
          { token },
        );
        if (lookup.registered && lookup.phone) normalized = lookup.phone;
      } catch {
        // handled below
      }
    }
    if (!normalized) {
      setError('সঠিক বাংলাদেশের মোবাইল নম্বর (+880) অথবা রেজিস্টার্ড @username দিন।');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ contact: ContactEntry }>('/api/contacts', {
        method: 'POST',
        token,
        body: {
          phone: normalized,
          savedName: nameInput.trim() || undefined,
        },
      });
      setPhoneInput('');
      setNameInput('');
      setSuccessMsg(`${res.contact.savedName} (${formatBDPhoneDisplay(res.contact.phone)}) added.`);
      onRefreshContacts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add contact.');
    } finally {
      setLoading(false);
    }
  }

  async function handleImportFromPhone() {
    setError(null);
    setSuccessMsg(null);
    try {
      const navContacts = (
        navigator as unknown as {
          contacts: {
            select: (
              props: string[],
              opts: { multiple: boolean },
            ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
          };
        }
      ).contacts;
      const picked = await navContacts.select(['name', 'tel'], { multiple: true });
      let addedCount = 0;
      for (const item of picked) {
        const rawTel = item.tel?.[0];
        if (!rawTel) continue;
        const normalized = normalizeBDPhone(rawTel);
        if (!normalized) continue;
        try {
          await apiRequest('/api/contacts', {
            method: 'POST',
            token,
            body: {
              phone: normalized,
              savedName: item.name?.[0] || undefined,
            },
          });
          addedCount += 1;
        } catch {
          // Skip unregistered
        }
      }
      onRefreshContacts();
      setSuccessMsg(
        addedCount > 0
          ? `Imported ${addedCount} registered Mishkat Wire Chat contact(s).`
          : 'None of the selected numbers are registered on Mishkat Wire Chat yet.',
      );
    } catch {
      setError('Phone contact picker cancelled or unavailable.');
    }
  }

  async function handleSaveEdit(contact: ContactEntry) {
    const trimmed = editingName.trim().slice(0, 60);
    if (!trimmed) {
      setError('Contact name cannot be empty.');
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      await apiRequest<{ contact: ContactEntry }>('/api/contacts', {
        method: 'POST',
        token,
        body: { phone: contact.phone, savedName: trimmed },
      });
      setEditingId(null);
      setEditingName('');
      setSuccessMsg(`Updated contact name to "${trimmed}".`);
      onRefreshContacts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update contact name.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(contactId: string) {
    await apiRequest(`/api/contacts/${contactId}`, { method: 'DELETE', token }).catch(() => {});
    onRefreshContacts();
  }

  async function handleToggleBlock(userId: string, block: boolean) {
    const res = await apiRequest<{ user: UserProfile }>(`/api/users/${userId}/block`, {
      method: 'POST',
      token,
      body: { block },
    });
    onUserUpdated(res.user);
    onRefreshContacts();
    setSuccessMsg(block ? 'Contact blocked.' : 'Contact unblocked.');
  }

  async function handleReport(userId: string, name: string) {
    await apiRequest(`/api/users/${userId}/report`, {
      method: 'POST',
      token,
      body: { reason: `Reported user ${name}` },
    });
    setSuccessMsg(`Report submitted for ${name}.`);
  }

  return (
    <div className="h-full overflow-y-auto mw-cosmic-bg text-slate-100 p-4 sm:p-8 pb-24 lg:pb-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Bangladeshi Contacts</h1>
            <p className="text-sm text-cyan-200/80 mt-0.5">
              কন্টাক্ট নম্বর বা @username দিয়ে যোগ করুন, কল/চ্যাট বা ব্লক-রিপোর্ট করুন।
            </p>
          </div>
          {supportsDevicePicker && (
            <button
              type="button"
              onClick={handleImportFromPhone}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-violet-400/40 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Smartphone className="w-4 h-4 text-cyan-300" />
              <span>Pick from Phone</span>
            </button>
          )}
        </div>

        <form onSubmit={handleAddContact} className="mw-neon-card rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-white">Add Registered BD Number or @username</h2>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/50 text-[0.8125rem] text-rose-200">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-[0.8125rem] text-emerald-200">
              {successMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[0.8125rem] font-medium text-slate-300 mb-1">
                BD Phone (+880) or @username
              </label>
              <input
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="01712345678 or @mishkat"
                className="w-full px-3.5 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label className="block text-[0.8125rem] font-medium text-slate-300 mb-1">
                Contact Name (Optional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g., Tanvir Ahmed"
                className="w-full px-3.5 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="min-h-[42px] px-5 py-2 rounded-xl mw-neon-btn disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{loading ? 'Checking & Saving...' : 'Verify & Add Contact'}</span>
          </button>
        </form>

        <div className="mw-neon-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Saved Contacts ({contacts.length})</h2>
          </div>

          {contacts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No saved contacts yet. Enter any registered Bangladeshi number above to add them.
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {contacts.map((c) => {
                const user = c.user;
                const isBlocked = currentUser.blockedUserIds.includes(c.contactUserId);
                const isOnline = Boolean(user?.canViewOnline && user?.isOnline);
                const lastSeenLabel =
                  !isOnline && user?.canViewLastSeen && user?.lastSeen
                    ? formatRelativeLastSeen(user.lastSeen)
                    : '';
                const isEditing = editingId === c.id;
                return (
                  <div
                    key={c.id}
                    className="p-4 flex items-center justify-between gap-3 hover:bg-white/5"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <Avatar
                        name={c.savedName}
                        avatarUrl={user?.avatarUrl}
                        isOnline={isOnline}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={60}
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveEdit(c);
                                } else if (e.key === 'Escape') {
                                  setEditingId(null);
                                  setEditingName('');
                                }
                              }}
                              autoFocus
                              className="w-full max-w-[220px] px-2.5 py-1 rounded-lg border border-cyan-400/60 bg-black/50 text-sm text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void handleSaveEdit(c)}
                              title="Save name"
                              className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditingName('');
                              }}
                              title="Cancel"
                              className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-white/10 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-[0.9375rem] font-semibold text-white truncate">
                            {c.savedName} {isBlocked ? '(Blocked)' : ''}
                          </div>
                        )}
                        <div className="text-[0.8125rem] font-mono-tabular text-slate-400 truncate">
                          {formatBDPhoneDisplay(c.phone)} · {getBDOperatorName(c.phone)}
                          {user?.username ? ` · @${user.username}` : ''}
                        </div>
                        {isOnline ? (
                          <div className="text-[0.75rem] font-medium text-emerald-400 mt-0.5">
                            Online
                          </div>
                        ) : lastSeenLabel ? (
                          <div className="text-[0.75rem] text-slate-400 mt-0.5 capitalize">
                            {lastSeenLabel}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                      {user && (
                        <>
                          <button
                            type="button"
                            onClick={() => onStartChat(user)}
                            title="Message"
                            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-cyan-300 hover:bg-white/10 cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartCall(user, 'audio')}
                            title="Audio Call"
                            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/10 cursor-pointer"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartCall(user, 'video')}
                            title="Video Call"
                            className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer"
                          >
                            <Video className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditModalContact(c)}
                        title="Edit contact"
                        className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-300 hover:text-cyan-300 hover:bg-white/10 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBlock(c.contactUserId, !isBlocked)}
                        title={isBlocked ? 'Unblock contact' : 'Block contact'}
                        className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center cursor-pointer ${
                          isBlocked
                            ? 'text-amber-400 bg-amber-500/15'
                            : 'text-slate-400 hover:text-amber-400'
                        }`}
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReport(c.contactUserId, c.savedName)}
                        title="Report contact"
                        className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-400 hover:text-orange-400 cursor-pointer"
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        title="Remove contact"
                        className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {editModalContact && (
        <SaveContactModal
          token={token}
          initialPhone={editModalContact.phone}
          initialName={editModalContact.savedName}
          peer={
            editModalContact.user
              ? { ...editModalContact.user, isContact: true, savedName: editModalContact.savedName }
              : null
          }
          mode="edit"
          onClose={() => setEditModalContact(null)}
          onSaved={(saved) => {
            setEditModalContact(null);
            setSuccessMsg(`Saved ${saved.savedName} to contacts.`);
            onRefreshContacts();
          }}
          onDeleted={async () => {
            const id = editModalContact.id;
            setEditModalContact(null);
            await handleDelete(id);
          }}
        />
      )}
    </div>
  );
}
