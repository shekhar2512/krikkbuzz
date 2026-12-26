import mongoose, { Schema, type Document } from 'mongoose';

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
  createdAt: Date;
}

export interface IMatch extends Document<string> {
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
  inningsSummaries: InningsSummary[];
  target: number | null;
  resultText: string | null;
  strikerIndex: number;
  nonStrikerIndex: number;
  bowlerIndex: number;
  nextBatterIndex: number;
  paused: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const scoreSchema = new Schema<ScoreSummary>(
  {
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    overs: { type: String, default: '0.0' },
    runRate: { type: Number, default: 0 },
  },
  { _id: false }
);

const teamSchema = new Schema<TeamInfo>(
  {
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    batters: [{ type: String, required: true }],
    bowlers: [{ type: String, required: true }],
  },
  { _id: false }
);

const inningsSummarySchema = new Schema<InningsSummary>(
  {
    innings: { type: Number, enum: [1, 2], required: true },
    battingTeam: { type: String, required: true },
    runs: { type: Number, required: true },
    wickets: { type: Number, required: true },
    overs: { type: String, required: true },
    highlights: [{ type: String, required: true }],
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const matchSchema = new Schema<IMatch>(
  {
    _id: { type: String, required: true },
    title: { type: String, required: true },
    oversLimit: { type: Number, default: 10 },
    status: { type: String, enum: ['live', 'innings_break', 'completed'], default: 'live' },
    cycle: { type: Number, default: 1 },
    lastSeq: { type: Number, default: 0 },
    currentInnings: { type: Number, enum: [1, 2], default: 1 },
    battingTeamIndex: { type: Number, enum: [0, 1], default: 0 },
    teams: { type: [teamSchema], required: true },
    currentScore: { type: scoreSchema, default: () => ({}) },
    innings1Score: { type: scoreSchema, default: null },
    inningsSummaries: { type: [inningsSummarySchema], default: [] },
    target: { type: Number, default: null },
    resultText: { type: String, default: null },
    strikerIndex: { type: Number, default: 0 },
    nonStrikerIndex: { type: Number, default: 1 },
    bowlerIndex: { type: Number, default: 0 },
    nextBatterIndex: { type: Number, default: 2 },
    paused: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Match = mongoose.model<IMatch>('Match', matchSchema);
