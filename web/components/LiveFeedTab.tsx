'use client';

import type { BallEvent, InningsSummary } from '@/lib/types';

interface LiveFeedTabProps {
  balls: BallEvent[];
  inningsSummaries?: InningsSummary[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

function getOutcomeBadge(ball: BallEvent) {
  if (ball.isWicket) {
    return { text: 'W', cls: 'bg-rose-600 text-white' };
  }
  if (ball.extraType === 'wide') {
    return { text: `${ball.runs}WD`, cls: 'bg-purple-600 text-white' };
  }
  if (ball.extraType === 'no_ball') {
    return { text: `${ball.runs}NB`, cls: 'bg-purple-600 text-white' };
  }
  if (ball.batterRuns === 6) {
    return { text: '6', cls: 'bg-amber-500 text-slate-950 font-black' };
  }
  if (ball.batterRuns === 4) {
    return { text: '4', cls: 'bg-sky-500 text-white font-black' };
  }
  return { text: String(ball.runs), cls: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100' };
}

export function LiveFeedTab({
  balls,
  inningsSummaries = [],
  loading,
  error,
  onRetry,
}: LiveFeedTabProps) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading ball-by-ball feed">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-4 rounded-xl bg-white border border-slate-200 animate-pulse">
            <div className="h-4 w-32 bg-slate-200 rounded mb-2" />
            <div className="h-3 w-full bg-slate-100 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (error && balls.length === 0) {
    return (
      <div className="p-6 rounded-xl bg-rose-50 border border-rose-200 text-center">
        <p className="text-sm font-medium text-rose-800">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500"
        >
          Retry
        </button>
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="p-8 rounded-xl bg-white border border-slate-200 text-center text-slate-500 text-sm">
        Waiting for the next delivery... Updates stream automatically.
      </div>
    );
  }

  return (
    <div className="space-y-3" aria-live="polite">
      {inningsSummaries.length > 0 && (
        <div className="space-y-2">
          {inningsSummaries.map((summary) => (
            <section
              key={summary.innings}
              className="p-4 rounded-xl bg-gradient-to-br from-emerald-950 to-slate-900 text-white border border-emerald-700/50 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="text-sm font-bold text-emerald-300">
                  Innings {summary.innings} AI Highlights · {summary.battingTeam}
                </h2>
                <span className="text-xs font-bold tabular-nums text-amber-300">
                  {summary.runs}/{summary.wickets} ({summary.overs} ov)
                </span>
              </div>
              <ul className="space-y-1 text-xs text-slate-200 list-disc pl-4">
                {summary.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {balls.map((ball) => {
        const badge = getOutcomeBadge(ball);
        const highlight =
          ball.isWicket
            ? 'border-rose-300 bg-rose-50/60'
            : ball.batterRuns === 6
              ? 'border-amber-300 bg-amber-50/50'
              : ball.batterRuns === 4
                ? 'border-sky-300 bg-sky-50/40'
                : 'border-slate-200 bg-white';

        return (
          <article
            key={ball.seq}
            className={`p-3.5 rounded-xl border shadow-xs transition ${highlight}`}
          >
            <div className="flex items-start gap-3">
              <div className="flex flex-col items-center shrink-0">
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                  {ball.over - 1}.{ball.ballInOver}
                </span>
                <span
                  className={`mt-1 inline-flex items-center justify-center w-9 h-9 rounded-full text-xs font-bold tabular-nums ${badge.cls}`}
                >
                  {badge.text}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-800 truncate">
                    {ball.bowler} to {ball.batter}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">
                    #{ball.seq} · Inn {ball.innings}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-800 leading-snug">
                  {ball.commentary}
                </p>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
