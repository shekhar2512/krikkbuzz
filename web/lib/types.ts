export type UserRole = 'fan' | 'admin';
export type RunsBucket = '0-5' | '6-10' | '11+';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface ScoreSummary {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface TeamInfo {
  name: string;
  shortName: string;
  batters: string[];
  bowlers: string[];
}

export interface InningsSummary {
  innings: 1 | 2;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  highlights: string[];
  createdAt?: string;
}

export interface MatchInfo {
  _id: string;
  title: string;
  oversLimit: number;
  status: 'live' | 'innings_break' | 'completed';
  cycle: number;
  lastSeq: number;
  currentInnings: 1 | 2;
  battingTeamIndex: 0 | 1;
  teams: [TeamInfo, TeamInfo];
  currentScore: ScoreSummary;
  innings1Score: ScoreSummary | null;
  inningsSummaries?: InningsSummary[];
  target: number | null;
  resultText: string | null;
  paused: boolean;
}

export interface BallEvent {
  type?: 'ball';
  seq: number;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  runs: number;
  batterRuns: number;
  extras: number;
  extraType: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  nonStriker: string;
  bowler: string;
  commentary: string;
  scorecard: ScoreSummary & {
    innings: 1 | 2;
    battingTeam: string;
    bowlingTeam: string;
    target: number | null;
    status: string;
    resultText: string | null;
  };
  createdAt: string;
}

export interface PredictionItem {
  _id: string;
  matchId: string;
  cycle: number;
  userId: string;
  userName: string;
  innings: 1 | 2;
  over: number;
  bucket: RunsBucket;
  scored: boolean;
  points: number;
  actualRuns: number | null;
  actualBucket: RunsBucket | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  totalPredictions: number;
  scoredPredictions: number;
  exactHits: number;
}

export interface ChatItem {
  _id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface BatterStat {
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

export interface BowlerStat {
  name: string;
  innings: 1 | 2;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

export interface InningsCardDetails {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  batters: BatterStat[];
  bowlers: BowlerStat[];
  yetToBat: string[];
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  fallOfWickets: Array<{
    wicket: number;
    batter: string;
    runs: number;
    overs: string;
  }>;
}

export interface MatchScorecard {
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
  activePlayers: {
    striker: {
      name: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      strikeRate: number;
    };
    nonStriker: {
      name: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      strikeRate: number;
    };
    bowler: {
      name: string;
      overs: string;
      runs: number;
      wickets: number;
      economy: number;
    };
  };
  squads: Array<{
    name: string;
    shortName: string;
    players: string[];
    bowlers: string[];
  }>;
  inningsCards: InningsCardDetails[];
}
