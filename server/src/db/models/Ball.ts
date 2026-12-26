import mongoose, { Schema, type Document } from 'mongoose';
import type { ExtraType } from '../../utils/cricket.js';
import type { ScoreSummary } from './Match.js';

export interface IBall extends Document {
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  runs: number;
  batterRuns: number;
  extras: number;
  extraType: ExtraType;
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
  createdAt: Date;
}

const ballSchema = new Schema<IBall>(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    seq: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    isLegal: { type: Boolean, required: true },
    runs: { type: Number, required: true },
    batterRuns: { type: Number, required: true },
    extras: { type: Number, required: true },
    extraType: {
      type: String,
      enum: ['none', 'wide', 'no_ball', 'bye', 'leg_bye'],
      default: 'none',
    },
    isWicket: { type: Boolean, default: false },
    wicketType: { type: String, default: null },
    batter: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    commentary: { type: String, default: '' },
    scorecard: {
      runs: Number,
      wickets: Number,
      legalBalls: Number,
      overs: String,
      runRate: Number,
      innings: Number,
      battingTeam: String,
      bowlingTeam: String,
      target: { type: Number, default: null },
      status: String,
      resultText: { type: String, default: null },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });

export const Ball = mongoose.model<IBall>('Ball', ballSchema);
