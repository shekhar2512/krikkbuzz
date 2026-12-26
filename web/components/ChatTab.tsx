'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, sendChatMessage } from '@/lib/api';
import type { AuthUser, ChatItem } from '@/lib/types';

interface ChatTabProps {
  matchId: string;
  messages: ChatItem[];
  loading: boolean;
  user: AuthUser | null;
  token: string | null;
  onOpenAuth: () => void;
  onMessageSent?: (message: ChatItem) => void;
}

interface PendingChatItem {
  tempId: string;
  text: string;
}

export function ChatTab({
  matchId,
  messages,
  loading,
  user,
  token,
  onOpenAuth,
  onMessageSent,
}: ChatTabProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingItems, setPendingItems] = useState<PendingChatItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, pendingItems.length]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      onOpenAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setSending(true);
    setError(null);
    setText('');
    setPendingItems((prev) => [...prev, { tempId, text: trimmed }]);

    try {
      const res = await sendChatMessage(matchId, token, trimmed);
      setPendingItems((prev) => prev.filter((p) => p.tempId !== tempId));
      onMessageSent?.(res.message);
    } catch (err) {
      setPendingItems((prev) => prev.filter((p) => p.tempId !== tempId));
      setText(trimmed);
      if (err instanceof ApiError) {
        if (err.status === 422) {
          const reason =
            typeof err.details?.reason === 'string' ? ` (${err.details.reason})` : '';
          setError(`Blocked by AI moderation${reason}`);
        } else if (err.status === 429) {
          setError('Slow down! Max 5 messages per 10 seconds.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Could not send message.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="flex flex-col h-[calc(100dvh-265px)] min-h-[320px] max-h-[540px] rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
      <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Fan Stand Chat</h2>
          <p className="text-[11px] text-slate-500">AI-moderated · 5 msgs / 10s limit</p>
        </div>
        <span className="text-xs text-slate-500">{messages.length} msgs</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2" aria-live="polite">
        {loading && messages.length === 0 && pendingItems.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-6">Loading fan chat...</p>
        ) : messages.length === 0 && pendingItems.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-10">
            No messages yet. Start cheering for your team!
          </p>
        ) : (
          <>
            {messages.map((m) => {
              const isMe = m.userId === user?.id;
              return (
                <div
                  key={m._id}
                  className={`p-2.5 rounded-lg text-sm max-w-[88%] ${
                    isMe
                      ? 'ml-auto bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-900'
                  }`}
                >
                  <div className={`text-[11px] font-bold mb-0.5 ${isMe ? 'text-emerald-100' : 'text-emerald-700'}`}>
                    {m.userName}
                  </div>
                  <p className="break-words leading-snug">{m.text}</p>
                </div>
              );
            })}
            {pendingItems.map((p) => (
              <div
                key={p.tempId}
                className="p-2.5 rounded-lg text-sm max-w-[88%] ml-auto bg-emerald-600/75 text-white border border-emerald-400/50"
              >
                <div className="text-[11px] font-bold mb-0.5 text-emerald-100 flex items-center gap-1.5">
                  <span>{user?.name ?? 'You'}</span>
                  <span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span className="font-normal text-[10px]">Sending...</span>
                </div>
                <p className="break-words leading-snug">{p.text}</p>
              </div>
            ))}
          </>
        )}
        <div ref={endRef} />
      </div>

      <div className="p-3 border-t border-slate-200 bg-slate-50">
        {error && (
          <p
            role="alert"
            className="mb-2 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
          >
            {error}
          </p>
        )}

        {!user ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            Sign in to join Fan Chat
          </button>
        ) : (
          <form onSubmit={handleSend} className="flex gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Chat message
            </label>
            <input
              id="chat-input"
              type="text"
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Say something nice about the match..."
              className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="shrink-0 px-3.5 sm:px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-50"
            >
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
