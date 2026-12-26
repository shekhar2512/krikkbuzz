'use client';

import type { ConnectionStatus } from '@/hooks/useMatchSocket';
import type { AuthUser, BallEvent, MatchInfo, MatchScorecard } from '@/lib/types';

interface ScoreboardHeaderProps {
  match: MatchInfo | null;
  scorecard: MatchScorecard | null;
  latestBall: BallEvent | null;
  recentBalls: BallEvent[];
  connectionStatus: ConnectionStatus;
  isOnline: boolean;
  wicketAlertsEnabled: boolean;
  notificationsSupported: boolean;
  onToggleWicketAlerts: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onSimulateStep: () => void;
  onTogglePause: () => void;
  simulating: boolean;
}

function getBallBadgeStyle(ball: BallEvent): { label: string; className: string } {
  if (ball.isWicket) {
    return { label: 'W', className: 'bg-rose-500 text-white border-rose-400' };
  }
  if (ball.extraType === 'wide') {
    return { label: `${ball.runs}Wd`, className: 'bg-purple-500/30 text-purple-100 border-purple-400/50' };
  }
  if (ball.extraType === 'no_ball') {
    return { label: `${ball.runs}Nb`, className: 'bg-purple-500/30 text-purple-100 border-purple-400/50' };
  }
  if (ball.batterRuns === 6) {
    return { label: '6', className: 'bg-amber-400 text-slate-950 border-amber-300 font-bold' };
  }
  if (ball.batterRuns === 4) {
    return { label: '4', className: 'bg-sky-400 text-slate-950 border-sky-300 font-bold' };
  }
  if (ball.runs === 0) {
    return { label: '•', className: 'bg-slate-700/80 text-slate-300 border-slate-600' };
  }
  return { label: String(ball.runs), className: 'bg-emerald-700/70 text-emerald-50 border-emerald-500/40' };
}

export function ScoreboardHeader({
  match,
  scorecard,
  latestBall,
  recentBalls,
  connectionStatus,
  isOnline,
  wicketAlertsEnabled,
  notificationsSupported,
  onToggleWicketAlerts,
  user,
  onOpenAuth,
  onLogout,
  onSimulateStep,
  onTogglePause,
  simulating,
}: ScoreboardHeaderProps) {
  const score = latestBall?.scorecard ?? match?.currentScore;
  const battingTeam =
    latestBall?.scorecard?.battingTeam ??
    (match ? match.teams[match.battingTeamIndex]?.shortName : 'MUM');
  const bowlingTeam =
    latestBall?.scorecard?.bowlingTeam ??
    (match ? match.teams[match.battingTeamIndex === 0 ? 1 : 0]?.shortName : 'BLR');
  const target = latestBall?.scorecard?.target ?? match?.target ?? null;
  const matchStatus = latestBall?.scorecard?.status ?? match?.status ?? 'live';
  const resultText = latestBall?.scorecard?.resultText ?? match?.resultText ?? null;
  const innings = latestBall?.scorecard?.innings ?? match?.currentInnings ?? 1;

  const oversLimit = match?.oversLimit ?? scorecard?.oversLimit ?? 10;
  const legalBalls = score?.legalBalls ?? 0;
  const runsNeeded =
    innings === 2 && target !== null ? Math.max(0, target - (score?.runs ?? 0)) : null;
  const ballsRemaining =
    innings === 2 && target !== null ? Math.max(0, oversLimit * 6 - legalBalls) : null;
  const requiredRunRate =
    runsNeeded !== null && ballsRemaining !== null
      ? ballsRemaining > 0
        ? (runsNeeded / (ballsRemaining / 6)).toFixed(2)
        : runsNeeded === 0
          ? '0.00'
          : '—'
      : null;

  const activeStriker = scorecard?.activePlayers.striker;
  const activeNonStriker = scorecard?.activePlayers.nonStriker;
  const activeBowler = scorecard?.activePlayers.bowler;

  const statusPill = {
    live: { text: 'LIVE', dot: 'bg-emerald-400 animate-pulse', bg: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30' },
    connecting: { text: 'CONNECTING', dot: 'bg-amber-400 animate-pulse', bg: 'bg-amber-500/20 text-amber-200 border-amber-400/30' },
    reconnecting: { text: 'RECONNECTING', dot: 'bg-amber-400 animate-ping', bg: 'bg-amber-500/20 text-amber-200 border-amber-400/30' },
    error: { text: 'RETRYING', dot: 'bg-rose-400', bg: 'bg-rose-500/20 text-rose-200 border-rose-400/30' },
  }[connectionStatus];

  return (
    <header className="sticky top-0 z-30 w-full overflow-hidden bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 text-white shadow-lg border-b border-emerald-800/40">
      <div className="max-w-3xl mx-auto px-3 py-2 sm:px-4 sm:py-3">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5 sm:mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-emerald-300">
              KRIKBUZZ
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                isOnline ? statusPill.bg : 'bg-slate-700/70 text-slate-200 border-slate-500/50'
              }`}
              aria-label={`Connection status: ${isOnline ? statusPill.text : 'OFFLINE'}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? statusPill.dot : 'bg-slate-400'}`} />
              {isOnline ? statusPill.text : 'OFFLINE'}
            </span>
            {notificationsSupported && (
              <button
                type="button"
                onClick={onToggleWicketAlerts}
                aria-pressed={wicketAlertsEnabled}
                title="Toggle wicket push notifications"
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition ${
                  wicketAlertsEnabled
                    ? 'bg-amber-400/20 text-amber-200 border-amber-400/50'
                    : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {wicketAlertsEnabled ? '🔔 Alerts On' : '🔕 Alerts'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {user?.role === 'admin' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onSimulateStep}
                  disabled={simulating}
                  className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
                >
                  {simulating ? '...' : '+1 Ball'}
                </button>
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs border border-slate-700"
                >
                  {match?.paused ? 'Resume' : 'Pause'}
                </button>
              </div>
            )}

            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs text-emerald-200 font-medium truncate max-w-[120px]">
                  {user.name} {user.role === 'admin' ? '(Admin)' : ''}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-2.5 py-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-400"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-white"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Main Score */}
        <p className="text-[11px] sm:text-xs text-slate-300 font-medium truncate">
          {match?.title ?? 'Loading match...'} · Inn {innings}
        </p>
        <div className="flex items-baseline justify-between gap-2 mt-0.5">
          <div className="flex items-baseline gap-2 min-w-0" aria-live="polite">
            <span className="text-xl sm:text-3xl font-black tracking-tight tabular-nums whitespace-nowrap">
              {battingTeam} {score ? `${score.runs}/${score.wickets}` : '0/0'}
            </span>
            <span className="text-xs sm:text-base font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
              ({score?.overs ?? '0.0'} ov)
            </span>
          </div>

          <div className="text-right text-xs text-slate-300 shrink-0 whitespace-nowrap">
            <span>
              CRR:{' '}
              <span className="font-bold text-white tabular-nums">
                {score?.runRate?.toFixed(2) ?? '0.00'}
              </span>
            </span>
            {innings === 1 && matchStatus !== 'innings_break' && (
              <span className="hidden sm:inline text-slate-400"> · vs {bowlingTeam}</span>
            )}
          </div>
        </div>

        {/* 2nd Innings Target / RRR or Innings Break strip (full width, never clips on mobile) */}
        {innings === 2 && target !== null && runsNeeded !== null && ballsRemaining !== null && (
          <div className="mt-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[11px] sm:text-xs font-semibold flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 tabular-nums">
            <span>
              Target {target} · Need {runsNeeded} off {ballsRemaining}b
            </span>
            {requiredRunRate !== null && (
              <span className="text-amber-300 font-bold">RRR: {requiredRunRate}</span>
            )}
          </div>
        )}
        {innings === 1 && matchStatus === 'innings_break' && target !== null && (
          <div className="mt-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[11px] sm:text-xs font-semibold tabular-nums">
            Innings Break · Target for {bowlingTeam}: {target}
          </div>
        )}

        {resultText && (
          <div className="mt-2 px-2.5 py-1 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold">
            {resultText}
          </div>
        )}

        {/* Active players (striker, non-striker, bowler) + last 6 balls */}
        <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            {activeStriker ? (
              <>
                <span className="text-white font-semibold tabular-nums">
                  {activeStriker.name}* {activeStriker.runs}({activeStriker.balls})
                </span>
                {activeNonStriker && (
                  <span className="text-slate-300 tabular-nums">
                    · {activeNonStriker.name} {activeNonStriker.runs}({activeNonStriker.balls})
                  </span>
                )}
                {activeBowler && (
                  <span className="text-emerald-300 tabular-nums">
                    | {activeBowler.name} {activeBowler.wickets}/{activeBowler.runs} ({activeBowler.overs})
                  </span>
                )}
              </>
            ) : latestBall ? (
              <>
                <span className="text-white font-semibold">{latestBall.batter}*</span>
                <span className="text-slate-300">· {latestBall.nonStriker}</span>
                <span className="text-emerald-300">| {latestBall.bowler}</span>
              </>
            ) : (
              <span>Waiting for first ball...</span>
            )}
          </div>

          <div className="flex items-center gap-1" aria-label="Last 6 deliveries">
            {recentBalls.slice(0, 6).reverse().map((b) => {
              const badge = getBallBadgeStyle(b);
              return (
                <span
                  key={b.seq}
                  className={`inline-flex items-center justify-center min-w-[24px] h-6 px-1 rounded-full text-[11px] border tabular-nums ${badge.className}`}
                  title={`Over ${b.over}.${b.ballInOver}: ${b.commentary}`}
                >
                  {badge.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
