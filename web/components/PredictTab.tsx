'use client';

import { useState } from 'react';
import { ApiError, submitPrediction } from '@/lib/api';
import type {
  AuthUser,
  LeaderboardEntry,
  MatchInfo,
  PredictionItem,
  RunsBucket,
} from '@/lib/types';

interface PredictTabProps {
  match: MatchInfo | null;
  user: AuthUser | null;
  token: string | null;
  myPredictions: PredictionItem[];
  leaderboard: LeaderboardEntry[];
  loading: boolean;
  onOpenAuth: () => void;
  onPredictionCreated: () => void;
}

const BUCKETS: { value: RunsBucket; label: string; hint: string }[] = [
  { value: '0-5', label: '0 - 5 Runs', hint: 'Tight over' },
  { value: '6-10', label: '6 - 10 Runs', hint: 'Steady scoring' },
  { value: '11+', label: '11+ Runs', hint: 'Big over' },
];

export function PredictTab({
  match,
  user,
  token,
  myPredictions,
  leaderboard,
  loading,
  onOpenAuth,
  onPredictionCreated,
}: PredictTabProps) {
  const currentInnings = match?.status === 'innings_break' ? 2 : (match?.currentInnings ?? 1);
  const currentStartedOver =
    match?.status === 'innings_break'
      ? 0
      : Math.floor((match?.currentScore?.legalBalls ?? 0) / 6) + 1;
  const maxOvers = match?.oversLimit ?? 10;
  const nextOpenOver = Math.min(maxOvers, currentStartedOver + 1);

  const [selectedOver, setSelectedOver] = useState<number | null>(null);
  const [bucket, setBucket] = useState<RunsBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const targetOver =
    selectedOver !== null && selectedOver >= nextOpenOver && selectedOver <= maxOvers
      ? selectedOver
      : nextOpenOver;

  const alreadyPredicted = myPredictions.some(
    (p) => p.innings === currentInnings && p.over === targetOver
  );
  const canPredict = match && match.status !== 'completed' && currentStartedOver < maxOvers;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !match) {
      onOpenAuth();
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await submitPrediction(match._id, token, {
        innings: currentInnings,
        over: targetOver,
        bucket,
      });
      setFeedback({
        type: 'ok',
        text: `Locked in "${bucket}" for Innings ${currentInnings}, Over ${targetOver}!`,
      });
      onPredictionCreated();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to submit prediction';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Prediction Card */}
      <section className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Predict Next Over Runs</h2>
            <p className="text-xs text-slate-500">
              10 pts exact bucket · 3 pts adjacent · Locked once over starts
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
            Inn {currentInnings} · Over {targetOver}
          </span>
        </div>

        {!user ? (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-center">
            <p className="text-sm text-slate-700 mb-2">Sign in to submit over predictions and climb the leaderboard.</p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
            >
              Sign in / Sign up
            </button>
          </div>
        ) : !canPredict ? (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
            All overs in this innings have started. Next cycle opens shortly!
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="over-select" className="block text-xs font-semibold text-slate-700 mb-1">
                Choose upcoming over
              </label>
              <select
                id="over-select"
                value={targetOver}
                onChange={(e) => setSelectedOver(Number(e.target.value))}
                className="w-full sm:w-48 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
              >
                {Array.from({ length: maxOvers - nextOpenOver + 1 }, (_, idx) => nextOpenOver + idx).map(
                  (ov) => (
                    <option key={ov} value={ov}>
                      Innings {currentInnings} · Over {ov}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2" role="radiogroup" aria-label="Runs bucket">
              {BUCKETS.map((b) => {
                const active = bucket === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBucket(b.value)}
                    className={`p-2 sm:p-2.5 rounded-lg border text-center transition min-w-0 ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-bold">{b.label}</div>
                    <div className="text-[10px] sm:text-[11px] text-slate-500 truncate">{b.hint}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={submitting || alreadyPredicted}
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition disabled:opacity-50"
            >
              {alreadyPredicted
                ? `Already Predicted Over ${targetOver}`
                : submitting
                  ? 'Submitting...'
                  : `Lock Prediction (${bucket})`}
            </button>

            {feedback && (
              <p
                role="status"
                className={`text-xs font-medium px-3 py-2 rounded-lg ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </form>
        )}

        {/* My predictions */}
        {user && myPredictions.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Your Predictions (Current Match)
            </h3>
            <div className="flex flex-wrap gap-2">
              {myPredictions.map((p) => (
                <div
                  key={p._id}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs flex items-center gap-2"
                >
                  <span className="font-semibold text-slate-800">
                    Inn {p.innings} Ov {p.over}: {p.bucket}
                  </span>
                  {p.scored ? (
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold ${
                        p.points === 10
                          ? 'bg-emerald-600 text-white'
                          : p.points === 3
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      +{p.points} pts ({p.actualRuns}r)
                    </span>
                  ) : (
                    <span className="text-slate-400">Pending</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Leaderboard */}
      <section className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 mb-2">Live Leaderboard</h2>
        {loading && leaderboard.length === 0 ? (
          <p className="text-xs text-slate-500">Loading leaderboard...</p>
        ) : leaderboard.length === 0 ? (
          <p className="text-sm text-slate-500">No predictions yet. Be the first on the board!</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Fan</th>
                  <th className="py-2 pr-2 text-right">Exact</th>
                  <th className="py-2 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaderboard.map((row) => (
                  <tr
                    key={row.userId}
                    className={row.userId === user?.id ? 'bg-emerald-50/70 font-semibold' : ''}
                  >
                    <td className="py-2 pr-2 tabular-nums text-slate-500">{row.rank}</td>
                    <td className="py-2 pr-2 text-slate-900">{row.name}</td>
                    <td className="py-2 pr-2 text-right tabular-nums text-slate-600">{row.exactHits}</td>
                    <td className="py-2 text-right tabular-nums font-bold text-emerald-700">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
