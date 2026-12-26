import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { Ball, type IBall } from '../db/models/Ball.js';
import { Match, type InningsSummary } from '../db/models/Match.js';
import { calcRunRate, formatOvers } from '../utils/cricket.js';

let client: GoogleGenAI | null = null;

const GEMINI_TIMEOUT_MS = 7000;

function withTimeout<T>(promise: Promise<T>, ms = GEMINI_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Gemini timeout after ${ms}ms`)), ms)
    ),
  ]);
}

function getAiClient(): GoogleGenAI | null {
  if (!env.GEMINI_API_KEY) return null;
  if (!client) {
    client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return client;
}

const LOCAL_BLOCKLIST = [
  /\bfuck(?:ing|er|ed)?\b/i,
  /\bshit(?:ty|head)?\b/i,
  /\bbitch(?:es)?\b/i,
  /\basshole\b/i,
  /\bbastard\b/i,
  /\bmotherfucker\b/i,
  /\bbc\b/i,
  /\bmc\b/i,
  /\bmadarchod\b/i,
  /\bbhenchod\b/i,
  /\bchutiya\b/i,
  /\bkill yourself\b/i,
  /\bkys\b/i,
  /\bslut\b/i,
  /\bwhore\b/i,
];

export interface ModerationResult {
  allowed: boolean;
  reason: string;
}

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  for (const pattern of LOCAL_BLOCKLIST) {
    if (pattern.test(trimmed)) {
      return { allowed: false, reason: 'Abusive or profane language detected' };
    }
  }

  const ai = getAiClient();
  if (!ai) {
    return { allowed: true, reason: 'ok' };
  }

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Classify this live cricket fan chat message:\n"""${trimmed}"""`,
        config: {
          responseMimeType: 'application/json',
          systemInstruction:
            'You are a strict chat moderator for a public live cricket fan room. ' +
            'Block hate speech, slurs, profanity, harassment, personal attacks, threats, or sexually explicit content. ' +
            'Allow normal sports excitement, cheering, and mild criticism of plays (e.g. "terrible shot", "what a drop"). ' +
            'Respond ONLY with JSON: {"allowed": boolean, "reason": string}.',
        },
      })
    );

    const raw = response.text?.trim();
    if (!raw) return { allowed: true, reason: 'ok' };

    const parsed = JSON.parse(raw) as Partial<ModerationResult>;
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason: typeof parsed.reason === 'string' && parsed.reason ? parsed.reason : 'Moderation check',
      };
    }
  } catch (err) {
    console.warn('Gemini moderation fallback (allowing clean local check):', err);
  }

  return { allowed: true, reason: 'ok' };
}

export async function generateBallCommentary(ball: IBall): Promise<string> {
  const ai = getAiClient();
  if (!ai) return ball.commentary;

  const ballData = {
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    batterRuns: ball.batterRuns,
    extras: ball.extras,
    extraType: ball.extraType,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    score: `${ball.scorecard.battingTeam} ${ball.scorecard.runs}/${ball.scorecard.wickets} (${ball.scorecard.overs} ov)`,
  };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Ball event JSON:\n${JSON.stringify(ballData)}`,
      config: {
        maxOutputTokens: 60,
        systemInstruction:
          'You are a crisp live cricket TV commentator. Write ONE exciting sentence (max 20 words) describing ONLY the given ball JSON. ' +
          'Do NOT invent any shot type, fielding position, speed, or stat not implied by the JSON; stick strictly to the players, runs, extras, wicket, and score provided.',
      },
    });

    const line = response.text?.trim().replace(/\s+/g, ' ');
    if (line) return line;
  } catch (err) {
    console.warn('Gemini commentary fallback:', err);
  }

  return ball.commentary;
}

interface BatterStat {
  name: string;
  innings: 1 | 2;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
}

interface BowlerStat {
  name: string;
  innings: 1 | 2;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

interface ActiveBatterSummary {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
}

interface ActiveBowlerSummary {
  name: string;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

interface ExtrasBreakdown {
  total: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
}

interface FallOfWicketItem {
  wicket: number;
  batter: string;
  runs: number;
  overs: string;
}

export interface InningsCardDetails {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  batters: BatterStat[];
  bowlers: BowlerStat[];
  yetToBat: string[];
  extras: ExtrasBreakdown;
  fallOfWickets: FallOfWicketItem[];
}

export interface MatchFacts {
  matchId: string;
  title: string;
  status: string;
  cycle: number;
  oversLimit: number;
  currentInnings: 1 | 2;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  currentScore: {
    battingTeam: string;
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
  };
  innings1Score: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  } | null;
  activePlayers: {
    striker: ActiveBatterSummary;
    nonStriker: ActiveBatterSummary;
    bowler: ActiveBowlerSummary;
  };
  squads: Array<{
    name: string;
    shortName: string;
    players: string[];
    bowlers: string[];
  }>;
  inningsCards: InningsCardDetails[];
  totalBallsRecordedInCycle: number;
  batters: BatterStat[];
  bowlers: BowlerStat[];
  topScorer: BatterStat | null;
  topWicketTaker: BowlerStat | null;
  last6Balls: Array<{
    seq: number;
    innings: number;
    overBall: string;
    batter: string;
    bowler: string;
    runs: number;
    extraType: string;
    isWicket: boolean;
  }>;
}

export async function computeMatchFacts(matchId: string): Promise<MatchFacts | null> {
  const match = await Match.findById(matchId).lean();
  if (!match) return null;

  const balls = await Ball.find({ matchId, cycle: match.cycle })
    .sort({ seq: 1 })
    .lean();

  const batterMap = new Map<string, BatterStat>();
  const bowlerMap = new Map<string, BowlerStat>();
  const extrasByInnings: Record<1 | 2, ExtrasBreakdown> = {
    1: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    2: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
  };
  const fowByInnings: Record<1 | 2, FallOfWicketItem[]> = { 1: [], 2: [] };
  const battingOrderByInnings: Record<1 | 2, string[]> = { 1: [], 2: [] };

  for (const b of balls) {
    const batKey = `${b.innings}:${b.batter}`;
    if (!batterMap.has(batKey)) {
      battingOrderByInnings[b.innings].push(b.batter);
    }
    const bat = batterMap.get(batKey) ?? {
      name: b.batter,
      innings: b.innings,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      isOut: false,
      dismissal: null,
    };

    bat.runs += b.batterRuns;
    if (b.extraType !== 'wide') {
      bat.balls += 1;
    }
    if (b.batterRuns === 4) bat.fours += 1;
    if (b.batterRuns === 6) bat.sixes += 1;
    if (b.isWicket) {
      bat.isOut = true;
      bat.dismissal = `${b.wicketType ?? 'out'} b ${b.bowler}`;
      fowByInnings[b.innings].push({
        wicket: b.scorecard.wickets,
        batter: b.batter,
        runs: b.scorecard.runs,
        overs: b.scorecard.overs,
      });
    }
    bat.strikeRate = bat.balls > 0 ? Number(((bat.runs / bat.balls) * 100).toFixed(1)) : 0;
    batterMap.set(batKey, bat);

    if (b.extras > 0) {
      const ex = extrasByInnings[b.innings];
      ex.total += b.extras;
      if (b.extraType === 'wide') ex.wides += b.extras;
      else if (b.extraType === 'no_ball') ex.noBalls += b.extras;
      else if (b.extraType === 'bye') ex.byes += b.extras;
      else if (b.extraType === 'leg_bye') ex.legByes += b.extras;
    }

    const bowlKey = `${b.innings}:${b.bowler}`;
    const bowl = bowlerMap.get(bowlKey) ?? {
      name: b.bowler,
      innings: b.innings,
      legalBalls: 0,
      overs: '0.0',
      runs: 0,
      wickets: 0,
      economy: 0,
    };
    if (b.isLegal) bowl.legalBalls += 1;
    if (b.extraType !== 'bye' && b.extraType !== 'leg_bye') {
      bowl.runs += b.runs;
    }
    if (b.isWicket && b.wicketType !== 'run out') {
      bowl.wickets += 1;
    }
    bowl.overs = formatOvers(bowl.legalBalls);
    bowl.economy = calcRunRate(bowl.runs, bowl.legalBalls);
    bowlerMap.set(bowlKey, bowl);
  }

  const batters = [...batterMap.values()].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const bowlers = [...bowlerMap.values()].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
  const battingTeam = match.teams[match.battingTeamIndex] ?? match.teams[0];
  const bowlingTeam = match.teams[match.battingTeamIndex === 0 ? 1 : 0] ?? match.teams[1];

  const strikerName = battingTeam.batters[match.strikerIndex] ?? 'Striker';
  const nonStrikerName = battingTeam.batters[match.nonStrikerIndex] ?? 'Non-Striker';
  const bowlerName =
    bowlingTeam.bowlers[match.bowlerIndex % bowlingTeam.bowlers.length] ?? 'Bowler';

  const strikerStat = batterMap.get(`${match.currentInnings}:${strikerName}`);
  const nonStrikerStat = batterMap.get(`${match.currentInnings}:${nonStrikerName}`);
  const bowlerStat = bowlerMap.get(`${match.currentInnings}:${bowlerName}`);

  const runsNeeded =
    match.currentInnings === 2 && match.target !== null
      ? Math.max(0, match.target - match.currentScore.runs)
      : null;
  const ballsRemaining =
    match.currentInnings === 2 && match.target !== null
      ? Math.max(0, match.oversLimit * 6 - match.currentScore.legalBalls)
      : null;
  const requiredRunRate =
    runsNeeded !== null && ballsRemaining !== null
      ? ballsRemaining > 0
        ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2))
        : runsNeeded === 0
          ? 0
          : null
      : null;

  const buildInningsCard = (inn: 1 | 2): InningsCardDetails => {
    const batTeam = match.teams[inn === 1 ? 0 : 1] ?? match.teams[0];
    const bowlTeam = match.teams[inn === 1 ? 1 : 0] ?? match.teams[1];
    const order = battingOrderByInnings[inn];
    const innBatters = order
      .map((name) => batterMap.get(`${inn}:${name}`))
      .filter((x): x is BatterStat => Boolean(x));

    // Include active striker/non-striker at crease even if 0 balls faced yet
    if (inn === match.currentInnings && match.status !== 'innings_break') {
      for (const activeName of [strikerName, nonStrikerName]) {
        if (!innBatters.some((b) => b.name === activeName)) {
          innBatters.push({
            name: activeName,
            innings: inn,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            strikeRate: 0,
            isOut: false,
            dismissal: null,
          });
        }
      }
    }

    const battedNames = new Set(innBatters.map((b) => b.name));
    const yetToBat = batTeam.batters.filter((name) => !battedNames.has(name));
    const innBowlers = [...bowlerMap.values()].filter((b) => b.innings === inn);

    return {
      innings: inn,
      battingTeam: batTeam.name,
      bowlingTeam: bowlTeam.name,
      batters: innBatters,
      bowlers: innBowlers,
      yetToBat,
      extras: extrasByInnings[inn],
      fallOfWickets: fowByInnings[inn],
    };
  };

  const inningsCards: InningsCardDetails[] = [buildInningsCard(1)];
  if (match.currentInnings === 2 || balls.some((b) => b.innings === 2)) {
    inningsCards.push(buildInningsCard(2));
  }

  const last6Balls = balls.slice(-6).map((b) => ({
    seq: b.seq,
    innings: b.innings,
    overBall: `${b.over}.${b.ballInOver}`,
    batter: b.batter,
    bowler: b.bowler,
    runs: b.runs,
    extraType: b.extraType,
    isWicket: b.isWicket,
  }));

  return {
    matchId: match._id,
    title: match.title,
    status: match.status,
    cycle: match.cycle,
    oversLimit: match.oversLimit,
    currentInnings: match.currentInnings,
    target: match.target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    resultText: match.resultText,
    currentScore: {
      battingTeam: battingTeam.name,
      runs: match.currentScore.runs,
      wickets: match.currentScore.wickets,
      legalBalls: match.currentScore.legalBalls,
      overs: match.currentScore.overs,
      runRate: match.currentScore.runRate,
    },
    innings1Score: match.innings1Score
      ? {
          runs: match.innings1Score.runs,
          wickets: match.innings1Score.wickets,
          overs: match.innings1Score.overs,
          runRate: match.innings1Score.runRate,
        }
      : null,
    activePlayers: {
      striker: {
        name: strikerName,
        runs: strikerStat?.runs ?? 0,
        balls: strikerStat?.balls ?? 0,
        fours: strikerStat?.fours ?? 0,
        sixes: strikerStat?.sixes ?? 0,
        strikeRate: strikerStat?.strikeRate ?? 0,
      },
      nonStriker: {
        name: nonStrikerName,
        runs: nonStrikerStat?.runs ?? 0,
        balls: nonStrikerStat?.balls ?? 0,
        fours: nonStrikerStat?.fours ?? 0,
        sixes: nonStrikerStat?.sixes ?? 0,
        strikeRate: nonStrikerStat?.strikeRate ?? 0,
      },
      bowler: {
        name: bowlerName,
        overs: bowlerStat?.overs ?? '0.0',
        runs: bowlerStat?.runs ?? 0,
        wickets: bowlerStat?.wickets ?? 0,
        economy: bowlerStat?.economy ?? 0,
      },
    },
    squads: match.teams.map((t) => ({
      name: t.name,
      shortName: t.shortName,
      players: t.batters,
      bowlers: t.bowlers,
    })),
    inningsCards,
    totalBallsRecordedInCycle: balls.length,
    batters,
    bowlers,
    topScorer: batters[0] ?? null,
    topWicketTaker: bowlers[0] ?? null,
    last6Balls,
  };
}

function deterministicFallbackAnswer(facts: MatchFacts, question: string): string {
  const q = question.trim().toLowerCase();
  if (/^(hi+|hello+|hey+|hei+|namaste|hola)[!.\s]*$/i.test(q)) {
    return `Hi! ${facts.currentScore.battingTeam} is ${facts.currentScore.runs}/${facts.currentScore.wickets} (${facts.currentScore.overs} ov). Ask me about top scorers, bowlers, target, or recent balls!`;
  }
  if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest')) {
    if (!facts.topScorer) return 'No batting stats are available yet in the current match.';
    const t = facts.topScorer;
    return `${t.name} is the top scorer with ${t.runs} runs off ${t.balls} balls (${t.fours} fours, ${t.sixes} sixes).`;
  }
  if (q.includes('wicket') || q.includes('best bowler')) {
    if (!facts.topWicketTaker) return 'No bowling stats are available yet in the current match.';
    const b = facts.topWicketTaker;
    return `${b.name} leads the bowling with ${b.wickets} wicket(s) for ${b.runs} runs in ${b.overs} overs.`;
  }
  if (q.includes('score') || q.includes('run rate') || q.includes('over')) {
    const s = facts.currentScore;
    return `${s.battingTeam} is ${s.runs}/${s.wickets} in ${s.overs} overs (run rate ${s.runRate}).`;
  }
  return 'The stored match data cannot answer that question. Ask about current score, run rate, batters, bowlers, or recent balls.';
}

export async function answerMatchQuestion(matchId: string, question: string): Promise<string> {
  const facts = await computeMatchFacts(matchId);
  if (!facts) {
    throw new Error('Match not found');
  }

  if (facts.totalBallsRecordedInCycle === 0) {
    return 'No balls have been recorded yet in this match cycle, so there are no match stats available to answer this question.';
  }

  if (/^(hi+|hello+|hey+|hei+|namaste|hola)[!.\s]*$/i.test(question.trim())) {
    return deterministicFallbackAnswer(facts, question);
  }

  const ai = getAiClient();
  if (!ai) {
    return deterministicFallbackAnswer(facts, question);
  }

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-3.6-flash',
        contents: `MATCH_FACTS:\n${JSON.stringify(facts)}\n\nQUESTION: ${question.trim()}`,
        config: {
          maxOutputTokens: 220,
          systemInstruction:
            'You are Krikbuzz Live Match Analyst. Answer the user question strictly and ONLY from the provided MATCH_FACTS JSON. ' +
            'NEVER invent, guess, estimate, or pull numbers/players from outside knowledge (such as career averages, toss winner, weather, venue, or future predictions). ' +
            'Every stat, score, or player name you output must exist in MATCH_FACTS. ' +
            'If the MATCH_FACTS JSON does not contain enough data to answer the question, explicitly refuse by stating that the stored match data does not have that information.',
        },
      })
    );

    const answer = response.text?.trim();
    if (answer) return answer;
  } catch (err) {
    console.warn('Gemini Ask fallback:', err);
  }

  return deterministicFallbackAnswer(facts, question);
}

function buildFallbackInningsHighlights(params: {
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  topBatter: BatterStat | null;
  topBowler: BowlerStat | null;
  boundaries: number;
}): string[] {
  const h1 = `${params.battingTeam} finished on ${params.runs}/${params.wickets} in ${params.overs} overs (RR ${params.runRate}).`;
  const h2 = params.topBatter
    ? `${params.topBatter.name} led the batting with ${params.topBatter.runs} runs off ${params.topBatter.balls} balls.`
    : `Steady team batting effort with ${params.boundaries} total boundaries.`;
  const h3 = params.topBowler
    ? `${params.topBowler.name} topped the bowling with ${params.topBowler.wickets} wicket(s) for ${params.topBowler.runs} runs.`
    : `Disciplined bowling display kept the scoring rate at ${params.runRate}.`;
  return [h1, h2, h3];
}

export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  innings: 1 | 2
): Promise<InningsSummary | null> {
  const match = await Match.findById(matchId).lean();
  if (!match || match.cycle !== cycle) return null;
  if (match.inningsSummaries?.some((s) => s.innings === innings)) return null;

  const facts = await computeMatchFacts(matchId);
  if (!facts) return null;

  const balls = await Ball.find({ matchId, cycle, innings }).sort({ seq: 1 }).lean();
  if (balls.length === 0) return null;

  const lastBall = balls[balls.length - 1]!;
  const battingTeamObj = match.teams[innings === 1 ? 0 : 1] ?? match.teams[0];
  const battingTeam = battingTeamObj.name;
  const runs = lastBall.scorecard.runs;
  const wickets = lastBall.scorecard.wickets;
  const overs = lastBall.scorecard.overs;
  const runRate = lastBall.scorecard.runRate;

  const inningsBatters = facts.batters.filter((b) => b.innings === innings);
  const inningsBowlers = facts.bowlers.filter((b) => b.innings === innings);
  const topBatter = inningsBatters[0] ?? null;
  const topBowler = inningsBowlers[0] ?? null;
  const boundaries = balls.filter((b) => b.batterRuns === 4 || b.batterRuns === 6).length;

  let highlights = buildFallbackInningsHighlights({
    battingTeam,
    runs,
    wickets,
    overs,
    runRate,
    topBatter,
    topBowler,
    boundaries,
  });

  const ai = getAiClient();
  if (ai) {
    const inningsFacts = {
      innings,
      battingTeam,
      runs,
      wickets,
      overs,
      runRate,
      boundaries,
      batters: inningsBatters,
      bowlers: inningsBowlers,
    };
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.6-flash',
        contents: `INNINGS_FACTS:\n${JSON.stringify(inningsFacts)}`,
        config: {
          responseMimeType: 'application/json',
          maxOutputTokens: 220,
          systemInstruction:
            'You are a cricket match summarizer. Write EXACTLY 3 concise highlight bullet strings (max 18 words each) summarizing this completed innings. ' +
            'Use ONLY numbers and player names present in INNINGS_FACTS. Never invent stats or players. ' +
            'Respond ONLY with JSON: {"highlights": ["...", "...", "..."]}.',
        },
      });
      const raw = response.text?.trim();
      if (raw) {
        const parsed = JSON.parse(raw) as { highlights?: unknown };
        if (
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length >= 3 &&
          parsed.highlights.slice(0, 3).every((h) => typeof h === 'string' && h.trim().length > 0)
        ) {
          highlights = parsed.highlights.slice(0, 3).map((h) => String(h).trim());
        }
      }
    } catch (err) {
      console.warn('Gemini innings summary fallback:', err);
    }
  }

  const summary: InningsSummary = {
    innings,
    battingTeam,
    runs,
    wickets,
    overs,
    highlights,
    createdAt: new Date(),
  };

  await Match.updateOne(
    { _id: matchId, cycle, 'inningsSummaries.innings': { $ne: innings } },
    { $push: { inningsSummaries: summary } }
  );

  return summary;
}
