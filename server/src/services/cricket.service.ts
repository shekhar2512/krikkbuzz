import { Ball, type IBall } from '../db/models/Ball.js';
import { Match, type IMatch, type TeamInfo } from '../db/models/Match.js';
import {
  calcRunRate,
  formatOvers,
  isLegalDelivery,
  type ExtraType,
} from '../utils/cricket.js';

export interface SimulatedBallOverride {
  batterRuns?: number;
  extras?: number;
  extraType?: ExtraType;
  isWicket?: boolean;
  wicketType?: string | null;
}

export interface RecordedBallResult {
  ball: IBall;
  match: IMatch;
  overCompleted: boolean;
  inningsEnded: boolean;
  completedOverNumber: number;
  completedInnings: 1 | 2;
  completedCycle: number;
}

const DEMO_TEAMS: [TeamInfo, TeamInfo] = [
  {
    name: 'Mumbai Strikers',
    shortName: 'MUM',
    batters: [
      'R. Sharma', 'I. Kishan', 'S. Yadav', 'T. Varma', 'H. Pandya',
      'T. David', 'N. Wadhera', 'P. Chawla', 'J. Bumrah', 'G. Coetzee', 'A. Madhwal',
    ],
    bowlers: ['J. Bumrah', 'G. Coetzee', 'A. Madhwal', 'H. Pandya', 'P. Chawla'],
  },
  {
    name: 'Bengaluru Challengers',
    shortName: 'BLR',
    batters: [
      'V. Kohli', 'F. du Plessis', 'R. Patidar', 'G. Maxwell', 'C. Green',
      'D. Karthik', 'M. Lomror', 'K. Sharma', 'M. Siraj', 'Y. Dayal', 'L. Ferguson',
    ],
    bowlers: ['M. Siraj', 'Y. Dayal', 'L. Ferguson', 'G. Maxwell', 'K. Sharma'],
  },
];

// Serialize ball writes per matchId so timer + admin /simulate never race on lastSeq
const matchQueues = new Map<string, Promise<unknown>>();

function runExclusive<T>(matchId: string, task: () => Promise<T>): Promise<T> {
  const prev = matchQueues.get(matchId) ?? Promise.resolve();
  const next = prev.then(task, task);
  matchQueues.set(matchId, next.catch(() => undefined));
  return next;
}

export async function ensureDemoMatch(): Promise<IMatch> {
  const existing = await Match.findById('demo');
  if (existing) return existing;

  return Match.create({
    _id: 'demo',
    title: 'Mumbai Strikers vs Bengaluru Challengers',
    oversLimit: 10,
    status: 'live',
    cycle: 1,
    lastSeq: 0,
    currentInnings: 1,
    battingTeamIndex: 0,
    teams: DEMO_TEAMS,
    currentScore: { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 },
    innings1Score: null,
    target: null,
    resultText: null,
    strikerIndex: 0,
    nonStrikerIndex: 1,
    bowlerIndex: 0,
    nextBatterIndex: 2,
    paused: false,
  });
}

function pickRandomOutcome(): Required<SimulatedBallOverride> {
  const r = Math.random();
  if (r < 0.30) return { batterRuns: 0, extras: 0, extraType: 'none', isWicket: false, wicketType: null };
  if (r < 0.62) return { batterRuns: 1, extras: 0, extraType: 'none', isWicket: false, wicketType: null };
  if (r < 0.74) return { batterRuns: 2, extras: 0, extraType: 'none', isWicket: false, wicketType: null };
  if (r < 0.85) return { batterRuns: 4, extras: 0, extraType: 'none', isWicket: false, wicketType: null };
  if (r < 0.91) return { batterRuns: 6, extras: 0, extraType: 'none', isWicket: false, wicketType: null };
  if (r < 0.95) return { batterRuns: 0, extras: 1, extraType: 'wide', isWicket: false, wicketType: null };
  if (r < 0.97) return { batterRuns: 1, extras: 1, extraType: 'no_ball', isWicket: false, wicketType: null };

  const wicketTypes = ['caught', 'bowled', 'lbw', 'run out'];
  const wicketType = wicketTypes[Math.floor(Math.random() * wicketTypes.length)] ?? 'caught';
  return { batterRuns: 0, extras: 0, extraType: 'none', isWicket: true, wicketType };
}

function buildFallbackCommentary(
  batter: string,
  bowler: string,
  runs: number,
  extraType: ExtraType,
  isWicket: boolean,
  wicketType: string | null
): string {
  if (isWicket) return `OUT! ${bowler} strikes — ${batter} departs (${wicketType ?? 'out'})!`;
  if (extraType === 'wide') return `Wide signaled against ${bowler}, 1 extra run.`;
  if (extraType === 'no_ball') return `No-ball by ${bowler}! Free hit coming up.`;
  if (runs === 6) return `SIX! ${batter} launches ${bowler} into the stands!`;
  if (runs === 4) return `FOUR! Crisp boundary by ${batter} off ${bowler}.`;
  if (runs === 0) return `Dot ball — tight line from ${bowler} to ${batter}.`;
  return `${batter} picks up ${runs} run${runs > 1 ? 's' : ''} off ${bowler}.`;
}

export function recordNextBall(
  matchId: string,
  override?: SimulatedBallOverride
): Promise<RecordedBallResult> {
  return runExclusive(matchId, async () => {
    const match = await Match.findById(matchId);
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }

    if (match.status === 'completed') {
      match.cycle += 1;
      match.status = 'live';
      match.currentInnings = 1;
      match.battingTeamIndex = 0;
      match.currentScore = { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 };
      match.innings1Score = null;
      match.inningsSummaries = [];
      match.target = null;
      match.resultText = null;
      match.strikerIndex = 0;
      match.nonStrikerIndex = 1;
      match.bowlerIndex = 0;
      match.nextBatterIndex = 2;
    } else if (match.status === 'innings_break') {
      match.status = 'live';
      match.currentInnings = 2;
      match.battingTeamIndex = 1;
      match.currentScore = { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 };
      match.strikerIndex = 0;
      match.nonStrikerIndex = 1;
      match.bowlerIndex = 0;
      match.nextBatterIndex = 2;
    }

    const battingTeam = match.teams[match.battingTeamIndex] ?? match.teams[0];
    const bowlingTeam = match.teams[match.battingTeamIndex === 0 ? 1 : 0] ?? match.teams[1];

    const batter = battingTeam.batters[match.strikerIndex] ?? 'Batter';
    const nonStriker = battingTeam.batters[match.nonStrikerIndex] ?? 'Non-Striker';
    const bowler = bowlingTeam.bowlers[match.bowlerIndex % bowlingTeam.bowlers.length] ?? 'Bowler';

    const base = pickRandomOutcome();
    const extraType: ExtraType = override?.extraType ?? base.extraType;
    const isLegal = isLegalDelivery(extraType);
    const isWicket = override?.isWicket ?? base.isWicket;
    const wicketType = isWicket ? (override?.wicketType ?? base.wicketType ?? 'caught') : null;
    const batterRuns = override?.batterRuns ?? (isWicket ? 0 : base.batterRuns);
    const extras =
      override?.extras ?? (extraType === 'wide' || extraType === 'no_ball' ? 1 : base.extras);
    const totalBallRuns = batterRuns + extras;

    const prevLegalBalls = match.currentScore.legalBalls;
    const over = Math.floor(prevLegalBalls / 6) + 1;
    const ballInOver = (prevLegalBalls % 6) + 1;

    const newRuns = match.currentScore.runs + totalBallRuns;
    const newWickets = match.currentScore.wickets + (isWicket ? 1 : 0);
    const newLegalBalls = prevLegalBalls + (isLegal ? 1 : 0);

    if (isWicket) {
      if (newWickets < 10 && match.nextBatterIndex < battingTeam.batters.length) {
        match.strikerIndex = match.nextBatterIndex;
        match.nextBatterIndex += 1;
      }
    } else if (batterRuns % 2 === 1) {
      const tmp = match.strikerIndex;
      match.strikerIndex = match.nonStrikerIndex;
      match.nonStrikerIndex = tmp;
    }

    const overEndedByBalls = isLegal && newLegalBalls % 6 === 0;
    if (overEndedByBalls) {
      const tmp = match.strikerIndex;
      match.strikerIndex = match.nonStrikerIndex;
      match.nonStrikerIndex = tmp;
      match.bowlerIndex = (match.bowlerIndex + 1) % bowlingTeam.bowlers.length;
    }

    match.currentScore = {
      runs: newRuns,
      wickets: newWickets,
      legalBalls: newLegalBalls,
      overs: formatOvers(newLegalBalls),
      runRate: calcRunRate(newRuns, newLegalBalls),
    };

    const innings = match.currentInnings;
    const cycle = match.cycle;
    const maxLegalBalls = match.oversLimit * 6;
    let inningsEnded = false;

    if (innings === 1) {
      if (newWickets >= 10 || newLegalBalls >= maxLegalBalls) {
        inningsEnded = true;
        match.innings1Score = { ...match.currentScore };
        match.target = newRuns + 1;
        match.status = 'innings_break';
      }
    } else {
      const target = match.target ?? 9999;
      if (newRuns >= target) {
        inningsEnded = true;
        match.status = 'completed';
        match.resultText = `${battingTeam.name} won by ${10 - newWickets} wickets`;
      } else if (newWickets >= 10 || newLegalBalls >= maxLegalBalls) {
        inningsEnded = true;
        match.status = 'completed';
        if (newRuns === target - 1) {
          match.resultText = 'Match Tied!';
        } else {
          match.resultText = `${bowlingTeam.name} won by ${target - 1 - newRuns} runs`;
        }
      }
    }

    match.lastSeq += 1;
    const seq = match.lastSeq;
    await match.save();

    const commentary = buildFallbackCommentary(
      batter,
      bowler,
      totalBallRuns,
      extraType,
      isWicket,
      wicketType
    );

    const ball = await Ball.create({
      matchId: match._id,
      cycle,
      seq,
      innings,
      over,
      ballInOver,
      isLegal,
      runs: totalBallRuns,
      batterRuns,
      extras,
      extraType,
      isWicket,
      wicketType,
      batter,
      nonStriker,
      bowler,
      commentary,
      scorecard: {
        ...match.currentScore,
        innings,
        battingTeam: battingTeam.shortName,
        bowlingTeam: bowlingTeam.shortName,
        target: match.target,
        status: match.status,
        resultText: match.resultText,
      },
    });

    return {
      ball,
      match,
      overCompleted: overEndedByBalls || inningsEnded,
      inningsEnded,
      completedOverNumber: over,
      completedInnings: innings,
      completedCycle: cycle,
    };
  });
}
