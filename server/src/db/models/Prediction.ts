import mongoose, { Schema, type Document } from 'mongoose';
import type { RunsBucket } from '../../utils/cricket.js';

export interface IPrediction extends Document {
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
  createdAt: Date;
  updatedAt: Date;
}

const predictionSchema = new Schema<IPrediction>(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true },
    bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
    scored: { type: Boolean, default: false },
    points: { type: Number, default: 0 },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, enum: ['0-5', '6-10', '11+', null], default: null },
  },
  { timestamps: true }
);

// Enforce strictly one prediction per fan per over in a match cycle
predictionSchema.index(
  { matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, points: -1 });

export const Prediction = mongoose.model<IPrediction>('Prediction', predictionSchema);
