import React, { useState } from 'react';
import {
  Check,
  ListChecks,
  Megaphone,
  Plus,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import type { Channel } from '../types/chat';
import { apiRequest } from '../utils/api';
import { formatTimeShort } from '../utils/phone';
import { Avatar } from './BrandMark';

export function ChannelsView({
  token,
  currentUserId,
  channels,
  onRefresh,
}: {
  token: string;
  currentUserId: string;
  channels: Channel[];
  onRefresh: () => void;
}) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [postText, setPostText] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptA, setPollOptA] = useState('');
  const [pollOptB, setPollOptB] = useState('');
  const [showPollForm, setShowPollForm] = useState(false);

  const filtered = channels.filter(
    (c) =>
      !search.trim() ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.handle.toLowerCase().includes(search.toLowerCase()) ||
      c.description.toLowerCase().includes(search.toLowerCase()),
  );

  const activeChannel = channels.find((c) => c.id === selectedId) || null;

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ channel: Channel }>('/api/channels', {
        method: 'POST',
        token,
        body: { name, handle, description },
      });
      setShowCreate(false);
      setName('');
      setHandle('');
      setDescription('');
      setSelectedId(res.channel.id);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create channel.');
    }
  }

  async function handleFollow(channelId: string) {
    await apiRequest(`/api/channels/${channelId}/follow`, { method: 'POST', token });
    onRefresh();
  }

  async function handlePostUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChannel) return;
    if (!postText.trim() && !showPollForm) return;

    const poll =
      showPollForm && pollQuestion.trim() && pollOptA.trim() && pollOptB.trim()
        ? {
            question: pollQuestion.trim(),
            allowMultiple: false,
            options: [
              { id: crypto.randomUUID(), text: pollOptA.trim(), voterIds: [] },
              { id: crypto.randomUUID(), text: pollOptB.trim(), voterIds: [] },
            ],
          }
        : undefined;

    await apiRequest(`/api/channels/${activeChannel.id}/posts`, {
      method: 'POST',
      token,
      body: { text: postText.trim() || poll?.question || '', poll },
    });
    setPostText('');
    setPollQuestion('');
    setPollOptA('');
    setPollOptB('');
    setShowPollForm(false);
    onRefresh();
  }

  return (
    <div className="h-full flex flex-col lg:flex-row mw-cosmic-bg text-slate-100 overflow-hidden pb-20 lg:pb-0">
      {/* Directory Sidebar */}
      <section
        className={`${
          activeChannel ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-96 flex-col bg-[#06091A]/75 backdrop-blur-xl border-r border-violet-500/25 shrink-0`}
      >
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold text-white">Channel Directory</h1>
            <p className="text-[0.8125rem] text-cyan-200/80">Follow public updates &amp; polls</p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-3.5 py-2 rounded-xl mw-neon-btn text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create</span>
          </button>
        </div>

        <div className="p-3 border-b border-white/10">
          <div className="flex items-center gap-2 px-3 py-2.5 rounded-full bg-black/40 border border-violet-400/35">
            <Search className="w-4 h-4 text-cyan-300" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search channels by name or @handle..."
              className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/10">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-[0.8125rem] text-slate-400">
              No channels found. Create the first channel!
            </div>
          ) : (
            filtered.map((ch) => {
              const following = ch.followerIds.includes(currentUserId);
              return (
                <div
                  key={ch.id}
                  onClick={() => setSelectedId(ch.id)}
                  className={`p-4 flex items-center justify-between gap-3 cursor-pointer ${
                    activeChannel?.id === ch.id
                      ? 'bg-violet-500/20'
                      : 'hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={ch.name} avatarUrl={ch.avatarUrl} size="md" />
                    <div className="min-w-0">
                      <div className="text-[0.9375rem] font-semibold text-white truncate">
                        {ch.name}
                      </div>
                      <div className="text-[0.8125rem] text-slate-400 truncate">
                        @{ch.handle} · {ch.followerIds.length} followers
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleFollow(ch.id);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
                      following
                        ? 'bg-white/10 border border-white/20 text-slate-200'
                        : 'mw-neon-btn text-white'
                    }`}
                  >
                    {following ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Channel Feed */}
      <main className={`${activeChannel ? 'flex' : 'hidden lg:flex'} flex-1 flex-col min-w-0`}>
        {!activeChannel ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center text-slate-400">
            <Megaphone className="w-10 h-10 text-cyan-300 mb-3" />
            <h2 className="text-base font-bold text-white">Select a Channel</h2>
            <p className="text-xs max-w-sm mt-1">
              Discover public updates, react to posts, and vote in channel polls.
            </p>
          </div>
        ) : (
          <>
            <header className="h-16 px-5 bg-[#06091A]/90 backdrop-blur-xl border-b border-violet-500/25 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="lg:hidden text-xs font-semibold text-cyan-300 cursor-pointer"
                >
                  Back
                </button>
                <Avatar name={activeChannel.name} avatarUrl={activeChannel.avatarUrl} size="md" />
                <div className="min-w-0">
                  <div className="text-[0.9375rem] font-bold text-white truncate">
                    {activeChannel.name}
                  </div>
                  <div className="text-[0.8125rem] text-slate-400 flex items-center gap-1.5">
                    <span>@{activeChannel.handle}</span>
                    <span aria-hidden="true">·</span>
                    <Users className="w-3 h-3" />
                    <span>{activeChannel.followerIds.length} followers</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleFollow(activeChannel.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  activeChannel.followerIds.includes(currentUserId)
                    ? 'bg-white/10 border border-white/20 text-slate-200'
                    : 'mw-neon-btn text-white'
                }`}
              >
                {activeChannel.followerIds.includes(currentUserId) && (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>
                  {activeChannel.followerIds.includes(currentUserId) ? 'Following' : 'Follow'}
                </span>
              </button>
            </header>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activeChannel.posts.length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-500">
                  No updates posted in this channel yet.
                </div>
              ) : (
                activeChannel.posts.map((post) => (
                  <div
                    key={post.id}
                    className="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
                  >
                    <p className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                      {post.text}
                    </p>

                    {post.poll && (
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="text-xs font-bold">{post.poll.question}</div>
                        {post.poll.options.map((opt) => {
                          const voted = opt.voterIds.includes(currentUserId);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={async () => {
                                await apiRequest(
                                  `/api/channels/${activeChannel.id}/posts/${post.id}/vote`,
                                  {
                                    method: 'POST',
                                    token,
                                    body: { optionId: opt.id },
                                  },
                                );
                                onRefresh();
                              }}
                              className={`w-full px-3 py-2 rounded-lg border text-xs flex items-center justify-between cursor-pointer ${
                                voted
                                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 font-semibold'
                                  : 'border-slate-200 dark:border-slate-800'
                              }`}
                            >
                              <span>{opt.text}</span>
                              <span className="font-mono-tabular">{opt.voterIds.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5">
                        {['👍', '❤️', '🔥', '👏'].map((emoji) => {
                          const count = post.reactions[emoji]?.length || 0;
                          const reacted = post.reactions[emoji]?.includes(currentUserId);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={async () => {
                                await apiRequest(
                                  `/api/channels/${activeChannel.id}/posts/${post.id}/react`,
                                  {
                                    method: 'POST',
                                    token,
                                    body: { emoji },
                                  },
                                );
                                onRefresh();
                              }}
                              className={`px-2 py-1 rounded-lg text-xs cursor-pointer ${
                                reacted
                                  ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {emoji} {count > 0 ? count : ''}
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-xs font-mono-tabular text-slate-400">
                        {formatTimeShort(post.createdAt)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {activeChannel.adminIds.includes(currentUserId) && (
              <form
                onSubmit={handlePostUpdate}
                className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0"
              >
                {showPollForm && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Poll question"
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                    />
                    <input
                      type="text"
                      value={pollOptA}
                      onChange={(e) => setPollOptA(e.target.value)}
                      placeholder="Option 1"
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                    />
                    <input
                      type="text"
                      value={pollOptB}
                      onChange={(e) => setPollOptB(e.target.value)}
                      placeholder="Option 2"
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPollForm((p) => !p)}
                    className={`p-2.5 rounded-xl border cursor-pointer ${
                      showPollForm
                        ? 'border-emerald-600 text-emerald-700'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                    title="Attach Channel Poll"
                  >
                    <ListChecks className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={postText}
                    onChange={(e) => setPostText(e.target.value)}
                    placeholder="Post a channel update..."
                    className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Post</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </main>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateChannel}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Create Public Channel</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Channel Name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <input
              type="text"
              required
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@handle (e.g. dhakanews)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Channel description..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm resize-none"
            />
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Create Channel
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
