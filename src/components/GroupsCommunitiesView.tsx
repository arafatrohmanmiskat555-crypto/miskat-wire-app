import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  Building2,
  Link2,
  Megaphone,
  MessageSquare,
  Plus,
  QrCode,
  Radio,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { BroadcastList, Community, ContactEntry, GroupChat } from '../types/chat';
import { apiRequest } from '../utils/api';
import { Avatar } from './BrandMark';

interface GroupsCommunitiesViewProps {
  token: string;
  currentUserId: string;
  groups: GroupChat[];
  communities: Community[];
  broadcasts: BroadcastList[];
  contacts: ContactEntry[];
  onRefresh: () => void;
  onOpenGroup: (group: GroupChat) => void;
  onOpenQrScanner: () => void;
}

export function GroupsCommunitiesView({
  token,
  currentUserId,
  groups,
  communities,
  broadcasts,
  contacts,
  onRefresh,
  onOpenGroup,
  onOpenQrScanner,
}: GroupsCommunitiesViewProps) {
  const [subTab, setSubTab] = useState<'groups' | 'communities' | 'broadcasts'>('groups');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [announcementOnly, setAnnouncementOnly] = useState(false);

  const [inviteInput, setInviteInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showCreateComm, setShowCreateComm] = useState(false);
  const [commName, setCommName] = useState('');
  const [commDesc, setCommDesc] = useState('');
  const [commGroups, setCommGroups] = useState<string[]>([]);

  const [showCreateBroadcast, setShowCreateBroadcast] = useState(false);
  const [bcName, setBcName] = useState('');
  const [bcRecipients, setBcRecipients] = useState<string[]>([]);
  const [bcTextById, setBcTextById] = useState<Record<string, string>>({});

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupName.trim()) return;
    const res = await apiRequest<{ group: GroupChat }>('/api/groups', {
      method: 'POST',
      token,
      body: {
        name: groupName.trim(),
        description: groupDesc.trim(),
        memberIds: selectedMembers,
        announcementOnly,
      },
    });
    setShowCreateGroup(false);
    setGroupName('');
    setGroupDesc('');
    setSelectedMembers([]);
    onRefresh();
    onOpenGroup(res.group);
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    const code = inviteInput.replace(/^mw-group:/, '').trim();
    if (!code) return;
    try {
      const res = await apiRequest<{ status: 'joined' | 'pending'; group: GroupChat }>(
        `/api/groups/join/${encodeURIComponent(code)}`,
        { method: 'POST', token },
      );
      setInviteInput('');
      setFeedback(
        res.status === 'pending'
          ? `Join request sent to ${res.group.name} admins for approval.`
          : `Joined group ${res.group.name}!`,
      );
      onRefresh();
      if (res.status === 'joined') onOpenGroup(res.group);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Invalid invite code.');
    }
  }

  async function handleCreateCommunity(e: React.FormEvent) {
    e.preventDefault();
    if (!commName.trim()) return;
    await apiRequest('/api/communities', {
      method: 'POST',
      token,
      body: { name: commName.trim(), description: commDesc.trim(), groupIds: commGroups },
    });
    setShowCreateComm(false);
    setCommName('');
    setCommDesc('');
    setCommGroups([]);
    onRefresh();
  }

  async function handleCreateBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!bcName.trim() || bcRecipients.length === 0) return;
    await apiRequest('/api/broadcasts', {
      method: 'POST',
      token,
      body: { name: bcName.trim(), recipientIds: bcRecipients },
    });
    setShowCreateBroadcast(false);
    setBcName('');
    setBcRecipients([]);
    onRefresh();
  }

  async function handleSendBroadcast(id: string) {
    const text = (bcTextById[id] || '').trim();
    if (!text) return;
    const res = await apiRequest<{ sentCount: number }>(`/api/broadcasts/${id}/send`, {
      method: 'POST',
      token,
      body: { text },
    });
    setBcTextById((p) => ({ ...p, [id]: '' }));
    setFeedback(`Broadcast sent to ${res.sentCount} recipient(s).`);
    onRefresh();
  }

  return (
    <div className="h-full overflow-y-auto mw-cosmic-bg text-slate-100 p-4 sm:p-8 pb-24 lg:pb-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">
              Groups, Communities &amp; Broadcasts
            </h1>
            <p className="text-sm text-cyan-200/80 mt-0.5">
              গ্রুপ চ্যাট, কমিউনিটি অ্যানাউন্সমেন্ট এবং ব্রডকাস্ট লিস্ট ম্যানেজ করুন।
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenQrScanner}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-violet-400/35 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-cyan-300" />
              <span>Scan QR</span>
            </button>
            <button
              type="button"
              onClick={() =>
                subTab === 'groups'
                  ? setShowCreateGroup(true)
                  : subTab === 'communities'
                    ? setShowCreateComm(true)
                    : setShowCreateBroadcast(true)
              }
              className="min-h-[40px] px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {subTab === 'groups'
                  ? 'New Group'
                  : subTab === 'communities'
                    ? 'New Community'
                    : 'New Broadcast'}
              </span>
            </button>
          </div>
        </div>

        {/* Sub Navigation */}
        <div className="grid grid-cols-3 gap-2 p-1 rounded-xl mw-neon-card">
          {(
            [
              ['groups', `Groups (${groups.length})`, Users],
              ['communities', `Communities (${communities.length})`, Building2],
              ['broadcasts', `Broadcasts (${broadcasts.length})`, Radio],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                subTab === id
                  ? 'mw-neon-btn text-white shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-xs text-emerald-200">
            {feedback}
          </div>
        )}

        {subTab === 'groups' && (
          <div className="space-y-5">
            <form
              onSubmit={handleJoinByCode}
              className="mw-neon-card rounded-2xl p-4 flex flex-col sm:flex-row gap-2.5"
            >
              <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-black/40 border border-violet-400/35">
                <Link2 className="w-4 h-4 text-cyan-300" />
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder="Paste Group Invite Code (e.g. a1b2c3d4e5f6)"
                  className="flex-1 bg-transparent text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold cursor-pointer"
              >
                Join Group
              </button>
            </form>

            <div className="mw-neon-card rounded-2xl divide-y divide-white/10">
              {groups.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  No groups yet. Click <strong>New Group</strong> or join with an invite link.
                </div>
              ) : (
                groups.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => onOpenGroup(grp)}
                    className="w-full p-4 flex items-center justify-between gap-4 hover:bg-white/5 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar name={grp.name} avatarUrl={grp.avatarUrl} size="md" />
                      <div className="min-w-0">
                        <div className="text-[0.9375rem] font-semibold text-white truncate">
                          {grp.name}
                        </div>
                        <div className="text-[0.8125rem] text-slate-400 truncate mt-0.5">
                          {grp.memberIds.length} members ·{' '}
                          {grp.announcementOnly ? 'Announcement Group' : grp.description || 'Group chat'}
                        </div>
                      </div>
                    </div>
                    <MessageSquare className="w-4 h-4 text-cyan-300 shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {subTab === 'communities' && (
          <div className="space-y-4">
            {communities.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
                Create a Community to organize multiple groups and send Community Announcements.
              </div>
            ) : (
              communities.map((comm) => {
                const isMuted = comm.mutedByIds.includes(currentUserId);
                const isCommAdmin = comm.adminIds.includes(currentUserId);
                const linkedGroups = groups.filter((g) => comm.groupIds.includes(g.id));
                const announcementGrp = groups.find((g) => g.id === comm.announcementGroupId);

                return (
                  <div
                    key={comm.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-700 text-white flex items-center justify-center">
                          <Building2 className="w-6 h-6" />
                        </div>
                        <div>
                          <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {comm.name}
                          </div>
                          <div className="text-[0.8125rem] text-slate-500">
                            {comm.memberIds.length} members · {comm.groupIds.length} groups ·{' '}
                            {isCommAdmin ? 'Admin' : 'Member'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/communities/${comm.id}/mute`, {
                            method: 'POST',
                            token,
                          });
                          onRefresh();
                        }}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {isMuted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                        <span>{isMuted ? 'Muted' : 'Notifications On'}</span>
                      </button>
                    </div>

                    {comm.description && (
                      <p className="text-[0.8125rem] text-slate-600 dark:text-slate-400">{comm.description}</p>
                    )}

                    {announcementGrp && (
                      <button
                        type="button"
                        onClick={() => onOpenGroup(announcementGrp)}
                        className="w-full p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          <Megaphone className="w-4 h-4" />
                          <span>Community Announcements</span>
                        </div>
                        <span className="text-xs text-emerald-700 dark:text-emerald-400">Open</span>
                      </button>
                    )}

                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-500">Community Groups</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {linkedGroups
                          .filter((g) => g.id !== comm.announcementGroupId)
                          .map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => onOpenGroup(g)}
                              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-600 flex items-center gap-2.5 text-left cursor-pointer"
                            >
                              <Avatar name={g.name} avatarUrl={g.avatarUrl} size="sm" />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold truncate">{g.name}</div>
                                <div className="text-xs text-slate-500">{g.memberIds.length} members</div>
                              </div>
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {subTab === 'broadcasts' && (
          <div className="space-y-4">
            {broadcasts.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
                Create a Broadcast List to send a message individually to multiple contacts at once.
              </div>
            ) : (
              broadcasts.map((bc) => (
                <div
                  key={bc.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {bc.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {bc.recipientIds.length} recipients
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/broadcasts/${bc.id}`, { method: 'DELETE', token });
                        onRefresh();
                      }}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={bcTextById[bc.id] || ''}
                      onChange={(e) => setBcTextById((p) => ({ ...p, [bc.id]: e.target.value }))}
                      placeholder="Write broadcast message..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleSendBroadcast(bc.id)}
                      className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Broadcast</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Create Group Modal */}
      {showCreateGroup && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Create New Group</h3>
              <button type="button" onClick={() => setShowCreateGroup(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group Name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <input
              type="text"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="Group Description (optional)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span>Announcement-only Group</span>
              <input
                type="checkbox"
                checked={announcementOnly}
                onChange={(e) => setAnnouncementOnly(e.target.checked)}
                className="accent-emerald-700 w-4 h-4"
              />
            </label>
            <div className="overflow-y-auto space-y-1 flex-1 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
              {contacts.map((c) => (
                <label key={c.id} className="flex items-center justify-between p-2 text-xs cursor-pointer">
                  <span>{c.savedName}</span>
                  <input
                    type="checkbox"
                    checked={selectedMembers.includes(c.contactUserId)}
                    onChange={() =>
                      setSelectedMembers((p) =>
                        p.includes(c.contactUserId)
                          ? p.filter((id) => id !== c.contactUserId)
                          : [...p, c.contactUserId],
                      )
                    }
                    className="accent-emerald-700 w-4 h-4"
                  />
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Create Group
            </button>
          </form>
        </div>
      )}

      {/* Create Community Modal */}
      {showCreateComm && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCommunity}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Create Community</h3>
              <button type="button" onClick={() => setShowCreateComm(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={commName}
              onChange={(e) => setCommName(e.target.value)}
              placeholder="Community Name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <textarea
              rows={2}
              value={commDesc}
              onChange={(e) => setCommDesc(e.target.value)}
              placeholder="Community purpose & rules"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm resize-none"
            />
            {groups.length > 0 && (
              <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-2 space-y-1">
                <div className="text-xs font-semibold text-slate-500 px-1">Include Groups</div>
                {groups.map((g) => (
                  <label key={g.id} className="flex items-center justify-between p-1.5 text-xs cursor-pointer">
                    <span>{g.name}</span>
                    <input
                      type="checkbox"
                      checked={commGroups.includes(g.id)}
                      onChange={() =>
                        setCommGroups((p) =>
                          p.includes(g.id) ? p.filter((id) => id !== g.id) : [...p, g.id],
                        )
                      }
                      className="accent-emerald-700 w-4 h-4"
                    />
                  </label>
                ))}
              </div>
            )}
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Create Community
            </button>
          </form>
        </div>
      )}

      {/* Create Broadcast Modal */}
      {showCreateBroadcast && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateBroadcast}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">New Broadcast List</h3>
              <button type="button" onClick={() => setShowCreateBroadcast(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={bcName}
              onChange={(e) => setBcName(e.target.value)}
              placeholder="Broadcast List Name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-2 space-y-1">
              {contacts.map((c) => (
                <label key={c.id} className="flex items-center justify-between p-1.5 text-xs cursor-pointer">
                  <span>{c.savedName}</span>
                  <input
                    type="checkbox"
                    checked={bcRecipients.includes(c.contactUserId)}
                    onChange={() =>
                      setBcRecipients((p) =>
                        p.includes(c.contactUserId)
                          ? p.filter((id) => id !== c.contactUserId)
                          : [...p, c.contactUserId],
                      )
                    }
                    className="accent-emerald-700 w-4 h-4"
                  />
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Save Broadcast List
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
