import { describe, expect, it } from 'vitest';
import { buildFlightChipDenoms, decomposeChipAmount } from '../utils/chipDenom';

describe('chipDenom utilities', () => {
  it('handles 0, negative, decimal, NaN, and Infinity safely', () => {
    expect(decomposeChipAmount(0)).toEqual({ d10: 0, d5: 0, d1: 0 });
    expect(decomposeChipAmount(-1)).toEqual({ d10: 0, d5: 0, d1: 0 });
    expect(decomposeChipAmount(-999)).toEqual({ d10: 0, d5: 0, d1: 0 });
    expect(decomposeChipAmount(3.9)).toEqual({ d10: 0, d5: 0, d1: 3 });
    expect(decomposeChipAmount(17.8)).toEqual({ d10: 1, d5: 1, d1: 2 });
    expect(decomposeChipAmount(Number.NaN)).toEqual({ d10: 0, d5: 0, d1: 0 });
    expect(decomposeChipAmount(Number.POSITIVE_INFINITY)).toEqual({ d10: 0, d5: 0, d1: 0 });
    expect(decomposeChipAmount(Number.NEGATIVE_INFINITY)).toEqual({ d10: 0, d5: 0, d1: 0 });
  });

  it('decomposes exact 10/5/1 counts for representative chip amounts', () => {
    expect(decomposeChipAmount(1)).toEqual({ d10: 0, d5: 0, d1: 1 });
    expect(decomposeChipAmount(4)).toEqual({ d10: 0, d5: 0, d1: 4 });
    expect(decomposeChipAmount(5)).toEqual({ d10: 0, d5: 1, d1: 0 });
    expect(decomposeChipAmount(12)).toEqual({ d10: 1, d5: 0, d1: 2 });
    expect(decomposeChipAmount(37)).toEqual({ d10: 3, d5: 1, d1: 2 });
  });

  it('builds exact uncapped flight denom lists when count <= maxChips', () => {
    expect(buildFlightChipDenoms(0)).toEqual([]);
    expect(buildFlightChipDenoms(-5)).toEqual([]);
    expect(buildFlightChipDenoms(Number.NaN)).toEqual([]);
    expect(buildFlightChipDenoms(12, 8)).toEqual([10, 1, 1]);
    expect(buildFlightChipDenoms(37, 8)).toEqual([10, 10, 10, 5, 1, 1]);
    expect(buildFlightChipDenoms(10, 0)).toEqual([]);
    expect(buildFlightChipDenoms(10, -2)).toEqual([]);
  });

  it('caps flight denoms at maxChips preserving largest denominations first', () => {
    const d67 = buildFlightChipDenoms(67, 8);
    expect(d67).toHaveLength(8);
    expect(d67).toEqual([10, 10, 10, 10, 10, 10, 5, 1]);

    const d95 = buildFlightChipDenoms(95, 8);
    expect(d95).toHaveLength(8);
    expect(d95.every((d) => d === 10)).toBe(true);

    const d200 = buildFlightChipDenoms(200, 8);
    expect(d200).toHaveLength(8);
    expect(d200).toEqual([10, 10, 10, 10, 10, 10, 10, 10]);

    const d74 = buildFlightChipDenoms(74, 8);
    expect(d74).toHaveLength(8);
    expect(d74).toEqual([10, 10, 10, 10, 10, 10, 10, 1]);
  });
});
