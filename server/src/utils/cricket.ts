export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type RunsBucket = '0-5' | '6-10' | '11+';

export function isLegalDelivery(extraType: ExtraType): boolean {
  return extraType !== 'wide' && extraType !== 'no_ball';
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, legalBalls);
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInCurrent = safeBalls % 6;
  return `${completedOvers}.${ballsInCurrent}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((runs / (legalBalls / 6)).toFixed(2));
}

export function getRunsBucket(runsInOver: number): RunsBucket {
  if (runsInOver <= 5) return '0-5';
  if (runsInOver <= 10) return '6-10';
  return '11+';
}
