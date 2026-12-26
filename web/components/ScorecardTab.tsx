'use client';

import { useState } from 'react';
import type { MatchScorecard } from '@/lib/types';

interface ScorecardTabProps {
  scorecard: MatchScorecard | null;
  loading: boolean;
}

export function ScorecardTab({ scorecard, loading }: ScorecardTabProps) {
  const [selectedInnings, setSelectedInnings] = useState<1 | 2 | null>(null);

  if (loading && !scorecard) {
    return (
      <div className="p-6 rounded-xl bg-white border border-slate-200 text-center text-sm text-slate-500">
        Loading scorecard &amp; squads...
      </div>
    );
  }

  if (!scorecard) {
    return (
      <div className="p-6 rounded-xl bg-white border border-slate-200 text-center text-sm text-slate-500">
        Scorecard unavailable right now.
      </div>
    );
  }

  const activeInnings =
    selectedInnings && scorecard.inningsCards.some((c) => c.innings === selectedInnings)
      ? selectedInnings
      : scorecard.currentInnings;

  const card =
    scorecard.inningsCards.find((c) => c.innings === activeInnings) ??
    scorecard.inningsCards[0];

  const { striker, nonStriker, bowler } = scorecard.activePlayers;

  return (
    <div className="space-y-4">
      {/* Live at Crease */}
      <section className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="text-sm font-bold text-slate-900">At the Crease</h2>
          {scorecard.currentInnings === 2 && scorecard.requiredRunRate !== null && (
            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold tabular-nums">
              RRR: {scorecard.requiredRunRate.toFixed(2)} · Need {scorecard.runsNeeded} off{' '}
              {scorecard.ballsRemaining}b
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-semibold text-emerald-700">Striker</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">{striker.name}*</div>
            <div className="text-slate-600 tabular-nums mt-0.5">
              {striker.runs} ({striker.balls}) · {striker.fours}×4 · {striker.sixes}×6 · SR{' '}
              {striker.strikeRate}
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Non-Striker</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">{nonStriker.name}</div>
            <div className="text-slate-600 tabular-nums mt-0.5">
              {nonStriker.runs} ({nonStriker.balls}) · {nonStriker.fours}×4 · {nonStriker.sixes}×6 ·
              SR {nonStriker.strikeRate}
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Current Bowler</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">{bowler.name}</div>
            <div className="text-slate-600 tabular-nums mt-0.5">
              {bowler.wickets}/{bowler.runs} ({bowler.overs} ov) · Econ {bowler.economy.toFixed(2)}
            </div>
          </div>
        </div>
      </section>

      {/* Innings Switcher + Batting & Bowling Cards */}
      {card && (
        <section className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Innings {card.innings} Scorecard · {card.battingTeam}
            </h2>
            <div className="flex gap-1 p-1 rounded-lg bg-slate-100">
              {scorecard.inningsCards.map((inn) => (
                <button
                  key={inn.innings}
                  type="button"
                  onClick={() => setSelectedInnings(inn.innings)}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                    activeInnings === inn.innings
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Inn {inn.innings} ({inn.battingTeam.split(' ')[0]})
                </button>
              ))}
            </div>
          </div>

          {/* Batting Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-2">Batter</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 px-1.5 text-right">R</th>
                  <th className="py-2 px-1.5 text-right">B</th>
                  <th className="py-2 px-1.5 text-right">4s</th>
                  <th className="py-2 px-1.5 text-right">6s</th>
                  <th className="py-2 pl-1.5 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {card.batters.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-500">
                      Waiting for first delivery...
                    </td>
                  </tr>
                ) : (
                  card.batters.map((b) => {
                    const isCrease =
                      !b.isOut &&
                      card.innings === scorecard.currentInnings &&
                      (b.name === striker.name || b.name === nonStriker.name);
                    return (
                      <tr key={b.name} className={isCrease ? 'bg-emerald-50/60' : ''}>
                        <td className="py-2 pr-2 font-semibold text-slate-900 whitespace-nowrap">
                          {b.name}
                          {b.name === striker.name && card.innings === scorecard.currentInnings
                            ? '*'
                            : ''}
                        </td>
                        <td className="py-2 pr-2 text-slate-500 text-xs">
                          {b.isOut ? b.dismissal : 'not out'}
                        </td>
                        <td className="py-2 px-1.5 text-right font-bold tabular-nums text-slate-900">
                          {b.runs}
                        </td>
                        <td className="py-2 px-1.5 text-right tabular-nums text-slate-600">
                          {b.balls}
                        </td>
                        <td className="py-2 px-1.5 text-right tabular-nums text-slate-600">
                          {b.fours}
                        </td>
                        <td className="py-2 px-1.5 text-right tabular-nums text-slate-600">
                          {b.sixes}
                        </td>
                        <td className="py-2 pl-1.5 text-right tabular-nums text-slate-600">
                          {b.strikeRate.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Extras & Yet to Bat */}
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-wrap justify-between gap-2">
            <span>
              <strong>Extras:</strong> {card.extras.total} (wd {card.extras.wides}, nb{' '}
              {card.extras.noBalls}, b {card.extras.byes}, lb {card.extras.legByes})
            </span>
          </div>

          {card.yetToBat.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Yet to Bat
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {card.yetToBat.map((p) => (
                  <span
                    key={p}
                    className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs text-slate-700"
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>
          )}

          {card.fallOfWickets.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Fall of Wickets
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {card.fallOfWickets.map((f) => (
                  <span
                    key={`${f.wicket}-${f.overs}`}
                    className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800 tabular-nums"
                  >
                    {f.wicket}-{f.runs} ({f.batter}, {f.overs} ov)
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Bowling Table */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-2">
              Bowling · {card.bowlingTeam}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-2">Bowler</th>
                    <th className="py-2 px-1.5 text-right">O</th>
                    <th className="py-2 px-1.5 text-right">R</th>
                    <th className="py-2 px-1.5 text-right">W</th>
                    <th className="py-2 pl-1.5 text-right">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {card.bowlers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-500">
                        No overs bowled yet.
                      </td>
                    </tr>
                  ) : (
                    card.bowlers.map((bw) => {
                      const isActiveBowler =
                        card.innings === scorecard.currentInnings && bw.name === bowler.name;
                      return (
                        <tr key={bw.name} className={isActiveBowler ? 'bg-emerald-50/60' : ''}>
                          <td className="py-2 pr-2 font-semibold text-slate-900 whitespace-nowrap">
                            {bw.name}
                            {isActiveBowler ? ' *' : ''}
                          </td>
                          <td className="py-2 px-1.5 text-right tabular-nums text-slate-600">
                            {bw.overs}
                          </td>
                          <td className="py-2 px-1.5 text-right tabular-nums text-slate-600">
                            {bw.runs}
                          </td>
                          <td className="py-2 px-1.5 text-right font-bold tabular-nums text-emerald-700">
                            {bw.wickets}
                          </td>
                          <td className="py-2 pl-1.5 text-right tabular-nums text-slate-600">
                            {bw.economy.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Full Playing XI Squads */}
      <section className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 mb-3">Playing XI Squads</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {scorecard.squads.map((team) => {
            const bowlerSet = new Set(team.bowlers);
            return (
              <div key={team.shortName} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <h3 className="text-sm font-bold text-emerald-800 mb-2">
                  {team.name} ({team.shortName})
                </h3>
                <ol className="space-y-1 text-xs text-slate-700 list-decimal pl-4">
                  {team.players.map((p) => (
                    <li key={p} className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">{p}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500">
                        {bowlerSet.has(p) ? 'Bowl / All' : 'Batter'}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
