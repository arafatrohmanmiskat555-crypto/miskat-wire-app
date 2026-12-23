import React, { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Users,
  Video,
} from 'lucide-react';
import type { CallLink, CallRecord, GroupChat, PublicUserView } from '../types/chat';
import { apiRequest } from '../utils/api';
import { formatBDPhoneDisplay, formatDuration, formatTimeShort } from '../utils/phone';
import { Avatar } from './BrandMark';

interface CallsViewProps {
  token: string;
  calls: CallRecord[];
  callLinks: CallLink[];
  groups: GroupChat[];
  onStartCall: (peer: PublicUserView, type: 'audio' | 'video') => void;
  onStartGroupCall: (group: GroupChat, type: 'audio' | 'video') => void;
  onRefresh: () => void;
}

export function CallsView({
  token,
  calls,
  callLinks,
  groups,
  onStartCall,
  onStartGroupCall,
  onRefresh,
}: CallsViewProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [linkMsg, setLinkMsg] = useState<string | null>(null);

  async function handleCreateLink(callType: 'audio' | 'video') {
    const res = await apiRequest<{ callLink: CallLink }>('/api/calls/links', {
      method: 'POST',
      token,
      body: { callType },
    });
    setLinkMsg(`Created ${callType} call link code: ${res.callLink.code}`);
    onRefresh();
  }

  async function handleJoinLink(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    try {
      const res = await apiRequest<{ callLink: CallLink; creator: PublicUserView | null }>(
        `/api/calls/links/${encodeURIComponent(joinCode.trim())}/join`,
        { method: 'POST', token },
      );
      if (res.creator) {
        onStartCall(res.creator, res.callLink.callType);
      } else {
        setLinkMsg('Call link found, creator unavailable.');
      }
      setJoinCode('');
    } catch (err) {
      setLinkMsg(err instanceof Error ? err.message : 'Call link not found.');
    }
  }

  return (
    <div className="h-full overflow-y-auto mw-cosmic-bg text-slate-100 p-4 sm:p-8 pb-24 lg:pb-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">
            Calls, Group Calls &amp; Call Links
          </h1>
          <p className="text-sm text-cyan-200/80 mt-0.5">
            অডিও/ভিডিও কল হিস্ট্রি, গ্রুপ কল এবং শেয়ারেবল কল লিংক।
          </p>
        </div>

        {/* Call Links */}
        <section className="mw-neon-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Link2 className="w-4 h-4 text-cyan-300" />
              <span>Call Links</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCreateLink('audio')}
                className="px-3 py-1.5 rounded-xl border border-violet-400/35 bg-white/5 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer hover:bg-white/10"
              >
                <Phone className="w-3.5 h-3.5 text-cyan-300" />
                <span>Voice Link</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateLink('video')}
                className="px-3 py-1.5 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Video Link</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleJoinLink} className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Enter Call Link Code (e.g., mw-1a2b3c4d)"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-violet-400/35 bg-black/40 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold cursor-pointer"
            >
              Join
            </button>
          </form>

          {linkMsg && <p className="text-xs text-cyan-300">{linkMsg}</p>}

          {callLinks.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {callLinks.slice(0, 5).map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-mono font-semibold">{l.code}</span>
                    <span className="text-slate-500"> · {l.callType} link</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(l.code);
                      setCopiedCode(l.code);
                      setTimeout(() => setCopiedCode(null), 1500);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode === l.code ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>Copy</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Quick Group Voice & Video Calls */}
        {groups.length > 0 && (
          <section className="mw-neon-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Users className="w-4 h-4 text-cyan-300" />
              <span>Group Calls</span>
            </div>
            <div className="divide-y divide-white/10">
              {groups.map((grp) => (
                <div key={grp.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={grp.name} avatarUrl={grp.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{grp.name}</div>
                      <div className="text-xs text-slate-400">{grp.memberIds.length} members</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onStartGroupCall(grp, 'audio')}
                      className="p-2 rounded-xl border border-white/15 bg-white/5 text-cyan-300 hover:bg-white/10 cursor-pointer"
                      title="Group Voice Call"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartGroupCall(grp, 'video')}
                      className="p-2 rounded-xl border border-white/15 bg-white/5 text-cyan-300 hover:bg-white/10 cursor-pointer"
                      title="Group Video Call"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Call History */}
        <div className="mw-neon-card rounded-2xl overflow-hidden">
          {calls.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No audio or video calls yet. Open any chat or contact to start a WebRTC call.
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {calls.map((call) => {
                const isMissed = call.status === 'missed' && call.direction === 'incoming';
                const peerName = call.groupName || call.peer?.name || 'Unknown User';
                const peerPhone = call.peer?.phone || '';

                return (
                  <div
                    key={call.id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar name={peerName} avatarUrl={call.peer?.avatarUrl} size="md" />
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isMissed ? 'text-rose-400' : 'text-white'
                          }`}
                        >
                          {peerName}
                        </div>
                        <div className="flex items-center gap-2 text-[0.8125rem] text-slate-400 mt-0.5">
                          {call.status === 'missed' || call.status === 'rejected' ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          ) : call.direction === 'outgoing' ? (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <PhoneIncoming className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          )}
                          <span className="capitalize">{call.status}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{formatTimeShort(call.startedAt)}</span>
                          {call.durationSeconds ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">{formatDuration(call.durationSeconds)}</span>
                            </>
                          ) : null}
                        </div>
                        {peerPhone && (
                          <div className="text-xs font-mono-tabular text-slate-400">
                            {formatBDPhoneDisplay(peerPhone)}
                          </div>
                        )}
                      </div>
                    </div>

                    {call.peer && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartCall(call.peer!, 'audio')}
                          aria-label="Call back with audio"
                          className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(call.peer!, 'video')}
                          aria-label="Call back with video"
                          className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
