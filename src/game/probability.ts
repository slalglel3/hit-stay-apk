import { DECK_COMPOSITION } from './deck';
import { getHandSum, getVisibleSum } from './rules';
import { CARD_VALUES, type CardValue, type GameState } from './types';

export interface NextHitStats {
  totalRemaining: number;
  bustProb: number;
  exactHitProb: number;
  improveProb: number;
  safeProb: number;
  expectedNextValue: number;
  minusOneProb: number;
  currentSum: number;
  limit: number;
}

export interface OpponentSumDistribution {
  mean: number;
  stdDev: number;
  bustProb: number;
  nonBustMean: number;
  samples: number;
}

/**
 * Returns remaining card counts from viewerId's strictly legal perspective:
 * subtracts ONLY viewerId's full hand (private + revealed) and all OTHER players'
 * cards with revealed === true. Never reads or leaks other players' private cards.
 */
export function getRemainingCountsForViewer(
  state: GameState,
  viewerId: string,
): Record<CardValue, number> {
  const counts: Record<CardValue, number> = {
    7: DECK_COMPOSITION[7],
    6: DECK_COMPOSITION[6],
    5: DECK_COMPOSITION[5],
    4: DECK_COMPOSITION[4],
    3: DECK_COMPOSITION[3],
    2: DECK_COMPOSITION[2],
    1: DECK_COMPOSITION[1],
    '-1': DECK_COMPOSITION['-1'],
  };

  const revealAll = state.phase === 'SHOWDOWN' || state.phase === 'MATCH_END';

  for (const player of state.players) {
    if (player.id === viewerId) {
      for (const card of player.hand) {
        counts[card.value] = Math.max(0, counts[card.value] - 1);
      }
    } else {
      for (const card of player.hand) {
        if (revealAll || card.revealed) {
          counts[card.value] = Math.max(0, counts[card.value] - 1);
        }
      }
    }
  }

  return counts;
}

export function getNextHitStats(state: GameState, viewerId: string): NextHitStats {
  const viewer = state.players.find((p) => p.id === viewerId);
  const currentSum = viewer ? getHandSum(viewer.hand) : 0;
  const limit = state.limit;
  const counts = getRemainingCountsForViewer(state, viewerId);

  let totalRemaining = 0;
  let bustCount = 0;
  let exactCount = 0;
  let improveCount = 0;
  let safeCount = 0;
  let valueWeightedSum = 0;

  const currentlyBusted = currentSum > limit;

  for (const val of CARD_VALUES) {
    const c = counts[val];
    if (c <= 0) continue;
    totalRemaining += c;
    valueWeightedSum += val * c;

    const nextSum = currentSum + val;
    if (nextSum > limit) {
      bustCount += c;
    } else {
      safeCount += c;
      if (nextSum === limit) {
        exactCount += c;
      }
    }

    if (currentlyBusted) {
      if (val < 0) improveCount += c;
    } else if (nextSum <= limit && nextSum > currentSum) {
      improveCount += c;
    }
  }

  if (totalRemaining === 0) {
    return {
      totalRemaining: 0,
      bustProb: 0,
      exactHitProb: 0,
      improveProb: 0,
      safeProb: 0,
      expectedNextValue: 0,
      minusOneProb: 0,
      currentSum,
      limit,
    };
  }

  return {
    totalRemaining,
    bustProb: bustCount / totalRemaining,
    exactHitProb: exactCount / totalRemaining,
    improveProb: improveCount / totalRemaining,
    safeProb: safeCount / totalRemaining,
    expectedNextValue: valueWeightedSum / totalRemaining,
    minusOneProb: counts[-1] / totalRemaining,
    currentSum,
    limit,
  };
}

/**
 * Exact enumeration of an opponent's possible hidden-card sum distribution
 * given viewerId's legal remaining card pool.
 */
export function estimateOpponentSumDistribution(
  state: GameState,
  viewerId: string,
  opponentId: string,
): OpponentSumDistribution {
  const opp = state.players.find((p) => p.id === opponentId);
  if (!opp) {
    return { mean: 0, stdDev: 0, bustProb: 0, nonBustMean: 0, samples: 0 };
  }

  const revealedSum = getVisibleSum(opp.hand);
  const hiddenCount = opp.hand.filter((c) => !c.revealed).length;

  // If viewer is asking about themselves or opponent has no hidden cards
  if (hiddenCount === 0 || opponentId === viewerId) {
    const exactSum = opponentId === viewerId ? getHandSum(opp.hand) : revealedSum;
    const busted = exactSum > state.limit;
    return {
      mean: exactSum,
      stdDev: 0,
      bustProb: busted ? 1 : 0,
      nonBustMean: busted ? 0 : exactSum,
      samples: 1,
    };
  }

  const counts = getRemainingCountsForViewer(state, viewerId);
  const limit = state.limit;

  let totalWeight = 0;
  let weightedSum = 0;
  let weightedSumSq = 0;
  let bustWeight = 0;
  let nonBustWeight = 0;
  let nonBustSum = 0;

  if (hiddenCount === 2) {
    // Exact enumeration of all unordered 2-card combinations from remaining pool
    for (let i = 0; i < CARD_VALUES.length; i++) {
      const a = CARD_VALUES[i];
      const ca = counts[a];
      if (ca <= 0) continue;

      // Same value pair (a, a)
      if (ca >= 2) {
        const w = (ca * (ca - 1)) / 2;
        const s = revealedSum + a + a;
        totalWeight += w;
        weightedSum += w * s;
        weightedSumSq += w * s * s;
        if (s > limit) {
          bustWeight += w;
        } else {
          nonBustWeight += w;
          nonBustSum += w * s;
        }
      }

      // Distinct value pairs (a, b) with j > i
      for (let j = i + 1; j < CARD_VALUES.length; j++) {
        const b = CARD_VALUES[j];
        const cb = counts[b];
        if (cb <= 0) continue;
        const w = ca * cb;
        const s = revealedSum + a + b;
        totalWeight += w;
        weightedSum += w * s;
        weightedSumSq += w * s * s;
        if (s > limit) {
          bustWeight += w;
        } else {
          nonBustWeight += w;
          nonBustSum += w * s;
        }
      }
    }
  } else if (hiddenCount === 1) {
    for (const a of CARD_VALUES) {
      const w = counts[a];
      if (w <= 0) continue;
      const s = revealedSum + a;
      totalWeight += w;
      weightedSum += w * s;
      weightedSumSq += w * s * s;
      if (s > limit) {
        bustWeight += w;
      } else {
        nonBustWeight += w;
        nonBustSum += w * s;
      }
    }
  } else {
    // hiddenCount >= 3 (e.g. during CHOOSE_REVEAL before opponent reveals)
    // Enumerate 2-card + average of remainder for exact mean/variance scaling
    let poolTotal = 0;
    let poolSum = 0;
    let poolSumSq = 0;
    for (const v of CARD_VALUES) {
      const c = counts[v];
      if (c <= 0) continue;
      poolTotal += c;
      poolSum += c * v;
      poolSumSq += c * v * v;
    }
    if (poolTotal === 0) {
      const busted = revealedSum > limit;
      return {
        mean: revealedSum,
        stdDev: 0,
        bustProb: busted ? 1 : 0,
        nonBustMean: busted ? 0 : revealedSum,
        samples: 0,
      };
    }
    const cardMean = poolSum / poolTotal;
    const cardVar = Math.max(0, poolSumSq / poolTotal - cardMean * cardMean);
    const k = Math.min(hiddenCount, poolTotal);
    const fpc = poolTotal > 1 ? Math.max(0, (poolTotal - k) / (poolTotal - 1)) : 1;
    const mean = revealedSum + k * cardMean;
    const variance = k * cardVar * fpc;
    const stdDev = Math.sqrt(variance);
    // Approximate bust probability via logistic CDF approximation of normal
    const z = stdDev > 1e-6 ? (limit + 0.5 - mean) / stdDev : mean > limit ? -10 : 10;
    const nonBustProb = 1 / (1 + Math.exp(-1.702 * z));
    const bustProb = Math.max(0, Math.min(1, 1 - nonBustProb));
    return {
      mean,
      stdDev,
      bustProb,
      nonBustMean: Math.min(limit, mean),
      samples: poolTotal,
    };
  }

  if (totalWeight === 0) {
    const busted = revealedSum > limit;
    return {
      mean: revealedSum,
      stdDev: 0,
      bustProb: busted ? 1 : 0,
      nonBustMean: busted ? 0 : revealedSum,
      samples: 0,
    };
  }

  const mean = weightedSum / totalWeight;
  const variance = Math.max(0, weightedSumSq / totalWeight - mean * mean);

  return {
    mean,
    stdDev: Math.sqrt(variance),
    bustProb: bustWeight / totalWeight,
    nonBustMean: nonBustWeight > 0 ? nonBustSum / nonBustWeight : 0,
    samples: totalWeight,
  };
}
