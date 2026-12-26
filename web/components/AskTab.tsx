'use client';

import { useState } from 'react';
import { ApiError, askMatch } from '@/lib/api';

interface AskTabProps {
  matchId: string;
}

interface QaTurn {
  id: string;
  question: string;
  answer: string;
  isError?: boolean;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current score and run rate?',
  'Who has taken the most wickets?',
  'Who won the toss?',
];

export function AskTab({ matchId }: AskTabProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QaTurn[]>([]);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setQuestion('');
    try {
      const { answer } = await askMatch(matchId, trimmed);
      setHistory((prev) => [
        { id: `${Date.now()}`, question: trimmed, answer },
        ...prev,
      ]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to reach AI analyst.';
      setHistory((prev) => [
        { id: `${Date.now()}`, question: trimmed, answer: msg, isError: true },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">Ask the Match (Grounded AI)</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-3">
          Answers strictly from stored match balls — never invents stats and refuses unrecorded info.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(question);
          }}
          className="flex gap-2"
        >
          <label htmlFor="ask-input" className="sr-only">
            Ask a question about the match
          </label>
          <input
            id="ask-input"
            type="text"
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Who is the top scorer?"
            className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold disabled:opacity-50"
          >
            {loading ? 'Thinking...' : 'Ask'}
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5 mt-3">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => submitQuestion(s)}
              className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 text-xs text-slate-700 transition"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {history.length === 0 ? (
        <div className="p-6 rounded-xl bg-white border border-slate-200 text-center text-sm text-slate-500">
          Tap a suggestion or ask any question about live match stats.
        </div>
      ) : (
        <div className="space-y-2.5" aria-live="polite">
          {history.map((item) => (
            <article
              key={item.id}
              className={`p-4 rounded-xl border ${
                item.isError
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-white border-slate-200'
              }`}
            >
              <p className="text-xs font-bold text-emerald-700">Q: {item.question}</p>
              <p className="mt-1.5 text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                {item.answer}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
