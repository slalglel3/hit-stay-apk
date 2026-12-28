import { describe, expect, it } from 'vitest';
import {
  SEAT_LAYOUT,
  formatSeatToastAction,
  getDynamicFanMargin,
  getFanTransform,
  getOpponentCardRows,
  getOpponentOverlapMargin,
  getPlayerCardSize,
  getSeatLayout,
  getShortSeatName,
} from '../utils/tableLayout';

function parsePct(value: string): number {
  return Number.parseFloat(value.replace('%', ''));
}

describe('tableLayout: symmetric arc seat layout', () => {
  it('matches locked coordinates and mirrors left/right symmetrically for 3p, 4p, and 5p', () => {
    // 3p (2 opponents)
    const l2 = getSeatLayout(2);
    expect(l2).toHaveLength(2);
    expect(parsePct(l2[0].left) + parsePct(l2[1].left)).toBeCloseTo(100, 5);
    expect(l2[0].top).toBe(l2[1].top);
    expect(l2[0].scale).toBe(l2[1].scale);
    expect(l2[0].compact).toBe(false);
    expect(l2[1].compact).toBe(false);

    // 4p (3 opponents): [left, top-center, right]
    const l3 = getSeatLayout(3);
    expect(l3).toHaveLength(3);
    expect(parsePct(l3[0].left) + parsePct(l3[2].left)).toBeCloseTo(100, 5);
    expect(l3[0].top).toBe(l3[2].top);
    expect(l3[0].scale).toBe(l3[2].scale);
    expect(parsePct(l3[1].left)).toBeCloseTo(50, 5);
    expect(l3[1].scale).toBeLessThan(l3[0].scale); // furthest seat slightly smaller

    // 5p (4 opponents): [top-left, bot-left, top-right, bot-right]
    const l4 = getSeatLayout(4);
    expect(l4).toHaveLength(4);
    expect(parsePct(l4[0].left) + parsePct(l4[2].left)).toBeCloseTo(100, 5);
    expect(l4[0].top).toBe(l4[2].top);
    expect(l4[0].scale).toBe(l4[2].scale);
    expect(parsePct(l4[1].left) + parsePct(l4[3].left)).toBeCloseTo(100, 5);
    expect(l4[1].top).toBe(l4[3].top);
    expect(l4[1].scale).toBe(l4[3].scale);
  });

  it('keeps depth scales within [0.85, 1.0] and provides safe fallbacks', () => {
    for (const key of [2, 3, 4]) {
      for (const spec of SEAT_LAYOUT[key]) {
        expect(spec.scale).toBeGreaterThanOrEqual(0.85);
        expect(spec.scale).toBeLessThanOrEqual(1.0);
      }
    }

    expect(getSeatLayout(0)).toEqual([]);
    expect(getSeatLayout(1)).toHaveLength(1);
    const l5 = getSeatLayout(5);
    expect(l5).toHaveLength(5);
    expect(parsePct(l5[0].left) + parsePct(l5[4].left)).toBeCloseTo(100, 5);
    for (const spec of l5) {
      expect(spec.scale).toBeGreaterThanOrEqual(0.85);
      expect(spec.scale).toBeLessThanOrEqual(1.0);
    }
  });
});

describe('tableLayout: player fan transforms', () => {
  it('produces exact symmetric angles for 3 and 4 cards and halves during CHOOSE_REVEAL', () => {
    const fan3 = [0, 1, 2].map((i) => getFanTransform(i, 3, false));
    expect(fan3.map((f) => f.rotateDeg)).toEqual([-5, 0, 5]);
    expect(fan3.every((f) => f.translateY >= 0)).toBe(true);
    expect(fan3[1].translateY).toBe(0);

    const reveal3 = [0, 1, 2].map((i) => getFanTransform(i, 3, true));
    expect(reveal3.map((f) => f.rotateDeg)).toEqual([-3, 0, 3]);

    const fan4 = [0, 1, 2, 3].map((i) => getFanTransform(i, 4, false));
    expect(fan4.map((f) => f.rotateDeg)).toEqual([-7, -2, 2, 7]);
    expect(fan4[0].marginLeft).toBe(0);
    expect(fan4[1].marginLeft).toBeLessThan(0);

    const reveal4 = [0, 1, 2, 3].map((i) => getFanTransform(i, 4, true));
    expect(reveal4[0].rotateDeg).toBeCloseTo(-3.5, 5);
    expect(reveal4[3].rotateDeg).toBeCloseTo(3.5, 5);
    expect(Math.abs(reveal4[0].rotateDeg)).toBeLessThan(Math.abs(fan4[0].rotateDeg));
  });

  it('stays symmetric around 0, keeps marginLeft >= -10px, and fits within 320px width for 1..7 cards', () => {
    for (let total = 1; total <= 7; total++) {
      const sizeTier = getPlayerCardSize(total);
      const cardW = sizeTier === 'lg' ? 62 : 48;
      const transforms = Array.from({ length: total }, (_, i) =>
        getFanTransform(i, total, false),
      );
      const revealTransforms = Array.from({ length: total }, (_, i) =>
        getFanTransform(i, total, true),
      );

      for (let i = 0; i < Math.floor(total / 2); i++) {
        expect(transforms[i].rotateDeg).toBeCloseTo(-transforms[total - 1 - i].rotateDeg, 5);
        expect(transforms[i].translateY).toBeCloseTo(transforms[total - 1 - i].translateY, 5);
        expect(Math.abs(revealTransforms[i].rotateDeg)).toBeLessThanOrEqual(
          Math.abs(transforms[i].rotateDeg),
        );
      }

      const totalWidth =
        cardW +
        transforms.slice(1).reduce((acc, t) => acc + Math.max(8, cardW + t.marginLeft), 0);
      expect(totalWidth).toBeLessThanOrEqual(320);
      expect(transforms[0].marginLeft).toBe(0);
      expect(transforms.every((t) => t.marginLeft >= -10)).toBe(true);
      expect(transforms.every((t) => t.translateY >= 0)).toBe(true);
    }
  });
});

describe('tableLayout: short names, card rows, and player card sizes', () => {
  it('strips parenthetical persona tags cleanly for seat display', () => {
    expect(getShortSeatName('여우(블러프)')).toBe('여우');
    expect(getShortSeatName('이성(확률)')).toBe('이성');
    expect(getShortSeatName('방패(신중)')).toBe('방패');
    expect(getShortSeatName('송곳(공격)')).toBe('송곳');
    expect(getShortSeatName('나')).toBe('나');
    expect(getShortSeatName('  ')).toBe('');
    expect(getShortSeatName('(태그)')).toBe('(태그)');
  });

  it('splits opponent cards into rows of max 3 (3+2 / 3+3 layout)', () => {
    expect(getOpponentCardRows([])).toEqual([]);
    expect(getOpponentCardRows([1, 2, 3])).toEqual([[1, 2, 3]]);
    expect(getOpponentCardRows([1, 2, 3, 4])).toEqual([[1, 2, 3], [4]]);
    expect(getOpponentCardRows([1, 2, 3, 4, 5])).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(getOpponentCardRows([1, 2, 3, 4, 5, 6])).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(getOpponentCardRows([1, 2, 3, 4, 5, 6, 7])).toEqual([
      [1, 2, 3],
      [4, 5, 6],
      [7],
    ]);
  });

  it('selects lg/md player card size tiers (retiring sm)', () => {
    expect(getPlayerCardSize(1)).toBe('lg');
    expect(getPlayerCardSize(3)).toBe('lg');
    expect(getPlayerCardSize(4)).toBe('md');
    expect(getPlayerCardSize(5)).toBe('md');
    expect(getPlayerCardSize(6)).toBe('md');
    expect(getPlayerCardSize(7)).toBe('md');
  });

  it('computes dynamic fan margins matching CardView widths (lg=62, md=48) with floor rounding', () => {
    expect(getDynamicFanMargin(1, 'lg', 332)).toBe(0);
    expect(getDynamicFanMargin(6, 'md', 332)).toBe(8);
    expect(getDynamicFanMargin(7, 'md', 332)).toBe(-1);
    expect(getDynamicFanMargin(8, 'md', 332)).toBe(-8);
    expect(getDynamicFanMargin(12, 'md', 332)).toBe(-16);

    // 360px inner content width (~322px) stays strictly <= availableWidthPx for 6/7/8 cards
    expect(getDynamicFanMargin(6, 'md', 322)).toBe(6);
    expect(getDynamicFanMargin(7, 'md', 322)).toBe(-3);
    expect(getDynamicFanMargin(8, 'md', 322)).toBe(-9);
    for (const count of [6, 7, 8]) {
      const margin = getDynamicFanMargin(count, 'md', 322);
      expect(48 * count + margin * (count - 1)).toBeLessThanOrEqual(322);
    }
  });

  it('strips player name prefixes for seat action toasts', () => {
    expect(formatSeatToastAction('방패(신중) 체크')).toBe('체크');
    expect(formatSeatToastAction('여우(블러프) 레이즈 5')).toBe('레이즈 5');
    expect(formatSeatToastAction('송곳(공격) HIT')).toBe('HIT');
    expect(formatSeatToastAction('이성(확률) 콜 2')).toBe('콜 2');
    expect(formatSeatToastAction('여우(블러프) 공개: 5')).toBe('공개: 5');
    expect(formatSeatToastAction('나 STAY')).toBe('STAY');
    expect(formatSeatToastAction('폴드')).toBe('폴드');
    expect(formatSeatToastAction('콜 2')).toBe('콜 2');
    expect(formatSeatToastAction('  ')).toBe('');
  });
});

describe('tableLayout: opponent card overlap', () => {
  it('uses 0 overlap for <=3 cards and keeps 4..6 cards compact inside seat bounds', () => {
    expect(getOpponentOverlapMargin(1, true)).toBe(0);
    expect(getOpponentOverlapMargin(3, true)).toBe(0);
    expect(getOpponentOverlapMargin(3, false)).toBe(0);

    for (const count of [4, 5, 6]) {
      const compactMargin = getOpponentOverlapMargin(count, true);
      expect(compactMargin).toBeLessThan(0);
      const compactWidth = 26 + (count - 1) * (26 + compactMargin);
      expect(compactWidth).toBeLessThanOrEqual(86);

      const normalMargin = getOpponentOverlapMargin(count, false);
      expect(normalMargin).toBeLessThan(0);
      const normalWidth = 30 + (count - 1) * (30 + normalMargin);
      expect(normalWidth).toBeLessThanOrEqual(98);
    }
  });
});
