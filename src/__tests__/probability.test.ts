import { describe, expect, it } from 'vitest';
import { DECK_COMPOSITION, createSeededRng } from '../game/deck';
import { createMatch } from '../game/engine';
import {
  estimateOpponentSumDistribution,
  getNextHitStats,
  getRemainingCountsForViewer,
} from '../game/probability';
import { CARD_VALUES, type Card, type CardValue, type GameState } from '../game/types';

function makeCard(id: string, value: CardValue, revealed = false, source: 'initial' | 'hit' = 'initial'): Card {
  return { id, value, revealed, source };
}

function buildControlledState(): GameState {
  const base = createMatch(
    { playerCount: 3, startingChips: 30, difficulty: 'master', endMode: 'last_standing' },
    createSeededRng(77),
  );
  return {
    ...base,
    phase: 'HIT_STAY',
    limit: 8,
    players: [
      {
        ...base.players[0],
        hand: [
          makeCard('h-1', 4, true),
          makeCard('h-2', 2, false),
          makeCard('h-3', 1, false),
        ], // sum = 7
      },
      {
        ...base.players[1],
        hand: [
          makeCard('a1-1', 5, true),
          makeCard('a1-2', 6, false), // private!
          makeCard('a1-3', 3, false), // private!
        ],
      },
      {
        ...base.players[2],
        folded: true,
        hand: [
          makeCard('a2-1', 7, true),
          makeCard('a2-2', -1, false), // private even though folded!
          makeCard('a2-3', 2, false),  // private even though folded!
        ],
      },
    ],
  };
}

describe('probability & zero-leakage isolation', () => {
  it('never leaks opponent private cards (active or folded)', () => {
    const s1 = buildControlledState();
    const s2: GameState = {
      ...s1,
      players: s1.players.map((p, idx) => {
        if (idx === 1) {
          return {
            ...p,
            hand: [
              makeCard('a1-1', 5, true),
              makeCard('a1-2', -1, false),
              makeCard('a1-3', -1, false),
            ],
          };
        }
        if (idx === 2) {
          return {
            ...p,
            folded: true,
            hand: [
              makeCard('a2-1', 7, true),
              makeCard('a2-2', 6, false),
              makeCard('a2-3', 5, false),
            ],
          };
        }
        return p;
      }),
    };

    const viewerId = s1.players[0].id;
    expect(getRemainingCountsForViewer(s1, viewerId)).toEqual(
      getRemainingCountsForViewer(s2, viewerId),
    );
    expect(getNextHitStats(s1, viewerId)).toEqual(getNextHitStats(s2, viewerId));
    expect(estimateOpponentSumDistribution(s1, viewerId, s1.players[1].id)).toEqual(
      estimateOpponentSumDistribution(s2, viewerId, s2.players[1].id),
    );
  });

  it('computes exact hand-verified remaining counts and hit probabilities', () => {
    const s = buildControlledState();
    const viewerId = s.players[0].id;
    const counts = getRemainingCountsForViewer(s, viewerId);

    // Subtracted: viewer (4,2,1) + p1 revealed (5) + p2 revealed (7) = 5 cards removed -> 30 remain
    expect(counts[7]).toBe(DECK_COMPOSITION[7] - 1); // 0
    expect(counts[6]).toBe(DECK_COMPOSITION[6]);     // 2
    expect(counts[5]).toBe(DECK_COMPOSITION[5] - 1); // 2
    expect(counts[4]).toBe(DECK_COMPOSITION[4] - 1); // 3
    expect(counts[3]).toBe(DECK_COMPOSITION[3]);     // 5
    expect(counts[2]).toBe(DECK_COMPOSITION[2] - 1); // 5
    expect(counts[1]).toBe(DECK_COMPOSITION[1] - 1); // 6
    expect(counts[-1]).toBe(DECK_COMPOSITION[-1]);   // 7

    const total = CARD_VALUES.reduce((acc, v) => acc + counts[v], 0);
    expect(total).toBe(30);

    const stats = getNextHitStats(s, viewerId);
    // Viewer sum = 7, limit = 8
    // Bust: 2,3,4,5,6,7 -> 5 + 5 + 3 + 2 + 2 + 0 = 17
    // Exact: 1 -> 6
    // Safe: -1, 1 -> 7 + 6 = 13
    // Improve (strictly higher & <= 8): 1 -> 6
    // Expected next value: (0*7 + 2*6 + 2*5 + 3*4 + 5*3 + 5*2 + 6*1 + 7*(-1)) / 30 = 58 / 30
    expect(stats.totalRemaining).toBe(30);
    expect(stats.currentSum).toBe(7);
    expect(stats.limit).toBe(8);
    expect(stats.bustProb).toBeCloseTo(17 / 30, 10);
    expect(stats.exactHitProb).toBeCloseTo(6 / 30, 10);
    expect(stats.safeProb).toBeCloseTo(13 / 30, 10);
    expect(stats.improveProb).toBeCloseTo(6 / 30, 10);
    expect(stats.minusOneProb).toBeCloseTo(7 / 30, 10);
    expect(stats.expectedNextValue).toBeCloseTo(58 / 30, 10);
    expect(stats.bustProb + stats.safeProb).toBeCloseTo(1, 12);
  });

  it('counts -1 as improve when currently busted', () => {
    const base = buildControlledState();
    const busted: GameState = {
      ...base,
      limit: 6, // viewer sum 7 is busted
    };
    const stats = getNextHitStats(busted, busted.players[0].id);
    expect(stats.improveProb).toBeCloseTo(stats.minusOneProb, 12);
  });

  it('matches brute-force 2-card opponent distribution enumeration exactly', () => {
    const s = buildControlledState();
    const viewerId = s.players[0].id;
    const oppId = s.players[1].id;
    const counts = getRemainingCountsForViewer(s, viewerId);

    // Build flat pool of 30 cards and enumerate all C(30, 2) = 435 pairs
    const pool: CardValue[] = [];
    for (const v of CARD_VALUES) {
      for (let i = 0; i < counts[v]; i++) pool.push(v);
    }

    const revealedSum = 5;
    let totalPairs = 0;
    let sumTotal = 0;
    let sumSqTotal = 0;
    let bustPairs = 0;
    let nonBustPairs = 0;
    let nonBustSum = 0;

    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const handSum = revealedSum + pool[i] + pool[j];
        totalPairs++;
        sumTotal += handSum;
        sumSqTotal += handSum * handSum;
        if (handSum > s.limit) {
          bustPairs++;
        } else {
          nonBustPairs++;
          nonBustSum += handSum;
        }
      }
    }

    const expectedMean = sumTotal / totalPairs;
    const expectedStd = Math.sqrt(sumSqTotal / totalPairs - expectedMean * expectedMean);
    const dist = estimateOpponentSumDistribution(s, viewerId, oppId);

    expect(dist.samples).toBe(435);
    expect(dist.mean).toBeCloseTo(expectedMean, 10);
    expect(dist.stdDev).toBeCloseTo(expectedStd, 10);
    expect(dist.bustProb).toBeCloseTo(bustPairs / totalPairs, 10);
    expect(dist.nonBustMean).toBeCloseTo(nonBustSum / nonBustPairs, 10);
  });

  it('subtracts all opponent cards in SHOWDOWN and MATCH_END phases while preserving active-phase isolation', () => {
    const active = buildControlledState();
    const viewerId = active.players[0].id;
    const activeCounts = getRemainingCountsForViewer(active, viewerId);
    // During active phase, opponent private cards (6, 3, -1, 2) are NOT subtracted -> 30 remain
    expect(CARD_VALUES.reduce((acc, v) => acc + activeCounts[v], 0)).toBe(30);

    for (const phase of ['SHOWDOWN', 'MATCH_END'] as const) {
      const revealedState: GameState = { ...active, phase };
      const endCounts = getRemainingCountsForViewer(revealedState, viewerId);
      // All 9 cards in play are subtracted -> 26 remain
      expect(CARD_VALUES.reduce((acc, v) => acc + endCounts[v], 0)).toBe(26);
      expect(endCounts[6]).toBe(DECK_COMPOSITION[6] - 1);
      expect(endCounts[3]).toBe(DECK_COMPOSITION[3] - 1);
      expect(endCounts[-1]).toBe(DECK_COMPOSITION[-1] - 1);
      expect(endCounts[2]).toBe(DECK_COMPOSITION[2] - 2); // viewer's 2 + folded opp's private 2
    }
  });
});
