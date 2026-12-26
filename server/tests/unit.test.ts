import { describe, expect, it } from 'vitest';
import { calculatePredictionPoints } from '../src/services/prediction.service.js';
import {
  calcRunRate,
  formatOvers,
  getRunsBucket,
  isLegalDelivery,
} from '../src/utils/cricket.js';

describe('Cricket math helpers', () => {
  it('counts only legal deliveries for overs', () => {
    expect(isLegalDelivery('none')).toBe(true);
    expect(isLegalDelivery('bye')).toBe(true);
    expect(isLegalDelivery('leg_bye')).toBe(true);
    expect(isLegalDelivery('wide')).toBe(false);
    expect(isLegalDelivery('no_ball')).toBe(false);
  });

  it('formats overs accurately from legal ball count', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(14)).toBe('2.2');
  });

  it('calculates run rate accurately', () => {
    expect(calcRunRate(0, 0)).toBe(0);
    expect(calcRunRate(36, 18)).toBe(12);
    expect(calcRunRate(25, 14)).toBe(10.71);
  });

  it('maps over runs into the right bucket', () => {
    expect(getRunsBucket(0)).toBe('0-5');
    expect(getRunsBucket(5)).toBe('0-5');
    expect(getRunsBucket(6)).toBe('6-10');
    expect(getRunsBucket(10)).toBe('6-10');
    expect(getRunsBucket(11)).toBe('11+');
    expect(getRunsBucket(24)).toBe('11+');
  });
});

describe('Prediction scoring rules', () => {
  it('awards 10 for exact match, 3 for adjacent bucket, 0 otherwise', () => {
    expect(calculatePredictionPoints('0-5', '0-5')).toBe(10);
    expect(calculatePredictionPoints('6-10', '6-10')).toBe(10);
    expect(calculatePredictionPoints('11+', '11+')).toBe(10);

    expect(calculatePredictionPoints('0-5', '6-10')).toBe(3);
    expect(calculatePredictionPoints('6-10', '0-5')).toBe(3);
    expect(calculatePredictionPoints('6-10', '11+')).toBe(3);
    expect(calculatePredictionPoints('11+', '6-10')).toBe(3);

    expect(calculatePredictionPoints('0-5', '11+')).toBe(0);
    expect(calculatePredictionPoints('11+', '0-5')).toBe(0);
  });
});
